// Ghép số THỰC HIỆN của phần mềm Thống kê vào bảng năng suất ca xe PXVT (nguồn Google Sheet) và so sánh lệch giữa hai nguồn.
// Phần THUẦN (không React/mạng) để kiểm thử được.
//
// Thống kê trả số theo (đơn vị × loại xe × phân loại): Tkm đất, Tkm than, Ca xe. Chỉ 4 cột của sheet có nguồn từ Thống kê:
//   Ca xe TH (caAct), Tkm than TH (actCoal), Tkm đất TH (actSoil), Tổng Tkm TH (actTotal).
// Mọi cột khác (kế hoạch, năng suất, cung độ, nhiên liệu…) Thống kê không có -> giữ nguyên theo Google Sheet.
//
// Cách ghép dòng:
//  - dòng phân xưởng "PXVT1" ↔ đơn vị Thống kê mã "VT1" (bỏ tiền tố PX, bỏ dấu cách/ký tự lạ);
//  - dòng chủng loại "CAT773E" + phân loại "C" ↔ dòng Thống kê "CAT773E" phân loại C (phân loại trống = mọi phân loại);
//  - tên gộp "VOLVO A40F,G" ↔ VOLVO A40F + VOLVO A40G (cộng cả hai, bỏ qua phân loại);
//  - dòng phân xưởng = cộng TẤT CẢ dòng Thống kê của đơn vị đó; dòng Tổng = cộng tất cả dòng Thống kê của tháng.
//  - dòng Thống kê không ghép được vào dòng nào của sheet được liệt kê riêng (`unmatched`) để người dùng biết.
import type { RowFull } from './productivityMath';

export interface TkRow {
    deptCode: string;
    deptName: string;
    vehicleKey: string;
    vehicleName: string;
    rankGroup: string;
    earthTkm: number;
    coalTkm: number;
    shiftVehicles: number;
}

export interface TkMonth {
    key: string; // "2026-12"
    rows: TkRow[];
}

export type DiffKey = 'caAct' | 'actCoal' | 'actSoil' | 'actTotal';
export const DIFF_KEYS: DiffKey[] = ['caAct', 'actCoal', 'actSoil', 'actTotal'];

export interface Unmatched {
    month: string;
    dept: string;
    vehicle: string;
    rank: string;
    tkm: number;
    shiftVehicles: number;
}

type SheetRowLike = Pick<RowFull, 'level' | 'name' | 'cls' | 'caPlan' | 'planTotal'> & Partial<RowFull>;

/** Chuẩn hoá để so tên: bỏ dấu, chữ hoa, chỉ giữ chữ-số. */
export const norm = (s: string | null | undefined): string =>
    String(s ?? '')
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/đ/gi, 'd')
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '');

/** "PXVT1" / "VT1" / "PX VT1" -> "VT1". */
export const deptKey = (s: string | null | undefined): string => norm(s).replace(/^PX/, '');

/** "VOLVO A40F,G" -> ["VOLVO A40F", "VOLVO A40G"]; tên thường -> [tên]. Phần sau dấu phẩy thay cho các ký tự CUỐI của phần đầu. */
export const expandNames = (name: string): string[] => {
    const parts = String(name ?? '').split(/[,;]/).map((p) => p.trim()).filter(Boolean);
    if (parts.length <= 1) return [String(name ?? '').trim()];
    const first = parts[0];
    return [first, ...parts.slice(1).map((t) => (t.length < first.length ? first.slice(0, first.length - t.length) + t : t))];
};

/** Tên chủng loại xe và phân loại của một dòng Thống kê (vehicleKey có dạng "CAT773E_C"). */
const vehicleOf = (t: TkRow): { name: string; rank: string } => {
    const k = t.vehicleKey || '';
    const at = k.lastIndexOf('_');
    const keyName = at > 0 ? k.slice(0, at) : k;
    const keyRank = at > 0 ? k.slice(at + 1) : '';
    return { name: norm(keyName || t.vehicleName), rank: norm(t.rankGroup || keyRank) };
};

const sumRows = (rows: TkRow[]) => ({
    caAct: rows.reduce((a, t) => a + t.shiftVehicles, 0),
    actCoal: rows.reduce((a, t) => a + t.coalTkm, 0),
    actSoil: rows.reduce((a, t) => a + t.earthTkm, 0),
});

const pct = (num: number | null, den: number | null | undefined): number | null => (num == null || den == null || den <= 0 ? null : (num / den) * 100);

/** Ghi số Thống kê vào dòng (hoặc để trống 4 cột khi không có dữ liệu) và tính lại 2 tỉ lệ phụ thuộc. */
const withTk = <R extends SheetRowLike>(row: R, tkRows: TkRow[] | null): R => {
    if (!tkRows || tkRows.length === 0) {
        return { ...row, caAct: null, actCoal: null, actSoil: null, actTotal: null, caPct: null, outPct: null } as R;
    }
    const s = sumRows(tkRows);
    const actTotal = s.actCoal + s.actSoil;
    return { ...row, caAct: s.caAct, actCoal: s.actCoal, actSoil: s.actSoil, actTotal, caPct: pct(s.caAct, row.caPlan), outPct: pct(actTotal, row.planTotal) } as R;
};

/**
 * Thay 4 cột thực hiện của các tháng bằng số Thống kê (dòng nào không có số Thống kê thì để trống 4 cột đó).
 * Tháng mà Thống kê không trả về được giữ nguyên. Trả thêm danh sách dòng Thống kê không ghép được vào sheet.
 */
export function overlayThongke<M extends { key: string; rows: RowFull[] }>(months: M[], tk: TkMonth[]): { months: M[]; unmatched: Unmatched[] } {
    const unmatched: Unmatched[] = [];
    const out = months.map((m) => {
        const tkm = tk.find((t) => t.key === m.key);
        if (!tkm) return m;

        // gom Thống kê theo đơn vị (mã, nếu trống thì tên)
        const depts = new Map<string, { keys: Set<string>; label: string; rows: TkRow[]; used: Set<TkRow> }>();
        tkm.rows.forEach((t) => {
            const id = t.deptCode || t.deptName || '';
            if (!depts.has(id)) depts.set(id, { keys: new Set([deptKey(t.deptCode), deptKey(t.deptName)].filter(Boolean)), label: t.deptCode || t.deptName || '(chưa gán đơn vị)', rows: [], used: new Set() });
            depts.get(id)!.rows.push(t);
        });
        const matchedDepts = new Set<string>();

        let cur: { rows: TkRow[]; used: Set<TkRow> } | null = null;
        const rows = m.rows.map((r) => {
            if (r.level === 'total') return withTk(r, tkm.rows);
            if (r.level === 'group') {
                const k = deptKey(r.name);
                const id = [...depts.keys()].find((d) => depts.get(d)!.keys.has(k));
                if (id === undefined) {
                    cur = null;
                    return withTk(r, null);
                }
                matchedDepts.add(id);
                cur = depts.get(id)!;
                return withTk(r, cur.rows);
            }
            if (!cur) return withTk(r, null);
            const names = expandNames(r.name).map(norm);
            const compound = names.length > 1;
            const rank = norm(r.cls);
            const hit = cur.rows.filter((t) => {
                const v = vehicleOf(t);
                return names.includes(v.name) && (compound || !rank || v.rank === rank);
            });
            hit.forEach((t) => cur!.used.add(t));
            return withTk(r, hit);
        });

        depts.forEach((d, id) => {
            d.rows.forEach((t) => {
                if (matchedDepts.has(id) && d.used.has(t)) return;
                const v = vehicleOf(t);
                unmatched.push({ month: m.key, dept: d.label, vehicle: t.vehicleName || t.vehicleKey, rank: v.rank, tkm: t.coalTkm + t.earthTkm, shiftVehicles: t.shiftVehicles });
            });
        });
        return { ...m, rows } as M;
    });
    return { months: out, unmatched };
}

export interface CellDiff {
    sheet: number | null;
    tk: number | null;
}
export type Diffs = Record<number, Partial<Record<DiffKey, CellDiff>>>;
export interface DiffStats {
    rows: number;
    cells: number;
}

const TOLERANCE = 0.5; // sheet làm tròn số nguyên

/** Hai số coi là bằng nhau: cùng trống/0, hoặc chênh dưới ngưỡng làm tròn. */
export const sameNum = (a: number | null | undefined, b: number | null | undefined): boolean => Math.abs((a ?? 0) - (b ?? 0)) < TOLERANCE;

/**
 * So sánh hai bảng CÙNG cấu trúc dòng (bảng sheet và bảng đã ghi số Thống kê của cùng một tháng / cùng bảng tổng hợp).
 * Trả các ô lệch theo chỉ số dòng; khác số dòng -> không so (trả rỗng).
 */
export function diffRows(sheet: RowFull[], tk: RowFull[]): { diffs: Diffs; stats: DiffStats } {
    const diffs: Diffs = {};
    let cells = 0;
    if (sheet.length !== tk.length) return { diffs, stats: { rows: 0, cells: 0 } };
    sheet.forEach((s, i) => {
        const t = tk[i];
        DIFF_KEYS.forEach((k) => {
            if (!sameNum(s[k], t[k])) {
                (diffs[i] ??= {})[k] = { sheet: s[k] ?? null, tk: t[k] ?? null };
                cells += 1;
            }
        });
    });
    return { diffs, stats: { rows: Object.keys(diffs).length, cells } };
}
