import { StatusDeviceEnum } from '../../../enums';
import { planTwin, snapshotAt, snapshotSig } from './twinPlan';
import { TwinGroup } from './twinLayout';
import type { TwinDevice } from './twinTypes';

const dev = (id: string, group: TwinGroup, over: Partial<TwinDevice> = {}): TwinDevice => ({
    id,
    code: id,
    vehicleNumber: null,
    model: null,
    group,
    department: null,
    deviceStatus: StatusDeviceEnum.IN_USE,
    orderStatus: null,
    trips: 0,
    cubicMeter: 0,
    ton: 0,
    fuelUsed: null,
    excavatorId: null,
    ...over,
} as TwinDevice);

describe('planTwin', () => {
    it('thiết bị không hoạt động → idle (kho); xe tải hoạt động không máy xúc → run; khoan/xúc/gạt hoạt động → work', () => {
        const all = [
            dev('t1', 'truck', { deviceStatus: StatusDeviceEnum.AVAILABLE }),
            dev('t2', 'truck'),
            dev('e1', 'excavator'),
            dev('d1', 'drill'),
            dev('z1', 'dozer', { deviceStatus: StatusDeviceEnum.MAINTENANCE }),
        ];
        const kinds = Object.fromEntries(planTwin(all, all).items.map((i) => [i.d.id, i.kind]));
        expect(kinds).toEqual({ t1: 'idle', t2: 'run', e1: 'work', d1: 'work', z1: 'idle' });
    });

    it('xe được máy xúc đang hoạt động phục vụ → cùng một chu kỳ của máy xúc đó, mỗi xe một thứ tự', () => {
        const trucks = Array.from({ length: 6 }, (_, i) => dev(`t${i}`, 'truck', { excavatorId: 'e1' }));
        const all = [dev('e1', 'excavator'), ...trucks];
        const plan = planTwin(all, all);
        const cy = plan.items.filter((i) => i.kind === 'cycle');
        expect(cy).toHaveLength(6);
        expect(plan.cycles).toHaveLength(1);
        expect(plan.cycles[0].exId).toBe('e1');
        expect(plan.cycles[0].truckIds).toHaveLength(6);
        expect(cy.map((i) => i.cycle!.i).sort()).toEqual([0, 1, 2, 3, 4, 5]);
        cy.forEach((i) => expect(i.cycle!.c).toBe(plan.cycles[0]));
        // ổn định: chạy lại cho cùng thứ tự
        expect(planTwin(all, all).cycles[0].truckIds).toEqual(plan.cycles[0].truckIds);
    });

    it('máy xúc không hoạt động hoặc không có trong dữ liệu → xe vẫn chạy, không có chu kỳ', () => {
        const stopped = [dev('e1', 'excavator', { deviceStatus: StatusDeviceEnum.MAINTENANCE }), dev('t1', 'truck', { excavatorId: 'e1' }), dev('t2', 'truck', { excavatorId: 'zzz' })];
        const plan = planTwin(stopped, stopped);
        expect(plan.items.map((i) => i.kind)).toEqual(['idle', 'run', 'run']);
        expect(plan.cycles).toHaveLength(0);
    });

    it('chỉ trả những thiết bị đang hiện (onMap) nhưng vẫn tra máy xúc trong all', () => {
        const all = [dev('e1', 'excavator'), dev('t1', 'truck', { excavatorId: 'e1' })];
        const plan = planTwin(all, [all[1]]);
        expect(plan.items).toHaveLength(1);
        expect(plan.items[0].kind).toBe('cycle');
    });
});

describe('snapshotAt', () => {
    const trucks = Array.from({ length: 8 }, (_, i) => dev(`t${i}`, 'truck', { excavatorId: 'e1' }));
    const all = [dev('e1', 'excavator'), dev('e2', 'excavator'), dev('t99', 'truck', { excavatorId: 'e2' }), ...trucks];
    const plan = planTwin(all, all);

    it('mỗi xe thuộc chu kỳ có đúng một giai đoạn, khớp với hàng của máy xúc', () => {
        for (let T = 0; T < 200; T += 3) {
            const s = snapshotAt(plan, T);
            ['e1', 'e2'].forEach((e) => {
                const q = s.byExcavator[e];
                if (q.loading) expect(s.phase[q.loading]).toBe('loading');
                q.waiting.forEach((id) => expect(s.phase[id]).toBe('waiting'));
                q.left.forEach((id) => expect(s.phase[id]).toBe('hauling'));
            });
            expect(Object.keys(s.phase)).toHaveLength(9);
        }
    });

    it('chữ ký đổi khi có xe đổi giai đoạn, giữ nguyên khi không đổi', () => {
        const a = snapshotSig(snapshotAt(plan, 100));
        expect(snapshotSig(snapshotAt(plan, 100))).toBe(a);
        const sigs = new Set<string>();
        for (let T = 0; T < 300; T += 1) sigs.add(snapshotSig(snapshotAt(plan, T)));
        expect(sigs.size).toBeGreaterThan(5);
    });
});
