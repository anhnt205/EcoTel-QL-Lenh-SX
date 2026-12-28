/**
 * Biên bản nghiệm thu nhiên liệu TỪNG XE của các PXVT (QTNL-VT1/4/5/6/9) — dựng lại 2026-12-27 theo file QTNL.xlsx chủ dự án gửi:
 *  - HÀNG tự sinh theo xe có phiếu vận tải trong tháng của đơn vị (file Excel: SORT(UNIQUE(FILTER(xe, PXVT = "VT1"))) — xếp theo chữ, CAT-94 đứng sau CAT-931);
 *    xe thêm / bớt thì bảng tự thêm / bớt dòng, Cộng + khối ký dời xuống;
 *  - Số nghiệm thu (E–K) = số trắc địa; số thống kê (L–R, cột ẩn); Ca xe = số phiếu vận tải + ca xe phục vụ (gõ tay);
 *  - Nhiên liệu theo ĐÚNG cột của bảng "tinh toan": AA = ĐMNL xe (QĐ 1828, số thống kê, BP), AB = BP × TĐ.Tkm ÷ Tkm thống kê (EB), AD = NLĐM hiện hành × cùng tỉ lệ (EG),
 *    AC = AD + AE (dầu giải trình gõ tay), AH = nhiên liệu thực tế trên phiếu vận tải, AN = ĐMNL ban đầu (EI: đất × 0,98);
 *  - cung độ ĐẤT = TĐ.Tkm ÷ TĐ.tấn (không phải ÷ m3), tính qua cột ẩn AR / AS (tấn đất nghiệm thu / thống kê).
 * Số cả tháng của từng xe lấy từ nguồn tách theo xe (splitBy "vehicle", khoá "id|PXVT1|CAT-106").
 */
import type { SheetDataResult } from "../conveyor/conveyorService";
import type { RowDynSpec, RowGroup } from "./rowDynamic";
import type { CellRec, SheetModel } from "./sheetModel";
import { EMPTY_SOURCES, NO_FILTERS, type Measure, type SheetSource, type SourceFilters, type SourcesConfig } from "./sheetSources";

export interface VtSpec {
  /** mã đơn vị quản lý xe (PXVT1…) */
  unit: string;
  /** dòng xe mẫu (dòng đầu của phần xe) */
  bodyFrom: number;
  /** dòng "Cộng:" của mẫu */
  totalRow: number;
}

/** nguồn dùng để biết xe nào có phiếu vận tải trong tháng (xe có ca nhưng chưa có chuyến vẫn lên bảng, như file Excel) */
export const VT_LIST_ID = "vt-trips";

const COL = { stt: 1, name: 2, cls: 3, cdDat: 5, m3: 6, tkm: 7, tan: 9, tkmThan: 10, sM3: 13, sTkm: 14, sTan: 16, sTkmThan: 17, ca: 26, qd: 27, eb: 28, ac: 29, eg: 30, ae: 31, af: 32, nlsd: 34, ei: 40, hTanDat: 44, hTanDatTk: 45, sCdDat: 12, caPv: 46, hCa: 47 };
const HELPER_COLS = [COL.hTanDat, COL.hTanDatTk, COL.hCa];
/** "ca xe p-v" (file Excel: cột BA) — gõ tay, hiện khi nhập, không in; cột Ca xe = ca có chuyến (hCa) + số này */
export const VT_SERVICE_COL = COL.caPv;
/** số ca có chuyến từng xe (cột phụ ẩn) */
export const VT_TRIPS_COL = COL.hCa;

const DAT = ["Đất"];
const THAN = ["Than"];
/** id nguồn, chỉ tiêu, bộ lọc phân loại, cột nhận số */
const BINDS: { id: string; measure: Measure; classes?: string[]; col: number }[] = [
  { id: "dat-m3", measure: "surveyM3", classes: DAT, col: COL.m3 },
  { id: "dat-tkm", measure: "surveyTkm", classes: DAT, col: COL.tkm },
  { id: "dat-tan", measure: "surveyTon", classes: DAT, col: COL.hTanDat },
  { id: "than-tan", measure: "surveyTon", classes: THAN, col: COL.tan },
  { id: "than-tkm", measure: "surveyTkm", classes: THAN, col: COL.tkmThan },
  { id: "tk-dat-m3", measure: "totalM3", classes: DAT, col: COL.sM3 },
  { id: "tk-dat-tkm", measure: "totalTkm", classes: DAT, col: COL.sTkm },
  { id: "tk-dat-tan", measure: "totalTon", classes: DAT, col: COL.hTanDatTk },
  { id: "tk-than-tan", measure: "totalTon", classes: THAN, col: COL.sTan },
  { id: "tk-than-tkm", measure: "totalTkm", classes: THAN, col: COL.sTkmThan },
  { id: "ca", measure: "reports", col: COL.hCa },
  { id: "qd", measure: "fuelQd", col: COL.qd },
  { id: "eb", measure: "fuelQdSurvey", col: COL.eb },
  { id: "eg", measure: "fuelCurSurvey", col: COL.eg },
  { id: "nlsd", measure: "fuelUsed", col: COL.nlsd },
  { id: "ei", measure: "fuelInitial", col: COL.ei },
];

const filtersOf = (spec: VtSpec, classes?: string[]): SourceFilters => ({ ...NO_FILTERS, units: [spec.unit], ...(classes ? { classes } : {}) });

/** Yêu cầu gửi máy chủ: mỗi chỉ tiêu một nguồn tách theo xe của đơn vị (+ nguồn danh sách xe có chuyến). */
export function vtRequest(spec: VtSpec) {
  return [
    { id: VT_LIST_ID, measure: "reports", filters: filtersOf(spec), splitBy: "vehicle" as const },
    ...BINDS.map((b) => ({ id: b.id, measure: b.measure, filters: filtersOf(spec, b.classes), splitBy: "vehicle" as const })),
  ];
}

/** Xếp theo chữ như hàm SORT của Excel (so từng ký tự: "CAT-94" đứng sau "CAT-931", trước "CAT-945"). */
const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Xe có phiếu trong tháng của đơn vị (+ "Phân loại xe" của từng xe) — một khối "Xe". */
export function vtLayout(spec: VtSpec, data?: Pick<SheetDataResult, "values" | "vehicleClasses"> | null): RowGroup[] {
  const prefix = `${VT_LIST_ID}|${spec.unit}|`;
  const names = Object.keys(data?.values ?? {})
    .filter((k) => k.startsWith(prefix))
    .map((k) => k.slice(prefix.length))
    .filter(Boolean)
    .sort(byText);
  if (!names.length) return [];
  const info: Record<string, string> = {};
  for (const n of names) {
    const cls = data?.vehicleClasses?.[`${spec.unit}|${n}`];
    if (cls) info[n] = cls;
  }
  return [{ name: "Xe", machines: names, info }];
}

const vehiclesOf = (groups: RowGroup[]) => groups.flatMap((g) => g.machines);

/** Đổi số hàng trong công thức: hàng `from` → `to`, các hàng khác theo `other` (ô có $ trước số hàng giữ nguyên). */
function remap(formula: string, map: (row: number) => number): string {
  return formula.replace(/(\$?)([A-Z]{1,3})(\$?)(\d+)(?![\d(])/g, (_m, d1: string, col: string, d2: string, row: string) => `${d1}${col}${d2}${d2 ? row : map(Number(row))}`);
}

/** Công thức có phép chia thì bọc IFERROR (xe chưa có số: không hiện lỗi chia 0) — công thức đã có IF giữ nguyên. */
const safeDiv = (f: string) => (f.includes("/") && !/\bIF/.test(f) ? `IFERROR(${f.replace(/^\+/, "")},"")` : f);

/** Tờ dựng từ mẫu Excel + danh sách xe. */
export function buildVtModel(tpl: SheetModel, spec: VtSpec, groups: RowGroup[], classes: Record<string, string> = {}): SheetModel {
  const names = vehiclesOf(groups);
  const count = Math.max(names.length, 1);
  const newTotal = spec.bodyFrom + count;
  const delta = newTotal - spec.totalRow;
  const info = Object.assign({}, ...groups.map((g) => g.info ?? {}), classes) as Record<string, string>;
  const cells: CellRec[] = [];
  for (const c of tpl.cells) if (c[0] < spec.bodyFrom) cells.push(c);

  // cột "ca xe p-v": tiêu đề theo ô tiêu đề cột Ca xe
  const caHead = tpl.merges.find(([r1, c1]) => c1 === COL.ca && r1 < spec.bodyFrom);
  const styleAt = (row: number, col: number) => tpl.cells.find((c) => c[0] === row && c[1] === col)?.[2] ?? 0;
  const headTop = caHead?.[0] ?? spec.bodyFrom - 1;
  const headBottom = caHead?.[2] ?? spec.bodyFrom - 1;
  cells.push([headTop, COL.caPv, styleAt(headTop, COL.ca), "t", "ca xe p-v"]);
  for (let r = headTop + 1; r <= headBottom; r++) cells.push([r, COL.caPv, styleAt(r, COL.ca)]);

  const body = tpl.cells.filter((c) => c[0] === spec.bodyFrom);
  names.concat(names.length ? [] : [""]).forEach((name, i) => {
    const r = spec.bodyFrom + i;
    for (const [, col, st, kind, val] of body) {
      if (col === COL.stt) cells.push(name ? [r, col, st, "n", i + 1] : [r, col, st]);
      else if (col === COL.name) cells.push(name ? [r, col, st, "t", name] : [r, col, st]);
      else if (col === COL.cls) cells.push(name && info[name] ? [r, col, st, "t", info[name]] : [r, col, st]);
      else if (kind === "f") cells.push([r, col, st, "f", safeDiv(remap(String(val), (x) => (x === spec.bodyFrom ? r : x)))]);
      else cells.push(kind === "i" ? [r, col, st, "i"] : [r, col, st]);
    }
  });

  // Cộng: SUM(X10:X50) → SUM(X<đầu>:X<cuối>); mọi hàng "Cộng" khác dời theo
  const totalMap = (x: number) => (x === spec.totalRow ? newTotal : x);
  for (const [, col, st, kind, val] of tpl.cells.filter((c) => c[0] === spec.totalRow)) {
    if (kind === "f") {
      const f = String(val).replace(/SUM\(([A-Z]+)\d+:([A-Z]+)\d+\)/g, (_m, a: string, b: string) => `SUM(${a}${spec.bodyFrom}:${b}${newTotal - 1})`);
      cells.push([newTotal, col, st, "f", safeDiv(remap(f, totalMap))]);
    } else cells.push(kind === undefined ? [newTotal, col, st] : [newTotal, col, st, kind, val]);
  }
  const sum = (col: string) => `SUM(${col}${spec.bodyFrom}:${col}${newTotal - 1})`;
  // cung độ đất dòng Cộng = TĐ.Tkm đất ÷ TĐ.tấn đất (file Excel: ô E của dòng Cộng)
  const cdAt = cells.findIndex((c) => c[0] === newTotal && c[1] === COL.cdDat);
  const cdTotal: CellRec = [newTotal, COL.cdDat, cells[cdAt]?.[2] ?? styleAt(spec.totalRow, COL.cdDat), "f", `IFERROR(G${newTotal}/${sum("AR")},"")`];
  if (cdAt >= 0) cells[cdAt] = cdTotal;
  else cells.push(cdTotal);
  cells.push([newTotal, COL.caPv, styleAt(spec.totalRow, COL.ca), "f", sum("AT")]);
  // phần dưới Cộng (ghi chú, khối ký): dời xuống
  const shift = (r: number) => (r > spec.totalRow ? r + delta : r);
  for (const [r, col, st, kind, val] of tpl.cells) {
    if (r <= spec.totalRow) continue;
    // "Ghi chú: Trong tháng có: N ca xe phục vụ" — N cộng theo cột nhập
    if (kind === "t" && /ca xe phục vụ/i.test(String(val))) {
      cells.push([r + delta, col, st, "f", `"Ghi chú: Trong tháng có: "&IF(${sum("AT")}<10,"0","")&${sum("AT")}&" ca xe phục vụ"`]);
      continue;
    }
    cells.push(kind === "f" ? [r + delta, col, st, "f", remap(String(val), shift)] : kind === undefined ? [r + delta, col, st] : [r + delta, col, st, kind, val]);
  }
  // cột phụ ẩn (tấn đất nghiệm thu / thống kê, để tính cung độ đất)
  for (let i = 0; i < names.length; i++) {
    for (const col of HELPER_COLS) cells.push([spec.bodyFrom + i, col, 0, "i"]);
    cells.push([spec.bodyFrom + i, COL.caPv, styleAt(spec.bodyFrom, COL.ca), "i"]);
  }

  const merges = tpl.merges
    .filter(([r1, , r2]) => r2 < spec.bodyFrom || r1 >= spec.totalRow)
    .map(([r1, c1, r2, c2]): [number, number, number, number] => [r1 >= spec.totalRow ? r1 + delta : r1, c1, r2 >= spec.totalRow ? r2 + delta : r2, c2]);
  const heights: Record<string, number> = {};
  for (const [k, h] of Object.entries(tpl.heights)) {
    const r = Number(k);
    if (r < spec.bodyFrom) heights[k] = h;
    else if (r >= spec.totalRow) heights[String(r + delta)] = h;
  }
  const bodyH = tpl.heights[String(spec.bodyFrom)];
  if (bodyH) for (let r = spec.bodyFrom; r < newTotal; r++) heights[String(r)] = bodyH;
  const cols = Math.max(tpl.cols, ...HELPER_COLS, COL.caPv);
  return {
    ...tpl,
    rows: tpl.rows + delta,
    cols,
    widths: Array.from({ length: cols }, (_, i) => tpl.widths[i] ?? (i + 1 === COL.caPv ? 13 : 10)),
    cells,
    merges,
    heights,
    hiddenCols: [...new Set([...tpl.hiddenCols, ...HELPER_COLS, COL.caPv])],
    inputCols: [...(tpl.inputCols ?? []), COL.caPv],
    hiddenRows: tpl.hiddenRows.filter((r) => r < spec.bodyFrom || r > spec.totalRow).map(shift),
  };
}

/** Số gõ tay trên dòng xe, ghi theo TÊN XE: { "Volvo-01": { "46": 1 } } — xe thêm / bớt làm dòng dời thì số vẫn theo đúng xe. */
export type VtInputs = Record<string, Record<string, string | number>>;

export function vtInputsByName(cells: Record<string, string | number>, names: string[], bodyFrom: number): VtInputs {
  const out: VtInputs = {};
  for (const [key, value] of Object.entries(cells)) {
    const [r, c] = key.split(",");
    const name = names[Number(r) - bodyFrom];
    if (name) (out[name] ??= {})[c] = value;
  }
  return out;
}

/** Bản lưu → ô của tờ đang có các xe `names`: ô trên dòng xe lấy theo tên, ô ngoài vùng xe giữ nguyên. */
export function vtCellsFromNames(saved: Record<string, string | number>, inputs: VtInputs, names: string[], savedCount: number, bodyFrom: number): Record<string, string | number> {
  const end = bodyFrom + Math.max(savedCount, names.length);
  const out: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(saved)) {
    const r = Number(key.split(",")[0]);
    if (r < bodyFrom || r >= end) out[key] = value;
  }
  names.forEach((name, i) => {
    for (const [c, value] of Object.entries(inputs[name] ?? {})) out[`${bodyFrom + i},${c}`] = value;
  });
  return out;
}

/** Nguồn số của tờ: mỗi xe × chỉ tiêu một ô cả tháng, cộng các công thức riêng của biểu. */
export function vtSources(spec: VtSpec, groups: RowGroup[]): SourcesConfig {
  const items: SheetSource[] = [];
  vehiclesOf(groups).forEach((name, i) => {
    const row = spec.bodyFrom + i;
    for (const b of BINDS)
      items.push({ id: `${b.id}|${spec.unit}|${name}`, row, col: b.col, measure: b.measure, filters: { ...filtersOf(spec, b.classes), vehicles: [name] } });
    const calc = (col: number, formula: string) => items.push({ id: `vt-${row}-f${col}`, row, col, measure: "trips", filters: NO_FILTERS, formula });
    calc(COL.cdDat, `IF(AR${row}=0,"",G${row}/AR${row})`); // cung độ đất = TĐ.Tkm ÷ TĐ.tấn
    calc(COL.sCdDat, `IF(AS${row}=0,"",N${row}/AS${row})`);
    calc(COL.ca, `AU${row}+AT${row}`); // Ca xe = ca có chuyến + ca xe phục vụ
    calc(COL.ac, `AD${row}+AE${row}`); // NLĐM hiện hành = EG + dầu giải trình (AE gõ tay)
    calc(COL.af, `AD${row}`); // NLĐM điều chỉnh (chưa có giải trình) = EE = EG × hệ số tháng (hệ số = 1)
  });
  return { ...EMPTY_SOURCES, dayCol: 1, items };
}

const NOTE =
  "Xe theo số có phiếu vận tải trong tháng của đơn vị, xếp theo tên xe. Ca xe = số phiếu vận tải + ca xe phục vụ (bấm nút \"Nhập ca xe phục vụ\" hoặc gõ ở cột \"ca xe p-v\"). Số nghiệm thu (E–K) = số trắc địa; TỔNG NLĐM = ĐMNL × (TĐ.Tkm ÷ Tkm thống kê) từng chuyến; NLĐM hiện hành = NLĐM nghiệm thu + dầu giải trình (AE, gõ tay); Nhiên liệu sử dụng = số lít trên phiếu vận tải (tháng có file Excel: nạp theo file).";

const specFor = (unit: string, totalRow: number): RowDynSpec => ({
  unit,
  vt: { unit, bodyFrom: 10, totalRow },
  totalRow,
  bodyFrom: 10,
  tailFrom: totalRow + 1,
  keepText: [],
  hiddenCols: [],
  inputCols: [],
  variants: [],
  groupOf: () => "Xe",
  order: [],
  note: NOTE,
});

/** Các biểu QTNL (mã đầu báo cáo → thông số): vị trí dòng "Cộng:" của từng sheet trong file QTNL.xlsx. */
export const VT_ROW_SPECS: Record<string, RowDynSpec> = {
  "NLTH-QTNL-VT1": specFor("PXVT1", 52),
  "NLTH-QTNL-VT4": specFor("PXVT4", 53),
  "NLTH-QTNL-VT5": specFor("PXVT5", 52),
  "NLTH-QTNL-VT6": specFor("PXVT6", 52),
  "NLTH-QTNL-VT9": specFor("PXVT9", 55),
};
