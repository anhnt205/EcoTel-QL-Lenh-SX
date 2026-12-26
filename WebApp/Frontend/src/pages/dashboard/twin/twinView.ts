// Phóng to / thu nhỏ bản đồ Digital Twin: khung nhìn (viewBox) có cùng tỉ lệ với KHUNG màn hình (fa = rộng/cao), toạ độ theo px ảnh.
// Bản đồ luôn TRÀN khung như mô hình 3D (không có lề hai bên): ảnh rộng/cao hơn khung thì phần thừa nằm ngoài, kéo (Shift + kéo) để xem.
// Thuần hàm để kiểm thử; TwinMap chỉ gọi. fa mặc định = tỉ lệ của chính ảnh (khung vừa khít ảnh) nên hành vi cũ giữ nguyên.
import { TWIN_H, TWIN_W } from './twinLayout';

export type View = { x: number; y: number; w: number };
export const MAX_ZOOM = 8;
export const IMG_ASPECT = TWIN_W / TWIN_H;
/** Dòng ảnh (px) đặt giữa khung khi mở toàn cảnh: lòng moong + các tầng, bỏ bớt núi phía trên. */
const FOCUS_Y = 375;

/** Bề rộng khung nhìn tối đa (px ảnh) mà vẫn phủ kín khung: khung rộng hơn ảnh → cả bề ngang ảnh; khung hẹp hơn → cả bề cao ảnh. */
export const maxW = (fa: number = IMG_ASPECT) => (fa >= IMG_ASPECT ? TWIN_W : TWIN_H * fa);
export const viewH = (v: View, fa: number = IMG_ASPECT) => v.w / fa;
export const zoomOf = (v: View, fa: number = IMG_ASPECT) => maxW(fa) / v.w;

/** Giữ khung nhìn trong ảnh (luôn phủ kín khung) và trong giới hạn phóng (1× … MAX_ZOOM×). */
export function clampView(v: View, fa: number = IMG_ASPECT): View {
    const m = maxW(fa);
    const w = Math.min(m, Math.max(m / MAX_ZOOM, v.w));
    const h = w / fa;
    return { w, x: Math.min(TWIN_W - w, Math.max(0, v.x)), y: Math.min(TWIN_H - h, Math.max(0, v.y)) };
}

/** Toàn cảnh: phủ kín khung, giữa theo chiều ngang, tâm theo chiều dọc ở lòng moong. */
export function fullView(fa: number = IMG_ASPECT): View {
    const w = maxW(fa);
    return clampView({ w, x: (TWIN_W - w) / 2, y: FOCUS_Y - w / fa / 2 }, fa);
}
export const FULL: View = fullView();

/** Phóng (factor > 1) hoặc thu (< 1) quanh điểm ảnh (px, py): điểm đó đứng yên trên màn hình. */
export function zoomAt(v: View, px: number, py: number, factor: number, fa: number = IMG_ASPECT): View {
    const m = maxW(fa);
    const w = Math.min(m, Math.max(m / MAX_ZOOM, v.w / factor));
    const r = w / v.w;
    return clampView({ w, x: px - (px - v.x) * r, y: py - (py - v.y) * r }, fa);
}

/** Khung nhìn vừa ô chữ nhật (toạ độ ảnh) người dùng vẽ: lấy tâm ô, cỡ đủ chứa cả hai chiều. */
export function viewForBox(x0: number, y0: number, x1: number, y1: number, fa: number = IMG_ASPECT): View {
    const bw = Math.abs(x1 - x0);
    const bh = Math.abs(y1 - y0);
    const w = Math.max(bw, bh * fa);
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const m = maxW(fa);
    const cw = Math.min(m, Math.max(m / MAX_ZOOM, w));
    return clampView({ w: cw, x: cx - cw / 2, y: cy - cw / fa / 2 }, fa);
}

/** Toạ độ con trỏ (so với góc trái trên của svg, px màn hình) → toạ độ ảnh. Khung nhìn cùng tỉ lệ khung nên không có lề: s = rectW / bề rộng khung nhìn. */
export function clientToImage(v: View, rectW: number, rectH: number, cx: number, cy: number) {
    const s = rectW / v.w;
    void rectH;
    return { x: v.x + cx / s, y: v.y + cy / s, s };
}

/** Hệ số nhân kích thước hình xe/máy khi phóng to (tăng chậm hơn mức phóng của ảnh nên xe vẫn tách ra khi phóng). */
export const spriteBoost = (zoom: number) => Math.min(zoom, 2) ** 0.6;
