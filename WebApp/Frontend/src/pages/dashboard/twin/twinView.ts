// Phóng to / thu nhỏ bản đồ Digital Twin: khung nhìn (viewBox) là hình chữ nhật cùng tỉ lệ với ảnh, toạ độ theo px ảnh.
// Thuần hàm để kiểm thử; TwinMap chỉ gọi.
import { TWIN_H, TWIN_W } from './twinLayout';

export type View = { x: number; y: number; w: number };
export const MAX_ZOOM = 8;
export const FULL: View = { x: 0, y: 0, w: TWIN_W };
export const viewH = (v: View) => (v.w * TWIN_H) / TWIN_W;
export const zoomOf = (v: View) => TWIN_W / v.w;

/** Giữ khung nhìn trong ảnh và trong giới hạn phóng (1× … MAX_ZOOM×). */
export function clampView(v: View): View {
    const w = Math.min(TWIN_W, Math.max(TWIN_W / MAX_ZOOM, v.w));
    const h = (w * TWIN_H) / TWIN_W;
    return { w, x: Math.min(TWIN_W - w, Math.max(0, v.x)), y: Math.min(TWIN_H - h, Math.max(0, v.y)) };
}

/** Phóng (factor > 1) hoặc thu (< 1) quanh điểm ảnh (px, py): điểm đó đứng yên trên màn hình. */
export function zoomAt(v: View, px: number, py: number, factor: number): View {
    const w = Math.min(TWIN_W, Math.max(TWIN_W / MAX_ZOOM, v.w / factor));
    const r = w / v.w;
    return clampView({ w, x: px - (px - v.x) * r, y: py - (py - v.y) * r });
}

/** Khung nhìn vừa ô chữ nhật (toạ độ ảnh) người dùng vẽ: lấy tâm ô, cỡ đủ chứa cả hai chiều. */
export function viewForBox(x0: number, y0: number, x1: number, y1: number): View {
    const bw = Math.abs(x1 - x0);
    const bh = Math.abs(y1 - y0);
    const w = Math.max(bw, (bh * TWIN_W) / TWIN_H);
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const cw = Math.min(TWIN_W, Math.max(TWIN_W / MAX_ZOOM, w));
    return clampView({ w: cw, x: cx - cw / 2, y: cy - ((cw * TWIN_H) / TWIN_W) / 2 });
}

/** Toạ độ con trỏ (so với góc trái trên của svg, px màn hình) → toạ độ ảnh, tính cả lề do `preserveAspectRatio="meet"`. */
export function clientToImage(v: View, rectW: number, rectH: number, cx: number, cy: number) {
    const h = viewH(v);
    const s = Math.min(rectW / v.w, rectH / h);
    const ox = (rectW - v.w * s) / 2;
    const oy = (rectH - h * s) / 2;
    return { x: v.x + (cx - ox) / s, y: v.y + (cy - oy) / s, s };
}

/** Hệ số nhân kích thước hình xe/máy khi phóng to (tăng chậm hơn mức phóng của ảnh nên xe vẫn tách ra khi phóng). */
export const spriteBoost = (zoom: number) => Math.min(zoom, 2) ** 0.6;
