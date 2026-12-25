// Xếp chỗ + kiểu hiển thị cho từng thiết bị trên bản đồ Digital Twin (tượng trưng, chưa có GPS):
//  - idle  : không hoạt động → chấm ở bãi đỗ cạnh xưởng;
//  - run   : xe tải đang hoạt động → chạy quanh moong trên đường vận chuyển;
//  - beside: xe tải đang hoạt động mà lệnh gán cho một máy xúc đang hoạt động → đứng cạnh máy xúc đó (tối đa MAX_BESIDE xe mỗi máy, xe còn lại chạy);
//  - work  : máy xúc / khoan / gạt đang hoạt động → đứng ở khu làm việc và làm động tác (cần máy xúc lên xuống, cần khoan thụt…).
import { StatusDeviceEnum } from '../../../enums';
import { hash01, loadingSlot, placeDevice, Pt } from './twinLayout';
import type { TwinDevice } from './twinTypes';

export type TwinKind = 'idle' | 'run' | 'beside' | 'work';
export interface TwinItem {
    d: TwinDevice;
    kind: TwinKind;
    at: Pt;
    /** beside: vị trí máy xúc đang xúc cho xe này (vẽ đường nối) */
    link?: Pt;
    /** run: vị trí khởi đầu trên đường vận chuyển, 0..1 */
    t: number;
}

/** Số xe tối đa đứng cạnh một máy xúc (đang chờ/được xúc); xe còn lại của máy đó vẫn chạy quanh moong. */
export const MAX_BESIDE = 3;

export const isActive = (d: TwinDevice) => d.deviceStatus === StatusDeviceEnum.IN_USE;

/** `all`: mọi thiết bị của ngày (để tra máy xúc); `onMap`: các thiết bị đang hiện (sau lọc trạng thái). */
export function planTwin(all: TwinDevice[], onMap: TwinDevice[]): TwinItem[] {
    const byId = new Map(all.map((d) => [d.id, d]));
    const excavatorAt = (id: string): Pt | null => {
        const e = byId.get(id);
        return e && e.group === 'excavator' && isActive(e) ? placeDevice(e.id, 'excavator', true) : null;
    };

    // Xe tải hoạt động theo từng máy xúc đang hoạt động
    const queues = new Map<string, TwinDevice[]>();
    onMap.forEach((d) => {
        if (d.group === 'truck' && isActive(d) && d.excavatorId && excavatorAt(d.excavatorId)) {
            const q = queues.get(d.excavatorId);
            if (q) q.push(d);
            else queues.set(d.excavatorId, [d]);
        }
    });
    const slots = new Map<string, { at: Pt; link: Pt }>();
    queues.forEach((trucks, exId) => {
        const exPos = excavatorAt(exId) as Pt;
        trucks
            .sort((a, b) => hash01(a.id, 7) - hash01(b.id, 7) || a.id.localeCompare(b.id))
            .slice(0, MAX_BESIDE)
            .forEach((t, i) => slots.set(t.id, { at: loadingSlot(exPos, i), link: exPos }));
    });

    return onMap.map((d): TwinItem => {
        if (!isActive(d)) return { d, kind: 'idle', at: placeDevice(d.id, d.group, false), t: 0 };
        if (d.group === 'truck') {
            const s = slots.get(d.id);
            if (s) return { d, kind: 'beside', at: s.at, link: s.link, t: 0 };
            return { d, kind: 'run', at: placeDevice(d.id, 'truck', true), t: hash01(d.id, 2) };
        }
        return { d, kind: 'work', at: placeDevice(d.id, d.group, true), t: 0 };
    });
}
