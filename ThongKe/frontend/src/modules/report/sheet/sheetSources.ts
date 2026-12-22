/**
 * Nguồn số liệu tự động cho báo cáo dạng bảng tính (2026-12-12): người dùng khai "cột X của bảng lấy chỉ tiêu Y, lọc theo …", máy chủ cộng theo NGÀY
 * từ kết quả tính sản lượng, bảng điền vào đúng hàng ngày. Ô đã điền tự động vẫn gõ đè tay được (số gõ tay thắng).
 */
import { evaluator, prepare, tableBox, type Overrides, type SheetModel } from "./sheetModel";
import { VT_ROWS, VT_TOTAL_ROW } from "./vtRows";
import { vcnbSources } from "./vcnbModel";

export type Measure = "trips" | "totalM3" | "totalTon" | "totalTkm" | "surveyM3" | "surveyTon" | "surveyTkm" | "fuelCurrentNorm" | "fuelBase" | "reports" | "fuelUsed" | "fuelExcavator";
export const MEASURES: { key: Measure; label: string }[] = [
  { key: "trips", label: "Số chuyến" },
  { key: "totalM3", label: "Tổng m3" },
  { key: "totalTon", label: "Tổng KLVC (tấn)" },
  { key: "totalTkm", label: "Tổng Tkm" },
  { key: "surveyM3", label: "TĐ.Tổng m3 (trắc địa)" },
  { key: "surveyTon", label: "TĐ.Tổng KLVC (tấn)" },
  { key: "surveyTkm", label: "TĐ.Tổng Tkm" },
  { key: "fuelCurrentNorm", label: "NLĐM hiện hành" },
  { key: "fuelBase", label: "NL tiêu hao theo ĐM (lít)" },
  { key: "reports", label: "Số ca xe (số phiếu vận tải)" },
  { key: "fuelUsed", label: "Nhiên liệu thực tế đã dùng (lít)" },
  { key: "fuelExcavator", label: "Nhiên liệu máy xúc thực hiện (lít) — màn Nhiên liệu máy xúc" },
];

/** Danh sách rỗng = không lọc theo chiều đó. */
export interface SourceFilters {
  units: string[];
  classes: string[];
  products: string[];
  loadingIds: number[];
  unloadingIds: number[];
  areaIds: number[];
  cargoIds: number[];
  excavators: string[];
  /** Đơn vị quản lý của máy xúc (CTKT1/2/3…) */
  excavatorUnits: string[];
  /** Chủng loại hàng có MÃ kết thúc bằng chuỗi này (vd "CN"); trống = không lọc */
  cargoSuffix: string;
  /** Chủng loại hàng có MÃ CHỨA chuỗi này ở bất kỳ đâu (vd "CN": Nomin.CN, B.TRON.CN.PA); trống = không lọc */
  cargoContains?: string;
  /** Vỉa (nơi nhận tải) có MÃ KẾT THÚC bằng chuỗi này (vd ".PA": 10.ĐCS.PA, không lấy .PA.BUN); trống = không lọc (PA 2026-12-22) */
  loadingSuffix?: string;
  /** Chỉ lấy nơi dỡ tải có MÃ trong danh sách (vd bãi thải: BangNau., Khe Chàm.); trống = không lọc (VCNB 2026-12-23) */
  unloadingCodes?: string[];
  /** "Vỉa" = nơi nhận tải có MÃ chứa chuỗi này (vd ".PA"); trống = không lọc */
  loadingContains: string;
  /** Chỉ lấy chủng loại hàng có MÃ trong danh sách (vd bùn: DBTron, B.TRON); trống = không lọc */
  cargoCodes: string[];
  /** Loại các chủng loại hàng có MÃ trong danh sách (vd Đất trừ bùn); trống = không loại */
  excludeCargoCodes: string[];
  /** Xe (TÊN thiết bị, vd "CAT-103") — chỉ các xe này; trống = không lọc */
  vehicles: string[];
  /** Chuyến ngày mưa: "yes" = chỉ chuyến đánh dấu ngày mưa, "no" = chỉ chuyến không mưa; trống = không lọc */
  rainy: string;
}
export const NO_FILTERS: SourceFilters = { units: [], classes: [], products: [], loadingIds: [], unloadingIds: [], areaIds: [], cargoIds: [], excavators: [], excavatorUnits: [], cargoSuffix: "", loadingContains: "", cargoCodes: [], excludeCargoCodes: [], vehicles: [], rainy: "" };

export interface SheetSource {
  id: string;
  /** cột của bảng (1 = A) nhận số */
  col: number;
  measure: Measure;
  filters: SourceFilters;
  /** Có = số CẢ THÁNG đặt vào đúng hàng này (biểu theo thiết bị: mỗi hàng một máy), thay vì điền từng ngày */
  row?: number;
  /** Có (cùng với row) = hằng số điền sẵn (định mức, hệ số…), không gọi máy chủ; người dùng vẫn gõ đè được */
  value?: number;
  /** Có (cùng với row) = ô CÔNG THỨC điền sẵn (không gọi máy chủ), vd cung độ = Tkm / m3; không có dấu "=" ở đầu */
  formula?: string;
}
/** Bộ lọc CHUNG cho mọi cột số liệu tự động (như dãy ô lọc phía trên các báo cáo khác); trống = không lọc. */
/** Trường lọc thêm kiểu "báo cáo động" (2026-12-21): chọn trường rồi tick giá trị; áp cho mọi cột số liệu tự động. */
export type ExtraDim = "units" | "classes" | "products" | "excavators" | "excavatorUnits";
export const EXTRA_DIMS: { id: ExtraDim; label: string }[] = [
  { id: "units", label: "PXVT (mã phòng ban của xe)" },
  { id: "classes", label: "Loại hàng (Đất / Than)" },
  { id: "products", label: "Sản phẩm nghiệm thu" },
  { id: "excavators", label: "Máy xúc" },
  { id: "excavatorUnits", label: "Đơn vị quản lý máy xúc" },
];
export interface GlobalFilters {
  loadingIds: number[];
  unloadingIds: number[];
  areaIds: number[];
  cargoIds: number[];
  /** trường lọc thêm đã chọn: id trường → các giá trị lấy vào báo cáo; mảng rỗng = đã thêm trường nhưng chưa lọc */
  extra?: Partial<Record<ExtraDim, string[]>>;
}
export const NO_GLOBAL: GlobalFilters = { loadingIds: [], unloadingIds: [], areaIds: [], cargoIds: [] };
export interface SourcesConfig {
  /** cột chứa số ngày (1..31); mặc định cột A */
  dayCol: number;
  items: SheetSource[];
  global: GlobalFilters;
  /** Báo cáo có cột tự thêm (FLEX_COLUMNS): cột mốc của mẫu → tiêu đề từng cột của nhóm (cột đầu là cột của mẫu); không có = như mẫu */
  columns?: Record<string, string[]>;
}
export const EMPTY_SOURCES: SourcesConfig = { dayCol: 1, items: [], global: NO_GLOBAL };

/** Giao của danh sách riêng và chung: trống = không lọc; giao rỗng = không khớp gì (id -1). */
const both = (own: number[], g: number[]): number[] => {
  if (!g.length) return own;
  if (!own.length) return g;
  const hit = own.filter((x) => g.includes(x));
  return hit.length ? hit : [-1];
};
/** Bộ lọc thực tế gửi máy chủ cho một nguồn = bộ lọc riêng của cột ∩ bộ lọc chung. */
/** Giao hai danh sách chữ: trống = không lọc; giao rỗng = không khớp gì. */
const bothStr = (own: string[], g: string[] | undefined): string[] => {
  if (!g || !g.length) return own;
  if (!own.length) return g;
  const low = g.map((x) => x.toLowerCase());
  const hit = own.filter((x) => low.includes(x.toLowerCase()));
  return hit.length ? hit : ["\u0000"];
};
export function effectiveFilters(cfg: SourcesConfig, s: SheetSource): SourceFilters {
  const g = cfg.global;
  return {
    ...s.filters,
    ...Object.fromEntries(EXTRA_DIMS.map(({ id }) => [id, bothStr(s.filters[id], g.extra?.[id])])),
    loadingIds: both(s.filters.loadingIds, g.loadingIds),
    unloadingIds: both(s.filters.unloadingIds, g.unloadingIds),
    areaIds: both(s.filters.areaIds, g.areaIds),
    cargoIds: both(s.filters.cargoIds, g.cargoIds),
  };
}

/** Giá trị trả về của máy chủ: mã nguồn → (ngày → số) */
export type SourceValues = Record<string, Record<string, number>>;

const strs = (x: unknown) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === "string") : []);
const nums = (x: unknown) => (Array.isArray(x) ? x.filter((n): n is number => typeof n === "number") : []);

/** Đọc lại cấu hình đã lưu (localStorage / bản lưu) — bỏ mục hỏng, không bao giờ ném lỗi. */
export function cleanSources(v: unknown): SourcesConfig {
  const o = (v && typeof v === "object" ? v : {}) as Partial<Record<keyof SourcesConfig, unknown>>;
  const dayCol = typeof o.dayCol === "number" && o.dayCol >= 1 ? Math.floor(o.dayCol) : 1;
  const items = (Array.isArray(o.items) ? o.items : [])
    .map((x): SheetSource | null => {
      const s = x as Partial<Record<keyof SheetSource, unknown>> | null;
      if (!s || typeof s.id !== "string" || typeof s.col !== "number" || !MEASURES.some((m) => m.key === s.measure)) return null;
      const f = (s.filters ?? {}) as Partial<Record<keyof SourceFilters, unknown>>;
      return {
        id: s.id,
        col: Math.floor(s.col),
        measure: s.measure as Measure,
        ...(typeof s.row === "number" && s.row >= 1 ? { row: Math.floor(s.row) } : {}),
        ...(typeof s.value === "number" && Number.isFinite(s.value) ? { value: s.value } : {}),
        ...(typeof s.formula === "string" && s.formula.trim() ? { formula: s.formula.trim() } : {}),
        filters: { units: strs(f.units), classes: strs(f.classes), products: strs(f.products), loadingIds: nums(f.loadingIds), unloadingIds: nums(f.unloadingIds), areaIds: nums(f.areaIds), cargoIds: nums(f.cargoIds), excavators: strs(f.excavators), excavatorUnits: strs(f.excavatorUnits), cargoSuffix: typeof f.cargoSuffix === "string" ? f.cargoSuffix.trim() : "", ...(typeof f.cargoContains === "string" && f.cargoContains.trim() ? { cargoContains: f.cargoContains.trim() } : {}), ...(typeof f.loadingSuffix === "string" && f.loadingSuffix.trim() ? { loadingSuffix: f.loadingSuffix.trim() } : {}), ...(strs(f.unloadingCodes).length ? { unloadingCodes: strs(f.unloadingCodes) } : {}), loadingContains: typeof f.loadingContains === "string" ? f.loadingContains.trim() : "", cargoCodes: strs(f.cargoCodes), excludeCargoCodes: strs(f.excludeCargoCodes), vehicles: strs(f.vehicles), rainy: f.rainy === "yes" || f.rainy === "no" ? f.rainy : "" },
      };
    })
    .filter((s): s is SheetSource => s !== null);
  const g = (o.global && typeof o.global === "object" ? o.global : {}) as Partial<Record<keyof GlobalFilters, unknown>>;
  const ex = (g.extra && typeof g.extra === "object" ? g.extra : {}) as Record<string, unknown>;
  const extra = Object.fromEntries(EXTRA_DIMS.filter(({ id }) => Array.isArray(ex[id])).map(({ id }) => [id, strs(ex[id])]));
  const colsRaw = (o.columns && typeof o.columns === "object" ? o.columns : {}) as Record<string, unknown>;
  const columns = Object.fromEntries(Object.entries(colsRaw).filter(([k, v]) => /^\d+$/.test(k) && Array.isArray(v) && v.length > 0).map(([k, v]) => [k, (v as unknown[]).map((t) => (typeof t === "string" ? t : ""))]));
  return { dayCol, items, global: { loadingIds: nums(g.loadingIds), unloadingIds: nums(g.unloadingIds), areaIds: nums(g.areaIds), cargoIds: nums(g.cargoIds), ...(Object.keys(extra).length ? { extra } : {}) }, ...(Object.keys(columns).length ? { columns } : {}) };
}

export const newSourceId = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Hàng ngày của bảng: hàng từ dataStart có số nguyên 1..số ngày của tháng ở cột ngày → ngày đó. */
export function dayRows(model: SheetModel, dayCol: number, year: number, month: number): Map<number, number> {
  const days = new Date(year, month, 0).getDate();
  const get = evaluator(prepare(model), {}, year, month);
  const out = new Map<number, number>();
  for (let r = model.dataStart; r <= model.rows; r++) {
    const v = get(r, dayCol);
    if (typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= days) out.set(r, v);
  }
  return out;
}

/** Ô điền tự động: khóa "hàng,cột" → số. Ngày không có số liệu thì để trống. */
export function boundCells(model: SheetModel, config: SourcesConfig, values: SourceValues, year: number, month: number): Overrides {
  const rows = dayRows(model, config.dayCol, year, month);
  const out: Overrides = {};
  for (const s of config.items) {
    if (s.row != null && s.formula) {
      out[`${s.row},${s.col}`] = `=${s.formula}`;
      continue;
    }
    if (s.row != null && s.value != null) {
      out[`${s.row},${s.col}`] = s.value;
      continue;
    }
    const perDay = values[s.id];
    if (!perDay) continue;
    if (s.row != null) {
      // biểu theo thiết bị: cộng cả tháng vào đúng hàng của máy
      const nums = Object.values(perDay).filter((v) => typeof v === "number" && Number.isFinite(v));
      if (nums.length) out[`${s.row},${s.col}`] = Math.round(nums.reduce((a, b) => a + b, 0) * 1e6) / 1e6;
      continue;
    }
    for (const [r, day] of rows) {
      const v = perDay[String(day)];
      if (typeof v === "number" && Number.isFinite(v)) out[`${r},${s.col}`] = Math.round(v * 1e6) / 1e6;
    }
  }
  return out;
}

/**
 * Tên cột lấy từ các hàng đầu bảng (kể cả ô gộp): tối đa 3 dòng chữ khác nhau, từ trên xuống.
 * 2026-12-22 (PA: "biểu diễn dễ hiểu hơn"; "Đất đá bốc xúc toàn công ty là tên báo cáo đó"): chỉ đọc các dòng đầu BẢNG (bỏ dòng tên công ty / đơn vị
 * phía trên), và bỏ ô tiêu đề gộp rộng gần nửa bảng trở lên — đó là tên báo cáo, không phải tên nhóm cột.
 */
export function headerLabel(model: SheetModel, col: number): string {
  const p = prepare(model);
  const box = tableBox(model);
  const top = box?.top ?? 1;
  const wide = (c1: number, c2: number) => !!box && c2 - c1 + 1 >= Math.max(4, (box.right - box.left + 1) * 0.4);
  const textOf = (r: number): string => {
    let rec = p.tpl.get(r * 4096 + col);
    if (!rec || rec[3] !== "t") {
      const m = model.merges.find(([r1, c1, r2, c2]) => r >= r1 && r <= r2 && col >= c1 && col <= c2);
      rec = m && !wide(m[1], m[3]) ? p.tpl.get(m[0] * 4096 + m[1]) : undefined;
    } else {
      const own = model.merges.find(([r1, c1]) => r1 === r && c1 === col);
      if (own && wide(own[1], own[3])) rec = undefined;
    }
    return rec && rec[3] === "t" ? String(rec[4]).replace(/\s+/g, " ").trim() : "";
  };
  const seen: string[] = [];
  for (let r = top; r < model.dataStart; r++) {
    const t = textOf(r);
    if (t && !seen.includes(t)) seen.push(t);
  }
  return seen.slice(-3).join(" › ");
}

/**
 * Nguồn số liệu KHAI BÁO SẴN theo mẫu (2026-12-17, chủ dự án: "Báo cáo Khai thác … tạo form sẵn … và kéo số về"): dùng khi người dùng chưa khai nguồn nào
 * cho báo cáo đó trên máy này; khai rồi thì giữ nguyên của họ.
 *  - ĐẤT SX (B, C, D = Khai thác 1 / 2 / 3): SPNT = Dat_SX, đơn vị máy xúc CTKT1 / 2 / 3, chỉ tiêu Tổng m3.
 *  - ĐẤT CN – cạp đường CN (G, H, I): SPNT = Dat_CN và chủng loại hàng có mã đuôi CN, theo đơn vị máy xúc, Tổng m3.
 *  - THAN SX (Z, AA, AB = Khai thác 1 / 2 / 3): SPNT = Than_SX, theo đơn vị máy xúc, Tổng KLVC (tấn).
 *  - Cột ĐCN-H6-CKCĐ (L) và KT3-cn-PCMB (J) để TỰ NHẬP.
 */
const KHAI_THAC_UNITS = ["CTKT1", "CTKT2", "CTKT3"];
const khaiThacSource = (id: string, col: number, measure: Measure, filters: Partial<SourceFilters>): SheetSource => ({ id, col, measure, filters: { ...NO_FILTERS, ...filters } });
/** Theo dõi xúc bùn moong CN: nhóm vỉa có đuôi .BUN, chủng loại hàng có chữ CN (chủ dự án 2026-12-23), theo máy xúc (cột J để trống). */
const BUN_COLUMNS: [number, string][] = [[2, "P11"], [3, "P21"], [5, "P29"], [6, "P30"], [7, "P27"], [8, "P9"], [9, "P18"]];
const bunItems = (): SheetSource[] =>
  BUN_COLUMNS.map(([col, code]) => khaiThacSource(`bun-${code}`, col, "totalM3", { excavatorUnits: ["CTKT1", "CTKT3"], excavators: [code, `${code}.`], loadingSuffix: ".BUN", cargoContains: "CN" }));

/**
 * Biên bản nghiệm thu nhiên liệu công trường khai thác (CTr KT-1, CT KT3 — 2026-12-21, đối chiếu file TH.NT KHAI THÁC tháng 11): mỗi hàng một máy xúc,
 * SẢN LƯỢNG cả tháng lấy từ kết quả tính (số trắc địa TĐ.m3 / TĐ.tấn) theo máy xúc và đơn vị quản lý máy:
 *  - Đất 9<F<20 = mọi đất TRỪ bùn (DBTron, B.TRON) và TRỪ Đất TCN; Bùn 9<F<20 = chủng loại hàng DBTron + B.TRON;
 *  - Đất 4<F<8 = sản phẩm Đất TCN (xít loại — máy to); Than m3 / Than NK tấn = Than SX; Than CN (m3 và tấn) = Than CN.
 * Giờ máy, nhiên liệu thực hiện (TH) do người dùng nhập (hệ thống chưa có). Định mức (lít/1000 m3…) điền sẵn theo QĐ của file tháng 11, gõ đè được.
 */
const BUN_CODES = ["DBTron", "B.TRON", "DBTron.CN", "B.TRON.CN"];
interface SanLuongCols { /** cột "NLTH" (lít thực hiện của máy xúc, từ màn Nhiên liệu máy xúc) */ fuel?: number; dat: number; bun: number; tcn: number; thanM3: number; thanTon: number; thanCnM3: number; thanCnTon: number }
const ntnlItems = (prefix: string, unit: string, cols: SanLuongCols, machines: [number, string][], constants: [number, number, number][]): SheetSource[] => {
  const mk = (tag: string, row: number, col: number, measure: Measure, code: string, f: Partial<SourceFilters>): SheetSource => ({
    id: `${prefix}-${row}-${tag}`, col, row, measure, filters: { ...NO_FILTERS, excavatorUnits: [unit], excavators: [code, `${code}.`], ...f },
  });
  const sl = machines.flatMap(([row, code]) => [
    mk("dat", row, cols.dat, "surveyM3", code, { products: ["Dat_SX", "Dat_CN"], excludeCargoCodes: BUN_CODES }),
    mk("bun", row, cols.bun, "surveyM3", code, { products: ["Dat_SX", "Dat_CN"], cargoCodes: BUN_CODES }),
    mk("tcn", row, cols.tcn, "surveyM3", code, { products: ["Dat_TCN"] }),
    mk("than-m3", row, cols.thanM3, "surveyM3", code, { products: ["Than_SX"] }),
    mk("than-t", row, cols.thanTon, "surveyTon", code, { products: ["Than_SX"] }),
    mk("cn-m3", row, cols.thanCnM3, "surveyM3", code, { products: ["Than_CN"] }),
    mk("cn-t", row, cols.thanCnTon, "surveyTon", code, { products: ["Than_CN"] }),
    ...(cols.fuel ? [mk("nlth", row, cols.fuel, "fuelExcavator", code, {})] : []),
  ]);
  const hang = constants.map(([row, col, value]): SheetSource => ({ id: `${prefix}-${row}-${col}-const`, col, row, value, measure: "trips", filters: { ...NO_FILTERS } }));
  return [...sl, ...hang];
};
/** Hằng số cho một hàng: [hàng, cột, giá trị][] từ danh sách giá trị theo thứ tự cột bắt đầu từ cột `from`. */
const run = (row: number, from: number, values: number[]): [number, number, number][] => values.map((v, i) => [row, from + i, v]);
const KT1_MACHINES: [number, string][] = [[14, "P9"], [15, "P10"], [18, "P14"], [19, "P17"], [20, "P18"], [21, "P27"], [22, "P29"], [23, "P30"], [26, "HT6"], [27, "HT7"]];
/** Hệ số thiết bị Z (cột 26) theo máy — loại A/B/C của file tháng 11. */
const KT1_Z: Record<number, number> = { 14: 1.07, 15: 1.07, 18: 1.07, 19: 1.07, 20: 1.07, 21: 1, 22: 1, 23: 0.93, 26: 1.07, 27: 1.07 };
const kt1Constants = (): [number, number, number][] => [
  ...run(11, 19, [205, 205, 195, 195, 130, 104, 42]),
  ...run(17, 19, [246, 246, 220, 220, 220, 104, 84]),
  ...run(24, 19, [205, 205, 195, 195, 130, 104, 42]),
  ...KT1_MACHINES.flatMap(([row]): [number, number, number][] => [
    [row, 26, KT1_Z[row]], [row, 51, 1], [row, 52, 1], [row, 53, 1],
    // máy PC1250 / Hitachi: lít/1000 tấn than, than CN, lít/giờ là ô nhập (máy PC2000 lấy theo dòng nhóm bằng công thức)
    ...([14, 15, 26, 27].includes(row) ? run(row, 23, [130, 104, 42]) : []),
  ]),
];
const KT3_MACHINES: [number, string][] = [[11, "P11"], [12, "P15"], [13, "P16"], [14, "P19"], [15, "P20"], [16, "P21"], [17, "P23"], [18, "P24"], [19, "P25"], [20, "P26"], [22, "P12"], [23, "P28"], [25, "HT4"]];
const kt3Constants = (): [number, number, number][] => {
  // dòng nhóm (loại máy): định mức 7 cột (AQ…AW) + hệ số điều chỉnh (AY, AZ, BA) + hệ số giờ di chuyển (BB)
  const head = (row: number, norms: number[], bb: number) => [...run(row, 43, norms), ...run(row, 51, [1, 1, 1, bb])];
  // dòng máy: định mức lấy theo dòng nhóm bằng công thức; chỉ hệ số thiết bị (AX) và hệ số điều chỉnh (AY, AZ, BA) là ô nhập
  const machine = (row: number, z: number) => run(row, 50, [z, 1, 1, 1]);
  return [
    ...head(10, [205, 205, 195, 195, 130, 104, 42], 2.1),
    ...KT3_MACHINES.filter(([r]) => r >= 11 && r <= 20).flatMap(([r]) => machine(r, 1.07)),
    // lít/1000 m3 bùn 9<F<20 (AR) của máy PC1250 loại 1,5 × 205 — ô nhập, file tháng 11 gõ 307,5 cho các máy từ dòng 12
    ...KT3_MACHINES.filter(([r]) => r >= 12 && r <= 20).map(([r]): [number, number, number] => [r, 44, 307.5]),
    ...head(21, [196, 196, 186, 186, 130, 104, 32], 2.4),
    ...machine(22, 1.07),
    // P28 (loại B): có ô nhập riêng AQ, AT, AU, AV và BB
    ...machine(23, 1), [23, 43, 196], [23, 46, 186], [23, 47, 130], [23, 48, 104], [23, 54, 2.4],
    ...head(24, [200, 200, 190, 190, 130, 104, 23], 3.4),
    ...machine(25, 1.07),
  ];
};
const ntnlKt1 = (): SourcesConfig => ({ dayCol: 1, global: NO_GLOBAL, items: ntnlItems("nt1", "CTKT1", { fuel: 38, dat: 6, tcn: 7, bun: 8, thanM3: 10, thanTon: 11, thanCnM3: 12, thanCnTon: 13 }, KT1_MACHINES, kt1Constants()) });
const ntnlKt3 = (): SourcesConfig => ({ dayCol: 1, global: NO_GLOBAL, items: ntnlItems("nt3", "CTKT3", { fuel: 22, dat: 6, bun: 7, tcn: 9, thanM3: 10, thanTon: 11, thanCnTon: 12, thanCnM3: 13 }, KT3_MACHINES, kt3Constants()) });

/** Ctr KT2 (máy xúc điện EKG / 8U / 10U9 của CTKT2): mỗi hàng một máy; Xúc Đất (D), Than NK tấn (E) và m3 (F) cả tháng theo số trắc địa. Dầu nhờn, mỡ nhập tay. */
const KT2_MACHINES: [number, string][] = [[13, "E12"], [15, "U2"], [16, "U4"], [17, "U5"], [19, "U7"], [20, "U8"], [21, "U9"]];
const ntnlKt2 = (): SourcesConfig => ({
  dayCol: 1,
  global: NO_GLOBAL,
  items: KT2_MACHINES.flatMap(([row, code]) => {
    const mk = (tag: string, col: number, measure: Measure, f: Partial<SourceFilters>): SheetSource => ({
      id: `nt2-${row}-${tag}`, col, row, measure, filters: { ...NO_FILTERS, excavatorUnits: ["CTKT2"], excavators: [code, `${code}.`], ...f },
    });
    return [mk("dat", 4, "surveyM3", { classes: ["Đất"] }), mk("than-t", 5, "surveyTon", { products: ["Than_SX"] }), mk("than-m3", 6, "surveyM3", { products: ["Than_SX"] }), mk("nlth", 8, "fuelExcavator", {})];
  }),
});

/**
 * TỔNG HỢP + DNMM: cột Sản lượng (D, m3qđ) từng máy xúc = toàn bộ TĐ.m3 (đất + than) cả tháng, giống cột TỔNG SL của Ctr KT-1 / KT2 / KT3;
 * dòng nhóm (loại máy / công trường) cộng theo danh sách máy hoặc theo đơn vị quản lý máy. Giờ, nhiên liệu, dầu mỡ nhập tay.
 */
const TONG_HOP_MACHINES: [number, string, string][] = [
  [21, "CTKT1", "P9"], [22, "CTKT1", "P10"], [24, "CTKT1", "P14"], [25, "CTKT1", "P17"], [26, "CTKT1", "P18"], [27, "CTKT1", "P27"], [28, "CTKT1", "P29"],
  [29, "CTKT1", "P30"], [32, "CTKT1", "HT6"], [33, "CTKT1", "HT7"],
  [38, "CTKT2", "E12"], [40, "CTKT2", "U2"], [41, "CTKT2", "U4"], [42, "CTKT2", "U5"], [44, "CTKT2", "U7"], [45, "CTKT2", "U8"], [46, "CTKT2", "U9"],
  [49, "CTKT3", "P11"], [50, "CTKT3", "P15"], [51, "CTKT3", "P16"], [52, "CTKT3", "P19"], [53, "CTKT3", "P20"], [54, "CTKT3", "P21"], [56, "CTKT3", "P23"],
  [57, "CTKT3", "P24"], [58, "CTKT3", "P25"], [59, "CTKT3", "P26"], [61, "CTKT3", "P12"], [62, "CTKT3", "P28"], [65, "CTKT3", "HT4"],
];
/** [hàng, đơn vị, danh sách máy] — máy trống = cả đơn vị. Dòng 18 (PC1250 CTKT1) có công thức SUM sẵn nên không điền. */
const TONG_HOP_GROUPS: [number, string, string[]][] = [
  [17, "CTKT1", []], [23, "CTKT1", ["P14", "P17", "P18", "P27", "P29", "P30"]], [30, "CTKT1", ["HT5", "HT6", "HT7"]],
  [35, "CTKT2", []], [36, "CTKT2", ["E12"]], [39, "CTKT2", ["U2", "U4", "U5", "U6", "U7", "U8"]],
  [47, "CTKT3", []], [48, "CTKT3", ["P11", "P15", "P16", "P19", "P20", "P21", "P23", "P24", "P25", "P26"]], [60, "CTKT3", ["P12", "P28"]], [64, "CTKT3", ["HT4"]],
];
const ntnlTongHop = (): SourcesConfig => {
  const mk = (row: number, unit: string, codes: string[], tag = "sl", col = 4, measure: Measure = "surveyM3"): SheetSource => ({
    id: `th-${row}-${tag}`, col, row, measure,
    filters: { ...NO_FILTERS, excavatorUnits: [unit], excavators: codes.flatMap((c) => [c, `${c}.`]) },
  });
  // cột I "Thực hiện (Lít)" = nhiên liệu máy xúc từ màn Nhiên liệu máy xúc; cột J, AH (lít/1000 đơn vị SP) là công thức sẵn của mẫu
  const fuel = (row: number, unit: string, codes: string[]) => mk(row, unit, codes, "nlth", 9, "fuelExcavator");
  // dòng 35 (CTKT2 — tổng) và 18 (PC1250 CTKT1) là công thức cộng các dòng con trong mẫu — dòng 18 mẫu để trống nên cộng ở đây
  const sum18: SheetSource = { id: "th-18-nlth", col: 9, row: 18, measure: "trips", filters: { ...NO_FILTERS }, formula: "SUM(I19:I22)" };
  return {
    dayCol: 1,
    global: NO_GLOBAL,
    items: [
      ...TONG_HOP_MACHINES.map(([row, unit, code]) => mk(row, unit, [code])), ...TONG_HOP_GROUPS.map(([row, unit, codes]) => mk(row, unit, codes)),
      ...TONG_HOP_MACHINES.map(([row, unit, code]) => fuel(row, unit, [code])), ...TONG_HOP_GROUPS.filter(([row]) => row !== 35).map(([row, unit, codes]) => fuel(row, unit, codes)), sum18,
    ],
  };
};

/**
 * Biểu QTNL-VTn (quyết toán nhiên liệu từng xe của PXVT n — mẫu "CÁC BÁO CÁO NLTH + Ngthu Vận tải"): mỗi hàng một xe (cột B = tên xe), số CẢ THÁNG:
 * Số nghiệm thu (cột E–K) = SỐ TRẮC ĐỊA (TĐ.m3 / TĐ.tấn / TĐ.Tkm) của xe, đất và than riêng; Số thống kê (L–R) = số chưa qua trắc địa;
 * TỔNG (S–Y) = số nghiệm thu; Ca xe (Z) = số phiếu vận tải; NLĐM hiện hành (AC, AD, AG, AJ) = NLĐM hiện hành của hệ thống;
 * Nhiên liệu sử dụng (AH) = nhiên liệu thực tế ghi trên phiếu vận tải; cung độ, tổng Tkm, so sánh, % là công thức; hàng "Cộng:" cộng các hàng xe.
 * Xe nào có trong hệ thống mà mẫu không có hàng thì không lên biểu (mẫu cố định hàng) — thêm hàng ở mẫu nếu cần.
 */
const L = (col: number): string => {
  let s = "";
  for (let x = col; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
};
const VT_SUM_COLS = [6, 7, 9, 10, 11, 13, 14, 16, 17, 18, 20, 21, 23, 24, 25, 26, 29, 30, 33, 34, 36];
const nlthQtnl = (vt: string): SourcesConfig => {
  const unit = `PXVT${vt.slice(2)}`;
  const items: SheetSource[] = [];
  const first = VT_ROWS[vt][0][0];
  const totalRow = VT_TOTAL_ROW[vt];
  const calc = (row: number, col: number, formula: string) => items.push({ id: `${vt}-${row}-f${col}`, col, row, measure: "trips", filters: NO_FILTERS, formula });
  // cung độ = Tkm / khối lượng, tổng Tkm = đất + than, TỔNG = số nghiệm thu, so sánh NLSD với NLĐM
  const derived = (r: number) => {
    calc(r, 5, `IFERROR(G${r}/F${r},0)`);
    calc(r, 8, `IFERROR(J${r}/I${r},0)`);
    calc(r, 11, `G${r}+J${r}`);
    calc(r, 12, `IFERROR(N${r}/M${r},0)`);
    calc(r, 15, `IFERROR(Q${r}/P${r},0)`);
    calc(r, 18, `N${r}+Q${r}`);
    for (let c = 19; c <= 25; c++) calc(r, c, `${L(c - 14)}${r}`);
    calc(r, 37, `AH${r}-AJ${r}`);
    calc(r, 38, `IFERROR(AK${r}/AJ${r}*100,0)`);
  };
  for (const [row, name] of VT_ROWS[vt]) {
    const f: SourceFilters = { ...NO_FILTERS, units: [unit], vehicles: [name] };
    const mk = (tag: string, col: number, measure: Measure, extra: Partial<SourceFilters> = {}) =>
      items.push({ id: `${vt}-${row}-${tag}`, col, row, measure, filters: { ...f, ...extra } });
    mk("dat-m3", 6, "surveyM3", { classes: ["Đất"] });
    mk("dat-tkm", 7, "surveyTkm", { classes: ["Đất"] });
    mk("than-t", 9, "surveyTon", { classes: ["Than"] });
    mk("than-tkm", 10, "surveyTkm", { classes: ["Than"] });
    mk("tk-dat-m3", 13, "totalM3", { classes: ["Đất"] });
    mk("tk-dat-tkm", 14, "totalTkm", { classes: ["Đất"] });
    mk("tk-than-t", 16, "totalTon", { classes: ["Than"] });
    mk("tk-than-tkm", 17, "totalTkm", { classes: ["Than"] });
    mk("ca", 26, "reports");
    mk("nldm", 29, "fuelCurrentNorm");
    mk("nlsd", 34, "fuelUsed");
    calc(row, 30, `AC${row}`);
    calc(row, 33, `AC${row}`);
    calc(row, 36, `AC${row}`);
    derived(row);
  }
  for (const col of VT_SUM_COLS) calc(totalRow, col, `SUM(${L(col)}${first}:${L(col)}${totalRow - 1})`);
  derived(totalRow);
  return { dayCol: 1, global: NO_GLOBAL, items };
};

/** Các PXVT theo thứ tự hàng của hai biểu tổng hợp theo đơn vị (VT1, VT3, VT4, VT5, VT6, VT7, VT9). */
const VT_UNITS = ["PXVT1", "PXVT3", "PXVT4", "PXVT5", "PXVT6", "PXVT7", "PXVT9"];

/**
 * Báo cáo chênh lệch sản lượng THAN ĐẤT giữa số thống kê và số nghiệm thu (trắc địa) theo từng PXVT (hàng 13–19, hàng 23 = Cộng):
 * C = Tkm thống kê (chưa trắc địa), D = Tkm nghiệm thu (TĐ.Tkm), E = D − C, F = E ÷ D.
 */
const chenhLechTdia = (): SourcesConfig => {
  const items: SheetSource[] = [];
  const calc = (row: number, col: number, formula: string) => items.push({ id: `cl-${row}-f${col}`, col, row, measure: "trips", filters: NO_FILTERS, formula });
  VT_UNITS.forEach((unit, i) => {
    const row = 13 + i;
    items.push({ id: `cl-${row}-tk`, col: 3, row, measure: "totalTkm", filters: { ...NO_FILTERS, units: [unit] } });
    items.push({ id: `cl-${row}-nt`, col: 4, row, measure: "surveyTkm", filters: { ...NO_FILTERS, units: [unit] } });
    calc(row, 5, `D${row}-C${row}`);
    calc(row, 6, `IFERROR(E${row}/D${row},0)`);
  });
  calc(23, 3, "SUM(C13:C19)");
  calc(23, 4, "SUM(D13:D19)");
  calc(23, 5, "D23-C23");
  calc(23, 6, "IFERROR(E23/D23,0)");
  return { dayCol: 1, global: NO_GLOBAL, items };
};

/**
 * Báo cáo xác nhận hệ số ngày mưa theo PXVT (hàng 14–20, hàng 24 = Cộng): D / E = Tkm thống kê chuyến ngày mưa / không mưa (chưa trắc địa),
 * F = D + E (nguyên thủy), H / I = TĐ.Tkm chuyến không mưa / mưa, G = H + I (sản lượng thực hiện). Chuyến ngày mưa = chuyến được đánh dấu «Ngày mưa»
 * khi nhập liệu. Số ca mưa, tỷ lệ, hệ số k, dầu bổ sung do phòng điền.
 */
const hsNgayMua = (): SourcesConfig => {
  const items: SheetSource[] = [];
  const calc = (row: number, col: number, formula: string) => items.push({ id: `hm-${row}-f${col}`, col, row, measure: "trips", filters: NO_FILTERS, formula });
  VT_UNITS.forEach((unit, i) => {
    const row = 14 + i;
    const mk = (tag: string, col: number, measure: Measure, rainy: string) =>
      items.push({ id: `hm-${row}-${tag}`, col, row, measure, filters: { ...NO_FILTERS, units: [unit], rainy } });
    mk("tk-mua", 4, "totalTkm", "yes");
    mk("tk-khong", 5, "totalTkm", "no");
    mk("td-khong", 8, "surveyTkm", "no");
    mk("td-mua", 9, "surveyTkm", "yes");
    calc(row, 6, `D${row}+E${row}`);
    calc(row, 7, `H${row}+I${row}`);
  });
  for (const col of [4, 5, 6, 7, 8, 9]) calc(24, col, `SUM(${L(col)}14:${L(col)}20)`);
  return { dayCol: 1, global: NO_GLOBAL, items };
};

export const DEFAULT_SOURCES: Record<string, () => SourcesConfig> = {
  "NLTH-CHENH-LECH-TDIA": chenhLechTdia,
  "NLTH-HS-NGAY-MUA": hsNgayMua,
  "NLTH-QTNL-VT1": () => nlthQtnl("VT1"),
  "NLTH-QTNL-VT4": () => nlthQtnl("VT4"),
  "NLTH-QTNL-VT5": () => nlthQtnl("VT5"),
  "NLTH-QTNL-VT6": () => nlthQtnl("VT6"),
  "NLTH-QTNL-VT9": () => nlthQtnl("VT9"),
  "NTNL-CTR-KT1": ntnlKt1,
  "NTNL-CT-KT3": ntnlKt3,
  "NTNL-CTR-KT2": ntnlKt2,
  "NTNL-TONG-HOP-DNMM": ntnlTongHop,
  // 2026-12-23 dựng lại theo mẫu chủ dự án gửi — xem vcnbModel.ts (mỗi PXVT một khối giống nhau, cột cố định, chỉ xem ô lọc)
  "KSX-VAN-CHUYEN-NOI-BO": () => ({ dayCol: 1, global: NO_GLOBAL, items: vcnbSources() }),
  // PA (KSX-P-A) từ 2026-12-23 tự sinh cột theo đơn vị × máy xúc có số trong tháng — xem paDynamic.ts, không còn nguồn cố định ở đây
  "KSX-BUN-MOONG-CN": () => ({ dayCol: 1, global: NO_GLOBAL, items: bunItems() }),
  // 2026-12-22 (chủ dự án: "copy biểu PA sang biểu Báo cáo khai thác"): cùng mẫu + cùng nguồn số với PA (Đất CN = chủng loại hàng có chữ CN)
  "KSX-BC-KHAI-THAC": () => ({
    dayCol: 1,
    global: NO_GLOBAL,
    items: [
      ...KHAI_THAC_UNITS.map((u, i) => khaiThacSource(`kt-datsx-${i + 1}`, 2 + i, "totalM3", { products: ["Dat_SX"], excavatorUnits: [u] })),
      ...KHAI_THAC_UNITS.map((u, i) => khaiThacSource(`kt-datcn-${i + 1}`, 7 + i, "totalM3", { products: ["Dat_CN"], cargoContains: "CN", excavatorUnits: [u] })),
      ...KHAI_THAC_UNITS.map((u, i) => khaiThacSource(`kt-than-${i + 1}`, 26 + i, "totalTon", { products: ["Than_SX"], excavatorUnits: [u] })),
    ],
  }),
};
/** Đổi hậu tố khi mẫu của báo cáo đổi hẳn bố cục: nguồn số cũ đã nhớ trên máy (theo cột của mẫu cũ) không còn dùng (PA đổi mẫu 2026-12-22). */
const SOURCES_KEY_VERSION: Record<string, string> = { "KSX-P-A": ".v3", "KSX-BC-KHAI-THAC": ".v2", "KSX-VAN-CHUYEN-NOI-BO": ".v2", "KSX-BUN-MOONG-CN": ".v2" };
/** tờ có nguồn khai sẵn chỉ còn XEM cấu thành dữ liệu (2026-12-22): hậu tố ".ro" bỏ các chỉnh sửa cũ đã nhớ trên máy, ai cũng thấy đúng cấu hình của mẫu */
export const sourcesStorageKey = (code: string) => `tk.sheet.${code}.sources${SOURCES_KEY_VERSION[code] ?? ""}${code in DEFAULT_SOURCES ? ".ro" : ""}`;
export const defaultSourcesFor = (code: string): SourcesConfig => {
  const d = DEFAULT_SOURCES[code];
  return d ? d() : EMPTY_SOURCES;
};

/**
 * Tờ theo mẫu có nguồn số khai sẵn = CỐ ĐỊNH CỘT (2026-12-22, chủ dự án: "cố định cột nhé, chỗ nào tôi bảo thêm thì mới để thêm",
 * "báo cáo động thì tùy ý"): không thêm / nhân bản / bỏ / dời cột số liệu; vẫn đổi được Số liệu và bộ lọc của từng cột.
 */
export const hasFixedColumns = (code: string) => code in DEFAULT_SOURCES;

/**
 * Đưa cấu hình (có thể đã bị sửa trên máy trước đây) về đúng bộ cột khai sẵn: cột số ngày + danh sách cột theo mẫu (toạ độ của MẪU — tờ có cột
 * tự thêm thì gọi remapSources sau); cột trùng mã giữ Số liệu + bộ lọc người dùng đã chọn, cột người dùng tự thêm bị bỏ, cột bị bỏ được trả lại.
 */
export function fixColumns(cfg: SourcesConfig, code: string): SourcesConfig {
  const d = DEFAULT_SOURCES[code]?.();
  if (!d) return cfg;
  const mine = new Map(cfg.items.map((s) => [s.id, s]));
  const items = d.items.map((s) => {
    const u = mine.get(s.id);
    return u && s.row == null && u.row == null ? { ...s, measure: u.measure, filters: u.filters } : s;
  });
  return { ...cfg, dayCol: d.dayCol, items };
}

/**
 * "Chủng loại hàng có chữ CN" → chọn sẵn trong ô danh sách Chủng loại hàng (2026-12-22, chủ dự án: "chọn mặc định những chủng loại có chữ cn đi
 * (để dạng combobox)"): cột nào đang lọc theo chữ (cargoContains) mà chưa chọn chủng loại nào thì chọn sẵn mọi chủng loại có MÃ chứa chữ đó, bỏ lọc
 * theo chữ. Danh mục chưa tải (rỗng) thì giữ nguyên. Trả lại đúng cfg nếu không đổi gì.
 */
export function resolveCargoContains(cfg: SourcesConfig, cargoTypes: { id: number; code?: string | null }[]): SourcesConfig {
  return resolveCatalogFilters(cfg, { cargoTypes });
}

type Catalog = { id: number; code?: string | null }[];
/**
 * Bộ lọc mặc định ghi bằng MÃ → chọn sẵn trong ô danh sách tương ứng khi danh mục đã tải (2026-12-23, chủ dự án: "fix sẵn mẫu biểu, ô cột, chỉ cho
 * phép người đọc lọc dữ liệu trong các cột ấy thôi, chọn mặc định theo dữ liệu tôi đưa (user có thể bỏ bớt hoặc lọc thêm)"):
 *  - chủng loại hàng có chữ (cargoContains) và mã loại hàng (cargoCodes, chỉ cột theo ngày) → Chủng loại hàng (cargoIds);
 *  - mã nơi dỡ tải (unloadingCodes) → Nơi dỡ tải (unloadingIds); nhóm vỉa có đuôi (loadingSuffix) → Nhóm vỉa (loadingIds).
 * Ô danh sách đã chọn sẵn thì giữ; không khớp mục nào trong danh mục thì giữ nguyên bộ lọc chữ (không bao giờ thành "Tất cả"). Không đổi gì → trả lại đúng cfg.
 */
export function resolveCatalogFilters(cfg: SourcesConfig, cat: { cargoTypes?: Catalog; loadingPoints?: Catalog; unloadingPoints?: Catalog }): SourcesConfig {
  const up = (x?: string | null) => (x ?? "").trim().toUpperCase();
  let changed = false;
  const items = cfg.items.map((s) => {
    let f = s.filters;
    const pick = (list: Catalog | undefined, test: (code: string) => boolean) => (list ?? []).filter((t) => test(up(t.code))).map((t) => t.id);
    const contains = up(f.cargoContains);
    if (contains && cat.cargoTypes?.length) {
      const ids = f.cargoIds.length ? f.cargoIds : pick(cat.cargoTypes, (c) => c.includes(contains));
      if (ids.length) {
        const { cargoContains: _c, ...rest } = f;
        f = { ...rest, cargoIds: ids };
      }
    }
    if (s.row == null && f.cargoCodes.length && cat.cargoTypes?.length) {
      const want = new Set(f.cargoCodes.map(up));
      const ids = f.cargoIds.length ? f.cargoIds : pick(cat.cargoTypes, (c) => want.has(c));
      if (ids.length) f = { ...f, cargoCodes: [], cargoIds: ids };
    }
    if (f.unloadingCodes?.length && cat.unloadingPoints?.length) {
      const want = new Set(f.unloadingCodes.map(up));
      const ids = f.unloadingIds.length ? f.unloadingIds : pick(cat.unloadingPoints, (c) => want.has(c));
      if (ids.length) {
        const { unloadingCodes: _u, ...rest } = f;
        f = { ...rest, unloadingIds: ids };
      }
    }
    const suffix = up(f.loadingSuffix);
    if (suffix && s.row == null && cat.loadingPoints?.length) {
      const ids = f.loadingIds.length ? f.loadingIds : pick(cat.loadingPoints, (c) => c.endsWith(suffix));
      if (ids.length) {
        const { loadingSuffix: _l, ...rest } = f;
        f = { ...rest, loadingIds: ids };
      }
    }
    if (f === s.filters) return s;
    changed = true;
    return { ...s, filters: f };
  });
  return changed ? { ...cfg, items } : cfg;
}
