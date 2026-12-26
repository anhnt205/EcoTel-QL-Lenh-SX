import { deviceOutputShort, outputShort, workLines } from './twinTypes';
import type { TwinDevice } from './twinTypes';

describe('workLines — thẻ máy xúc: "Đang xúc - vật liệu" + tầng + bãi theo lệnh', () => {
    it('có vật liệu và bãi', () => {
        expect(workLines({ materials: ['Đất đá'], locations: ['Bãi thải Nam'] })).toEqual({ xuc: 'Đang xúc - Đất đá', tang: null, bai: 'Bãi: Bãi thải Nam' });
    });
    it('có điểm xúc / tầng từ báo chuyến', () => {
        expect(workLines({ materials: ['Than'], locations: ['Bãi A'], fromLocations: ['Tầng +10', 'Vỉa 7', 'Vỉa 8'] })).toEqual({ xuc: 'Đang xúc - Than', tang: 'Tầng: Tầng +10, Vỉa 7 +1', bai: 'Bãi: Bãi A' });
    });
    it('nhiều vật liệu / bãi thì gọn lại sau 2 tên', () => {
        expect(workLines({ materials: ['Than', 'Đất đá', 'Đá'], locations: ['A', 'B', 'C', 'D'] })).toEqual({ xuc: 'Đang xúc - Than, Đất đá +1', tang: null, bai: 'Bãi: A, B +2' });
    });
    it('lệnh chưa ghi vật liệu / bãi', () => {
        expect(workLines({ materials: [], locations: [] })).toEqual({ xuc: 'Đang xúc - chưa chọn vật liệu', tang: null, bai: null });
    });
    it('động từ theo trạng thái lệnh: hoàn thành / chờ chạy / đang chạy', () => {
        const w = (status: string) => workLines({ status, materials: ['Than'], locations: [] }).xuc;
        expect(w('completed')).toBe('Đã xúc xong - Than');
        expect(w('pending')).toBe('Chờ xúc - Than');
        expect(w('in_progress')).toBe('Đang xúc - Than');
        expect(w('warning')).toBe('Đang xúc - Than');
    });
    it('máy chưa có lệnh, hoặc backend cũ chưa trả trường work', () => {
        expect(workLines(null)).toEqual({ xuc: 'Chưa có lệnh', tang: null, bai: null });
        expect(workLines(undefined)).toEqual({ xuc: 'Chưa có lệnh', tang: null, bai: null });
    });
});

describe('outputShort / deviceOutputShort — sản lượng gọn trên bản đồ', () => {
    const truck = { id: 't', code: 'XE01', vehicleNumber: '14C-123', group: 'truck', trips: 12, cubicMeter: 340, ton: 500 } as unknown as TwinDevice;
    const exc = { id: 'e', code: 'MX01', vehicleNumber: '', group: 'excavator', trips: 5, cubicMeter: 0, ton: 80 } as unknown as TwinDevice;
    it('chuyến + m³; không có m³ thì lấy tấn; chưa có gì', () => {
        expect(outputShort({ trips: 12, m3: 340 })).toBe('12 chuyến · 340 m³');
        expect(outputShort({ trips: 5, ton: 80 })).toBe('5 chuyến · 80 tấn');
        expect(outputShort({})).toBe('Chưa có sản lượng');
    });
    it('xe tải: ưu tiên số Thống kê khi có kết nối, theo mã hoặc biển số; không có kết nối thì số Điều phối', () => {
        const tk = { date: '2026-12-26', fetchedAt: '', vehicles: { XE01: { trips: 20, m3: 600, ton: 0, tkm: 0 } } };
        expect(deviceOutputShort(tk, truck)).toBe('20 chuyến · 600 m³');
        expect(deviceOutputShort({ ...tk, vehicles: {} }, truck)).toBe('Chưa có sản lượng');
        expect(deviceOutputShort(undefined, truck)).toBe('12 chuyến · 340 m³');
    });
    it('máy xúc luôn dùng số báo chuyến của Điều phối', () => {
        const tk = { date: '2026-12-26', fetchedAt: '', vehicles: { MX01: { trips: 99, m3: 999, ton: 0, tkm: 0 } } };
        expect(deviceOutputShort(tk, exc)).toBe('5 chuyến · 80 tấn');
    });
});
