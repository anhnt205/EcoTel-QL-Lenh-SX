// Địa hình 3D của moong Cao Sơn cho màn Digital Twin. KHÔNG phải số đo thật:
//  - nền quanh moong: độ cao SRTM (twinDemData.ts, đo năm 2000, ~30 m/điểm) — núi, thung lũng quanh mỏ;
//  - lòng moong: SRTM không còn đúng (moong đã khai thác sâu thêm nhiều) nên DỰNG LẠI theo vòng đường ngoài (twinNet.RINGS.O):
//    từ mép moong đi vào là các bậc thang (mặt tầng phẳng + sườn dốc), sâu dần tới đáy phẳng; cao độ mép lấy theo SRTM ngay mép (nội suy IDW);
//  - bãi thải phía đông nhô cao hơn xung quanh.
// Khi có số liệu trắc địa thật (DXF / LAS / DEM): thay hàm buildTerrain bằng lưới đọc từ dữ liệu đó — phần dựng 3D không phải sửa.
// Đơn vị: x, y là px "cơ sở" của bản đồ (TWIN_W × TWIN_H, ≈ 2,1 m/px); độ cao tính bằng mét.
import { DEM_B64, DEM_NX, DEM_NY } from './twinDemData';
import { DUMP_POS, NODES, RINGS, ROAD_EDGES } from './twinNet';
import type { Pt } from './twinGeom';

export const M_PER_PX = 2.1;
export const TERRAIN_W = 1324;
export const TERRAIN_H = 721;

export const BENCH_M = 14; // cao một tầng (m)
export const BENCH_PX = 26; // bề rộng một tầng theo hướng vào tâm moong (px ảnh)
export const PIT_MAX_DEPTH_M = 126; // sâu tối đa so với mép (9 tầng); tới đây là đáy moong (hồ nước)
const RIM_BLEND_PX = 14; // đoạn chuyển mượt từ địa hình tự nhiên vào sườn moong
const DUMP_RISE_M = 22; // bãi thải cao hơn nền quanh nó
const DUMP_R_PX = 130;
const ROAD_CORE_PX = 6; // nửa bề rộng mặt đường phẳng (px ảnh, ≈ 12 m mỗi bên)
const ROAD_BLEND_PX = 15; // tới đây (tính từ tim đường) địa hình trở lại nguyên trạng — phần giữa là mái ta-luy
const ROAD_MAX_GRADE = 0.14; // dốc dọc tối đa của đường (14 %)

const smooth = (t: number) => {
    const c = Math.min(1, Math.max(0, t));
    return c * c * (3 - 2 * c);
};

/** Lưới độ cao SRTM (m) giải mã từ twinDemData. */
let demCache: Float32Array | null = null;
function dem(): Float32Array {
    if (demCache) return demCache;
    const bin = typeof atob === 'function' ? atob(DEM_B64) : Buffer.from(DEM_B64, 'base64').toString('binary');
    const n = DEM_NX * DEM_NY;
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        const lo = bin.charCodeAt(i * 2);
        const hi = bin.charCodeAt(i * 2 + 1);
        const v = lo | (hi << 8);
        out[i] = v > 32767 ? v - 65536 : v;
    }
    demCache = out;
    return out;
}

/** Nội suy song tuyến trên lưới (nx × ny) phủ toàn bản đồ. */
function sampleGrid(g: ArrayLike<number>, nx: number, ny: number, x: number, y: number): number {
    const fx = Math.min(nx - 1.0001, Math.max(0, (x / TERRAIN_W) * (nx - 1)));
    const fy = Math.min(ny - 1.0001, Math.max(0, (y / TERRAIN_H) * (ny - 1)));
    const i = Math.floor(fx);
    const j = Math.floor(fy);
    const tx = fx - i;
    const ty = fy - j;
    const a = g[j * nx + i] * (1 - tx) + g[j * nx + i + 1] * tx;
    const b = g[(j + 1) * nx + i] * (1 - tx) + g[(j + 1) * nx + i + 1] * tx;
    return a * (1 - ty) + b * ty;
}

/** Độ cao SRTM tại (x, y) (m). */
export const demAt = (x: number, y: number): number => sampleGrid(dem(), DEM_NX, DEM_NY, x, y);

/** Khoảng cách có dấu tới đa giác kín: dương = bên trong. */
function insideDist(poly: Pt[], x: number, y: number): number {
    let inside = false;
    let best = Infinity;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[j];
        const b = poly[i];
        if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const l2 = dx * dx + dy * dy || 1;
        const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / l2));
        best = Math.min(best, Math.hypot(x - (a.x + t * dx), y - (a.y + t * dy)));
    }
    return inside ? best : -best;
}

/** Độ sâu (m) của lòng moong ở chỗ cách mép `a` px vào trong: bậc thang — mặt tầng phẳng rồi sườn dốc, tối đa PIT_MAX_DEPTH_M. */
export function pitDepth(a: number): number {
    if (a <= 0) return 0;
    const s = a / BENCH_PX;
    const k = Math.floor(s);
    const f = s - k;
    return Math.min(PIT_MAX_DEPTH_M, BENCH_M * (k + smooth((f - 0.62) / 0.38)));
}

/**
 * NẮN địa hình theo mạng đường để xe chạy TRÊN mặt đường (không xuyên đất): độ cao tim đường lấy từ địa hình, làm trơn dọc đường và hạn chế dốc dọc
 * (hai đầu đường nối nhau dùng chung đỉnh nên cao độ liền mạch), rồi san phẳng một dải quanh tim đường, hai bên là mái dốc nối về địa hình cũ.
 */
function carveRoads(h: Float32Array, nx: number, ny: number): void {
    const N = NODES.length;
    const nb: number[][] = Array.from({ length: N }, () => []);
    ROAD_EDGES.forEach(([a, b]) => {
        nb[a].push(b);
        nb[b].push(a);
    });
    let hn = NODES.map((p) => sampleGrid(h, nx, ny, p.x, p.y));
    for (let it = 0; it < 70; it++) {
        hn = hn.map((v, i) => (nb[i].length ? 0.5 * v + (0.5 * nb[i].reduce((s, j) => s + hn[j], 0)) / nb[i].length : v));
    }
    for (let it = 0; it < 80; it++) {
        ROAD_EDGES.forEach(([a, b]) => {
            const lim = ROAD_MAX_GRADE * M_PER_PX * Math.hypot(NODES[a].x - NODES[b].x, NODES[a].y - NODES[b].y);
            const d = hn[b] - hn[a];
            if (Math.abs(d) > lim) {
                const ex = (Math.abs(d) - lim) / 2;
                hn[a] += Math.sign(d) * ex;
                hn[b] -= Math.sign(d) * ex;
            }
        });
    }
    const bestD = new Float32Array(nx * ny).fill(Infinity);
    const roadH = new Float32Array(nx * ny);
    const cw = TERRAIN_W / (nx - 1);
    const ch = TERRAIN_H / (ny - 1);
    ROAD_EDGES.forEach(([a, b]) => {
        const A = NODES[a];
        const B = NODES[b];
        const dx = B.x - A.x;
        const dy = B.y - A.y;
        const l2 = dx * dx + dy * dy || 1;
        const i0 = Math.max(0, Math.floor((Math.min(A.x, B.x) - ROAD_BLEND_PX) / cw));
        const i1 = Math.min(nx - 1, Math.ceil((Math.max(A.x, B.x) + ROAD_BLEND_PX) / cw));
        const j0 = Math.max(0, Math.floor((Math.min(A.y, B.y) - ROAD_BLEND_PX) / ch));
        const j1 = Math.min(ny - 1, Math.ceil((Math.max(A.y, B.y) + ROAD_BLEND_PX) / ch));
        for (let j = j0; j <= j1; j++) {
            for (let i = i0; i <= i1; i++) {
                const x = i * cw;
                const y = j * ch;
                const t = Math.min(1, Math.max(0, ((x - A.x) * dx + (y - A.y) * dy) / l2));
                const d = Math.hypot(x - (A.x + t * dx), y - (A.y + t * dy));
                const k = j * nx + i;
                if (d < bestD[k]) {
                    bestD[k] = d;
                    roadH[k] = hn[a] + (hn[b] - hn[a]) * t;
                }
            }
        }
    });
    for (let k = 0; k < nx * ny; k++) {
        const d = bestD[k];
        if (d >= ROAD_BLEND_PX) continue;
        const w = d <= ROAD_CORE_PX ? 1 : 1 - smooth((d - ROAD_CORE_PX) / (ROAD_BLEND_PX - ROAD_CORE_PX));
        h[k] += (roadH[k] - h[k]) * w;
    }
}

export interface TerrainGrid {
    nx: number;
    ny: number;
    /** độ cao (m), hàng từ bắc (y = 0) xuống nam */
    h: Float32Array;
    min: number;
    max: number;
}

/** Dựng lưới độ cao (nx × ny) phủ toàn bản đồ. Chạy một lần khi mở màn 3D (vài chục ms). */
export function buildTerrain(nx = 441, ny = 241): TerrainGrid {
    const rim = RINGS.O;
    // cao độ mép: SRTM tại các điểm vòng ngoài, làm mượt dọc vòng để mép không lởm chởm
    const raw = rim.map((p) => demAt(p.x, p.y));
    const N = rim.length;
    const rimH = raw.map((_, i) => {
        let s = 0;
        let w = 0;
        for (let d = -6; d <= 6; d++) {
            s += raw[(i + d + N) % N] * (7 - Math.abs(d));
            w += 7 - Math.abs(d);
        }
        return s / w;
    });
    const h = new Float32Array(nx * ny);
    let mn = Infinity;
    let mx = -Infinity;
    for (let j = 0; j < ny; j++) {
        const y = (j / (ny - 1)) * TERRAIN_H;
        for (let i = 0; i < nx; i++) {
            const x = (i / (nx - 1)) * TERRAIN_W;
            let v = demAt(x, y);
            const a = insideDist(rim, x, y);
            if (a > 0) {
                // cao độ mép tại điểm này: trung bình có trọng số nghịch đảo khoảng cách² tới các điểm mép
                let sw = 0;
                let sh = 0;
                for (let r = 0; r < N; r += 2) {
                    const d2 = (rim[r].x - x) ** 2 + (rim[r].y - y) ** 2 + 400;
                    const w = 1 / (d2 * d2);
                    sw += w;
                    sh += w * rimH[r];
                }
                const pit = sh / sw - pitDepth(a);
                v += (pit - v) * smooth(a / RIM_BLEND_PX);
            }
            const dd = Math.hypot(x - DUMP_POS.x, y - DUMP_POS.y);
            if (dd < DUMP_R_PX) v += DUMP_RISE_M * smooth(1 - dd / DUMP_R_PX);
            h[j * nx + i] = v;
            if (v < mn) mn = v;
            if (v > mx) mx = v;
        }
    }
    carveRoads(h, nx, ny);
    mn = Infinity;
    mx = -Infinity;
    for (let k = 0; k < h.length; k++) {
        if (h[k] < mn) mn = h[k];
        if (h[k] > mx) mx = h[k];
    }
    return { nx, ny, h, min: mn, max: mx };
}

/** Độ cao (m) tại (x, y) trên lưới đã dựng. */
export const heightAt = (g: TerrainGrid, x: number, y: number): number => sampleGrid(g.h, g.nx, g.ny, x, y);
