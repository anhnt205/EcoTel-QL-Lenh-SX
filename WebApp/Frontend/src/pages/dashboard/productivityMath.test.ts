// Chạy bằng vitest với cờ --globals (không phụ thuộc React/MUI): copy productivityMath.ts + file này vào thư mục tạm rồi `npx vitest run --globals`.
// Dùng describe/test/expect toàn cục (kiểu của @types/jest) nên `tsc` của frontend không cần thư viện vitest.
import { addBase, aggregateMonths, baseOf, cumulative, metricValue, monthsAsc, totalBase, unitBase, unitNames } from './productivityMath';

const row = (level: string, name: string, o: Record<string, any> = {}) => ({ level, name, ...o });
// caPlan, caAct, planTotal, actTotal, fuelAct, prodAct (năng suất ca của sheet)
const T = (caPlan: number, caAct: number, planTotal: number, actTotal: number, fuelAct: number, prodAct = 0) => ({ caPlan, caAct, planTotal, actTotal, fuelAct, prodAct });
const months = [
    { key: '2026-10', rows: [row('total', 'Tổng', T(100, 110, 1000, 1200, 300, 4000)), row('group', 'PXVT1', T(40, 44, 400, 440, 100)), row('group', 'PXVT4', T(60, 66, 600, 760, 200)), row('item', 'CAT777', T(1, 1, 1, 1, 1))] },
    { key: '2026-09', rows: [row('total', 'Tổng', T(80, 60, 900, 450, 100, 3000)), row('group', 'PXVT1', T(30, 20, 300, 150, 30)), row('group', 'PXVT9', T(50, 40, 600, 300, 70))] },
    { key: '2026-11', rows: [row('total', 'Tổng', T(50, 40, 500, 500, 200, 5000)), row('group', 'PXVT4', T(50, 40, 500, 500, 200))] },
];

describe('productivityMath — số gốc và chỉ tiêu', () => {
    test('monthsAsc sắp cũ -> mới và không đổi mảng gốc', () => {
        const before = months.map((m) => m.key);
        expect(monthsAsc(months).map((m) => m.key)).toEqual(['2026-09', '2026-10', '2026-11']);
        expect(months.map((m) => m.key)).toEqual(before);
    });

    test('baseOf coi giá trị không phải số là null; thiếu dòng -> null', () => {
        expect(baseOf(null)).toBeNull();
        expect(baseOf({ level: 'total', name: 'x', actTotal: NaN, caAct: 5 })).toEqual({ caPlan: null, caAct: 5, planTotal: null, actTotal: null, fuelAct: null, prodNum: null, prodDen: null });
    });

    test('addBase: thiếu một bên coi là 0, thiếu cả hai là null', () => {
        const a = { caPlan: 1, caAct: null, planTotal: null, actTotal: 5, fuelAct: null, prodNum: null, prodDen: null };
        const b = { caPlan: null, caAct: null, planTotal: 2, actTotal: 7, fuelAct: null, prodNum: null, prodDen: null };
        expect(addBase(a, b)).toEqual({ caPlan: 1, caAct: null, planTotal: 2, actTotal: 12, fuelAct: null, prodNum: null, prodDen: null });
        expect(addBase(null, null)).toBeNull();
    });

    test('chỉ tiêu dẫn xuất tính từ số gốc, chia cho 0/thiếu -> null', () => {
        const b = baseOf(months[0].rows[0])!;
        expect(metricValue(b, 'outPct')).toBeCloseTo(120);
        expect(metricValue(b, 'caPct')).toBeCloseTo(110);
        expect(metricValue(b, 'prod')).toBeCloseTo(4000); // năng suất của SHEET (không phải Tkm/ca xe)
        expect(metricValue(b, 'fuelRate')).toBeCloseTo(250); // 300 lít / 1200 Tkm * 1000
        expect(metricValue({ ...b, planTotal: 0 }, 'outPct')).toBeNull();
        expect(metricValue({ ...b, actTotal: null }, 'fuelRate')).toBeNull();
        expect(metricValue(null, 'actTotal')).toBeNull();
    });

    test('cộng dồn cộng số gốc rồi tính lại tỉ lệ (không cộng các %); năng suất bình quân gia quyền theo ca xe', () => {
        const cum = cumulative(months, totalBase)!;
        expect(cum).toMatchObject({ caPlan: 230, caAct: 210, planTotal: 2400, actTotal: 2150, fuelAct: 600 });
        expect(metricValue(cum, 'outPct')).toBeCloseTo((2150 / 2400) * 100);
        expect(metricValue(cum, 'outPct')).not.toBeCloseTo((50 + 120 + 100) / 3);
        // (4000×110 + 3000×60 + 5000×40) / (110+60+40)
        expect(metricValue(cum, 'prod')).toBeCloseTo((4000 * 110 + 3000 * 60 + 5000 * 40) / 210);
    });

    test('phân xưởng chỉ có ở một số tháng: cộng dồn chỉ tính các tháng có', () => {
        expect(cumulative(months, (m) => unitBase(m, 'PXVT9'))!.actTotal).toBe(300);
        expect(unitBase(months[2], 'PXVT9')).toBeNull();
        expect(cumulative(months, (m) => unitBase(m, 'PXVT99'))).toBeNull();
    });

    test('unitNames: theo tháng mới nhất trước, rồi các phân xưởng chỉ có ở tháng cũ; bỏ dòng chi tiết', () => {
        expect(unitNames(months)).toEqual(['PXVT4', 'PXVT1', 'PXVT9']);
    });
});

describe('aggregateMonths — bảng tổng hợp cùng định dạng sheet', () => {
    // Dòng "Tổng" thật của sheet (tháng 11, mẫu): các tỉ lệ của sheet để so
    const sheetTotal = row('total', 'Tổng', {
        staff: 184, caPlan: 10304, caAct: 9099, planTotal: 31564219, actTotal: 31563124, planCoal: 902951, actCoal: 659062,
        prodNorm: 3765, prodAct: 4004, distPlan: 4.47, distAct: 4.4, fuelNorm: 4059736, fuelAct: 4134801,
    });

    test('MỘT tháng thì cho lại đúng các tỉ lệ của sheet (88,3 / 100,0 / 106,3 / 4,47 / 131,0 / 128,6 / 1,8)', () => {
        const [t] = aggregateMonths([{ key: '2026-11', rows: [sheetTotal, row('group', 'PXVT1', { caAct: 1 })] }]);
        expect(t.level).toBe('total');
        expect(t.staff).toBe(184);
        expect(t.caPct).toBeCloseTo(88.3, 1);
        expect(t.outPct).toBeCloseTo(100.0, 1);
        expect(t.prodAct).toBeCloseTo(4004);
        expect(t.prodNorm).toBeCloseTo(3765);
        expect(t.prodPct).toBeCloseTo(106.3, 1);
        expect(t.distPlan).toBeCloseTo(4.47, 2);
        expect(t.distAct).toBeCloseTo(4.4, 2);
        expect(t.fuelDiff).toBe(75065);
        expect(t.fuelRate).toBeCloseTo(131.0, 1);
        expect(t.fuelRateNorm).toBeCloseTo(128.6, 1);
        expect(t.fuelDiffPct).toBeCloseTo(1.8, 1);
    });

    const A = {
        key: '2026-10',
        rows: [
            row('total', 'Tổng', { staff: 10, caPlan: 100, caAct: 100, planTotal: 100, actTotal: 100, prodNorm: 10, prodAct: 20, distPlan: 2, distAct: 2, fuelNorm: 10, fuelAct: 12 }),
            row('group', 'PXVT1', { staff: 5, caPlan: 60, caAct: 60, planTotal: 60, actTotal: 60, fuelNorm: 6, fuelAct: 7 }),
            row('item', 'CAT777', { cls: 'A', staff: 3, caPlan: 30, caAct: 30, planTotal: 30, actTotal: 30 }),
            row('item', 'HD785', { cls: 'B', staff: 2, caPlan: 30, caAct: 30, planTotal: 30, actTotal: 30 }),
            row('group', 'PXVT9', { staff: 5, caPlan: 40, caAct: 40, planTotal: 40, actTotal: 40, fuelNorm: 4, fuelAct: 5 }),
        ],
    };
    const B = {
        key: '2026-11',
        rows: [
            row('total', 'Tổng', { staff: 12, caPlan: 100, caAct: 300, planTotal: 100, actTotal: 100, prodNorm: 30, prodAct: 40, distPlan: 4, distAct: 4, fuelNorm: 10, fuelAct: 8 }),
            row('group', 'PXVT4', { staff: 12, caPlan: 100, caAct: 300, planTotal: 100, actTotal: 100 }),
            row('item', 'CAT777', { cls: 'C', staff: 6, caPlan: 100, caAct: 300, planTotal: 100, actTotal: 100 }),
            row('group', 'PXVT1', { staff: 6, caPlan: 10, caAct: 10, planTotal: 10, actTotal: 10 }),
            row('item', 'CAT777', { cls: 'A', staff: 9, caPlan: 10, caAct: 10, planTotal: 10, actTotal: 10 }),
            row('item', 'XE MỚI', { cls: '', staff: 1, caPlan: 1, caAct: 1, planTotal: 1, actTotal: 1 }),
        ],
    };

    test('thứ tự theo tháng mới nhất; đánh số lại nhóm I, II… và dòng 1, 2… trong nhóm; dòng chỉ có ở tháng cũ nằm cuối nhóm của nó', () => {
        const rows = aggregateMonths([A, B]);
        expect(rows.map((r) => `${r.level}:${r.tt}:${r.name}${r.cls ? '/' + r.cls : ''}`)).toEqual([
            'total::Tổng',
            'group:I:PXVT4', 'item:1:CAT777/C',
            'group:II:PXVT1', 'item:1:CAT777/A', 'item:2:XE MỚI', 'item:3:HD785/B',
            'group:III:PXVT9',
        ]);
    });

    test('cộng số cộng được, biên chế lấy tháng mới nhất; cùng tên nhưng khác phân loại là hai dòng', () => {
        const rows = aggregateMonths([A, B]);
        const byKey = (name: string, cls = '') => rows.find((r) => r.name === name && r.cls === cls)!;
        expect(byKey('Tổng')).toMatchObject({ caPlan: 200, caAct: 400, planTotal: 200, actTotal: 200, staff: 12, fuelNorm: 20, fuelAct: 20 });
        expect(byKey('PXVT1')).toMatchObject({ caAct: 70, actTotal: 70, staff: 6, fuelAct: 7 });
        expect(byKey('CAT777', 'A')).toMatchObject({ caAct: 40, staff: 9 });
        expect(byKey('CAT777', 'C').caAct).toBe(300);
        expect(byKey('HD785', 'B').actTotal).toBe(30);
    });

    test('tỉ lệ tính lại từ tổng; năng suất bình quân gia quyền theo ca xe; cung độ = bình quân điều hoà gia quyền theo Tkm', () => {
        const t = aggregateMonths([A, B])[0];
        expect(t.caPct).toBeCloseTo((400 / 200) * 100);
        expect(t.outPct).toBeCloseTo(100);
        expect(t.prodAct).toBeCloseTo((20 * 100 + 40 * 300) / 400); // 35
        expect(t.prodNorm).toBeCloseTo((10 * 100 + 30 * 300) / 400); // 25
        expect(t.prodPct).toBeCloseTo((35 / 25) * 100);
        expect(t.distPlan).toBeCloseTo(200 / (100 / 2 + 100 / 4)); // 2,667 (không phải trung bình cộng 3)
        expect(t.fuelDiff).toBe(0);
        expect(t.fuelRate).toBeCloseTo((20 / 200) * 1000);
        expect(t.fuelDiffPct).toBeCloseTo(0);
    });

    test('rỗng / thiếu dòng Tổng không lỗi; dòng không có số liệu thì null', () => {
        expect(aggregateMonths([])).toEqual([]);
        const only = aggregateMonths([{ key: '2026-01', rows: [row('group', 'PXVT1', {})] }]);
        expect(only).toHaveLength(1);
        expect(only[0]).toMatchObject({ level: 'group', tt: 'I', caAct: null, outPct: null, prodAct: null, distPlan: null, fuelRate: null });
    });
});
