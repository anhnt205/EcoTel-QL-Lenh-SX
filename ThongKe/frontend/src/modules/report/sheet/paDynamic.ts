/**
 * Tờ PA — THEO DÕI XÚC ĐẤT PA tự sinh cột theo tháng (chủ dự án 2026-12-23):
 *  - "khai thác 3, 1 thì đổ tên như danh mục ấy" → tên nhóm cột = tên đơn vị trong danh mục phòng ban (CTKT3 = "Công trường Khai thác 3");
 *  - "cái này sẽ dựa theo tháng ấy có dữ liệu đơn vị khai thác nào thì đổ số liệu ra" → mỗi đơn vị máy xúc có chuyến vào vỉa đuôi .PA trong
 *    tháng là một nhóm cột; trong nhóm là các máy xúc có số, rồi cột TỔNG của đơn vị; cuối bảng TỔNG chung;
 *  - "bạn sẽ chỉ cho chọn đơn vị và máy xúc thôi" → người dùng chỉ chọn Đơn vị / Máy xúc (trống = tất cả); vỉa đuôi .PA cố định.
 * Máy chủ trả số theo cặp đơn vị × máy (nguồn split, khoá "pa|CTKT1|P17"); cỡ chữ theo chuẩn chung (PT.colHead / PT.body).
 *
 * Cùng cách cho THEO DÕI XÚC BÙN MOONG - CN (2026-12-23, chủ dự án: "form tôi đưa cho bạn là mẫu thôi nhé, ví dụ tháng ấy có số liệu nào có máy nào
 * thì bạn phải hiển thị hết ra"): nhóm vỉa đuôi .BUN + chủng loại hàng có chữ CN, chọn sẵn Đơn vị Khai thác 1, 3; Nhóm vỉa / Chủng loại hàng là
 * ô chọn trong danh mục (chọn sẵn theo mẫu, bỏ bớt / lọc thêm được).
 */
import { PT } from "@/lib/paperHeading";
import { colLetter, type CellRec, type CellStyle, type SheetModel } from "./sheetModel";
import { EMPTY_SOURCES, NO_FILTERS, type SourceFilters, type SourcesConfig, type SourceValues } from "./sheetSources";

export const PA_CODE = "KSX-P-A";
export const BUN_CODE = "KSX-BUN-MOONG-CN";
export const PA_SPLIT_ID = "pa";
const PA_FILTERS: SourceFilters = { ...NO_FILTERS, loadingSuffix: ".PA" };

/** Tờ tự sinh cột theo đơn vị × máy xúc có số trong tháng. */
export interface DynSpec {
  /** lọc cố định của tờ (dạng chữ: vỉa có đuôi, chủng loại có chữ) */
  filters: SourceFilters;
  /** Đơn vị luôn có trong ô chọn Đơn vị (bùn moong: Khai thác 1, 2, 3); trống = mọi đơn vị quản lý máy xúc trong danh mục */
  units: string[];
  /** cho chọn Nhóm vỉa + Chủng loại hàng trong danh mục */
  catalogPicks: boolean;
  /** dòng giải thích trên ô chọn */
  note: string;
}
export const DYN_SPECS: Record<string, DynSpec> = {
  [PA_CODE]: { filters: PA_FILTERS, units: [], catalogPicks: false, note: "mỗi đơn vị có chuyến xúc vào vỉa đuôi .PA là một nhóm cột" },
  [BUN_CODE]: {
    filters: { ...NO_FILTERS, loadingSuffix: ".BUN", cargoContains: "CN" },
    units: ["CTKT1", "CTKT2", "CTKT3"],
    catalogPicks: true,
    note: "mỗi đơn vị có chuyến xúc bùn (nhóm vỉa đuôi .BUN, chủng loại hàng có chữ CN) là một nhóm cột",
  },
};
/** Thứ tự nhóm như mẫu giấy (Khai thác 3 trước Khai thác 1); đơn vị khác xếp sau theo mã. */
const UNIT_ORDER = ["CTKT3", "CTKT1", "CTKT2"];

export interface PaUnit {
  code: string;
  name: string;
  machines: string[];
}
/**
 * Đơn vị / máy xúc người dùng chọn (2026-12-23: ô chọn đổ đủ danh mục, "cái nào có số liệu thì tick sẵn"):
 * chưa chọn (undefined) = những đơn vị / máy có số trong tháng; [] = tất cả trong ô chọn; danh sách = đúng các mục đó.
 */
export interface PaPick {
  units?: string[];
  machines?: string[];
  /** Nhóm vỉa / Chủng loại hàng đã chọn trong danh mục; chưa có (undefined) = theo lọc chữ của mẫu */
  loadingIds?: number[];
  cargoIds?: number[];
}
export const NO_PICK: PaPick = {};
export const defaultPick = (_spec: DynSpec): PaPick => ({});

/** Lọc gửi máy chủ: lọc của mẫu, ô danh mục đã chọn thì thay cho lọc chữ tương ứng. */
export function dynFilters(spec: DynSpec, pick: PaPick): SourceFilters {
  let f: SourceFilters = { ...spec.filters };
  if (pick.loadingIds) {
    const { loadingSuffix: _l, ...rest } = f;
    f = { ...rest, loadingIds: pick.loadingIds };
  }
  if (pick.cargoIds) {
    const { cargoContains: _c, ...rest } = f;
    f = { ...rest, cargoIds: pick.cargoIds };
  }
  return f;
}

type Catalog = { id: number; code?: string | null }[];
/** Danh mục đã tải: chọn sẵn Nhóm vỉa / Chủng loại hàng khớp lọc chữ của mẫu (không khớp mục nào thì giữ lọc chữ). Không đổi → trả lại đúng pick. */
export function resolveDynPick(spec: DynSpec, pick: PaPick, cat: { loadingPoints?: Catalog; cargoTypes?: Catalog }): PaPick {
  if (!spec.catalogPicks) return pick;
  const up = (x?: string | null) => (x ?? "").trim().toUpperCase();
  let next = pick;
  const suffix = up(spec.filters.loadingSuffix);
  if (!pick.loadingIds && suffix && cat.loadingPoints?.length) {
    const ids = cat.loadingPoints.filter((p) => up(p.code).endsWith(suffix)).map((p) => p.id);
    if (ids.length) next = { ...next, loadingIds: ids };
  }
  const contains = up(spec.filters.cargoContains);
  if (!pick.cargoIds && contains && cat.cargoTypes?.length) {
    const ids = cat.cargoTypes.filter((t) => up(t.code).includes(contains)).map((t) => t.id);
    if (ids.length) next = { ...next, cargoIds: ids };
  }
  return next;
}

/** Một nguồn gửi máy chủ: tổng m3 theo lọc của tờ, tách theo đơn vị × máy xúc. */
export const paRequest = (spec: DynSpec = DYN_SPECS[PA_CODE], pick: PaPick = NO_PICK) => [{ id: PA_SPLIT_ID, measure: "totalM3", filters: dynFilters(spec, pick), split: true }];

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

/**
 * Mục của ô chọn Đơn vị / Máy xúc: đơn vị của mẫu (hoặc mọi đơn vị quản lý máy xúc trong danh mục) + đơn vị có số; trong mỗi đơn vị là mọi máy xúc
 * của danh mục + máy có số. catalog = mã đơn vị → máy (máy chủ trả machineCatalog).
 */
export function paChoices(data: PaUnit[], catalog: Record<string, string[]>, scope: string[], unitNames: Record<string, string> = {}): PaUnit[] {
  const codes = new Set<string>([...(scope.length ? scope : Object.keys(catalog).filter((k) => k)), ...data.map((u) => u.code)]);
  return [...codes]
    .map((code) => {
      const own = data.find((u) => u.code === code);
      const machines = [...new Set([...(catalog[code] ?? []), ...(own?.machines ?? [])])].sort(natural);
      return { code, name: own?.name ?? unitName(code, unitNames), machines };
    })
    .sort((a, b) => unitRank(a.code) - unitRank(b.code) || natural(a.code, b.code));
}

/** Đơn vị / máy đang chọn theo pick (chưa chọn = có số trong tháng; [] = tất cả). */
export function pickedUnits(choices: PaUnit[], pick: PaPick, data: PaUnit[] = choices): string[] {
  if (pick.units === undefined) return data.map((u) => u.code);
  return pick.units.length ? pick.units : choices.map((u) => u.code);
}
export function pickedMachines(choices: PaUnit[], pick: PaPick, data: PaUnit[] = choices): string[] {
  if (pick.machines === undefined) return [...new Set(data.flatMap((u) => u.machines))];
  return pick.machines.length ? pick.machines : [...new Set(choices.flatMap((u) => u.machines))];
}

/** Bố cục theo lựa chọn (thứ tự như ô chọn): bỏ đơn vị / máy không chọn, bỏ đơn vị không còn máy nào. Máy chọn mà tháng chưa có số vẫn thành cột (trống). */
export function paLayout(choices: PaUnit[], pick: PaPick, data: PaUnit[] = choices): PaUnit[] {
  const units = pickedUnits(choices, pick, data);
  const machines = pickedMachines(choices, pick, data);
  return choices
    .filter((u) => units.includes(u.code))
    .map((u) => ({ ...u, machines: u.machines.filter((m) => machines.includes(m)) }))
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
export function paSources(layout: PaUnit[], base: SourceFilters = PA_FILTERS): SourcesConfig {
  const { units } = paColumns(layout);
  return {
    dayCol: 1,
    global: EMPTY_SOURCES.global,
    items: units.flatMap((u) =>
      u.machines.map((m) => ({
        id: `${PA_SPLIT_ID}|${u.unit.code}|${m.machine}`,
        col: m.col,
        measure: "totalM3" as const,
        filters: { ...base, excavatorUnits: u.unit.code ? [u.unit.code] : [], excavators: [m.machine, `${m.machine}.`] },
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
  const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : undefined);
  const nums = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is number => typeof x === "number") : undefined);
  const units = strs(o.units);
  const machines = strs(o.machines);
  const loadingIds = nums(o.loadingIds);
  const cargoIds = nums(o.cargoIds);
  return { ...(units ? { units } : {}), ...(machines ? { machines } : {}), ...(loadingIds ? { loadingIds } : {}), ...(cargoIds ? { cargoIds } : {}) };
}
