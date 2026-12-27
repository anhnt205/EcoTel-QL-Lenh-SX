// Cảnh đang xem của màn Digital Twin: 'persp' = Cao Sơn Digital Twin v3 (ảnh nền phối cảnh + sprite, mô phỏng; mặc định), 'demo' = Cao Sơn Digital Twin v2 (địa hình 3D dựng từ Sentinel-2, mô phỏng),
// 'live' = cảnh thiết bị thật theo lệnh/vị trí đang mô phỏng (cảnh cũ, giữ nguyên).
// Lưu theo máy người dùng (localStorage); OverviewMap (thanh thiết bị bên phải) và TwinMap (khung bản đồ) dùng chung.
import { useSyncExternalStore } from 'react';

export type TwinScene = 'live' | 'demo' | 'persp';
const KEY = 'twin.scene.v3'; // khoá mới: mọi máy vào cảnh phối cảnh lần đầu, sau đó nhớ lựa chọn
const hasWebGL = (): boolean => {
    try {
        const c = document.createElement('canvas');
        return !!(c.getContext('webgl2') || c.getContext('webgl'));
    } catch {
        return false;
    }
};
// Nút "Thiết bị thật" đã bỏ (chủ dự án 2026-12-27): giá trị 'live' đã lưu ở máy cũ được coi như cảnh phối cảnh.
const read = (): TwinScene => {
    try {
        const v = localStorage.getItem(KEY);
        if (v === 'demo' && typeof document !== 'undefined' && hasWebGL()) return 'demo'; // cảnh 3D cần WebGL; cảnh phối cảnh (Canvas 2D) thì không
        return 'persp';
    } catch {
        return 'persp';
    }
};
let cur: TwinScene = read();
const subs = new Set<() => void>();
export const getScene = () => cur;
export function setScene(s: TwinScene) {
    cur = s;
    try {
        localStorage.setItem(KEY, s);
    } catch {
        /* không ghi được: bỏ qua */
    }
    subs.forEach((f) => f());
}
const subscribe = (f: () => void) => {
    subs.add(f);
    return () => {
        subs.delete(f);
    };
};
export const useScene = (): TwinScene => useSyncExternalStore(subscribe, getScene, getScene);
