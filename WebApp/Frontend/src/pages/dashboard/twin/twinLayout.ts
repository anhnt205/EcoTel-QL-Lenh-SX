// Vị trí thiết bị trên ảnh Digital Twin. CHƯA CÓ GPS nên vị trí chỉ là xếp tạm, nhưng ổn định (cùng một thiết bị luôn ở cùng một chỗ):
//  - xe đang hoạt động chạy trên đường vận chuyển (đường xanh trên ảnh); máy xúc / khoan / gạt đứng ở khu làm việc của nhóm mình;
//  - thiết bị không hoạt động (chờ, SC;BD, niêm cất) xếp thành hàng trong khung "Bãi tập kết / Kho thiết bị" ở góc dưới trái (parkingLayout).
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

/** Khung "Bãi tập kết / Kho thiết bị" (góc dưới trái ảnh, vẽ đè lên ảnh): thiết bị không hoạt động xếp thành hàng trong khung. */
export const PARKING_AREA = { x: 14, y: 546, w: 392, h: 166 };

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

/** Vị trí tạm của một thiết bị ĐANG HOẠT ĐỘNG trên ảnh (thiết bị không hoạt động xếp ở bãi tập kết, xem parkingLayout). */
export function placeDevice(id: string, group: TwinGroup): Pt {
    if (group === 'truck') {
        const p = pointOnRoute(hash01(id, 2));
        return P(p.x + (hash01(id, 5) - 0.5) * 10, p.y + (hash01(id, 6) - 0.5) * 10);
    }
    const spots = WORK[group];
    return scatter(id, spots[Math.floor(hash01(id, 1) * spots.length)]);
}

/** Đường vận chuyển dạng path SVG khép kín. */
export const ROUTE_PATH = `M ${ROUTE.map((p) => `${p.x} ${p.y}`).join(' L ')} Z`;

/** Đa tuyến (polyline) có độ dài luỹ kế — để lấy điểm + hướng đi tại quãng đường d. */
export interface Poly {
    pts: Pt[];
    cum: number[]; // cum[i] = độ dài từ đầu tới đỉnh i
    len: number;
}
export function makePoly(pts: Pt[]): Poly {
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    return { pts, cum, len: cum[cum.length - 1] };
}
/** Điểm ở quãng đường d (kẹp trong [0, len]) và vector đơn vị chỉ hướng đi (dx, dy) của đoạn đó. */
export function polyAt(poly: Poly, d: number): Pt & { dx: number; dy: number } {
    const { pts, cum } = poly;
    if (pts.length === 1) return { ...pts[0], dx: 0, dy: 0 };
    const dd = Math.min(Math.max(d, 0), poly.len);
    let i = 1;
    while (i < pts.length - 1 && cum[i] < dd) i++;
    const a = pts[i - 1];
    const b = pts[i];
    const l = cum[i] - cum[i - 1];
    const k = l > 0 ? (dd - cum[i - 1]) / l : 0;
    return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, dx: l > 0 ? (b.x - a.x) / l : 0, dy: l > 0 ? (b.y - a.y) / l : 0 };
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

/** Các đỉnh đi dọc đường vận chuyển từ đỉnh `near` theo chiều `dir` (1 / -1) đủ quãng `dist` px ảnh; điểm cuối nằm đúng tại quãng đó. */
export function routeStretch(near: number, dir: 1 | -1, dist: number): Pt[] {
    const n = ROUTE.length;
    const out: Pt[] = [ROUTE[near]];
    let left = Math.min(Math.max(dist, 0), ROUTE_LEN);
    let i = near;
    while (left > 0) {
        const j = (i + dir + n) % n;
        const a = ROUTE[i];
        const b = ROUTE[j];
        const l = Math.hypot(b.x - a.x, b.y - a.y);
        if (l >= left) {
            const k = left / l;
            out.push(P(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k));
            break;
        }
        out.push(b);
        left -= l;
        i = j;
    }
    return out;
}

/**
 * Chỗ đứng trong hàng xe quanh máy xúc `at`: p = 0 là chỗ xe đang được xúc (sát máy), p = 1, 2, … là các xe xếp hàng chờ (xa dần sang phải), p lẻ = đang nhích tới.
 * Khoảng cách tính theo px MÀN HÌNH (hình xe vẽ theo px màn hình) nên nhân `k` (px ảnh / px màn hình).
 */
export const SLOT_X0 = 54;
export const SLOT_DX = 42;
export function slotPos(at: Pt, p: number, k: number): Pt {
    return P(at.x + (SLOT_X0 + SLOT_DX * p) * k, at.y + 10 * k);
}

/**
 * Xếp `n` thiết bị không hoạt động thành hàng trong khung `w × h` (px màn hình): chọn cỡ hình lớn nhất (≤ maxS) mà chứa đủ, nhỏ nhất minS;
 * vẫn không đủ chỗ thì chỉ xếp những chiếc đầu và báo số còn lại (`hidden`). Toạ độ là TÂM ô, tính từ góc trên trái khung.
 */
export function parkingLayout(n: number, w: number, h: number, maxS = 0.85, minS = 0.4): { pts: Pt[]; s: number; shown: number; hidden: number } {
    const CW = 36;
    const CH = 30;
    let s = maxS;
    let cols = 1;
    let rows = 1;
    for (;;) {
        cols = Math.max(1, Math.floor(w / (CW * s)));
        rows = Math.max(1, Math.floor(h / (CH * s)));
        if (cols * rows >= n || s <= minS + 1e-9) break;
        s = Math.max(minS, +(s - 0.05).toFixed(2));
    }
    const shown = Math.min(n, cols * rows);
    const cw = w / cols;
    const ch = Math.min(h / rows, CH * s * 1.15);
    const pts: Pt[] = [];
    for (let i = 0; i < shown; i++) pts.push(P(((i % cols) + 0.5) * cw, (Math.floor(i / cols) + 0.5) * ch));
    return { pts, s, shown, hidden: n - shown };
}
