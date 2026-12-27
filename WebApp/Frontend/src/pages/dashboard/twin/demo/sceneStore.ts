// Cảnh đang xem của màn Digital Twin: 'demo' = Cao Sơn Digital Twin v2 (dữ liệu mô phỏng của gói demo), 'live' = cảnh thiết bị thật theo lệnh/vị trí đang mô phỏng (cảnh cũ, giữ nguyên).
// Lưu theo máy người dùng (localStorage); OverviewMap (thanh thiết bị bên phải) và TwinMap (khung bản đồ) dùng chung.
import { useSyncExternalStore } from 'react';

export type TwinScene = 'live' | 'demo';
const KEY = 'twin.scene';
const hasWebGL = (): boolean => {
    try {
        const c = document.createElement('canvas');
        return !!(c.getContext('webgl2') || c.getContext('webgl'));
    } catch {
        return false;
    }
};
const read = (): TwinScene => {
    try {
        if (typeof document !== 'undefined' && !hasWebGL()) return 'live'; // không có WebGL: chỉ còn cảnh 2D cũ
        return localStorage.getItem(KEY) === 'live' ? 'live' : 'demo';
    } catch {
        return 'demo';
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
