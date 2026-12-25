// Vị trí thiết bị trên ảnh Digital Twin. CHƯA CÓ GPS nên vị trí chỉ là xếp tạm, nhưng ổn định (cùng một thiết bị luôn ở cùng một chỗ):
//  - xe đang hoạt động chạy trên đường vận chuyển (đường xanh trên ảnh); máy xúc / khoan / gạt đứng ở khu làm việc của nhóm mình;
//  - thiết bị không hoạt động (chờ, SC;BD, niêm cất) đứng ở bãi đỗ cạnh xưởng.
// Khi có GPS: thay hàm placeDevice bằng đổi (kinh độ, vĩ độ) → (x, y) của ảnh — phần còn lại của màn hình không phải sửa.
// Toạ độ theo pixel của public/image/digital-twin.jpg (TWIN_W × TWIN_H).

export const TWIN_IMG = '/image/digital-twin.jpg';
export const TWIN_W = 1324;
export const TWIN_H = 721;

export type TwinGroup = 'truck' | 'excavator' | 'drill' | 'dozer';
export interface Pt {
    x: number;
    y: number;
}
const P = (x: number, y: number): Pt => ({ x, y });

/** Đường vận chuyển khép kín (đi theo đường xanh trong ảnh). */
export const ROUTE: Pt[] = [
    P(167, 350), P(191, 320), P(255, 306), P(375, 298), P(515, 295), P(555, 297), P(570, 334), P(573, 370), P(655, 371), P(775, 375),
    P(895, 386), P(995, 406), P(1040, 430), P(1047, 453), P(1005, 493), P(935, 520), P(855, 536), P(775, 550), P(720, 566), P(695, 590),
    P(710, 616), P(645, 630), P(575, 624), P(495, 603), P(425, 566), P(355, 518), P(285, 468), P(220, 418), P(180, 383),
];

interface Spot {
    at: Pt;
    r: number; // bán kính rải
}
const spot = (x: number, y: number, r: number): Spot => ({ at: P(x, y), r });

/** Chỗ làm việc theo nhóm (xe tải đang chạy dùng ROUTE, không dùng ở đây). */
const WORK: Record<Exclude<TwinGroup, 'truck'>, Spot[]> = {
    excavator: [spot(515, 351, 26), spot(402, 473, 26), spot(835, 488, 26)],
    drill: [spot(447, 220, 20), spot(557, 224, 20), spot(672, 220, 20)],
    dozer: [spot(1205, 518, 38), spot(1095, 568, 34), spot(1175, 468, 30), spot(933, 383, 24)],
};
/** Bãi đỗ cạnh xưởng (góc dưới bên trái ảnh) cho thiết bị không hoạt động. */
const PARKING: Spot[] = [spot(180, 613, 36), spot(255, 638, 30), spot(120, 575, 26)];

/** Băm chuỗi → số trong [0,1) (FNV-1a), đổi `salt` để lấy nhiều số độc lập từ một mã. */
export function hash01(s: string, salt = 0): number {
    let h = 2166136261 ^ salt;
    for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    h ^= h >>> 13;
    h = Math.imul(h, 0x5bd1e995);
    h ^= h >>> 15;
    return (h >>> 0) / 4294967296;
}

const SEG = ROUTE.map((a, i) => {
    const b = ROUTE[(i + 1) % ROUTE.length];
    return { a, b, len: Math.hypot(b.x - a.x, b.y - a.y) };
});
export const ROUTE_LEN = SEG.reduce((s, g) => s + g.len, 0);

/** Điểm trên đường vận chuyển ở vị trí t ∈ [0,1) tính theo chiều dài. */
export function pointOnRoute(t: number): Pt {
    let d = (((t % 1) + 1) % 1) * ROUTE_LEN;
    for (const g of SEG) {
        if (d <= g.len) {
            const k = g.len ? d / g.len : 0;
            return P(g.a.x + (g.b.x - g.a.x) * k, g.a.y + (g.b.y - g.a.y) * k);
        }
        d -= g.len;
    }
    return ROUTE[0];
}

function scatter(id: string, s: Spot): Pt {
    const ang = hash01(id, 3) * Math.PI * 2;
    const r = s.r * Math.sqrt(hash01(id, 4));
    return P(s.at.x + Math.cos(ang) * r, s.at.y + Math.sin(ang) * r);
}

/** Vị trí tạm của một thiết bị trên ảnh. `active`: đang hoạt động. */
export function placeDevice(id: string, group: TwinGroup, active: boolean): Pt {
    if (!active) return scatter(id, PARKING[Math.floor(hash01(id, 1) * PARKING.length)]);
    if (group === 'truck') {
        const p = pointOnRoute(hash01(id, 2));
        return P(p.x + (hash01(id, 5) - 0.5) * 10, p.y + (hash01(id, 6) - 0.5) * 10);
    }
    const spots = WORK[group];
    return scatter(id, spots[Math.floor(hash01(id, 1) * spots.length)]);
}

/** Đường vận chuyển dạng path SVG khép kín — xe chạy quanh moong bám theo bằng <animateMotion>. */
export const ROUTE_PATH = `M ${ROUTE.map((p) => `${p.x} ${p.y}`).join(' L ')} Z`;

/** Đỉnh gần nhất của đường vận chuyển (điểm xe rời/vào đường khi ra chỗ máy xúc). */
export function nearestRoutePoint(pt: Pt): Pt {
    let best = ROUTE[0];
    let bd = Infinity;
    for (const r of ROUTE) {
        const d = (r.x - pt.x) ** 2 + (r.y - pt.y) ** 2;
        if (d < bd) {
            bd = d;
            best = r;
        }
    }
    return best;
}

/** Chỗ đứng thứ `i` quanh máy xúc `at` cho xe đang được máy đó xúc (vòng tròn nhỏ, xe thứ 7 trở đi ra vòng ngoài). */
export function loadingSlot(at: Pt, i: number): Pt {
    const ring = Math.floor(i / 6);
    const ang = ((i % 6) * 60 + 30 + ring * 30) * (Math.PI / 180);
    const r = 20 + ring * 14;
    return P(at.x + Math.cos(ang) * r, at.y + Math.sin(ang) * r);
}

/** Chỉ số đỉnh gần nhất của đường vận chuyển. */
export function nearestRouteIndex(pt: Pt): number {
    let best = 0;
    let bd = Infinity;
    ROUTE.forEach((r, i) => {
        const d = (r.x - pt.x) ** 2 + (r.y - pt.y) ** 2;
        if (d < bd) {
            bd = d;
            best = i;
        }
    });
    return best;
}

/**
 * Đường đi một chu kỳ của xe phục vụ máy xúc: từ chỗ đứng cạnh máy xúc ra đường vận chuyển ở đỉnh gần nhất, chạy trọn một vòng quanh moong,
 * rồi quay về chỗ đứng cũ (path SVG, điểm đầu = điểm cuối nên animateMotion lặp liền mạch).
 */
export function shuttlePath(slot: Pt, near: number): string {
    const pts: Pt[] = [];
    for (let i = 0; i <= ROUTE.length; i++) pts.push(ROUTE[(near + i) % ROUTE.length]);
    return `M ${slot.x.toFixed(1)} ${slot.y.toFixed(1)} L ${pts.map((p) => `${p.x} ${p.y}`).join(' L ')} L ${slot.x.toFixed(1)} ${slot.y.toFixed(1)}`;
}
