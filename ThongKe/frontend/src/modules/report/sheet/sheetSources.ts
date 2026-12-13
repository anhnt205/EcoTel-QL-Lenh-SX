/**
 * Nguồn số liệu tự động cho báo cáo dạng bảng tính (2026-12-12): người dùng khai "cột X của bảng lấy chỉ tiêu Y, lọc theo …", máy chủ cộng theo NGÀY
 * từ kết quả tính sản lượng, bảng điền vào đúng hàng ngày. Ô đã điền tự động vẫn gõ đè tay được (số gõ tay thắng).
 */
import { evaluator, prepare, type Overrides, type SheetModel } from "./sheetModel";

export type Measure = "trips" | "totalM3" | "totalTon" | "totalTkm" | "surveyM3" | "surveyTon" | "surveyTkm" | "fuelCurrentNorm" | "fuelBase";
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
}
export const NO_FILTERS: SourceFilters = { units: [], classes: [], products: [], loadingIds: [], unloadingIds: [], areaIds: [], cargoIds: [], excavators: [] };

export interface SheetSource {
  id: string;
  /** cột của bảng (1 = A) nhận số */
  col: number;
  measure: Measure;
  filters: SourceFilters;
}
/** Bộ lọc CHUNG cho mọi cột số liệu tự động (như dãy ô lọc phía trên các báo cáo khác); trống = không lọc. */
export interface GlobalFilters {
  loadingIds: number[];
  unloadingIds: number[];
  areaIds: number[];
  cargoIds: number[];
}
export const NO_GLOBAL: GlobalFilters = { loadingIds: [], unloadingIds: [], areaIds: [], cargoIds: [] };
export interface SourcesConfig {
  /** cột chứa số ngày (1..31); mặc định cột A */
  dayCol: number;
  items: SheetSource[];
  global: GlobalFilters;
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
export function effectiveFilters(cfg: SourcesConfig, s: SheetSource): SourceFilters {
  const g = cfg.global;
  return {
    ...s.filters,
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
        filters: { units: strs(f.units), classes: strs(f.classes), products: strs(f.products), loadingIds: nums(f.loadingIds), unloadingIds: nums(f.unloadingIds), areaIds: nums(f.areaIds), cargoIds: nums(f.cargoIds), excavators: strs(f.excavators) },
      };
    })
    .filter((s): s is SheetSource => s !== null);
  const g = (o.global && typeof o.global === "object" ? o.global : {}) as Partial<Record<keyof GlobalFilters, unknown>>;
  return { dayCol, items, global: { loadingIds: nums(g.loadingIds), unloadingIds: nums(g.unloadingIds), areaIds: nums(g.areaIds), cargoIds: nums(g.cargoIds) } };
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
    const perDay = values[s.id];
    if (!perDay) continue;
    for (const [r, day] of rows) {
      const v = perDay[String(day)];
      if (typeof v === "number" && Number.isFinite(v)) out[`${r},${s.col}`] = Math.round(v * 1e6) / 1e6;
    }
  }
  return out;
}

/** Tên cột lấy từ các hàng đầu bảng (kể cả ô gộp): tối đa 3 dòng chữ khác nhau, từ trên xuống. */
export function headerLabel(model: SheetModel, col: number): string {
  const p = prepare(model);
  const textOf = (r: number): string => {
    let rec = p.tpl.get(r * 4096 + col);
    if (!rec || rec[3] !== "t") {
      const m = model.merges.find(([r1, c1, r2, c2]) => r >= r1 && r <= r2 && col >= c1 && col <= c2);
      rec = m ? p.tpl.get(m[0] * 4096 + m[1]) : undefined;
    }
    return rec && rec[3] === "t" ? String(rec[4]).replace(/\s+/g, " ").trim() : "";
  };
  const seen: string[] = [];
  for (let r = 1; r < model.dataStart; r++) {
    const t = textOf(r);
    if (t && !seen.includes(t)) seen.push(t);
  }
  return seen.slice(-3).join(" › ");
}
