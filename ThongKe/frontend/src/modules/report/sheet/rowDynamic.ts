/**
 * Biểu nghiệm thu nhiên liệu dựng HÀNG theo danh mục máy (2026-12-23, chủ dự án):
 *  - STTT: "Đổ hết danh sách máy của Đơn vị, nhóm theo Nhóm máy, lấy sản lượng của máy … xúc thì lọc tiếp theo SPNT Than NK hay Than CN";
 *    giờ, nhiên liệu thực hiện, dầu nhờn, dầu lọc, mỡ máy nhập tay;
 *  - Công trường Khoan: "cũng gọi dữ liệu từ nhập liệu ấy" (Nhập liệu Khoan); bỏ các cột hệ số điều chỉnh cuối bảng;
 *  - Cơ khí cầu đường: "sửa tương tự" — giờ theo nhóm việc + tiêu thụ từ Nhập liệu Cơ khí; cột định mức / dầu định mức hiện ra, ô không có công thức gõ tay.
 * Mỗi nhóm máy = một dòng nhóm (cộng các máy), bên dưới mỗi máy một dòng; công thức của dòng lấy từ dòng mẫu cùng loại trong file Excel (đổi số hàng).
 * Các dòng cố định cuối bảng (sàng, nghiền, máy phát…) và khối ký giữ nguyên, dời xuống theo số máy.
 * Máy chủ trả số theo đơn vị × máy (nguồn split, khoá "id|đơn vị|máy"), danh mục máy kèm theo (catalogUnits).
 */
import { compareMachines, groupName as ckGroupName, lineOf } from "@/modules/deptentry/coKhiLogic";
import type { SheetDataResult } from "../conveyor/conveyorService";
import type { CellRec, SheetModel } from "./sheetModel";
import { buildVtModel, vtLayout, vtRequest, vtSources, VT_ROW_SPECS, type VtSpec } from "./vtDynamic";
import { EMPTY_SOURCES, NO_FILTERS, type Measure, type SheetSource, type SourceFilters, type SourcesConfig } from "./sheetSources";

export type Device = NonNullable<SheetDataResult["devices"]>[number];
export interface RowGroup {
  name: string;
  machines: string[];
  /** thông tin kèm theo từng dòng (QTNL-VTn: tên xe → "Phân loại xe"), lưu cùng bản để mở lại đúng như lúc lưu */
  info?: Record<string, string>;
}
interface Bind {
  col: number;
  id: string;
  measure: Measure;
  filters?: Partial<SourceFilters>;
}
interface Variant {
  /** tên nhóm máy khớp → dùng dòng mẫu này; không có = mặc định (đặt cuối) */
  match?: RegExp;
  /** dòng nhóm / máy đầu / máy cuối của nhóm mẫu trong file Excel */
  group: number;
  first: number;
  last: number;
  binds: Bind[];
  /** hằng số điền sẵn (định mức, hệ số) — gõ đè được */
  groupValues?: (group: string) => Record<number, number>;
  machineValues?: (machine: string, group: string) => Record<number, number>;
}
export interface RowDynSpec {
  unit: string;
  totalRow: number;
  /** dòng đầu của phần máy (ngay dưới dòng Tổng cộng) */
  bodyFrom: number;
  /** dòng đầu của phần cố định cuối bảng (sàng, máy phát…) — giữ nguyên, dời xuống */
  tailFrom: number;
  /** cột chữ của dòng mẫu được giữ (TT, Đ.V.T); cột 2 = tên */
  keepText: number[];
  /** cột của dòng nhóm để trống (mẫu cộng cả hệ số / định mức — vô nghĩa) */
  groupBlank?: number[];
  hiddenCols: number[];
  /** cột hệ số của Tổng NLĐM: gõ tay ở màn nhập, không lên báo cáo (nằm trong hiddenCols) */
  inputCols: number[];
  variants: Variant[];
  groupOf: (d: Device) => string;
  order: RegExp[];
  sortMachines?: (a: string, b: string) => number;
  note: string;
  /** biên bản nghiệm thu nhiên liệu TỪNG XE (QTNL-VTn): hàng theo xe có chuyến trong tháng, dựng bằng vtDynamic.ts thay cho nhóm máy */
  vt?: VtSpec;
}

const NAME = 2;
const natural = (a: string, b: string) => a.localeCompare(b, "vi", { numeric: true, sensitivity: "base" });
/** mã máy bỏ dấu chấm cuối ("V11." = "V11") — như khoá máy của máy chủ */
export const machineKey = (code: string) => code.trim().replace(/\.+$/, "");
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const vals = (from: number, list: number[]) => Object.fromEntries(list.map((v, i) => [from + i, v]));

// ── STTT ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// cột I = Than NK (tấn) ← SPNT Than SX; cột J = Than CN + Xít (tấn) ← SPNT Than CN + Đất TCN (xít loại) — Tấn (TT) của Nhập liệu Sàng tuyển
// (đối chiếu tháng 11: V5 78.701 / Excel 78.096, V12 117.430 / 117.118)
const STTT_BINDS: Bind[] = [
  { col: 9, id: "st-nk", measure: "stTon", filters: { products: ["Than_SX"] } },
  { col: 10, id: "st-cn", measure: "stTon", filters: { products: ["Than_CN", "Dat_TCN"] } },
];
/** định mức theo file tháng 11: O lít/giờ PV, P, Q lít/1000 m3, R, S lít/1000 tấn */
const sttNorms = (g: string): Record<number, number> =>
  /volvo/i.test(g) ? vals(15, [13, 52, 52, 52, 52]) : /kawasaki/i.test(g) ? vals(15, [13, 62, 62, 62, 62]) : /dosan|huyndai|hyundai/i.test(g) ? { 15: 6.5, 18: 64, 19: 64 } : {};
const STTT: RowDynSpec = {
  unit: "STTT",
  totalRow: 9,
  bodyFrom: 10,
  tailFrom: 34,
  keepText: [1, 3],
  // F, G (đất), O…Z (định mức) như mẫu; AQ, AR (hệ số) bỏ — như biểu Khoan
  hiddenCols: [6, 7, ...range(15, 26), 43, 44],
  inputCols: [43], // AQ: hệ số điều chỉnh công ty (AB = AA × AQ)
  variants: [
    { match: /dosan|huyndai|hyundai/i, group: 14, first: 15, last: 17, binds: STTT_BINDS, groupValues: sttNorms, machineValues: () => ({ 20: 1.07, 43: 1 }) },
    { group: 19, first: 20, last: 28, binds: STTT_BINDS, groupValues: sttNorms, machineValues: () => ({ 20: 1.07, 43: 1 }) },
  ],
  groupOf: (d) => (d.excavatorType || d.machineType || "").trim().replace(/\s+\d+$/, ""),
  order: [/dosan/i, /huyndai|hyundai/i, /volvo/i, /kawasaki/i, /m[aá]ng s[aà]ng/i],
  note: "Máy theo danh mục Công trường STTT, nhóm theo loại máy. Than NK (tấn) = SPNT Than SX, Than CN + Xít (tấn) = SPNT Than CN + Đất TCN, lấy Tấn (TT) của Nhập liệu Sàng tuyển. Giờ, nhiên liệu thực hiện, dầu nhờn, dầu lọc, mỡ máy gõ tay.",
};

// ── Công trường Khoan ───────────────────────────────────────────────────────────────────────────────────────────────────────
const DRILL_HOURS: Bind[] = [
  { col: 15, id: "kh-dc", measure: "drillMove" },
  { col: 17, id: "kh-sp", measure: "drillProduct" },
  { col: 38, id: "kh-nl", measure: "drillFuel" },
];
const DRILL_BANDS: Bind[] = ["F<11", "11≤F<12", "12≤F<12,5", "F≥12,5"].map((band, i) => ({ col: 6 + i, id: `kh-f${i + 1}`, measure: "drillMeters" as const, filters: { classes: [band] } }));
const drillNorms = (g: string): Record<number, number> =>
  /dml/i.test(g) ? { 18: 35, ...vals(19, [2.1, 2.55, 3.41, 3.6]) } : /cat/i.test(g) ? { 18: 80, ...vals(19, [2.8, 4.2, 4.95, 5.2]) } : {};
const KHOAN: RowDynSpec = {
  unit: "CTK",
  totalRow: 10,
  bodyFrom: 11,
  tailFrom: 39,
  keepText: [1, 3],
  // E (giờ phục vụ), R…AH (định mức) như mẫu; AX…BA (hệ số điều chỉnh) bỏ — chủ dự án 2026-12-23 "bỏ mấy cột này đi"
  hiddenCols: [5, ...range(18, 34), ...range(50, 53)],
  inputCols: [50], // AX: hệ số điều chỉnh công ty (AJ = AI × AX)
  variants: [
    { match: /điện|cbw/i, group: 11, first: 12, last: 23, binds: [{ col: 4, id: "kh-mks", measure: "drillMeters" }, ...DRILL_HOURS] },
    {
      match: /sand|dp1100|dpi/i, group: 25, first: 26, last: 27, binds: [...DRILL_BANDS, ...DRILL_HOURS],
      groupValues: () => ({ 18: 35, ...vals(19, [1.5, 1.7, 1.9, 2.2, 2.2, 2.42, 2.58, 2.8]) }),
      machineValues: () => ({ ...vals(19, [1.5, 1.7, 1.9, 2.2]), 27: 1, 50: 1, 51: 1 }),
    },
    { group: 35, first: 36, last: 38, binds: [...DRILL_BANDS, ...DRILL_HOURS], groupValues: drillNorms, machineValues: () => ({ 27: 1.07, 50: 1, 51: 1 }) },
  ],
  groupOf: (d) => (d.machineType || "").trim(),
  order: [/điện/i, /sand|dp/i, /dml/i, /cat/i],
  note: "Máy theo danh mục Công trường Khoan, nhóm theo chủng loại máy. Sản lượng (mks) theo độ cứng, NL TH lấy từ Theo dõi sản lượng máy khoan; giờ di chuyển (DC), giờ sản phẩm (SP) lấy từ Chi tiết năng suất. Dòng chưa nhập độ cứng tính vào 12≤F<12,5. Ô không có công thức gõ tay.",
};

// ── Cơ khí cầu đường ────────────────────────────────────────────────────────────────────────────────────────────────────────
// giờ theo nhóm việc của Nhập liệu Cơ khí (đối chiếu tháng 11: D8R-3 18,5 / 69,5 / 56,5 / 73 / 2,5 đúng file Excel)
const CK_BINDS: Bind[] = [
  { col: 3, id: "ck-bt", measure: "ckHours", filters: { classes: ["baiThai"] } },
  { col: 4, id: "ck-md", measure: "ckHours", filters: { classes: ["coiCap"] } },
  { col: 5, id: "ck-xuc", measure: "ckHours", filters: { classes: ["xuc"] } },
  { col: 6, id: "ck-dt", measure: "ckHours", filters: { classes: ["duyTu"] } },
  { col: 8, id: "ck-dc", measure: "ckHours", filters: { classes: ["diChuyen"] } },
  { col: 11, id: "ck-k", measure: "ckFactor" },
  { col: 25, id: "ck-nl", measure: "ckFuel" },
];
const CKCD: RowDynSpec = {
  unit: "CKCĐ",
  totalRow: 9,
  bodyFrom: 10,
  tailFrom: 51,
  keepText: [1],
  groupBlank: range(10, 16),
  // hiện cột Loại, Hệ số, Định mức, Dầu định mức (chủ dự án 2026-12-23); hệ số NLĐM (AL…AN) = 1, ẩn
  hiddenCols: [38, 39, 40],
  inputCols: [38, 39], // AL, AM: hệ số của Tổng dầu ĐM hiện hành / điều chỉnh Công ty
  variants: [
    {
      group: 31, first: 32, last: 35, binds: CK_BINDS,
      // định mức lít/giờ theo dòng máy (như màn Nhập liệu Cơ khí): Gạt bãi thải, Gạt làm đường, Gạt nền, Gạt duy tu, Gạt cấp liệu
      machineValues: (m) => {
        const r = lineOf(m)?.rate;
        return { ...(r ? vals(12, [r.baiThai, r.coiCap, r.xuc, r.duyTu, r.duyTu]) : {}), 38: 1, 39: 1, 40: 1 };
      },
    },
  ],
  groupOf: (d) => ckGroupName(d.code),
  order: [/d155/i, /d8/i, /14m/i, /h6/i],
  sortMachines: compareMachines,
  note: "Máy theo danh mục Cơ khí cầu đường, nhóm như màn Nhập liệu Cơ khí. Giờ Gạt bãi thải / mở đường / nền / duy tu / di chuyển, hệ số loại và tiêu thụ lấy từ Nhập liệu Cơ khí; định mức điền sẵn theo dòng máy. Ô không có công thức gõ tay.",
};

export const ROW_DYN_SPECS: Record<string, RowDynSpec> = { "NTNL-CTR-STTT": STTT, "NTNL-CT-KHOAN": KHOAN, "NTNL-CKCD": CKCD, ...VT_ROW_SPECS };

const filtersOf = (spec: RowDynSpec, b: Bind): SourceFilters => ({ ...NO_FILTERS, excavatorUnits: [spec.unit], ...b.filters });

/** Yêu cầu gửi máy chủ: mỗi chỉ tiêu một nguồn tách theo đơn vị × máy. */
export function rowDynRequest(spec: RowDynSpec) {
  if (spec.vt) return vtRequest(spec.vt);
  const seen = new Map<string, Bind>();
  for (const v of spec.variants) for (const b of v.binds) seen.set(b.id, b);
  return [...seen.values()].map((b) => ({ id: b.id, measure: b.measure, filters: filtersOf(spec, b), split: true }));
}

/** Nhóm máy từ danh mục của đơn vị (xếp nhóm theo thứ tự mẫu, máy theo số). */
export function rowDynLayout(spec: RowDynSpec, devices: Device[], data?: Parameters<typeof vtLayout>[1]): RowGroup[] {
  if (spec.vt) return vtLayout(spec.vt, data);
  const by = new Map<string, Set<string>>();
  for (const d of devices) {
    if ((d.unit ?? "").trim() !== spec.unit || !d.code) continue;
    const g = spec.groupOf(d) || "Khác";
    const m = machineKey(d.code);
    if (m) (by.get(g) ?? by.set(g, new Set()).get(g)!).add(m);
  }
  const rank = (g: string) => {
    const i = spec.order.findIndex((re) => re.test(g));
    return i < 0 ? spec.order.length : i;
  };
  return [...by]
    .map(([name, ms]) => ({ name, machines: [...ms].sort(spec.sortMachines ?? natural) }))
    .sort((a, b) => rank(a.name) - rank(b.name) || natural(a.name, b.name));
}

const variantOf = (spec: RowDynSpec, group: string) => spec.variants.find((v) => !v.match || v.match.test(group)) ?? spec.variants[spec.variants.length - 1];

/** Đổi số hàng trong công thức (ô có $ trước số hàng giữ nguyên). */
export function remapRows(formula: string, map: (row: number) => number): string {
  return formula.replace(/(\$?)([A-Z]{1,3})(\$?)(\d+)(?![\d(])/g, (_m, d1: string, col: string, d2: string, row: string) => `${d1}${col}${d2}${d2 ? row : map(Number(row))}`);
}
const colNum = (letters: string) => [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);

/** Vị trí các dòng của bố cục: dòng nhóm, máy đầu, máy cuối. */
export function rowPositions(spec: RowDynSpec, groups: RowGroup[]) {
  let r = spec.bodyFrom;
  const out = groups
    .filter((g) => g.machines.length)
    .map((g) => {
      const group = r;
      const first = r + 1;
      r = first + g.machines.length;
      return { g, group, first, last: r - 1 };
    });
  return { groups: out, tail: r };
}

/** Tờ dựng từ mẫu Excel + bố cục nhóm máy. */
export function buildRowDynModel(tpl: SheetModel, spec: RowDynSpec, groups: RowGroup[]): SheetModel {
  if (spec.vt) return buildVtModel(tpl, spec.vt, groups);
  const byRow = new Map<number, CellRec[]>();
  for (const c of tpl.cells) (byRow.get(c[0]) ?? byRow.set(c[0], []).get(c[0])!).push(c);
  const { groups: pos, tail } = rowPositions(spec, groups);
  const delta = tail - spec.tailFrom;
  const cells: CellRec[] = [];
  for (const c of tpl.cells) if (c[0] < spec.bodyFrom && c[0] !== spec.totalRow) cells.push(c);
  const copyRow = (src: number, to: number, name: string, map: (row: number) => number, blank: number[] = []) => {
    let named = false;
    let nameStyle = 0;
    for (const [, col, st, kind, val] of byRow.get(src) ?? []) {
      if (col === NAME) {
        named = true;
        cells.push([to, col, st, "t", name]);
      } else if (kind === "f" && !blank.includes(col)) cells.push([to, col, st, "f", remapRows(String(val), map)]);
      else if (kind === "t" && spec.keepText.includes(col)) cells.push([to, col, st, "t", val]);
      else cells.push([to, col, st]);
      if (col === NAME) nameStyle = st;
    }
    if (!named) cells.push([to, NAME, nameStyle, "t", name]);
  };
  for (const p of pos) {
    const v = variantOf(spec, p.g.name);
    // dòng nhóm: SUM(D20:D28) → SUM(D<máy đầu>:D<máy cuối>); hàng nằm giữa (mẫu cộng lệch) coi như máy cuối
    const gmap = (r: number) => (r === v.group ? p.group : r === v.first ? p.first : r > v.first && r <= v.last ? p.last : r - v.group + p.group);
    copyRow(v.group, p.group, p.g.name, gmap, spec.groupBlank);
    p.g.machines.forEach((m, i) => {
      const mr = p.first + i;
      copyRow(v.first, mr, m, (r) => (r === v.group ? p.group : mr + (r - v.first)));
    });
  }
  // phần cố định cuối bảng + khối ký: dời xuống
  const shift = (r: number) => (r >= spec.tailFrom ? r + delta : r);
  for (const [r, col, st, kind, val] of tpl.cells) {
    if (r < spec.tailFrom) continue;
    cells.push(kind === "f" ? [r + delta, col, st, "f", remapRows(String(val), shift)] : kind === undefined ? [r + delta, col, st] : [r + delta, col, st, kind, val]);
  }
  // dòng Tổng cộng: cột mẫu cộng các dòng → cộng các dòng nhóm (+ các dòng cố định mẫu có cộng); công thức khác giữ nguyên
  for (const [r, col, st, kind, val] of byRow.get(spec.totalRow) ?? []) {
    if (kind !== "f") {
      cells.push([r, col, st, kind, val] as CellRec);
      continue;
    }
    const f = String(val);
    const refs = [...f.matchAll(/\$?([A-Z]{1,3})\$?(\d+)(?![\d(])/g)].map((m) => ({ col: colNum(m[1]), row: Number(m[2]), text: m[0] }));
    const plain = refs.length > 0 && refs.every((x) => x.col === col) && f.replace(/\$?[A-Z]{1,3}\$?\d+(?![\d(])/g, "").replace(/SUM|[()+,\s]/g, "") === "";
    if (!plain) {
      cells.push([r, col, st, "f", remapRows(f, shift)]);
      continue;
    }
    const letter = refs[0].text.replace(/\$?(\d+)$/, "").replace(/\$/g, "");
    const parts = [...pos.map((p) => `${letter}${p.group}`), ...refs.filter((x) => x.row >= spec.tailFrom).map((x) => `${letter}${x.row + delta}`)];
    cells.push([r, col, st, "f", parts.length ? parts.join("+") : "0"]);
  }
  const keepMerge = ([r1, , r2]: [number, number, number, number]) => r2 < spec.bodyFrom || r1 >= spec.tailFrom;
  const merges = tpl.merges.filter(keepMerge).map(([r1, c1, r2, c2]): [number, number, number, number] => [shift(r1), c1, shift(r2), c2]);
  const heights: Record<string, number> = {};
  for (const [k, h] of Object.entries(tpl.heights)) {
    const r = Number(k);
    if (r < spec.bodyFrom) heights[k] = h;
    else if (r >= spec.tailFrom) heights[String(r + delta)] = h;
  }
  const bodyH = tpl.heights[String(spec.variants[spec.variants.length - 1].first)];
  if (bodyH) for (let r = spec.bodyFrom; r < tail; r++) heights[String(r)] = bodyH;
  return {
    ...tpl,
    rows: tpl.rows + delta,
    cells,
    merges,
    heights,
    hiddenCols: spec.hiddenCols,
    inputCols: spec.inputCols,
    hiddenRows: tpl.hiddenRows.filter((r) => r < spec.bodyFrom || r >= spec.tailFrom).map(shift),
  };
}

/** Nguồn số của tờ: mỗi máy × chỉ tiêu một ô cả tháng (khoá "id|đơn vị|máy"), cộng hằng số định mức / hệ số điền sẵn. */
export function rowDynSources(spec: RowDynSpec, groups: RowGroup[]): SourcesConfig {
  if (spec.vt) return vtSources(spec.vt, groups);
  const items: SheetSource[] = [];
  const constant = (row: number, col: number, value: number): SheetSource => ({ id: `const-${row}-${col}`, row, col, value, measure: "trips", filters: NO_FILTERS });
  for (const p of rowPositions(spec, groups).groups) {
    const v = variantOf(spec, p.g.name);
    for (const [c, value] of Object.entries(v.groupValues?.(p.g.name) ?? {})) items.push(constant(p.group, Number(c), value));
    p.g.machines.forEach((m, i) => {
      const row = p.first + i;
      for (const b of v.binds) items.push({ id: `${b.id}|${spec.unit}|${m}`, row, col: b.col, measure: b.measure, filters: { ...filtersOf(spec, b), excavators: [m, `${m}.`] } });
      for (const [c, value] of Object.entries(v.machineValues?.(m, p.g.name) ?? {})) items.push(constant(row, Number(c), value));
    });
  }
  return { ...EMPTY_SOURCES, dayCol: 1, items };
}

const cleanInfo = (raw: unknown): { info?: Record<string, string> } => {
  if (!raw || typeof raw !== "object") return {};
  const info = Object.fromEntries(Object.entries(raw as Record<string, unknown>).filter(([, v]) => typeof v === "string") as [string, string][]);
  return Object.keys(info).length ? { info } : {};
};

/** Bố cục đã lưu kèm bản (data.rowLayout) — đọc lại an toàn. */
export function cleanRowLayout(raw: unknown): RowGroup[] | null {
  if (!Array.isArray(raw)) return null;
  const out = raw
    .filter((g): g is { name: unknown; machines: unknown } => !!g && typeof g === "object")
    .map((g) => ({ name: String(g.name ?? ""), machines: Array.isArray(g.machines) ? g.machines.map(String).filter(Boolean) : [], ...cleanInfo((g as { info?: unknown }).info) }))
    .filter((g) => g.name && g.machines.length);
  return out.length ? out : null;
}
