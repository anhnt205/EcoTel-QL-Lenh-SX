import { workLines } from './twinTypes';

describe('workLines — thẻ máy xúc: "Đang xúc - vật liệu" + bãi theo lệnh', () => {
    it('có vật liệu và bãi', () => {
        expect(workLines({ materials: ['Đất đá'], locations: ['Bãi thải Nam'] })).toEqual({ xuc: 'Đang xúc - Đất đá', bai: 'Bãi: Bãi thải Nam' });
    });
    it('nhiều vật liệu / bãi thì gọn lại sau 2 tên', () => {
        expect(workLines({ materials: ['Than', 'Đất đá', 'Đá'], locations: ['A', 'B', 'C', 'D'] })).toEqual({ xuc: 'Đang xúc - Than, Đất đá +1', bai: 'Bãi: A, B +2' });
    });
    it('lệnh chưa ghi vật liệu / bãi', () => {
        expect(workLines({ materials: [], locations: [] })).toEqual({ xuc: 'Đang xúc - chưa chọn vật liệu', bai: null });
    });
    it('động từ theo trạng thái lệnh: hoàn thành / chờ chạy / đang chạy', () => {
        const w = (status: string) => workLines({ status, materials: ['Than'], locations: [] }).xuc;
        expect(w('completed')).toBe('Đã xúc xong - Than');
        expect(w('pending')).toBe('Chờ xúc - Than');
        expect(w('in_progress')).toBe('Đang xúc - Than');
        expect(w('warning')).toBe('Đang xúc - Than');
    });
    it('máy chưa có lệnh, hoặc backend cũ chưa trả trường work', () => {
        expect(workLines(null)).toEqual({ xuc: 'Chưa có lệnh', bai: null });
        expect(workLines(undefined)).toEqual({ xuc: 'Chưa có lệnh', bai: null });
    });
});
