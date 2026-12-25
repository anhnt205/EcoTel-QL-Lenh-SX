// Xếp chỗ + kiểu hiển thị cho từng thiết bị trên bản đồ Digital Twin (tượng trưng, chưa có GPS):
//  - idle   : không hoạt động → hình xe ở bãi đỗ cạnh xưởng;
//  - run    : xe tải hoạt động, lệnh chưa gán máy xúc đang hoạt động → chạy liên tục quanh moong;
//  - shuttle: xe tải hoạt động được gán cho một máy xúc đang hoạt động → chu kỳ: đứng cạnh máy xúc (đang được xúc) rồi chạy một vòng quanh moong và quay lại;
//             các xe của cùng một máy xúc lệch pha đều nhau nên luôn có xe đứng cạnh máy xúc, xe khác đang chạy;
//  - work   : máy xúc / khoan / gạt đang hoạt động → đứng ở khu làm việc và làm động tác (cần máy xúc lên xuống, cần khoan thụt…).
import { StatusDeviceEnum } from '../../../enums';
import { hash01, loadingSlot, nearestRouteIndex, placeDevice, Pt, shuttlePath } from './twinLayout';
import type { TwinDevice } from './twinTypes';

export type TwinKind = 'idle' | 'run' | 'shuttle' | 'work';
export interface TwinItem {
    d: TwinDevice;
    kind: TwinKind;
    /** Vị trí đứng (idle/work/shuttle: chỗ đứng cạnh máy xúc; run: vị trí khởi đầu trên đường) */
    at: Pt;
    /** run: pha khởi đầu trên đường vận chuyển, 0..1; shuttle: pha trong chu kỳ, 0..1 */
    t: number;
    /** shuttle: path SVG của một chu kỳ */
    path?: string;
}

/** Số chỗ đứng cạnh một máy xúc (xe thứ i dùng chỗ i mod SLOTS). */
export const SLOTS = 3;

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
    const cycles = new Map<string, { at: Pt; t: number; path: string }>();
    queues.forEach((trucks, exId) => {
        const exPos = excavatorAt(exId) as Pt;
        const near = nearestRouteIndex(exPos);
        trucks
            .sort((a, b) => hash01(a.id, 7) - hash01(b.id, 7) || a.id.localeCompare(b.id))
            .forEach((t, i) => {
                const at = loadingSlot(exPos, i % SLOTS);
                cycles.set(t.id, { at, t: i / trucks.length, path: shuttlePath(at, near) });
            });
    });

    return onMap.map((d): TwinItem => {
        if (!isActive(d)) return { d, kind: 'idle', at: placeDevice(d.id, d.group, false), t: 0 };
        if (d.group === 'truck') {
            const c = cycles.get(d.id);
            if (c) return { d, kind: 'shuttle', at: c.at, t: c.t, path: c.path };
            return { d, kind: 'run', at: placeDevice(d.id, 'truck', true), t: hash01(d.id, 2) };
        }
        return { d, kind: 'work', at: placeDevice(d.id, d.group, true), t: 0 };
    });
}
