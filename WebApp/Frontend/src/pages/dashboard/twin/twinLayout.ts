// Vị trí thiết bị trên ảnh Digital Twin. CHƯA CÓ GPS nên vị trí chỉ là xếp tạm, nhưng ổn định (cùng một thiết bị luôn ở cùng một chỗ):
//  - mọi xe tải hoạt động chạy trên ĐƯỜNG MOONG (ROUTE): đường khép kín bám theo đúng con đường trong ảnh (dò theo độ sáng của mặt đường), chiều kim đồng hồ;
//  - máy xúc đứng cạnh đường tại các "điểm xúc" (STATIONS); xe vào xúc đỗ NGAY TRÊN đường cạnh máy xúc, xe chờ xếp hàng trên đường phía sau;
//  - máy khoan / máy gạt đứng ở khu làm việc của nhóm mình.
// Khi có GPS: thay hàm placeDevice bằng đổi (kinh độ, vĩ độ) → (x, y) của ảnh — phần còn lại của màn hình không phải sửa.
// Toạ độ theo pixel của public/image/twin/mine-clean.jpg (TWIN_W × TWIN_H); ảnh này là ảnh mỏ đã xoá xe/máy và đường chạy vẽ sẵn.

export const TWIN_IMG = '/image/twin/mine-clean.jpg';
export const TWIN_W = 1324;
export const TWIN_H = 721;

export type TwinGroup = 'truck' | 'excavator' | 'drill' | 'dozer';
export interface Pt {
    x: number;
    y: number;
}
const P = (x: number, y: number): Pt => ({ x, y });

/** Đường moong khép kín, chiều kim đồng hồ (đường phía trên chạy sang phải): các điểm cách nhau ~9 px, bám tâm mặt đường. */
const ROUTE_RAW: [number, number][] = [
    [285.3,440.9], [277.9,435.7], [269.7,432], [261,429.6], [252.3,427.5], [243.5,425.2], [243.9,424.2], [252.2,421],
    [258.7,414.7], [263.1,406.9], [267.5,399.1], [274,392.9], [282,388.7], [290.3,385.2], [298.5,381.4], [306.8,377.9],
    [314.9,374], [323.3,370.8], [331.8,367.8], [340.4,365.2], [349,362.5], [357.8,360.4], [366.7,358.8], [375.6,357.4],
    [384.5,356.5], [393.5,355.4], [402.3,353.3], [411.1,351.8], [419.7,354.3], [428,357.8], [436.4,361], [445.3,361.9],
    [454.4,362], [463.4,362], [472.4,362], [481.4,361.8], [490.1,359.7], [498.3,355.9], [505.9,351.1], [513.7,346.7],
    [522.5,344.8], [531.1,346.9], [538.9,351.4], [547,355.4], [555.6,358.2], [563.8,361.8], [571.3,366.8], [579,371.4],
    [587.7,373.8], [596.7,374], [605.7,374], [614.7,374], [623.7,374], [632.7,373.9], [641.6,372.3], [650.6,371.5],
    [659.6,371.1], [668.5,372], [677.5,372], [686.6,372], [695.6,372], [704.6,372.3], [713.5,373.4], [722.5,374.4],
    [731.5,374.9], [740.5,374.6], [749.5,374.2], [758.3,372.6], [767.1,370.6], [776.1,369.9], [784.3,373.3], [791.8,378.4],
    [799.9,382.2], [808.7,384.3], [817.7,384.7], [826.6,385.7], [835.6,386.7], [844.6,387.6], [853.6,388], [862.6,388],
    [871.6,388], [880.6,388], [889.6,388], [898.5,389.5], [906.7,393.2], [914.4,397.9], [922.6,401.5], [931.5,403],
    [940.5,403], [949.5,403.2], [958.5,403.6], [967.5,403.9], [976.5,404], [985.3,405.9], [993.6,409.4], [1001.5,413.7],
    [1009.7,417.4], [1018.3,420.1], [1026.9,422.7], [1034.8,426.9], [1040.6,433.8], [1041.9,442.5], [1038,450.6], [1032.3,457.6],
    [1026,464], [1019.7,470.4], [1013.1,476.6], [1006,482.1], [998.7,487.4], [990.6,491.4], [982.3,495], [974,498.4],
    [966,502.6], [958,506.8], [949.5,509.6], [940.6,511.2], [932,513.6], [924.2,518.2], [916.7,523.1], [908.7,527.3],
    [899.9,529], [890.9,529], [881.9,529], [872.9,529], [863.9,529.6], [855.1,531.7], [847.3,536.1], [839.6,540.8],
    [831.6,544.9], [822.8,546.6], [813.7,546.9], [804.7,547], [795.7,547], [786.7,547], [777.7,547], [768.7,547],
    [759.7,546.2], [750.8,545.1], [741.8,544.3], [733.3,546.9], [726.9,553.2], [720.8,559.9], [712.8,563.9], [704.3,562.5],
    [697.6,556.4], [691.1,550.3], [682.6,547.4], [673.9,545.1], [665.2,542.8], [656.6,540.1], [648.4,536.3], [640.3,532.4],
    [631.8,529.3], [623,527.6], [614.3,525.1], [606,521.7], [597.7,518.2], [588.8,516.5], [579.8,516], [570.8,516],
    [561.8,516], [552.8,516], [543.8,515.8], [534.8,515.1], [526.3,512.3], [522,505], [521.4,499.2], [512.5,500.6],
    [503.5,501], [494.5,501], [485.5,501], [476.5,501], [467.5,501], [458.5,501], [449.5,500.9], [440.5,500.2],
    [431.6,498.8], [422.7,497], [414,494.9], [405.2,493], [396.3,491.1], [387.8,488.4], [385.5,480.6], [385.9,476.3],
    [376.9,477.2], [368.2,475.3], [359.7,472.1], [351.3,468.8], [343,465.5], [334.6,462], [326.5,458.1], [318.7,453.7],
    [310.4,450.2], [301.6,448.1], [293,445.5],
];
export const ROUTE: Pt[] = ROUTE_RAW.map(([x, y]) => P(x, y));

/** Hiệu chỉnh điểm xúc: các vị trí (trên đường) nơi đặt máy xúc; máy xúc đứng lệch vào phía lòng moong, xe vào xúc đỗ trên đường. */
const STATION_HINTS: Pt[] = [P(515, 357), P(400, 482), P(935, 520), P(655, 371), P(775, 375), P(533, 503)];
const EXCAVATOR_OFFSET = 21; // px ảnh: máy xúc cách tim đường, về phía lòng moong
const CENTER = P(640, 450); // tâm moong

interface Spot {
    at: Pt;
    r: number; // bán kính rải
}
const spot = (x: number, y: number, r: number): Spot => ({ at: P(x, y), r });

/** Chỗ làm việc của máy khoan / máy gạt (xe tải đang chạy dùng ROUTE; máy xúc dùng STATIONS). */
const WORK: Record<'drill' | 'dozer', Spot[]> = {
    drill: [spot(447, 222, 20), spot(557, 226, 20), spot(672, 222, 20)],
    dozer: [spot(1205, 518, 38), spot(1095, 568, 34), spot(1175, 468, 30), spot(1235, 560, 20)],
};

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
    let lo = 1;
    let hi = pts.length - 1;
    while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (cum[mid] < dd) lo = mid + 1;
        else hi = mid;
    }
    const a = pts[lo - 1];
    const b = pts[lo];
    const l = cum[lo] - cum[lo - 1];
    const k = l > 0 ? (dd - cum[lo - 1]) / l : 0;
    return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, dx: l > 0 ? (b.x - a.x) / l : 0, dy: l > 0 ? (b.y - a.y) / l : 0 };
}

// Đường moong khép kín (đỉnh cuối nối về đỉnh đầu): quãng đường luỹ kế của vòng.
const LOOP: Poly = makePoly([...ROUTE, ROUTE[0]]);
export const ROUTE_LEN = LOOP.len;
const mod = (a: number, m: number) => ((a % m) + m) % m;

/** Điểm + hướng đi trên đường moong ở quãng đường s (px, tính theo chiều chạy, vòng khép kín). */
export function routeAt(s: number): Pt & { dx: number; dy: number } {
    return polyAt(LOOP, mod(s, ROUTE_LEN));
}

/** Điểm trên đường moong ở vị trí t ∈ [0,1) tính theo chiều dài. */
export function pointOnRoute(t: number): Pt {
    return routeAt(mod(t, 1) * ROUTE_LEN);
}

/** Quãng đường s của điểm trên đường moong gần `pt` nhất. */
export function projectToRoute(pt: Pt): number {
    let best = Infinity;
    let bs = 0;
    for (let i = 0; i < LOOP.pts.length - 1; i++) {
        const a = LOOP.pts[i];
        const b = LOOP.pts[i + 1];
        const l = LOOP.cum[i + 1] - LOOP.cum[i];
        if (l <= 0) continue;
        const t = Math.min(1, Math.max(0, ((pt.x - a.x) * (b.x - a.x) + (pt.y - a.y) * (b.y - a.y)) / (l * l)));
        const d = Math.hypot(a.x + (b.x - a.x) * t - pt.x, a.y + (b.y - a.y) * t - pt.y);
        if (d < best) {
            best = d;
            bs = LOOP.cum[i] + t * l;
        }
    }
    return bs;
}

/** Lệch ngang của làn xe (px ảnh, sang phải theo chiều chạy): xe vào xúc / xếp hàng đi cùng một làn. */
export const LANE = 4;
/** Điểm trên đường ở quãng đường s, lệch sang làn phải `lane` px; kèm hướng đi (đơn vị). */
export function laneAt(s: number, lane = LANE): Pt & { dx: number; dy: number } {
    const r = routeAt(s);
    return { x: r.x - r.dy * lane, y: r.y + r.dx * lane, dx: r.dx, dy: r.dy };
}

/** Đường đi dày (cách ~6 px) từ quãng s0 chạy theo chiều đường đúng `dist` px — trên làn phải. */
export function routeRun(s0: number, dist: number, lane = LANE): Poly {
    const n = Math.max(2, Math.ceil(dist / 6) + 1);
    const pts: Pt[] = [];
    for (let i = 0; i < n; i++) {
        const p = laneAt(s0 + (dist * i) / (n - 1), lane);
        pts.push(P(p.x, p.y));
    }
    return makePoly(pts);
}

/** Đường moong dạng path SVG khép kín (vẽ nét đứt trên bản đồ). */
export const ROUTE_PATH = `M ${ROUTE.map((p) => `${p.x} ${p.y}`).join(' L ')} Z`;

export interface Station {
    s: number; // quãng đường trên đường moong của chỗ xe vào xúc
    ex: Pt; // chỗ đặt máy xúc (lệch vào lòng moong)
}
/** Các điểm xúc, dựng từ STATION_HINTS: bám đường rồi lệch máy xúc vào phía lòng moong. */
export const STATIONS: Station[] = STATION_HINTS.map((h) => stationAt(projectToRoute(h)));
export function stationAt(s: number): Station {
    const r = routeAt(s);
    // pháp tuyến hướng vào tâm moong
    let nx = -r.dy;
    let ny = r.dx;
    if ((CENTER.x - r.x) * nx + (CENTER.y - r.y) * ny < 0) {
        nx = -nx;
        ny = -ny;
    }
    return { s: mod(s, ROUTE_LEN), ex: P(r.x + nx * EXCAVATOR_OFFSET, r.y + ny * EXCAVATOR_OFFSET) };
}

/**
 * Gán điểm xúc cho các máy xúc đang hoạt động: ổn định theo mã (sắp theo băm), mỗi máy một điểm riêng; nhiều máy hơn số điểm thì
 * các vòng sau dịch dọc đường 90 px để không đè nhau.
 */
export function assignStations(ids: string[]): Map<string, Station> {
    const out = new Map<string, Station>();
    [...ids]
        .sort((a, b) => hash01(a, 1) - hash01(b, 1) || a.localeCompare(b))
        .forEach((id, i) => {
            const base = STATIONS[i % STATIONS.length];
            const round = Math.floor(i / STATIONS.length);
            out.set(id, round ? stationAt(base.s + round * 90) : base);
        });
    return out;
}

/** Vị trí tạm của một thiết bị ĐANG HOẠT ĐỘNG khác máy xúc (máy xúc xem assignStations): xe tải chạy trên đường, khoan/gạt ở khu làm việc. */
export function placeDevice(id: string, group: Exclude<TwinGroup, 'excavator'>): Pt {
    if (group === 'truck') {
        const p = routeAt(hash01(id, 2) * ROUTE_LEN);
        return P(p.x, p.y);
    }
    const spots = WORK[group];
    const sp = spots[Math.floor(hash01(id, 1) * spots.length)];
    const ang = hash01(id, 3) * Math.PI * 2;
    const r = sp.r * Math.sqrt(hash01(id, 4));
    return P(sp.at.x + Math.cos(ang) * r, sp.at.y + Math.sin(ang) * r);
}

/**
 * Chỗ trong hàng xe quanh điểm xúc có quãng đường s0: p = 0 là chỗ xe đang được xúc (đỗ trên đường, ngang máy xúc), p = 1, 2, … là các xe xếp hàng chờ phía sau
 * (lùi theo đường, mỗi chỗ cách SLOT_DX px màn hình). Khoảng cách tính theo px MÀN HÌNH (hình xe vẽ theo px màn hình) nên nhân `k` (px ảnh / px màn hình).
 */
export const SLOT_DX = 34;
export function slotPos(s0: number, p: number, k: number): Pt & { dx: number; dy: number } {
    return laneAt(s0 - SLOT_DX * p * k);
}
