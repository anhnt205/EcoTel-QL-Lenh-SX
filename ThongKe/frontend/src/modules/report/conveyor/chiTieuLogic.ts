/**
 * Báo cáo "Các chỉ tiêu khối lượng thực hiện" (2026-12-12, file Biên bản nghiệm thu CTPX, sheet T10): bảng dòng chỉ tiêu × cột đơn vị.
 * 2026-12-13: CẤU TRÚC BẢNG ĐỘNG — nhóm cột (bốc xúc / vận chuyển / thêm nhóm khác theo bất kỳ trường nào), cột trong nhóm, và các dòng
 * (đề mục / số liệu / cộng các dòng / tỉ số) đều do người dùng sửa, lưu trong doc.layout; mỗi dòng số liệu có QUY TẮC lấy số riêng.
 * Mặc định = đúng mẫu (cột Ghi chú của file). Dùng chung cho màn hình và Excel.
 */
import { NO_HIDDEN, type ConveyorDoc, type ConveyorHidden } from "./conveyorLogic";

export interface TargetRow {
  excavatorUnit: string | null;
  vehicleUnit: string | null;
  acceptanceProduct: string | null;
  loadingPoint: string | null;
  unloadingPoint: string | null;
  area: string | null;
  cargo: string | null;
  trips: number;
  totalM3: number | null;
  totalTon: number | null;
  totalTkm: number | null;
}

export type PaMode = "any" | "only" | "except";
export type UnloadMode = "any" | "conveyor" | "other";
/** Quy tắc lấy số của một dòng: các điều kiện CÙNG ĐÚNG (danh sách rỗng = không lọc). */
export interface RowRule {
  products: string[];
  /** nơi nhận tải có đuôi ".PA" (vỉa phương án) */
  pa: PaMode;
  /** nơi dỡ tải là băng tải / không phải băng tải */
  unload: UnloadMode;
  unloadings: string[];
  cargos: string[];
  areas: string[];
  /** tắt dòng: không lấy số (ví dụ "đất đá lẫn than" chưa có quy tắc) */
  off?: boolean;
}
export type Rules = Record<string, RowRule>;
const noRule = (): RowRule => ({ products: [], pa: "any", unload: "any", unloadings: [], cargos: [], areas: [] });
const rule = (products: string[], pa: PaMode = "any", unload: UnloadMode = "any", off = false): RowRule => ({ ...noRule(), products, pa, unload, ...(off ? { off } : {}) });

/** Bỏ dấu, chữ thường, ký tự lạ → "_": "Dat SX" / "dat_sx" / "ĐẤT SX" cùng một khóa. */
export const fold = (s: string | null | undefined): string =>
  (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
/** "PXVT1" → "VT1", "CTKT2" → "KT2", "CKCĐ" → "CKCD": để khớp tiêu đề cột của mẫu. */
const unitKey = (code: string | null | undefined): string => fold(code).replace(/^(px|ct)/, "").toUpperCase();
const isPa = (loading: string | null) => /\.\s*pa\s*$/i.test((loading ?? "").trim());
const isConveyor = (unloading: string | null) => /bang_?tai/.test(fold(unloading));

export function matchesRule(r: TargetRow, rl: RowRule): boolean {
  if (rl.off) return false;
  if (rl.products.length && !rl.products.some((p) => fold(p) === fold(r.acceptanceProduct))) return false;
  if (rl.pa === "only" && !isPa(r.loadingPoint)) return false;
  if (rl.pa === "except" && isPa(r.loadingPoint)) return false;
  if (rl.unload === "conveyor" && !isConveyor(r.unloadingPoint)) return false;
  if (rl.unload === "other" && isConveyor(r.unloadingPoint)) return false;
  if (rl.unloadings.length && !rl.unloadings.includes(r.unloadingPoint ?? "")) return false;
  if (rl.cargos.length && !rl.cargos.includes(r.cargo ?? "")) return false;
  if (rl.areas.length && !rl.areas.includes(r.area ?? "")) return false;
  return true;
}

/** Mô tả quy tắc cho cột Ghi chú. */
export function describeRule(rl: RowRule): string {
  if (rl.off) return "Chưa có quy tắc lấy số liệu (đang tắt)";
  const parts: string[] = [];
  if (rl.products.length) parts.push(`SP_Nghiemthu là: ${rl.products.join(", ")}`);
  if (rl.pa === "only") parts.push("Nơi nhận tải: chọn những vỉa có chữ PA ở đuôi");
  if (rl.pa === "except") parts.push("Nơi nhận tải: bỏ những vỉa có chữ PA ở đuôi");
  if (rl.unload === "conveyor") parts.push("Nơi dỡ tải: băng tải");
  if (rl.unload === "other") parts.push("Nơi dỡ tải: không phải băng tải");
  if (rl.unloadings.length) parts.push(`Nơi dỡ tải: ${rl.unloadings.join(", ")}`);
  if (rl.cargos.length) parts.push(`Chủng loại hàng: ${rl.cargos.join(", ")}`);
  if (rl.areas.length) parts.push(`Khu vực xúc: ${rl.areas.join(", ")}`);
  return parts.join("\n");
}

// ── Cấu trúc bảng (động) ─────────────────────────────────────────────────────────────────────────────────────

/** Cột chia theo trường nào của chuyến. */
export type By = "exc" | "veh" | "area" | "cargo" | "loading" | "unloading" | "product";
export const BY_LABEL: Record<By, string> = {
  exc: "Đơn vị xúc (phòng ban máy xúc)",
  veh: "PXVT (phòng ban của xe)",
  area: "Khu vực xúc",
  cargo: "Chủng loại hàng",
  loading: "Nơi nhận tải",
  unloading: "Nơi dỡ tải",
  product: "SP nghiệm thu",
};
export interface ColDef {
  id: string;
  label: string;
  /** các mã khớp (phân cách dấu phẩy); để trống = lấy theo tiêu đề cột */
  match: string;
}
export interface ColGroup {
  id: string;
  label: string;
  by: By;
  cols: ColDef[];
  /** có cột "Khác" gom giá trị không khớp cột nào (chỉ hiện khi có số) */
  other: boolean;
}
export type Measure = "m3" | "ton" | "tkm";
export type Kind = "section" | "data" | "sum" | "ratio";
export interface RowDef {
  id: string;
  tt: string;
  label: string;
  unit: string;
  level: 0 | 1 | 2;
  kind: Kind;
  /** nhóm cột mà dòng này hiện số */
  group: string;
  /** data: quy tắc + số đo lấy */
  rule?: RowRule;
  measure?: Measure;
  /** sum: các dòng được cộng; ratio: of[0] = dòng Tkm (tử số) */
  of?: string[];
  /** ratio: chia cho số đo nào của cùng quy tắc */
  per?: "ton" | "m3";
  /** chữ tự nhập theo từng cột "Chữ tự nhập" (khóa = id cột) */
  texts?: Record<string, string>;
}
/** Cột của tờ theo thứ tự trái → phải: cột cố định (TT, nội dung, ĐVT, tổng cộng, ghi chú tự động), cột chữ tự nhập, hoặc một nhóm cột số liệu. */
export type TopKind = "tt" | "label" | "unit" | "total" | "note" | "text" | "group";
export interface TopCol {
  id: string;
  kind: TopKind;
  /** tiêu đề cột (nhóm cột lấy tên của nhóm) */
  label: string;
  /** kind = group: id nhóm cột */
  group?: string;
}
export const TOP_LABEL: Record<TopKind, string> = { tt: "TT", label: "Nội dung", unit: "ĐVT", total: "Tổng cộng", note: "Ghi chú (tự ghi quy tắc)", text: "Chữ tự nhập", group: "Nhóm cột số liệu" };
export interface Layout {
  /** các cột của tờ theo thứ tự — thiếu thì dùng bố cục mẫu */
  cols: TopCol[];
  groups: ColGroup[];
  rows: RowDef[];
}

const col = (label: string, match = ""): ColDef => ({ id: `c-${fold(label) || "x"}`, label, match });
const mkData = (id: string, tt: string, label: string, unit: string, level: 0 | 1 | 2, group: string, rl: RowRule, measure: Measure): RowDef => ({ id, tt, label, unit, level, kind: "data", group, rule: rl, measure });
/** Bộ 3 dòng vận chuyển: khối lượng (tấn/m³) + Tkm + Cung độ (= Tkm ÷ tấn). */
const vehTriple = (id: string, tt: string, label: string, unit: "Tấn" | "M3", level: 1 | 2, rl: RowRule, tkmLabel = "TKM", kmLabel = "Cung độ"): RowDef[] => [
  mkData(id, tt, label, unit, level, "veh", rl, unit === "Tấn" ? "ton" : "m3"),
  mkData(`${id}-tkm`, "", tkmLabel, "TKm", level, "veh", rl, "tkm"),
  { id: `${id}-km`, tt: "", label: kmLabel, unit: "Km", level, kind: "ratio", group: "veh", of: [`${id}-tkm`], per: "ton" },
];

const defaultCols = (groupIds: string[]): TopCol[] => [
  { id: "tt", kind: "tt", label: "TT" },
  { id: "label", kind: "label", label: "NỘI DUNG" },
  { id: "unit", kind: "unit", label: "ĐVT" },
  { id: "total", kind: "total", label: "Tổng cộng" },
  ...groupIds.map((g): TopCol => ({ id: `g-${g}`, kind: "group", label: "", group: g })),
  { id: "note", kind: "note", label: "Ghi chú" },
];

export function defaultLayout(): Layout {
  return {
    cols: defaultCols(["exc", "veh"]),
    groups: [
      { id: "exc", label: "Bốc xúc", by: "exc", other: true, cols: [col("KT1"), col("KT2"), col("KT3"), col("CKCĐ"), col("STTT")] },
      { id: "veh", label: "Vận chuyển", by: "veh", other: true, cols: [col("VT1"), col("VT3"), col("VT4"), col("VT5"), col("VT6"), col("VT7"), col("VT9")] },
    ],
    rows: [
      { id: "A", tt: "A", label: "BỐC XÚC", unit: "", level: 0, kind: "section", group: "exc" },
      mkData("than", "I", "THAN NGUYÊN KHAI VỈA", "Tấn", 0, "exc", rule(["Than_SX"]), "ton"),
      { id: "dat", tt: "II", label: "ĐẤT ĐÁ", unit: "M3", level: 0, kind: "sum", group: "exc", of: ["datsx", "datpa", "datcn"] },
      mkData("datsx", "1", "Đất sản xuất", "M3", 1, "exc", rule(["Dat_SX"], "except"), "m3"),
      mkData("datpa", "2", "KL xúc đất PA", "M3", 1, "exc", rule(["Dat_SX"], "only"), "m3"),
      mkData("datcn", "3", "Đất công nghệ", "M3", 1, "exc", rule(["Dat_CN"]), "m3"),
      { id: "B", tt: "B", label: "VẬN CHUYỂN", unit: "Tkm", level: 0, kind: "sum", group: "veh", of: ["vc1-tkm", "vc2"] },
      ...vehTriple("vc1", "1", "V/c than NK lộ thiên", "Tấn", 1, rule(["Than_SX"]), "Tổng TKM Vận chuyển", "Cung độ vận chuyển"),
      { id: "vc2", tt: "2", label: "V/c đất bóc lộ thiên", unit: "Tkm", level: 0, kind: "sum", group: "veh", of: ["vc21-tkm", "vc22-tkm", "vc23-tkm"] },
      ...vehTriple("vc21", "2.1", "V/c đất SX", "M3", 1, rule(["Dat_SX"], "except")),
      ...vehTriple("vc21a", "a", "V/c đất đổ băng tải", "M3", 2, rule(["Dat_SX"], "except", "conveyor")),
      ...vehTriple("vc21b", "b", "V/c đất đổ bãi thải", "M3", 2, rule(["Dat_SX"], "except", "other")),
      ...vehTriple("vc21c", "c", "V/c đất đá lẫn than", "M3", 2, rule(["Dat_SX"], "except", "any", true)),
      ...vehTriple("vc22", "2.2", "V/c đất đá PA Sụt lún", "M3", 1, rule(["Dat_SX"], "only")),
      ...vehTriple("vc23", "2.3", "V/c đất công nghệ", "M3", 1, rule(["Dat_CN"])),
    ],
  };
}
export const DEFAULT_LAYOUT: Layout = defaultLayout();

/** Khóa quy tắc của bản lưu đợt trước (doc.rules) → id dòng. */
const LEGACY: Record<string, string> = { than: "than", datsx: "datsx", datpa: "datpa", datcn: "datcn", "vc-than": "vc1", "vc-datsx": "vc21", "vc-bt": "vc21a", "vc-bai": "vc21b", "vc-lan": "vc21c", "vc-pa": "vc22", "vc-cn": "vc23" };

const strs = (x: unknown): string[] => (Array.isArray(x) ? x.filter((v): v is string => typeof v === "string") : []);
const str = (x: unknown, d = ""): string => (typeof x === "string" ? x : d);
export function cleanRule(raw: unknown, fallback: RowRule = noRule()): RowRule {
  if (!raw || typeof raw !== "object") return fallback;
  const r = raw as Partial<RowRule>;
  return {
    products: strs(r.products),
    pa: r.pa === "only" || r.pa === "except" ? r.pa : "any",
    unload: r.unload === "conveyor" || r.unload === "other" ? r.unload : "any",
    unloadings: strs(r.unloadings),
    cargos: strs(r.cargos),
    areas: strs(r.areas),
    ...(r.off ? { off: true } : {}),
  };
}

/** Cấu trúc đã lưu (hoặc quy tắc cũ) → Layout hợp lệ; hỏng thì lùi về mặc định. */
export function mergeLayout(saved: unknown, legacyRules?: unknown): Layout {
  if (saved && typeof saved === "object" && Array.isArray((saved as Layout).groups) && Array.isArray((saved as Layout).rows)) {
    const s = saved as { groups: Partial<ColGroup>[]; rows: Partial<RowDef>[] };
    const seen = new Set<string>();
    const uid = (want: unknown, p: string) => {
      let id = str(want) || `${p}${seen.size + 1}`;
      while (seen.has(id)) id += "_";
      seen.add(id);
      return id;
    };
    const by = (b: unknown): By => (typeof b === "string" && b in BY_LABEL ? (b as By) : "exc");
    const groups: ColGroup[] = s.groups.filter((g) => g && typeof g === "object").map((g) => {
      const cseen = new Set<string>();
      return {
        id: uid(g.id, "g"),
        label: str(g.label),
        by: by(g.by),
        other: g.other !== false,
        cols: (Array.isArray(g.cols) ? g.cols : []).filter((c) => c && typeof c === "object").map((c, i) => {
          let id = str(c.id) || `c${i + 1}`;
          while (cseen.has(id)) id += "_";
          cseen.add(id);
          return { id, label: str(c.label), match: str(c.match) };
        }),
      };
    });
    const rseen = new Set<string>();
    seen.clear();
    const rows: RowDef[] = s.rows.filter((r) => r && typeof r === "object").map((r, i) => {
      let id = str(r.id) || `r${i + 1}`;
      while (rseen.has(id)) id += "_";
      rseen.add(id);
      const kind: Kind = r.kind === "section" || r.kind === "sum" || r.kind === "ratio" ? r.kind : "data";
      return {
        id,
        tt: str(r.tt),
        label: str(r.label),
        unit: str(r.unit),
        level: r.level === 1 || r.level === 2 ? r.level : 0,
        kind,
        group: str(r.group),
        ...(kind === "data" ? { rule: cleanRule(r.rule), measure: r.measure === "ton" || r.measure === "tkm" ? r.measure : ("m3" as Measure) } : {}),
        ...(kind === "sum" || kind === "ratio" ? { of: strs(r.of) } : {}),
        ...(kind === "ratio" ? { per: r.per === "m3" ? ("m3" as const) : ("ton" as const) } : {}),
        ...(r.texts && typeof r.texts === "object" ? { texts: Object.fromEntries(Object.entries(r.texts).filter(([, v]) => typeof v === "string")) as Record<string, string> } : {}),
      };
    });
    // cột của tờ: bỏ cột trỏ tới nhóm đã xóa; nhóm chưa có cột thì thêm vào trước cột cuối
    const tseen = new Set<string>();
    const kinds: TopKind[] = ["tt", "label", "unit", "total", "note", "text", "group"];
    const rawCols = Array.isArray((saved as { cols?: unknown }).cols) ? ((saved as { cols: Partial<TopCol>[] }).cols) : null;
    let cols: TopCol[] = (rawCols ?? defaultCols(groups.map((g) => g.id)))
      .filter((c) => c && typeof c === "object" && typeof c.kind === "string" && kinds.includes(c.kind as TopKind))
      .map((c, i) => {
        let id = str(c.id) || `t${i + 1}`;
        while (tseen.has(id)) id += "_";
        tseen.add(id);
        return { id, kind: c.kind as TopKind, label: str(c.label), ...(c.kind === "group" ? { group: str(c.group) } : {}) };
      })
      .filter((c) => c.kind !== "group" || groups.some((g) => g.id === c.group));
    for (const g of groups) if (!cols.some((c) => c.kind === "group" && c.group === g.id)) cols = [...cols.slice(0, Math.max(0, cols.length - 1)), { id: `g-${g.id}`, kind: "group" as const, label: "", group: g.id }, ...cols.slice(-1)];
    return { cols, groups, rows };
  }
  const lay = defaultLayout();
  if (legacyRules && typeof legacyRules === "object") {
    const lr = legacyRules as Record<string, unknown>;
    for (const [k, id] of Object.entries(LEGACY)) {
      const row = lay.rows.find((r) => r.id === id);
      if (row && lr[k]) {
        const rl = cleanRule(lr[k], row.rule);
        row.rule = rl;
        // dòng Tkm đi kèm dùng cùng quy tắc
        const tk = lay.rows.find((r) => r.id === `${id}-tkm`);
        if (tk) tk.rule = rl;
      }
    }
  }
  return lay;
}

/** Các giá trị của chuyến theo trường cột chia. */
function fieldOf(by: By, r: TargetRow): string {
  switch (by) {
    case "exc": return unitKey(r.excavatorUnit);
    case "veh": return unitKey(r.vehicleUnit);
    case "area": return fold(r.area);
    case "cargo": return fold(r.cargo);
    case "loading": return fold(r.loadingPoint);
    case "unloading": return fold(r.unloadingPoint);
    case "product": return fold(r.acceptanceProduct);
  }
}
export const matchKey = (by: By, s: string) => (by === "exc" || by === "veh" ? unitKey(s) : fold(s));
export const OTHER = "__khac";
export const colKeys = (g: ColGroup, c: ColDef): string[] => {
  const list = c.match.split(",").map((x) => x.trim()).filter(Boolean);
  return (list.length ? list : [c.label]).map((x) => matchKey(g.by, x)).filter(Boolean);
};

export interface Column {
  /** khóa duy nhất: `${nhóm}:${cột}` */
  key: string;
  group: string;
  label: string;
}
/** Cột của tờ sau khi dựng: nhóm có span = số cột số liệu đang hiện. */
export interface Top {
  id: string;
  kind: TopKind;
  label: string;
  group?: string;
  span: number;
}
export interface Line {
  id: string;
  texts: Record<string, string>;
  tt: string;
  label: string;
  unit: string;
  level: 0 | 1 | 2;
  kind: Kind;
  group: string;
  of: string[];
  values: Record<string, number | null>;
  total: number | null;
  note: string;
}
export interface ChiTieuSheet {
  tops: Top[];
  columns: Column[];
  lines: Line[];
  /** MỌI giá trị có số liệu (kể cả đang ẩn) để dựng bộ lọc / ô chọn của quy tắc */
  options: { areas: string[]; cargos: string[]; loadings: string[]; unloadings: string[]; products: string[] };
  pending: number;
}

const natural = (a: string, b: string) => a.localeCompare(b, "vi", { numeric: true, sensitivity: "base" });
type Cell = { m3: number; ton: number; tkm: number };

/** hidden: areas = Khu vực xúc, cargos = Chủng loại hàng, floors = Nơi nhận tải, excavators = Nơi dỡ tải (giá trị người dùng TẮT). */
export function buildChiTieuSheet(rows: TargetRow[], hidden: ConveyorHidden = NO_HIDDEN, layoutParam?: unknown, legacyRules?: unknown): ChiTieuSheet {
  const layout = mergeLayout(layoutParam, legacyRules);
  const opt = (f: (r: TargetRow) => string | null) => [...new Set(rows.map((r) => f(r) ?? ""))].sort(natural);
  const options = { areas: opt((r) => r.area), cargos: opt((r) => r.cargo), loadings: opt((r) => r.loadingPoint), unloadings: opt((r) => r.unloadingPoint), products: opt((r) => r.acceptanceProduct) };
  const hiddenCargos = hidden.cargos ?? [];
  const items = rows.filter((r) => !hidden.areas.includes(r.area ?? "") && !hiddenCargos.includes(r.cargo ?? "") && !hidden.floors.includes(r.loadingPoint ?? "") && !hidden.excavators.includes(r.unloadingPoint ?? ""));

  const groupById = new Map(layout.groups.map((g) => [g.id, g]));
  // agg[dòng][khóa cột] = {m3, ton, tkm}; usedOther: nhóm nào có số ở cột Khác
  const agg = new Map<string, Map<string, Cell>>();
  const usedOther = new Set<string>();
  for (const d of layout.rows) {
    if (d.kind !== "data" || !d.rule) continue;
    const g = groupById.get(d.group);
    if (!g) continue;
    const lookup = new Map<string, string>();
    for (const c of g.cols) for (const k of colKeys(g, c)) if (!lookup.has(k)) lookup.set(k, `${g.id}:${c.id}`);
    const m = new Map<string, Cell>();
    agg.set(d.id, m);
    for (const r of items) {
      if (!matchesRule(r, d.rule)) continue;
      let key = lookup.get(fieldOf(g.by, r));
      if (!key) {
        if (!g.other) continue;
        key = `${g.id}:${OTHER}`;
      }
      const cell = m.get(key) ?? { m3: 0, ton: 0, tkm: 0 };
      cell.m3 += Number(r.totalM3 ?? 0);
      cell.ton += Number(r.totalTon ?? 0);
      cell.tkm += Number(r.totalTkm ?? 0);
      m.set(key, cell);
      if (key.endsWith(`:${OTHER}`) && (cell.m3 || cell.ton || cell.tkm)) usedOther.add(g.id);
    }
  }
  const columns: Column[] = layout.groups.flatMap((g) => [
    ...g.cols.map((c): Column => ({ key: `${g.id}:${c.id}`, group: g.id, label: c.label })),
    ...(g.other && usedOther.has(g.id) ? [{ key: `${g.id}:${OTHER}`, group: g.id, label: "Khác" }] : []),
  ]);
  const colsOf = (gid: string) => columns.filter((c) => c.group === gid).map((c) => c.key);

  const byId = new Map(layout.rows.map((r) => [r.id, r]));
  const memo = new Map<string, number>();
  const busy = new Set<string>();
  const cell = (id: string, colKey: string): number => {
    const k = `${id}|${colKey}`;
    const hit = memo.get(k);
    if (hit !== undefined) return hit;
    const d = byId.get(id);
    if (!d || busy.has(k)) return 0; // dòng đã xóa / vòng lặp tham chiếu
    busy.add(k);
    let v = 0;
    if (d.kind === "data") v = agg.get(d.id)?.get(colKey)?.[d.measure ?? "m3"] ?? 0;
    else if (d.kind === "sum") v = (d.of ?? []).reduce((s, x) => s + cell(x, colKey), 0);
    else if (d.kind === "ratio") {
      const num = byId.get(d.of?.[0] ?? "");
      const a = num ? agg.get(num.id)?.get(colKey) : undefined;
      const den = a ? a[d.per === "m3" ? "m3" : "ton"] : 0;
      v = num && a && den ? a[num.measure ?? "tkm"] / den : 0;
    }
    busy.delete(k);
    memo.set(k, v);
    return v;
  };
  const ratioTotal = (d: RowDef) => {
    const num = byId.get(d.of?.[0] ?? "");
    if (!num) return 0;
    let n = 0, den = 0;
    for (const c of colsOf(d.group)) {
      const a = agg.get(num.id)?.get(c);
      n += a?.[num.measure ?? "tkm"] ?? 0;
      den += a?.[d.per === "m3" ? "m3" : "ton"] ?? 0;
    }
    return den ? n / den : 0;
  };

  const lines: Line[] = layout.rows.map((d) => {
    const values: Record<string, number | null> = {};
    let total: number | null = null;
    if (d.kind !== "section") {
      const mine = colsOf(d.group);
      for (const c of mine) values[c] = cell(d.id, c);
      total = d.kind === "ratio" ? ratioTotal(d) : mine.reduce((s, c) => s + (values[c] ?? 0), 0);
    }
    return { id: d.id, texts: d.texts ?? {}, tt: d.tt, label: d.label, unit: d.unit, level: d.level, kind: d.kind, group: d.group, of: (d.of ?? []).filter((x) => byId.has(x)), values, total, note: d.kind === "data" && d.rule ? describeRule(d.rule) : "" };
  });
  const tops: Top[] = layout.cols
    .map((c): Top => (c.kind === "group" ? { id: c.id, kind: "group", label: layout.groups.find((g) => g.id === c.group)?.label ?? "", group: c.group, span: columns.filter((x) => x.group === c.group).length } : { id: c.id, kind: c.kind, label: c.label, span: 1 }))
    .filter((t) => t.kind !== "group" || t.span > 0);
  return {
    tops,
    columns,
    lines,
    options,
    pending: 0,
  };
}

export const defaultChiTieuDoc = (year: number, month: number): ConveyorDoc => ({
  texts: {
    leftTop: "",
    leftOrg: "",
    rightTop: "",
    motto: "",
    placeDate: "",
    title: "BÁO CÁO CÁC CHỈ TIÊU KHỐI LƯỢNG THỰC HIỆN",
    subtitle: `THÁNG ${month} NĂM ${year}`,
    attach: "",
  },
  // luôn có sẵn 2 khối: đơn vị mình (chọn người từ danh sách tài khoản) và đơn vị ngoài (gõ tên); xóa đi thì thêm lại bằng 2 nút dưới khung Người ký
  signers: [
    { org: "Công ty Cổ Phần Than Cao Sơn-TKV", title: "NGƯỜI LẬP", name: "" },
    { org: "ĐƠN VỊ NGOÀI", title: "CHỨC DANH", name: "" },
  ],
  reviewers: [],
  outM3: "",
  outTon: "",
  layout: DEFAULT_LAYOUT,
});

export const fmtQty = (n: number | null, unit: string) =>
  n === null ? "" : n === 0 ? "" : n.toLocaleString("vi-VN", { minimumFractionDigits: 0, maximumFractionDigits: unit === "Km" ? 2 : unit === "Tkm" || unit === "TKm" ? 0 : 1 });
