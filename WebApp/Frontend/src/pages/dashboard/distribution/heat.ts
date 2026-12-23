// MODULE 3/5 — BẢN ĐỒ NHIỆT: giải mã lớp dữ liệu của ảnh và tô màu theo mật độ thiết bị từng khu. Không phụ thuộc React.
import { ANH_LOP, IMG_H, IMG_W, MA_DUONG, ZONES } from './zones';

// Thang màu nhiệt: thấp (xanh lam) → trung bình (vàng) → cao (đỏ)
const THANG = [
    [24, 176, 240],
    [50, 206, 214],
    [190, 226, 70],
    [255, 226, 20],
    [255, 150, 20],
    [245, 60, 20],
    [214, 22, 22],
];
export const THANG_CSS = `linear-gradient(90deg,${THANG.map((c) => `rgb(${c.join(',')})`).join(',')})`;

const loadImage = (src: string) =>
    new Promise<HTMLImageElement>((ok, fail) => {
        const a = new Image();
        a.onload = () => ok(a);
        a.onerror = fail;
        a.src = src;
    });

/** Điểm ảnh của lớp dữ liệu — chỉ giải mã một lần cho cả phiên. */
let layerPromise: Promise<Uint8ClampedArray> | null = null;
const loadLayer = () => {
    layerPromise ??= loadImage(ANH_LOP).then((a) => {
        const c = document.createElement('canvas');
        c.width = IMG_W;
        c.height = IMG_H;
        const g = c.getContext('2d', { willReadFrequently: true })!;
        g.drawImage(a, 0, 0);
        return g.getImageData(0, 0, IMG_W, IMG_H).data;
    });
    layerPromise.catch(() => {
        layerPromise = null;
    });
    return layerPromise;
};

/** Mức nhiệt 0..1 từng khu theo thang log (khu hàng trăm thiết bị không làm khu vài chục chìm về "thấp"); đường nóng theo Vận tải. */
export function heatLevels(totalOf: (zoneId: string) => number): Map<number, number> {
    const big = Math.log1p(Math.max(1, ...ZONES.map((z) => totalOf(z.id))));
    const level = new Map<number, number>(ZONES.map((z) => [z.ma, Math.log1p(totalOf(z.id)) / big]));
    level.set(MA_DUONG, level.get(ZONES.find((z) => z.id === 'vantai')!.ma) ?? 0);
    return level;
}

/** Tô nhiệt lên mặt đất: màu theo mật độ, sáng tối theo vân đất đá của ảnh nên vẫn thấy rõ tầng, vỉa. */
function paint(layer: Uint8ClampedArray, level: Map<number, number>): ImageData {
    const out = new ImageData(IMG_W, IMG_H);
    const px = out.data;
    const hot = new Map(ZONES.map((z) => [z.ma, z.nong]));
    for (let y = 0, i = 0; y < IMG_H; y++) {
        for (let x = 0; x < IMG_W; x++, i += 4) {
            const cover = layer[i + 2];
            if (cover < 4) continue;
            const r = layer[i];
            const road = r >= 222;
            const ma = road ? MA_DUONG : Math.round(r / 28);
            const m = level.get(ma) ?? 0;
            let t: number;
            if (road) {
                t = m * (0.42 + 0.58 * ((r - 224) / 31));
            } else {
                let far = 1;
                for (const [hx, hy, hr] of hot.get(ma) ?? []) {
                    const dx = (x - hx) / hr;
                    const dy = (y - hy) / (hr * 0.42); // mặt đất nhìn chéo nên vòng nhiệt dẹt
                    far *= 1 - Math.exp(-(dx * dx + dy * dy));
                }
                t = m * (0.04 + 0.96 * (1 - far));
            }
            const v = Math.min(1, Math.max(0, t)) * (THANG.length - 1);
            const j = Math.min(THANG.length - 2, Math.floor(v));
            const f = v - j;
            const grain = layer[i + 1] / 127;
            const light = Math.min(1.5, 0.26 + 0.7 * grain) * (0.84 + 0.16 * Math.min(1, t * 2));
            for (let c = 0; c < 3; c++) px[i + c] = (THANG[j][c] + (THANG[j + 1][c] - THANG[j][c]) * f) * light;
            px[i + 3] = cover * 0.86;
        }
    }
    return out;
}

/** Ảnh nhiệt (data URL PNG) để nhúng vào SVG cùng toạ độ với ảnh nền. Lỗi tải lớp dữ liệu → reject (bản đồ vẫn còn ảnh nền + nhãn). */
export async function renderHeat(level: Map<number, number>): Promise<string> {
    const layer = await loadLayer();
    const c = document.createElement('canvas');
    c.width = IMG_W;
    c.height = IMG_H;
    c.getContext('2d')!.putImageData(paint(layer, level), 0, 0);
    return c.toDataURL('image/png');
}
