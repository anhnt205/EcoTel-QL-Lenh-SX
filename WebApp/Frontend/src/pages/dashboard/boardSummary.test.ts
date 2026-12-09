import { excavatorState, groupByUnit, unitOf, vehicleTypeRows } from './boardSummary';

const v = (id: string, model: string, trips = 0, m3 = 0) => ({ id, model, trips, cubicMeter: m3, ton: 0 });
const ex = (id: string, code: string, dept: string | null, vehicles: ReturnType<typeof v>[], activeCount = 0) => ({
    id,
    code,
    department: dept ? { code: dept, name: '' } : null,
    vehicleCount: vehicles.length,
    activeCount,
    vehicles,
});

describe('bảng Xe vận tải theo chủng loại', () => {
    it('đếm mỗi xe một lần dù phục vụ nhiều máy xúc, cộng sản lượng theo từng cặp', () => {
        const rows = vehicleTypeRows([
            ex('e1', 'P25', 'CTKT3', [v('a', 'CAT 777E', 5, 185), v('b', 'CAT 773E', 1, 37)]),
            ex('e2', 'P27', 'CTKT1', [v('a', 'CAT 777E', 3, 111)]),
        ]);
        expect(rows).toEqual([
            { model: 'CAT 777E', count: 1, trips: 8, cubicMeter: 296, ton: 0 },
            { model: 'CAT 773E', count: 1, trips: 1, cubicMeter: 37, ton: 0 },
        ]);
    });
    it('nhiều xe nhất xếp trước; xe chưa có loại gom vào "Chưa rõ loại"', () => {
        const rows = vehicleTypeRows([ex('e1', 'P1', 'CTKT1', [v('a', 'HD 785-7'), v('b', 'HD 785-7'), v('e', 'HD 785-7'), v('c', ''), v('d', '  ')])]);
        expect(rows.map((r) => [r.model, r.count])).toEqual([['HD 785-7', 3], ['Chưa rõ loại', 2]]);
    });
    it('không có máy xúc thì rỗng', () => expect(vehicleTypeRows([])).toEqual([]));
});

describe('gom máy xúc theo đơn vị', () => {
    it('CTKT1/2/3 gộp thành một bảng Khai thác', () => {
        expect(unitOf({ code: 'CTKT2', name: '' }).key).toBe('KT');
        expect(unitOf({ code: 'X', name: 'Công trường khai thác 1' }).key).toBe('KT');
    });
    it('xếp từ trái qua phải: Khai thác, STTT, Khoan, rồi đơn vị khác', () => {
        const groups = groupByUnit([
            ex('1', 'M1', 'ZZ9', []),
            ex('2', 'M2', 'KHOAN1', []),
            ex('3', 'M3', 'STTT', []),
            ex('4', 'M4', 'CTKT1', []),
            ex('5', 'M5', null, []),
        ]);
        expect(groups.map((g) => g.key)).toEqual(['KT', 'STTT', 'KHOAN', 'ZZ9', '']);
    });
    it('trong bảng: theo mã công trường rồi nhiều xe trước', () => {
        const [g] = groupByUnit([ex('1', 'P18', 'CTKT2', [v('a', 'x')]), ex('2', 'P25', 'CTKT3', []), ex('3', 'P27', 'CTKT1', [v('b', 'x')]), ex('4', 'P29', 'CTKT1', [v('c', 'x'), v('d', 'x')])]);
        expect(g.excavators.map((e) => e.code)).toEqual(['P29', 'P27', 'P18', 'P25']);
    });
});

describe('trạng thái máy xúc', () => {
    it('đang chạy khi còn xe đang chạy', () => {
        expect(excavatorState({ activeCount: 1 })).toBe('running');
        expect(excavatorState({ activeCount: 0 })).toBe('idle');
    });
});
