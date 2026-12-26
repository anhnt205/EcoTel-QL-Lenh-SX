// BẢN ĐỒ NHIỆT nền Digital Twin (thay các ô nét đứt quanh máy xúc / khoan): mật độ máy và xe trên mặt mỏ, tô màu như trang phân bố thiết bị
// (xanh lam = thưa → vàng → đỏ = dày). Thuần hàm để kiểm thử; TwinMap chỉ lấy điểm hiện tại, gọi các hàm này rồi vẽ ảnh lên nền.
import { TWIN_H, TWIN_W } from './twinLayout';

/** Thang màu nhiệt giống màn phân bố thiết bị (distribution/heat.ts). */
export const HEAT_SCALE: number[][] = [
    [24, 176, 240],
    [50, 206, 214],
    [190, 226, 70],
    [255, 226, 20],
    [255, 150, 20],
    [245, 60, 20],
    [214, 22, 22],
];

export const HEAT_STEP = 4; // 1 ô lưới = 4 px ảnh
export const HEAT_GW = Math.ceil(TWIN_W / HEAT_STEP);
export const HEAT_GH = Math.ceil(TWIN_H / HEAT_STEP);
/** Bán kính ảnh hưởng của một thiết bị (px ảnh); mặt đất nhìn chéo nên vòng nhiệt dẹt theo chiều dọc. */
export const HEAT_RADIUS = 34;
const SQUASH = 0.62;
/** Mật độ ứng với màu đỏ đậm: vài máy + nhiều xe dồn một chỗ. */
export const HEAT_FULL = 5;

export interface HeatPoint {
    x: number;
    y: number;
    w: number; // trọng số: máy xúc 3, khoan 2, gạt 1.5, xe tải 1
}

/** Cộng nhân Gauss của từng điểm vào lưới mật độ. */
export function buildHeat(points: HeatPoint[], gw = HEAT_GW, gh = HEAT_GH): Float32Array {
    const grid = new Float32Array(gw * gh);
    const rx = HEAT_RADIUS / HEAT_STEP;
    const ry = rx * SQUASH;
    const sx = rx / 1.6;
    const sy = ry / 1.6;
    for (const p of points) {
        const cx = p.x / HEAT_STEP;
        const cy = p.y / HEAT_STEP;
        const x0 = Math.max(0, Math.floor(cx - rx));
        const x1 = Math.min(gw - 1, Math.ceil(cx + rx));
        const y0 = Math.max(0, Math.floor(cy - ry));
        const y1 = Math.min(gh - 1, Math.ceil(cy + ry));
        for (let y = y0; y <= y1; y++) {
            const dy = (y - cy) / sy;
            for (let x = x0; x <= x1; x++) {
                const dx = (x - cx) / sx;
                grid[y * gw + x] += p.w * Math.exp(-(dx * dx + dy * dy) / 2);
            }
        }
    }
    return grid;
}

/** Mật độ → màu RGBA: chỗ thưa trong suốt (thấy nguyên ảnh), chỗ dày đậm dần. */
export function heatPixels(grid: Float32Array, gw = HEAT_GW, gh = HEAT_GH): Uint8ClampedArray {
    const out = new Uint8ClampedArray(gw * gh * 4);
    for (let i = 0; i < grid.length; i++) {
        const t = Math.min(1, grid[i] / HEAT_FULL);
        if (t < 0.02) continue;
        const v = t * (HEAT_SCALE.length - 1);
        const j = Math.min(HEAT_SCALE.length - 2, Math.floor(v));
        const f = v - j;
        for (let c = 0; c < 3; c++) out[i * 4 + c] = HEAT_SCALE[j][c] + (HEAT_SCALE[j + 1][c] - HEAT_SCALE[j][c]) * f;
        out[i * 4 + 3] = Math.round(255 * Math.min(0.78, 0.18 + 0.7 * t));
    }
    return out;
}

/** Vẽ lưới nhiệt ra ảnh PNG (data URL); null khi chạy ngoài trình duyệt. */
export function heatToUrl(points: HeatPoint[]): string | null {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = HEAT_GW;
    c.height = HEAT_GH;
    const g = c.getContext('2d');
    if (!g) return null;
    const img = g.createImageData(HEAT_GW, HEAT_GH);
    img.data.set(heatPixels(buildHeat(points)));
    g.putImageData(img, 0, 0);
    return c.toDataURL('image/png');
}
