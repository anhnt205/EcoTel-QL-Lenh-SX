import { activeDepartments, devicesOfActiveUnits } from './activeUnits';

describe('activeDepartments', () => {
    it('bỏ đơn vị đã ngừng hoạt động; bản ghi cũ chưa có trường active vẫn tính', () => {
        const list = [{ code: 'A' }, { code: 'B', active: true }, { code: 'C', active: false }];
        expect(activeDepartments(list).map((d) => d.code)).toEqual(['A', 'B']);
    });
    it('không lỗi khi chưa có dữ liệu', () => {
        expect(activeDepartments(undefined)).toEqual([]);
        expect(activeDepartments(null)).toEqual([]);
    });
});

describe('devicesOfActiveUnits', () => {
    it('bỏ thiết bị của đơn vị đã ngừng; giữ thiết bị không gắn đơn vị và đơn vị chưa có trường active', () => {
        const devs = [
            { code: '1', department: { active: false } },
            { code: '2', department: { active: true } },
            { code: '3', department: {} },
            { code: '4', department: null },
            { code: '5' },
            { code: '6', department: 'id-chua-populate' },
        ];
        expect(devicesOfActiveUnits(devs).map((d) => d.code)).toEqual(['2', '3', '4', '5', '6']);
    });
});
