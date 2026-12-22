import { excavatorState, fleetTypeRows, fleetView, groupByUnit, subgroupByDepartment, sumKinds, SumVehicle, unitOf, vehicleTypeRows } from './boardSummary';

const Z = { trips: 0, cubicMeter: 0, ton: 0 };
const v = (id: string, model: string, trips = 0, m3 = 0): SumVehicle => ({ id, model, trips, cubicMeter: m3, ton: 0 });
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
            { model: 'CAT 777E', count: 1, trips: 8, cubicMeter: 296, ton: 0, land: Z, coal: Z },
            { model: 'CAT 773E', count: 1, trips: 1, cubicMeter: 37, ton: 0, land: Z, coal: Z },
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

describe('cây công trường / phân xưởng trong bảng đơn vị', () => {
    it('chia theo mã công trường (CTKT1, CTKT2, CTKT3), giữ thứ tự máy; máy chưa có đơn vị xuống cuối', () => {
        const nodes = subgroupByDepartment([ex('1', 'P25', 'CTKT3', []), ex('2', 'X', null, []), ex('3', 'P27', 'CTKT1', []), ex('4', 'P29', 'CTKT1', []), ex('5', 'P18', 'CTKT2', [])]);
        expect(nodes.map((n) => [n.code, n.excavators.map((e) => e.code)])).toEqual([['CTKT1', ['P27', 'P29']], ['CTKT2', ['P18']], ['CTKT3', ['P25']], ['Chưa rõ', ['X']]]);
    });
    it('mã số xếp theo số (CTKT2 trước CTKT10)', () => {
        const nodes = subgroupByDepartment([ex('1', 'a', 'CTKT10', []), ex('2', 'b', 'CTKT2', [])]);
        expect(nodes.map((n) => n.code)).toEqual(['CTKT2', 'CTKT10']);
    });
    it('một công trường duy nhất → một nhánh', () => expect(subgroupByDepartment([ex('1', 'a', 'STTT', []), ex('2', 'b', 'STTT', [])])).toHaveLength(1));
});

describe('trạng thái máy xúc', () => {
    it('đang chạy khi còn xe đang chạy', () => {
        expect(excavatorState({ activeCount: 1 })).toBe('running');
        expect(excavatorState({ activeCount: 0 })).toBe('idle');
        expect(excavatorState({ activeCount: 0, selfActive: true })).toBe('running'); // máy tự làm việc (không có xe)
        expect(excavatorState({ activeCount: 0, selfActive: false })).toBe('idle');
    });
});

describe('Đất / Than', () => {
    const out = (trips: number, m3: number, ton: number) => ({ trips, cubicMeter: m3, ton });
    it('chủng loại xe cộng đất / than của từng xe; máy chủ cũ thiếu trường thì coi như 0', () => {
        const rows = vehicleTypeRows([
            ex('e1', 'P1', 'CTKT1', [{ ...v('a', 'CAT 777E', 4, 148), land: out(3, 111, 0), coal: out(1, 37, 40) }, v('b', 'CAT 777E', 1, 37)]),
            ex('e2', 'P2', 'CTKT1', [{ ...v('a', 'CAT 777E', 2, 74), coal: out(2, 74, 80) }]),
        ]);
        expect(rows[0]).toMatchObject({ model: 'CAT 777E', count: 2, land: out(3, 111, 0), coal: out(3, 111, 120) });
    });
    it('sumKinds cộng theo danh sách', () => {
        expect(sumKinds([{ land: out(1, 10, 0) }, { coal: out(2, 20, 30) }, {}])).toEqual({ land: out(1, 10, 0), coal: out(2, 20, 30) });
    });
});

describe('bảng Xe vận tải theo tổng xe đang hoạt động (fleet)', () => {
    it('số lượng = số xe đang hoạt động theo chủng loại (kể cả xe chưa gắn máy xúc); sản lượng giữ từ xe gắn máy xúc', () => {
        const rows = fleetTypeRows(
            [ex('e1', 'P25', 'CTKT3', [v('a', 'CAT 777E', 5, 185)])],
            [{ id: 'a', model: 'CAT 777E' }, { id: 'x', model: 'CAT 777E' }, { id: 'y', model: 'Hino' }, { id: 'z', model: '' }],
        );
        expect(rows.map((r) => [r.model, r.count, r.cubicMeter])).toEqual([['CAT 777E', 2, 185], ['Chưa rõ loại', 1, 0], ['Hino', 1, 0]]);
    });
    it('chủng loại có sản lượng nhưng không còn xe hoạt động hiện 0; không có xe và không có máy xúc thì rỗng', () => {
        expect(fleetTypeRows([ex('e1', 'P25', 'CTKT3', [v('a', 'HD 785-7', 2, 74)])], []).map((r) => [r.model, r.count])).toEqual([['HD 785-7', 0]]);
        expect(fleetTypeRows([], [])).toEqual([]);
    });
});

describe('bảng Xe vận tải: chỉ xe vận tải / khai thác', () => {
    it('bỏ máy xúc nằm lẫn trong ô xe của lệnh (KMS, Hitachi) khỏi chủng loại và sản lượng', () => {
        const rows = fleetTypeRows(
            [ex('e1', 'P25', 'CTKT3', [v('a', 'CAT 777E', 5, 185), v('k', 'KMS', 1, 10), v('h', 'Hitachi', 1, 10)])],
            [{ id: 'a', model: 'CAT 777E' }],
            new Set(['a']),
        );
        expect(rows.map((r) => [r.model, r.count, r.cubicMeter])).toEqual([['CAT 777E', 1, 185]]);
    });
});

describe('fleetView: ô "Xe vận tải" đếm TỔNG xe trong danh mục', () => {
    const fleet = {
        vehicles: [{ id: 'a', model: 'CAT 777E' }],
        all: [{ id: 'a', model: 'CAT 777E' }, { id: 'b', model: 'CAT 777E' }, { id: 'c', model: 'HD 785-7' }],
        eligibleIds: ['a', 'b', 'c'],
    };
    it('hôm nay: tổng = toàn danh mục, đang hoạt động = số xe đã nhập lệnh', () => {
        const r = fleetView(fleet, true);
        expect(r.total?.length).toBe(3);
        expect(r.active?.length).toBe(1);
        expect([...(r.eligible ?? [])]).toEqual(['a', 'b', 'c']);
    });
    it('ngày khác: vẫn đủ tổng xe, nhưng không có số đang hoạt động (chỉ đúng với hiện tại)', () => {
        const r = fleetView(fleet, false);
        expect(r.total?.length).toBe(3);
        expect(r.active).toBeUndefined();
    });
    it('đang lọc: chỉ tính xe thuộc các máy xúc đang hiện', () => {
        const r = fleetView(fleet, true, new Set(['a', 'c']));
        expect(r.total?.map((v) => v.id)).toEqual(['a', 'c']);
        expect(r.active?.map((v) => v.id)).toEqual(['a']);
    });
    it('máy chủ cũ chưa gửi `all`: hôm nay đếm xe đang hoạt động như trước, ngày khác không có; không có fleet thì rỗng', () => {
        const cu = { vehicles: fleet.vehicles, eligibleIds: ['a'] };
        expect(fleetView(cu, true).total?.map((v) => v.id)).toEqual(['a']);
        expect(fleetView(cu, false).total).toBeUndefined();
        expect(fleetView(undefined, true)).toEqual({});
    });
});
