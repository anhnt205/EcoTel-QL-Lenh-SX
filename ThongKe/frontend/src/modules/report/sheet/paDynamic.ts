/**
 * Tờ PA — THEO DÕI XÚC ĐẤT PA tự sinh cột theo tháng (chủ dự án 2026-12-23):
 *  - "khai thác 3, 1 thì đổ tên như danh mục ấy" → tên nhóm cột = tên đơn vị trong danh mục phòng ban (CTKT3 = "Công trường Khai thác 3");
 *  - "cái này sẽ dựa theo tháng ấy có dữ liệu đơn vị khai thác nào thì đổ số liệu ra" → mỗi đơn vị máy xúc có chuyến vào vỉa đuôi .PA trong
 *    tháng là một nhóm cột; trong nhóm là các máy xúc có số, rồi cột TỔNG của đơn vị; cuối bảng TỔNG chung;
 *  - "bạn sẽ chỉ cho chọn đơn vị và máy xúc thôi" → người dùng chỉ chọn Đơn vị / Máy xúc (trống = tất cả); vỉa đuôi .PA cố định.
 * Máy chủ trả số theo cặp đơn vị × máy (nguồn split, khoá "pa|CTKT1|P17"); cỡ chữ theo chuẩn chung (PT.colHead / PT.body).
 */
import { PT } from "@/lib/paperHeading";
import { colLetter, type CellRec, type CellStyle, type SheetModel } from "./sheetModel";
import { EMPTY_SOURCES, NO_FILTERS, type SourceFilters, type SourcesConfig, type SourceValues } from "./sheetSources";

export const PA_CODE = "KSX-P-A";
export const PA_SPLIT_ID = "pa";
const PA_FILTERS: SourceFilters = { ...NO_FILTERS, loadingSuffix: ".PA" };
/** Thứ tự nhóm như mẫu giấy (Khai thác 3 trước Khai thác 1); đơn vị khác xếp sau theo mã. */
const UNIT_ORDER = ["CTKT3", "CTKT1", "CTKT2"];

export interface PaUnit {
  code: string;
  name: string;
  machines: string[];
}
/** Đơn vị / máy xúc người dùng chọn; danh sách trống = tất cả. */
export interface PaPick {
  units: string[];
  machines: string[];
}
export const NO_PICK: PaPick = { units: [], machines: [] };

/** Một nguồn gửi máy chủ: tổng m3 vào vỉa đuôi .PA, tách theo đơn vị × máy xúc. */
export const paRequest = () => [{ id: PA_SPLIT_ID, measure: "totalM3", filters: PA_FILTERS, split: true }];

const natural = (a: string, b: string) => a.localeCompare(b, "vi", { numeric: true, sensitivity: "base" });
const unitRank = (code: string) => {
  const i = UNIT_ORDER.indexOf(code);
  return i < 0 ? UNIT_ORDER.length : i;
};

/** Các đơn vị × máy xúc có số (khác 0) trong tháng. */
export function paCombos(values: SourceValues, unitNames: Record<string, string> = {}): PaUnit[] {
  const map = new Map<string, Set<string>>();
  for (const [key, perDay] of Object.entries(values)) {
    const parts = key.split("|");
    if (parts.length !== 3 || parts[0] !== PA_SPLIT_ID || !parts[2]) continue;
    if (!Object.values(perDay ?? {}).some((v) => typeof v === "number" && v !== 0)) continue;
    const set = map.get(parts[1]) ?? new Set<string>();
    set.add(parts[2]);
    map.set(parts[1], set);
  }
  return [...map.entries()]
    .map(([code, set]) => ({ code, name: unitName(code, unitNames), machines: [...set].sort(natural) }))
    .sort((a, b) => unitRank(a.code) - unitRank(b.code) || natural(a.code, b.code));
}

export const unitName = (code: string, unitNames: Record<string, string>) => (code ? unitNames[code] || code : "(Chưa rõ đơn vị)");

/** Bố cục theo lựa chọn: bỏ đơn vị / máy không chọn, bỏ đơn vị không còn máy nào. */
export function paLayout(combos: PaUnit[], pick: PaPick): PaUnit[] {
  return combos
    .filter((u) => !pick.units.length || pick.units.includes(u.code))
    .map((u) => ({ ...u, machines: u.machines.filter((m) => !pick.machines.length || pick.machines.includes(m)) }))
    .filter((u) => u.machines.length > 0);
}

/** Cột của từng máy / TỔNG đơn vị / TỔNG chung trong tờ dựng từ bố cục. */
export function paColumns(layout: PaUnit[]) {
  let c = 2;
  const units = layout.map((u) => {
    const machines = u.machines.map((m) => ({ machine: m, col: c++ }));
    return { unit: u, machines, total: c++ };
  });
  return { units, total: c };
}

const NF = '_(* #,##0_);_(* (#,##0);_(* "-"??_);_(@_)';
const HEAD: CellStyle = { h: "center", v: "middle", w: 1, b: 1, sz: PT.colHead, bd: 15 };
const BODY: CellStyle = { h: "right", v: "middle", w: 1, b: 1, sz: PT.body, bd: 15, nf: NF };
/** kiểu ô (đánh số từ 1 như mẫu Excel) */
const STYLES: CellStyle[] = [
  HEAD, // 1 tiêu đề
  { ...HEAD, bg: "#DDD9C4" }, // 2 TỰ LÀM
  { ...HEAD, bg: "#FFC000" }, // 3 TỔNG đơn vị
  { ...HEAD, bg: "#FFFF00" }, // 4 TỔNG chung
  { ...BODY, h: "center", nf: undefined }, // 5 ngày
  BODY, // 6 số máy
  { ...BODY, bg: "#FFC000" }, // 7 TỔNG đơn vị
  { ...BODY, bg: "#FFFF00" }, // 8 TỔNG chung
  { ...BODY, h: "center", nf: undefined, fc: "#FF0000" }, // 9 chữ TỔNG
  { ...BODY, fc: "#FF0000" }, // 10 dòng TỔNG
  { ...BODY, fc: "#FF0000", bg: "#FFFF00" }, // 11 dòng TỔNG, cột TỔNG chung
];
const FIRST_DAY = 4;
const LAST_DAY = FIRST_DAY + 30;
const TOTAL_ROW = LAST_DAY + 1;

/** Tờ PA dựng từ bố cục: NGÀY | TỰ LÀM (đơn vị: máy…, TỔNG) | TỔNG; 31 dòng ngày + dòng TỔNG. */
export function buildPaModel(layout: PaUnit[]): SheetModel {
  const { units, total } = paColumns(layout);
  const cells: CellRec[] = [];
  const merges: [number, number, number, number][] = [];
  const cols = total;
  // tiêu đề 3 dòng
  cells.push([1, 1, 1, "t", "NGÀY"], [2, 1, 1], [3, 1, 1]);
  merges.push([1, 1, 3, 1]);
  if (units.length) {
    cells.push([1, 2, 2, "t", "TỰ LÀM"]);
    for (let c = 3; c < total; c++) cells.push([1, c, 2]);
    if (total - 1 > 2) merges.push([1, 2, 1, total - 1]);
  }
  for (const u of units) {
    const first = u.machines[0].col;
    // tên đơn vị trùm các máy + cột TỔNG của đơn vị (đơn vị 1 máy không bị bẻ tên thành nhiều dòng)
    cells.push([2, first, 1, "t", u.unit.name]);
    for (const m of u.machines.slice(1)) cells.push([2, m.col, 1]);
    cells.push([2, u.total, 1]);
    merges.push([2, first, 2, u.total]);
    for (const m of u.machines) cells.push([3, m.col, 1, "t", m.machine]);
    cells.push([3, u.total, 3, "t", "TỔNG"]);
  }
  cells.push([1, total, 4, "t", "TỔNG"], [2, total, 4], [3, total, 4]);
  merges.push([1, total, 3, total]);
  // dòng ngày
  for (let r = FIRST_DAY; r <= LAST_DAY; r++) {
    cells.push([r, 1, 5, "n", r - FIRST_DAY + 1]);
    for (const u of units) {
      for (const m of u.machines) cells.push([r, m.col, 6]);
      const a = colLetter(u.machines[0].col);
      const b = colLetter(u.machines[u.machines.length - 1].col);
      cells.push([r, u.total, 7, "f", `SUM(${a}${r}:${b}${r})`]);
    }
    cells.push(units.length ? [r, total, 8, "f", units.map((u) => `${colLetter(u.total)}${r}`).join("+")] : [r, total, 8]);
  }
  // dòng TỔNG
  cells.push([TOTAL_ROW, 1, 9, "t", "TỔNG"]);
  for (let c = 2; c <= total; c++) {
    const style = c === total ? 11 : 10;
    cells.push([TOTAL_ROW, c, style, "f", `SUM(${colLetter(c)}${FIRST_DAY}:${colLetter(c)}${LAST_DAY})`]);
  }
  const unitTotals = new Set(units.map((u) => u.total));
  const widths = Array.from({ length: cols }, (_, i) => (i === 0 ? 8 : i + 1 === total || unitTotals.has(i + 1) ? 12 : 10));
  const heights: Record<string, number> = { "1": 24, "2": 24, "3": 22 };
  for (let r = FIRST_DAY; r <= TOTAL_ROW; r++) heights[String(r)] = 18;
  return { rows: TOTAL_ROW, cols, dataStart: FIRST_DAY, widths, heights, hiddenCols: [], hiddenRows: [], merges, styles: STYLES, cells };
}

/** Cấu hình nguồn của tờ dựng từ bố cục — để điền số (khoá "pa|đơn vị|máy" do máy chủ trả) và để hiển thị cấu thành dữ liệu từng cột. */
export function paSources(layout: PaUnit[]): SourcesConfig {
  const { units } = paColumns(layout);
  return {
    dayCol: 1,
    global: EMPTY_SOURCES.global,
    items: units.flatMap((u) =>
      u.machines.map((m) => ({
        id: `${PA_SPLIT_ID}|${u.unit.code}|${m.machine}`,
        col: m.col,
        measure: "totalM3" as const,
        filters: { ...PA_FILTERS, excavatorUnits: u.unit.code ? [u.unit.code] : [], excavators: [m.machine, `${m.machine}.`] },
      })),
    ),
  };
}

/** Bố cục đã lưu kèm bản (data.layout) — đọc lại an toàn. */
export function cleanLayout(raw: unknown): PaUnit[] | null {
  if (!Array.isArray(raw)) return null;
  return raw
    .filter((u): u is Record<string, unknown> => !!u && typeof u === "object")
    .map((u) => ({
      code: typeof u.code === "string" ? u.code : "",
      name: typeof u.name === "string" ? u.name : String(u.code ?? ""),
      machines: Array.isArray(u.machines) ? u.machines.filter((m): m is string => typeof m === "string" && m !== "") : [],
    }))
    .filter((u) => u.machines.length > 0);
}

export function cleanPick(raw: unknown): PaPick {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  return { units: strs(o.units), machines: strs(o.machines) };
}
