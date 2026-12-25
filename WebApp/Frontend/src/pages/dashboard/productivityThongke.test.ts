// Chạy như productivityMath.test.ts: copy productivityMath.ts + productivityThongke.ts + file này vào thư mục tạm rồi `npx vitest run --globals`.
import { deptKey, diffRows, expandNames, norm, overlayThongke, sameNum, TkRow } from './productivityThongke';
import type { RowFull } from './productivityMath';

const row = (level: string, name: string, cls: string, o: Partial<RowFull> = {}): RowFull =>
    ({
        level, tt: '', name, cls, note: '', survey: '', staff: null,
        caPlan: null, caAct: null, caPct: null, planCoal: null, planSoil: null, planTotal: null,
        actCoal: null, actSoil: null, actTotal: null, outPct: null, prodNorm: null, prodAct: null, prodPct: null,
        distPlan: null, distAct: null, fuelNorm: null, fuelAct: null, fuelDiff: null, fuelRate: null, fuelRateNorm: null, fuelDiffPct: null, ...o,
    }) as RowFull;
const tk = (deptCode: string, vehicleKey: string, earthTkm: number, coalTkm: number, shiftVehicles: number): TkRow => {
    const at = vehicleKey.lastIndexOf('_');
    return { deptCode, deptName: '', vehicleKey, vehicleName: vehicleKey.slice(0, at), rankGroup: vehicleKey.slice(at + 1), earthTkm, coalTkm, shiftVehicles };
};

describe('chuẩn hoá tên', () => {
    test('deptKey bỏ tiền tố PX và ký tự lạ', () => {
        expect(deptKey('PXVT1')).toBe('VT1');
        expect(deptKey(' px vt-4 ')).toBe('VT4');
        expect(deptKey('VT9')).toBe('VT9');
    });
    test('norm bỏ dấu/khoảng trắng', () => {
        expect(norm('VOLVO A40F')).toBe('VOLVOA40F');
        expect(norm('Đất')).toBe('DAT');
    });
    test('expandNames tách tên gộp', () => {
        expect(expandNames('VOLVO A40F,G')).toEqual(['VOLVO A40F', 'VOLVO A40G']);
        expect(expandNames('CAT777E')).toEqual(['CAT777E']);
    });
});

const sheetMonth = {
    key: '2026-12',
    rows: [
        row('total', 'Tổng', '', { caPlan: 100, planTotal: 1000, caAct: 999, actTotal: 999 }),
        row('group', 'PXVT1', '', { caPlan: 60, planTotal: 600 }),
        row('item', 'CAT773E', 'C', { caPlan: 30 }),
        row('item', 'CAT777', 'A', {}),
        row('group', 'PXVT4', '', { caPlan: 40, planTotal: 400 }),
        row('item', 'VOLVO A40F,G', 'C', {}),
        row('group', 'PXVT6', '', {}),
    ],
};
const tkRows: TkRow[] = [
    tk('VT1', 'CAT773E_C', 100, 20, 5),
    tk('VT1', 'CAT777_A', 50, 0, 2),
    tk('VT1', 'CAT777_B', 10, 0, 1), // đơn vị có nhưng sheet không có dòng "CAT777 B"
    tk('VT4', 'VOLVOA40F_C', 30, 0, 3),
    tk('VT4', 'VOLVOA40G_B', 20, 0, 2),
    tk('VT7', 'HD785-7_C', 5, 5, 1), // đơn vị không có trong sheet
];

describe('overlayThongke', () => {
    const { months, unmatched } = overlayThongke([sheetMonth], [{ key: '2026-12', rows: tkRows }]);
    const r = months[0].rows;
    test('dòng chủng loại: ghép theo tên + phân loại, tính lại % theo kế hoạch của sheet', () => {
        expect(r[2]).toMatchObject({ caAct: 5, actCoal: 20, actSoil: 100, actTotal: 120, caPct: (5 / 30) * 100, outPct: null });
        expect(r[3]).toMatchObject({ caAct: 2, actSoil: 50, actTotal: 50 });
    });
    test('phân xưởng = cộng cả dòng không ghép được; tên gộp cộng hai loại xe', () => {
        expect(r[1]).toMatchObject({ caAct: 8, actSoil: 160, actCoal: 20, actTotal: 180, outPct: 30 });
        expect(r[5]).toMatchObject({ caAct: 5, actSoil: 50, actTotal: 50 });
    });
    test('đơn vị không có ở Thống kê -> để trống 4 cột; Tổng = cộng mọi dòng Thống kê', () => {
        expect(r[6]).toMatchObject({ caAct: null, actCoal: null, actSoil: null, actTotal: null });
        expect(r[0]).toMatchObject({ caAct: 14, actTotal: 240 });
    });
    test('liệt kê dòng Thống kê không ghép được', () => {
        expect(unmatched.map((u) => `${u.dept}/${u.vehicle}/${u.rank}`).sort()).toEqual(['VT1/CAT777/B', 'VT7/HD785-7/C']);
    });
    test('tháng Thống kê không trả về giữ nguyên; không đổi dữ liệu gốc', () => {
        const same = overlayThongke([sheetMonth], []);
        expect(same.months[0]).toBe(sheetMonth);
        expect(sheetMonth.rows[0].caAct).toBe(999);
    });
});

describe('diffRows', () => {
    test('chỉ đánh dấu ô 4 cột thực hiện lệch quá ngưỡng làm tròn', () => {
        const a = [row('item', 'X', 'C', { caAct: 5, actCoal: 10, actSoil: 100.2, actTotal: 110 })];
        const b = [row('item', 'X', 'C', { caAct: 6, actCoal: 10.4, actSoil: 100, actTotal: null })];
        const { diffs, stats } = diffRows(a, b);
        expect(diffs[0]).toEqual({ caAct: { sheet: 5, tk: 6 }, actTotal: { sheet: 110, tk: null } });
        expect(stats).toEqual({ rows: 1, cells: 2 });
    });
    test('null và 0 coi là bằng nhau; khác số dòng -> không so', () => {
        expect(sameNum(null, 0)).toBe(true);
        expect(sameNum(1, 1.4)).toBe(true);
        expect(sameNum(1, 2)).toBe(false);
        expect(diffRows([row('item', 'X', '')], []).stats).toEqual({ rows: 0, cells: 0 });
    });
});
