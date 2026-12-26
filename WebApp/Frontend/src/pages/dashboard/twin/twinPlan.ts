// Xếp chỗ + kiểu hiển thị cho từng thiết bị trên bản đồ Digital Twin (tượng trưng, chưa có GPS):
//  - idle : không hoạt động (chờ điều động, SC;BD, niêm cất) → hình xe ở bãi tập kết / kho thiết bị;
//  - run  : xe tải hoạt động, lệnh chưa gán máy xúc đang hoạt động → chạy liên tục quanh moong;
//  - cycle: xe tải hoạt động được gán cho một máy xúc đang hoạt động → chu kỳ của máy xúc đó (twinSim): vào xúc → chạy đi, quay về → chờ → vào xúc;
//  - work : máy xúc / khoan / gạt đang hoạt động → đứng ở khu làm việc và làm động tác (cần xúc lên xuống khi đang xúc xe, cần khoan thụt…).
import { StatusDeviceEnum } from '../../../enums';
import { assignStations, assignWorkSpots, hash01, placeDevice, Pt, Station } from './twinLayout';
import { buildCycle, cycleQueueAt, ExcavatorCycle, ExcavatorQueue, Phase } from './twinSim';
import type { TwinDevice } from './twinTypes';

export type TwinKind = 'idle' | 'run' | 'cycle' | 'work';
export interface TwinItem {
    d: TwinDevice;
    kind: TwinKind;
    /** work: chỗ đứng trên ảnh (idle / run / cycle: vị trí do bãi tập kết hoặc mô phỏng quyết định) */
    at: Pt;
    /** cycle: chu kỳ của máy xúc + thứ tự xe trong chu kỳ */
    cycle?: { c: ExcavatorCycle; i: number };
}

export interface TwinPlan {
    items: TwinItem[];
    cycles: ExcavatorCycle[];
}

export const isActive = (d: TwinDevice) => d.deviceStatus === StatusDeviceEnum.IN_USE;

/** `all`: mọi thiết bị của ngày (để tra máy xúc); `onMap`: các thiết bị đang hiện (sau lọc trạng thái). */
export function planTwin(all: TwinDevice[], onMap: TwinDevice[]): TwinPlan {
    const byId = new Map(all.map((d) => [d.id, d]));
    // Mỗi máy xúc đang hoạt động một điểm xúc riêng trên đường moong
    const stations = assignStations(all.filter((d) => d.group === 'excavator' && isActive(d)).map((d) => d.id));
    // Máy khoan / máy gạt đang hoạt động: mỗi máy một chỗ riêng, rải đều (tính trên MỌI thiết bị của ngày để vị trí không đổi khi lọc trạng thái)
    const spotsOf = (group: 'drill' | 'dozer') => assignWorkSpots(all.filter((d) => d.group === group && isActive(d)).map((d) => d.id), group);
    const drillSpots = spotsOf('drill');
    const dozerSpots = spotsOf('dozer');
    const stationOf = (id: string): Station | null => (byId.get(id)?.group === 'excavator' ? stations.get(id) ?? null : null);

    // Xe tải hoạt động theo từng máy xúc đang hoạt động
    const queues = new Map<string, TwinDevice[]>();
    onMap.forEach((d) => {
        if (d.group === 'truck' && isActive(d) && d.excavatorId && stationOf(d.excavatorId)) {
            const q = queues.get(d.excavatorId);
            if (q) q.push(d);
            else queues.set(d.excavatorId, [d]);
        }
    });
    const cycles: ExcavatorCycle[] = [];
    const cycleOf = new Map<string, { c: ExcavatorCycle; i: number }>();
    queues.forEach((trucks, exId) => {
        trucks.sort((a, b) => hash01(a.id, 7) - hash01(b.id, 7) || a.id.localeCompare(b.id));
        const c = buildCycle(exId, stationOf(exId) as Station, trucks.map((t) => t.id));
        cycles.push(c);
        trucks.forEach((t, i) => cycleOf.set(t.id, { c, i }));
    });

    const items = onMap.map((d): TwinItem => {
        if (!isActive(d)) return { d, kind: 'idle', at: { x: 0, y: 0 } };
        if (d.group === 'truck') {
            const cy = cycleOf.get(d.id);
            if (cy) return { d, kind: 'cycle', at: cy.c.at, cycle: cy };
            return { d, kind: 'run', at: placeDevice(d.id, 'truck') };
        }
        if (d.group === 'excavator') return { d, kind: 'work', at: stations.get(d.id)?.ex ?? { x: 0, y: 0 } };
        const at = (d.group === 'drill' ? drillSpots : dozerSpots).get(d.id) ?? { x: 0, y: 0 };
        return { d, kind: 'work', at };
    });
    return { items, cycles };
}

/** Trạng thái mô phỏng tại thời điểm T: hàng xe của từng máy xúc + giai đoạn của từng xe thuộc chu kỳ (xe chạy liên tục luôn là 'running'). */
export interface SimSnapshot {
    byExcavator: Record<string, ExcavatorQueue>;
    phase: Record<string, Phase>;
}

export function snapshotAt(plan: TwinPlan, T: number): SimSnapshot {
    const byExcavator: Record<string, ExcavatorQueue> = {};
    const phase: Record<string, Phase> = {};
    plan.cycles.forEach((c) => {
        const q = cycleQueueAt(c, T);
        byExcavator[c.exId] = q;
        if (q.loading) phase[q.loading] = 'loading';
        q.waiting.forEach((id) => (phase[id] = 'waiting'));
        q.left.forEach((id) => (phase[id] = 'hauling'));
    });
    return { byExcavator, phase };
}

/** Chuỗi so sánh: chỉ đổi khi ai đó đổi giai đoạn (để giao diện không vẽ lại vô ích). */
export function snapshotSig(s: SimSnapshot): string {
    return Object.keys(s.byExcavator)
        .sort()
        .map((id) => {
            const q = s.byExcavator[id];
            return `${id}:${q.loading ?? ''}|${q.waiting.join(',')}|${q.left.join(',')}`;
        })
        .join(';');
}
