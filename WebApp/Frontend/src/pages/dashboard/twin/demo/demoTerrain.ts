// Địa hình 3D ƯỚC LƯỢNG của cảnh demo v2 — KHÔNG phải số đo trắc địa (gói chưa có DEM/DTM; elevation_m = null cho mọi điểm).
//  - Trong vùng khai trường: cao độ nội suy (IDW) từ tim đường, mỗi đường mang độ lệch demo của nhóm tầng L0/L1/L2 (visual_offset_m_demo: 0 / −35 / −70 m),
//    đường nối tầng chuyển mượt (smoothstep) giữa hai độ lệch → lòng moong thấp dần từ tầng trên xuống tầng dưới, không có bậc nhảy;
//  - ngoài khai trường: đồi cao dần theo khoảng cách tới mạng đường, thêm chút nhấp nhô theo độ xanh của ảnh vệ tinh (rừng cao hơn bãi trọc).
// Khi có DEM/DTM thật: thay buildDemoTerrain bằng lưới đọc từ dữ liệu đó (phần dựng 3D không phải sửa).
import { DEMO_ROADS, DemoRoad, IMG_H_M, IMG_W_M, tierOffset } from './demoModel';

export const TERRAIN_STEP_M = 15; // cạnh ô lưới (m)
const SAMPLE_STEP_M = 12; // khoảng cách lấy mẫu dọc tim đường
const HASH_M = 80;
const R_NEAR = 460; // trong bán kính này quanh đường: địa hình theo đường (IDW)
const R_BLEND = 140; // sát đường hơn mức này: 100 % theo đường
const R_IDW = 520;
const EPS2 = 15 * 15;
const HILL_PER_M = 0.05; // đồi dốc lên bao nhiêu mét cho mỗi mét xa khai trường
const HILL_MAX = 105;
const BENCH_M = 7; // bậc thang khai thác (ước lượng): lòng moong xa đường được lượn thành các bậc cao ~9 m
const BENCH_FROM = 40; // sát đường hơn mức này giữ mặt đường phẳng/mượt (xe chạy trên đó)
const BENCH_FULL = 120;

export interface RoadSample {
    x: number;
    z: number;
    y: number;
}
export interface TerrainBounds {
    x0: number;
    z0: number;
    x1: number;
    z1: number;
}
export interface DemoTerrain {
    /** góc (x, z) của đỉnh lưới đầu tiên */
    ox: number;
    oz: number;
    nx: number;
    nz: number;
    step: number;
    /** cao độ demo (m, tầng L0 = 0) tại các đỉnh lưới, hàng theo z */
    h: Float32Array;
    min: number;
    max: number;
    heightAt: (x: number, z: number) => number;
}
export interface VegGrid {
    data: Float32Array; // 0..1
    w: number;
    h: number;
}

/** nhiễu giá trị xác định (không dùng Math.random): vách moong nhấp nhô tự nhiên nhưng lần nào dựng cũng giống nhau */
const hash2 = (i: number, j: number) => {
    const n = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
    return n - Math.floor(n);
};
const vnoise = (x: number, z: number) => {
    const i = Math.floor(x);
    const j = Math.floor(z);
    const u = x - i;
    const v = z - j;
    const su = u * u * (3 - 2 * u);
    const sv = v * v * (3 - 2 * v);
    return (hash2(i, j) * (1 - su) + hash2(i + 1, j) * su) * (1 - sv) + (hash2(i, j + 1) * (1 - su) + hash2(i + 1, j + 1) * su) * sv;
};
const terrace = (v: number) => {
    const t = v / BENCH_M;
    const f = Math.floor(t);
    const r = t - f;
    const k = Math.min(1, Math.max(0, (r - 0.35) / 0.65));
    return (f + k * k * (3 - 2 * k)) * BENCH_M;
};

const smooth = (a: number, b: number, v: number) => {
    const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
};

/** Độ lệch cao độ demo tại khoảng cách s trên đường: đường trong cùng tầng = hằng số; đường nối tầng = chuyển mượt. */
export function roadElevation(r: DemoRoad, s: number): number {
    const a = tierOffset(r.fromTier);
    const b = tierOffset(r.toTier);
    if (a === b) return a;
    return a + (b - a) * smooth(0, 1, s / Math.max(1, r.length));
}

export function roadSamples(): RoadSample[] {
    const out: RoadSample[] = [];
    DEMO_ROADS.forEach((r) => {
        let s = 0;
        for (let i = 0; i + 1 < r.pts.length; i++) {
            const [x0, z0] = r.pts[i];
            const [x1, z1] = r.pts[i + 1];
            const l = Math.hypot(x1 - x0, z1 - z0);
            const n = Math.max(1, Math.ceil(l / SAMPLE_STEP_M));
            for (let k = 0; k < n; k++) {
                const t = k / n;
                out.push({ x: x0 + (x1 - x0) * t, z: z0 + (z1 - z0) * t, y: roadElevation(r, s + l * t) });
            }
            s += l;
        }
        const last = r.pts[r.pts.length - 1];
        out.push({ x: last[0], z: last[1], y: roadElevation(r, r.length) });
    });
    return out;
}

export function buildDemoTerrain(veg: VegGrid | null = null, bounds: TerrainBounds = { x0: 0, z0: 0, x1: IMG_W_M, z1: IMG_H_M }): DemoTerrain {
    const step = TERRAIN_STEP_M;
    const ox = bounds.x0;
    const oz = bounds.z0;
    const nx = Math.floor((bounds.x1 - ox) / step) + 1;
    const nz = Math.floor((bounds.z1 - oz) / step) + 1;
    const samples = roadSamples();
    // băm không gian
    const hash = new Map<number, number[]>();
    const key = (cx: number, cz: number) => cx * 100003 + cz;
    samples.forEach((p, i) => {
        const k = key(Math.floor(p.x / HASH_M), Math.floor(p.z / HASH_M));
        const a = hash.get(k);
        if (a) a.push(i);
        else hash.set(k, [i]);
    });
    let bx0 = Infinity;
    let bx1 = -Infinity;
    let bz0 = Infinity;
    let bz1 = -Infinity;
    samples.forEach((p) => {
        bx0 = Math.min(bx0, p.x);
        bx1 = Math.max(bx1, p.x);
        bz0 = Math.min(bz0, p.z);
        bz1 = Math.max(bz1, p.z);
    });
    const vegAt = (x: number, z: number): number => {
        if (!veg) return 0;
        const fx = Math.min(veg.w - 1.001, Math.max(0, (x / IMG_W_M) * (veg.w - 1)));
        const fz = Math.min(veg.h - 1.001, Math.max(0, (z / IMG_H_M) * (veg.h - 1)));
        const i = Math.floor(fx);
        const j = Math.floor(fz);
        const tx = fx - i;
        const tz = fz - j;
        const g = veg.data;
        return (g[j * veg.w + i] * (1 - tx) + g[j * veg.w + i + 1] * tx) * (1 - tz) + (g[(j + 1) * veg.w + i] * (1 - tx) + g[(j + 1) * veg.w + i + 1] * tx) * tz;
    };
    const rc = Math.ceil(R_IDW / HASH_M);
    const h = new Float32Array(nx * nz);
    let mn = Infinity;
    let mx = -Infinity;
    for (let j = 0; j < nz; j++) {
        const z = oz + j * step;
        for (let i = 0; i < nx; i++) {
            const x = ox + i * step;
            // khoảng cách tới hộp bao mạng đường: xa hơn R_IDW + R_NEAR thì chắc chắn là đồi (khỏi quét)
            const ddx = Math.max(bx0 - x, 0, x - bx1);
            const ddz = Math.max(bz0 - z, 0, z - bz1);
            const dBox = Math.hypot(ddx, ddz);
            let dmin = dBox + R_NEAR + 1;
            let hm = 0;
            if (dBox < R_NEAR + 1) {
                const cx = Math.floor(x / HASH_M);
                const cz = Math.floor(z / HASH_M);
                let sw = 0;
                let sy = 0;
                let best = Infinity;
                for (let a = -rc; a <= rc; a++) {
                    for (let b = -rc; b <= rc; b++) {
                        const list = hash.get(key(cx + a, cz + b));
                        if (!list) continue;
                        for (const idx of list) {
                            const p = samples[idx];
                            const d2 = (p.x - x) ** 2 + (p.z - z) ** 2;
                            if (d2 < best) best = d2;
                            if (d2 > R_IDW * R_IDW) continue;
                            const w = 1 / (d2 + EPS2);
                            sw += w;
                            sy += w * p.y;
                        }
                    }
                }
                if (sw > 0) {
                    hm = sy / sw;
                    dmin = Math.sqrt(best);
                    // xa đường: lượn bậc thang + vách nhấp nhô (không đụng tới mặt đường)
                    const wb = smooth(BENCH_FROM, BENCH_FULL, dmin);
                    if (wb > 0) hm += wb * (terrace(hm) - hm + 1.8 * (vnoise(x / 40, z / 40) - 0.5) + 0.8 * (vnoise(x / 15, z / 15) - 0.5));
                }
            }
            const m = 1 - smooth(R_BLEND, R_NEAR, dmin);
            const hill = Math.min(HILL_MAX, Math.max(0, dmin - R_BLEND) * HILL_PER_M) + 6 + 26 * vegAt(x, z);
            const v = m * hm + (1 - m) * hill;
            h[j * nx + i] = v;
            if (v < mn) mn = v;
            if (v > mx) mx = v;
        }
    }
    const heightAt = (x: number, z: number): number => {
        const fx = Math.min(nx - 1.0001, Math.max(0, (x - ox) / step));
        const fz = Math.min(nz - 1.0001, Math.max(0, (z - oz) / step));
        const i = Math.floor(fx);
        const j = Math.floor(fz);
        const tx = fx - i;
        const tz = fz - j;
        return (h[j * nx + i] * (1 - tx) + h[j * nx + i + 1] * tx) * (1 - tz) + (h[(j + 1) * nx + i] * (1 - tx) + h[(j + 1) * nx + i + 1] * tx) * tz;
    };
    return { ox, oz, nx, nz, step, h, min: mn, max: mx, heightAt };
}
