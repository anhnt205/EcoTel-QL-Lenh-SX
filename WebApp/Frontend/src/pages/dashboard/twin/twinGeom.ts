// Hình học dùng chung của màn Digital Twin: điểm, đa tuyến (polyline) có độ dài luỹ kế, băm ổn định.

export interface Pt {
    x: number;
    y: number;
}
export const P = (x: number, y: number): Pt => ({ x, y });
export const mod = (a: number, m: number) => ((a % m) + m) % m;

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
