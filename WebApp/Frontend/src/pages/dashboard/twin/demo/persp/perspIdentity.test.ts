import type { TkVehicleData, TwinDevice } from '../../twinTypes';
import { bindIdentities, buildInfoRows, outputText, titleOf } from './perspIdentity';

const dev = (o: Partial<TwinDevice> & { id: string; group: TwinDevice['group'] }): TwinDevice => ({
    code: o.id, vehicleNumber: '', model: 'M', department: { code: 'PX1', name: 'Phân xưởng 1' }, deviceStatus: 'available', orderStatus: null,
    trips: 0, cubicMeter: 0, ton: 0, fuelUsed: null, excavatorId: null, ...o,
});

describe('gắn thiết bị mô phỏng với thiết bị thật', () => {
    const real = [
        dev({ id: 'a', group: 'truck', code: '3002', vehicleNumber: '14C-002', deviceStatus: 'available' }),
        dev({ id: 'b', group: 'truck', code: '3001', vehicleNumber: '14C-001', deviceStatus: 'in_use' }),
        dev({ id: 'c', group: 'truck', code: '3003', vehicleNumber: '14C-003', deviceStatus: 'retired' }),
        dev({ id: 'x', group: 'excavator', code: 'MX01', deviceStatus: 'in_use' }),
    ];
    const map = bindIdentities({ truck: ['TRK-002', 'TRK-001', 'TRK-003'], excavator: ['EX-01', 'EX-02'], drill: ['DR-01'], dozer: ['BD-01'] }, real);

    it('đang dùng xếp trước; niêm cất bị loại; ghép theo thứ tự mã mô phỏng', () => {
        expect(map.get('TRK-001')?.id).toBe('b');
        expect(map.get('TRK-002')?.id).toBe('a');
        expect(map.has('TRK-003')).toBe(false); // hết xe thật (xe niêm cất không dùng)
        expect(map.get('EX-01')?.id).toBe('x');
        expect(map.has('EX-02')).toBe(false);
        expect(map.has('DR-01')).toBe(false);
    });
    it('nhãn: biển số thật; chưa gắn được thì mã mô phỏng rút gọn', () => {
        expect(titleOf(map, 'TRK-001')).toBe('14C-001');
        expect(titleOf(map, 'EX-01')).toBe('MX01');
        expect(titleOf(map, 'TRK-003')).toBe('T003');
    });
});

describe('thẻ thông tin theo loại thiết bị', () => {
    const tk: TkVehicleData = { configured: true, date: '2026-12-27', fetchedAt: '', vehicles: { '3001': { trips: 5, m3: 120.5, ton: 300, tkm: 1500 } } };
    const truck = dev({ id: 'b', group: 'truck', code: '3001', vehicleNumber: '14C-001', deviceStatus: 'in_use', orderStatus: 'in_progress', fuelUsed: 85.5 });
    const exc = dev({ id: 'x', group: 'excavator', code: 'MX01', deviceStatus: 'in_use', orderStatus: 'in_progress', trips: 7, cubicMeter: 400, work: { status: 'in_progress', materials: ['Than'], locations: ['Bãi 2'], fromLocations: ['+100'] } });
    const labels = (rows: { label: string }[]) => rows.map((r) => r.label);

    it('xe tải: sản lượng lấy từ Thống kê, có máy xúc phục vụ, không có vật liệu/bãi', () => {
        const rows = buildInfoRows({ kind: 'truck', id: 'TRK-001', dev: truck, tk, exc: { id: 'EX-01', title: 'MX01' }, queuePos: 2, now: { label: 'Chờ nạp', color: '#fff' } });
        expect(labels(rows)).toEqual(expect.arrayContaining(['Biển số', 'Mã thiết bị', 'Đơn vị', 'Trạng thái', 'Lệnh hôm nay', 'Máy xúc phục vụ', 'Thứ tự chờ nạp', 'Sản lượng', 'Nhiên liệu tiêu thụ']));
        expect(labels(rows)).not.toContain('Đang xúc');
        expect(rows.find((r) => r.label === 'Sản lượng')?.value).toBe('120,5 m³ · 300 tấn · 1.500 Tkm · 5 chuyến');
        expect(rows.find((r) => r.label === 'Máy xúc phục vụ')?.pick).toEqual({ kind: 'excavator', id: 'EX-01' });
    });
    it('máy xúc: vật liệu, tầng, bãi, xe đang nạp / chờ; sản lượng theo Điều phối', () => {
        const rows = buildInfoRows({ kind: 'excavator', id: 'EX-01', dev: exc, tk, loading: { id: 'TRK-001', title: '14C-001' }, waiting: ['14C-002'], served: ['14C-001', '14C-002'] });
        const work = rows.find((r) => r.label === 'Đang xúc');
        expect(work?.value).toBe('Than');
        expect(work?.sub).toBe('Tầng: +100 · Bãi: Bãi 2');
        expect(rows.find((r) => r.label === 'Đang nhận tải')?.pick).toEqual({ kind: 'truck', id: 'TRK-001' });
        expect(rows.find((r) => r.label === 'Sản lượng')?.value).toBe('400 m³ · 7 chuyến');
        expect(labels(rows)).not.toContain('Máy xúc phục vụ');
    });
    it('máy khoan / máy gạt: chỉ thông tin chung, không có dòng của xe hay máy xúc', () => {
        const drill = dev({ id: 'd', group: 'drill', code: 'MK01', deviceStatus: 'in_use' });
        const rows = buildInfoRows({ kind: 'drill', id: 'DR-01', dev: drill, now: { label: 'Đang khoan', color: '#3b82f6' } });
        expect(labels(rows)).toEqual(['Mã thiết bị', 'Chủng loại', 'Đơn vị', 'Trạng thái', 'Lệnh hôm nay', 'Hiện đang', 'Nhiên liệu tiêu thụ']);
    });
    it('chưa gắn được thiết bị thật: vẫn có thẻ (mã mô phỏng), không lỗi', () => {
        const rows = buildInfoRows({ kind: 'truck', id: 'TRK-099' });
        expect(rows[0]).toEqual({ label: 'Mã thiết bị', value: 'TRK-099' });
        expect(outputText('truck', undefined, tk)).toBe('—');
    });
    it('chưa liên thông Thống kê (configured:false) → dùng số của Điều phối', () => {
        const t2 = dev({ id: 'b', group: 'truck', code: '3001', trips: 3, cubicMeter: 60 });
        expect(outputText('truck', t2, { configured: false, date: '', fetchedAt: '', vehicles: {} })).toBe('60 m³ · 3 chuyến');
    });
});
