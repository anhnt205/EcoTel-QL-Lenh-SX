import { StatusDeviceEnum } from '../../../enums';
import { planTwin, SLOTS } from './twinPlan';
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
    it('thiết bị không hoạt động → idle (bãi đỗ); xe tải hoạt động không máy xúc → run; khoan/xúc/gạt hoạt động → work', () => {
        const all = [
            dev('t1', 'truck', { deviceStatus: StatusDeviceEnum.AVAILABLE }),
            dev('t2', 'truck'),
            dev('e1', 'excavator'),
            dev('d1', 'drill'),
            dev('z1', 'dozer', { deviceStatus: StatusDeviceEnum.MAINTENANCE }),
        ];
        const kinds = Object.fromEntries(planTwin(all, all).map((i) => [i.d.id, i.kind]));
        expect(kinds).toEqual({ t1: 'idle', t2: 'run', e1: 'work', d1: 'work', z1: 'idle' });
    });

    it('xe được máy xúc đang hoạt động phục vụ → shuttle: lệch pha đều, chỗ đứng quanh máy xúc, đường đi khép kín', () => {
        const trucks = Array.from({ length: 6 }, (_, i) => dev(`t${i}`, 'truck', { excavatorId: 'e1' }));
        const all = [dev('e1', 'excavator'), ...trucks];
        const plan = planTwin(all, all);
        const ex = plan.find((i) => i.d.id === 'e1')!;
        const sh = plan.filter((i) => i.kind === 'shuttle');
        expect(sh).toHaveLength(6);
        expect(sh.map((s) => s.t).sort()).toEqual([0, 1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6]);
        sh.forEach((s) => {
            expect(Math.hypot(s.at.x - ex.at.x, s.at.y - ex.at.y)).toBeLessThan(35);
            expect(s.path!.startsWith(`M ${s.at.x.toFixed(1)} ${s.at.y.toFixed(1)} L `)).toBe(true);
            expect(s.path!.endsWith(` L ${s.at.x.toFixed(1)} ${s.at.y.toFixed(1)}`)).toBe(true);
        });
        expect(new Set(sh.map((s) => `${s.at.x.toFixed(1)},${s.at.y.toFixed(1)}`)).size).toBe(SLOTS); // 3 chỗ đứng dùng chung
        // ổn định: chạy lại cho cùng kết quả
        expect(planTwin(all, all).map((i) => `${i.kind}${i.t}`)).toEqual(plan.map((i) => `${i.kind}${i.t}`));
    });

    it('máy xúc không hoạt động hoặc không có trong dữ liệu → xe vẫn chạy, không đứng cạnh', () => {
        const stopped = [dev('e1', 'excavator', { deviceStatus: StatusDeviceEnum.MAINTENANCE }), dev('t1', 'truck', { excavatorId: 'e1' }), dev('t2', 'truck', { excavatorId: 'zzz' })];
        const kinds = planTwin(stopped, stopped).map((i) => i.kind);
        expect(kinds).toEqual(['idle', 'run', 'run']);
    });

    it('chỉ trả những thiết bị đang hiện (onMap) nhưng vẫn tra máy xúc trong all', () => {
        const all = [dev('e1', 'excavator'), dev('t1', 'truck', { excavatorId: 'e1' })];
        const plan = planTwin(all, [all[1]]);
        expect(plan).toHaveLength(1);
        expect(plan[0].kind).toBe('shuttle');
    });
});
