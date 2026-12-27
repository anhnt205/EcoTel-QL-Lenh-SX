/**
 * Báo cáo "Các chỉ tiêu khối lượng thực hiện" (2026-12-12, file Biên bản nghiệm thu CTPX, sheet T10): bảng dòng chỉ tiêu × cột đơn vị.
 * 2026-12-13: CẤU TRÚC BẢNG ĐỘNG — nhóm cột (bốc xúc / vận chuyển / thêm nhóm khác theo bất kỳ trường nào), cột trong nhóm, và các dòng
 * (đề mục / số liệu / cộng các dòng / tỉ số) đều do người dùng sửa, lưu trong doc.layout; mỗi dòng số liệu có QUY TẮC lấy số riêng.
 * Mặc định = đúng mẫu (cột Ghi chú của file). Dùng chung cho màn hình và Excel.
 */
import { evalAst, FormulaError, parseFormula, type Ast } from "./chiTieuFormula";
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
  /** các trường lọc của bảng Báo chuyến được xin thêm (ca, số xe, máy xúc, tầng, ngày mưa…) — chỉ có khi bảng có cột chia theo trường đó */
  extra?: Record<string, string>;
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
  /** các điều kiện lọc tự chọn thêm (cùng đúng) */
  conds?: Cond[];
  /** tắt dòng: không lấy số (ví dụ "đất đá lẫn than" chưa có quy tắc) */
  off?: boolean;
}
/** Điều kiện lọc tự chọn: lấy các chuyến có trường `by` thuộc `values` (chọn bằng combo: danh mục hoặc trường của bảng Báo chuyến). */
export interface Cond {
  by: By;
  values: string[];
}
export type Rules = Record<string, RowRule>;
const noRule = (): RowRule => ({ products: [], pa: "any", unload: "any", unloadings: [], cargos: [], areas: [] });
const rule = (products: string[], pa: PaMode = "any", unload: UnloadMode = "any", off = false): RowRule => ({ ...noRule(), products, pa, unload, ...(off ? { off } : {}) });

/** Bỏ dấu, chữ thường, ký tự lạ → "_": "Dat SX" / "dat_sx" / "ĐẤT SX" cùng một khóa. */
export const fold = (s: string | null | undefined): string =>
  (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
/** Mã đơn vị khớp CHÍNH XÁC theo mã phòng ban ("CTKT1" khác "KT1": hai phòng ban riêng). */
const unitKey = (code: string | null | undefined): string => fold(code).toUpperCase();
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
  return condsMatch(rl.conds ?? [], r);
}

/** Chuyến thoả mọi điều kiện (điều kiện chưa chọn giá trị = không lọc). */
export function condsMatch(conds: Cond[], r: TargetRow): boolean {
  for (const c of conds) {
    if (c.values.length && !c.values.some((v) => matchKey(c.by, v) === fieldOf(c.by, r))) return false;
  }
  return true;
}

/** Bộ lọc hiện ra cho một cột: bộ lọc riêng nếu có, không thì đổi từ "chia theo" + mã đã chọn (hoặc tên cột) của nhóm. */
export function colConds(g: ColGroup, c: ColDef): Cond[] {
  if (c.conds) return c.conds;
  const tokens = c.match.split(",").map((x) => x.trim()).filter(Boolean);
  const values = tokens.length ? tokens : c.label.trim() ? [c.label.trim()] : [];
  return values.length ? [{ by: g.by, values }] : [];
}

/** Mọi bộ lọc của dòng dưới một dạng: bộ lọc cũ (SP nghiệm thu, nơi dỡ tải, chủng loại, khu vực) đổi thành điều kiện cùng với các điều kiện tự chọn. */
export function ruleConds(rl: RowRule): Cond[] {
  const legacy: Cond[] = [
    { by: "product" as By, values: rl.products },
    { by: "unloading" as By, values: rl.unloadings },
    { by: "cargo" as By, values: rl.cargos },
    { by: "area" as By, values: rl.areas },
  ].filter((c) => c.values.length);
  return [...legacy, ...(rl.conds ?? [])];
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
  for (const c of rl.conds ?? []) if (c.values.length) parts.push(`${BY_LABEL[c.by]}: ${c.values.join(", ")}`);
  return parts.join("\n");
}

// ── Cấu trúc bảng (động) ─────────────────────────────────────────────────────────────────────────────────────

/** Cột chia theo trường nào của chuyến. */
export type TripBy = "shift" | "vehicle" | "excavator" | "loadFloor" | "unloadFloor" | "rainy" | "trainee" | "loadLevel";
export type By = "exc" | "veh" | "area" | "cargo" | "loading" | "unloading" | "product" | TripBy;
/** Trường lọc của bảng Báo chuyến (lấy từ từng chuyến) */
export const TRIP_BY_LABEL: Record<TripBy, string> = {
  shift: "Ca",
  vehicle: "Số xe",
  excavator: "Máy xúc",
  loadFloor: "Tầng nhận",
  unloadFloor: "Tầng dỡ",
  rainy: "Ngày mưa",
  trainee: "Xe bổ túc",
  loadLevel: "Tải trọng (đầy / lưng / tuỳ chọn)",
};
export const isTripBy = (b: string): b is TripBy => b in TRIP_BY_LABEL;
/** Các trường cần máy chủ gộp thêm để dựng bảng theo bố cục hiện tại */
export const tripDims = (layout: unknown): TripBy[] => {
  const l = layout as { groups?: { by?: string; cols?: { conds?: { by?: string }[] }[] }[]; rows?: { rule?: { conds?: { by?: string }[] } }[] } | undefined;
  const used = [
    ...(l?.groups ?? []).flatMap((g) => [g.by ?? "", ...(g.cols ?? []).flatMap((c) => (c.conds ?? []).map((x) => x.by ?? ""))]),
    ...(l?.rows ?? []).flatMap((r) => (r.rule?.conds ?? []).map((c) => c.by ?? "")),
  ];
  return [...new Set(used.filter(isTripBy))].sort();
};
export const BY_LABEL: Record<By, string> = {
  ...TRIP_BY_LABEL,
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
  /** Báo cáo động: số đo của cột (có thì dùng cho mọi dòng số liệu; không có thì theo dòng) */
  measure?: Measure;
  /** Báo cáo động: bộ lọc riêng của cột — cột lấy các chuyến thoả mọi điều kiện (rỗng = mọi chuyến). Có thì bỏ qua "chia theo" của nhóm. */
  conds?: Cond[];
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
/** Số đo lấy từ chuyến: khối lượng m³ / tấn, Tkm, số chuyến, cung độ trung bình (= Tkm ÷ tấn). */
export type Measure = "m3" | "ton" | "tkm" | "trips" | "km";
const MEASURES: Measure[] = ["m3", "ton", "tkm", "trips", "km"];
const asMeasure = (m: unknown): Measure | undefined => (MEASURES.includes(m as Measure) ? (m as Measure) : undefined);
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
  /** công thức RIÊNG của dòng này cho cột Tổng cộng / Công thức (khóa = id cột); trống = theo công thức của cột */
  formulas?: Record<string, string>;
}
/** Cột của tờ theo thứ tự trái → phải: cột cố định (TT, nội dung, ĐVT, tổng cộng, ghi chú tự động), cột chữ tự nhập, hoặc một nhóm cột số liệu. */
export type TopKind = "tt" | "label" | "unit" | "total" | "formula" | "note" | "text" | "group";
export interface TopCol {
  id: string;
  kind: TopKind;
  /** tiêu đề cột (nhóm cột lấy tên của nhóm) */
  label: string;
  /** kind = group: id nhóm cột */
  group?: string;
  /** kind = total / formula: công thức kiểu Excel, ví dụ SUM([KT1]:[STTT]) hay [KT1]+[KT2]; "Tổng cộng" để trống = cộng các cột số liệu của dòng */
  formula?: string;
}
export const TOP_LABEL: Record<TopKind, string> = { tt: "TT", label: "Nội dung", unit: "ĐVT", total: "Tổng cộng", note: "Ghi chú (tự ghi quy tắc)", text: "Chữ tự nhập", formula: "Công thức", group: "Nhóm cột số liệu" };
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
      { id: "exc", label: "Bốc xúc", by: "exc", other: true, cols: [col("CTKT1"), col("CTKT2"), col("CTKT3"), col("CKCĐ"), col("STTT")] },
      { id: "veh", label: "Vận chuyển", by: "veh", other: true, cols: [col("PXVT1"), col("PXVT3"), col("PXVT4"), col("PXVT5"), col("PXVT6"), col("PXVT7"), col("PXVT9")] },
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
const cleanConds = (list: unknown[]): Cond[] =>
  list.filter((c): c is Cond => !!c && typeof (c as Cond).by === "string" && (c as Cond).by in BY_LABEL).map((c) => ({ by: c.by, values: strs(c.values) }));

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
    ...(Array.isArray(r.conds) ? { conds: cleanConds(r.conds) } : {}),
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
          return { id, label: str(c.label), match: str(c.match), ...(asMeasure(c.measure) ? { measure: asMeasure(c.measure) } : {}), ...(Array.isArray(c.conds) ? { conds: cleanConds(c.conds) } : {}) };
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
        ...(kind === "data" ? { rule: cleanRule(r.rule), measure: asMeasure(r.measure) ?? ("m3" as Measure) } : {}),
        ...(kind === "sum" || kind === "ratio" ? { of: strs(r.of) } : {}),
        ...(kind === "ratio" ? { per: r.per === "m3" ? ("m3" as const) : ("ton" as const) } : {}),
        ...(r.texts && typeof r.texts === "object" ? { texts: Object.fromEntries(Object.entries(r.texts).filter(([, v]) => typeof v === "string")) as Record<string, string> } : {}),
        ...(r.formulas && typeof r.formulas === "object" ? { formulas: Object.fromEntries(Object.entries(r.formulas).filter(([, v]) => typeof v === "string" && v.trim())) as Record<string, string> } : {}),
      };
    });
    // cột của tờ: bỏ cột trỏ tới nhóm đã xóa; nhóm chưa có cột thì thêm vào trước cột cuối
    const tseen = new Set<string>();
    const kinds: TopKind[] = ["tt", "label", "unit", "total", "formula", "note", "text", "group"];
    const rawCols = Array.isArray((saved as { cols?: unknown }).cols) ? ((saved as { cols: Partial<TopCol>[] }).cols) : null;
    let cols: TopCol[] = (rawCols ?? defaultCols(groups.map((g) => g.id)))
      .filter((c) => c && typeof c === "object" && typeof c.kind === "string" && kinds.includes(c.kind as TopKind))
      .map((c, i) => {
        let id = str(c.id) || `t${i + 1}`;
        while (tseen.has(id)) id += "_";
        tseen.add(id);
        return { id, kind: c.kind as TopKind, label: str(c.label), ...(c.kind === "group" ? { group: str(c.group) } : {}), ...((c.kind === "total" || c.kind === "formula") && str(c.formula) ? { formula: str(c.formula) } : {}) };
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
    default: return fold(r.extra?.[by]);
  }
}
export const matchKey = (by: By, s: string) => (by === "exc" || by === "veh" ? unitKey(s) : fold(s));
export const OTHER = "__khac";
export const colKeys = (g: ColGroup, c: ColDef): string[] => {
  const list = c.match.split(",").map((x) => x.trim()).filter(Boolean);
  if (list.length) return list.map((x) => matchKey(g.by, x)).filter(Boolean);
  // chưa chọn đơn vị: khớp theo tên cột; với đơn vị xúc / PXVT cho phép gõ tắt (KT1 ↔ CTKT1, VT1 ↔ PXVT1) để bản lưu cũ vẫn chạy
  const k = matchKey(g.by, c.label);
  return !k ? [] : g.by === "exc" ? [k, `CT${k}`] : g.by === "veh" ? [k, `PX${k}`] : [k];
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
/** Tên dùng được trong công thức, theo thứ tự cột trên tờ. */
export interface NameEntry {
  name: string;
  kind: "data" | "top";
  /** data: khóa cột số liệu; top: id cột Tổng cộng / Công thức */
  id: string;
  groupLabel: string;
}
/** [Tên] hoặc [Nhóm.Tên]. */
export function findEntry(entries: NameEntry[], name: string): NameEntry | undefined {
  const dot = name.indexOf(".");
  if (dot > 0) {
    const g = fold(name.slice(0, dot)), n = fold(name.slice(dot + 1));
    const hit = entries.find((e) => e.kind === "data" && fold(e.groupLabel) === g && fold(e.name) === n);
    if (hit) return hit;
  }
  return entries.find((e) => fold(e.name) === fold(name));
}
export type CalcValue = number | null | "ERR";
export interface Line {
  id: string;
  texts: Record<string, string>;
  /** giá trị các cột Tổng cộng / Công thức (khóa = id cột) */
  calc: Record<string, CalcValue>;
  /** công thức đang dùng cho từng cột ("" = mặc định cộng các cột số liệu) */
  src: Record<string, string>;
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
  entries: NameEntry[];
  /** lỗi công thức đầu tiên của từng cột Tổng cộng / Công thức (khóa = id cột) */
  formulaErrors: Record<string, string>;
  columns: Column[];
  lines: Line[];
  /** MỌI giá trị có số liệu (kể cả đang ẩn) để dựng bộ lọc / ô chọn của quy tắc */
  options: { areas: string[]; cargos: string[]; loadings: string[]; unloadings: string[]; products: string[]; trip: Partial<Record<TripBy, string[]>> };
  pending: number;
}

const natural = (a: string, b: string) => a.localeCompare(b, "vi", { numeric: true, sensitivity: "base" });
type Cell = { m3: number; ton: number; tkm: number; trips: number };
const pick = (c: Cell | undefined, m: Measure): number => (!c ? 0 : m === "km" ? (c.ton ? c.tkm / c.ton : 0) : c[m]);

/** hidden: areas = Khu vực xúc, cargos = Chủng loại hàng, products = SPNT, floors = Nơi nhận tải, excavators = Nơi dỡ tải (giá trị người dùng TẮT). */
export function buildChiTieuSheet(rows: TargetRow[], hidden: ConveyorHidden = NO_HIDDEN, layoutParam?: unknown, legacyRules?: unknown): ChiTieuSheet {
  const layout = mergeLayout(layoutParam, legacyRules);
  const opt = (f: (r: TargetRow) => string | null) => [...new Set(rows.map((r) => f(r) ?? ""))].sort(natural);
  const options = { areas: opt((r) => r.area), cargos: opt((r) => r.cargo), loadings: opt((r) => r.loadingPoint), unloadings: opt((r) => r.unloadingPoint), products: opt((r) => r.acceptanceProduct), trip: Object.fromEntries((Object.keys(TRIP_BY_LABEL) as TripBy[]).map((k) => [k, opt((r) => r.extra?.[k] ?? null)]).filter(([, v]) => (v as string[]).some(Boolean))) as Partial<Record<TripBy, string[]>> };
  const hiddenCargos = hidden.cargos ?? [];
  const hiddenProducts = hidden.products ?? [];
  const items = rows.filter((r) => !hiddenProducts.includes(r.acceptanceProduct ?? "") && !hidden.areas.includes(r.area ?? "") && !hiddenCargos.includes(r.cargo ?? "") && !hidden.floors.includes(r.loadingPoint ?? "") && !hidden.excavators.includes(r.unloadingPoint ?? ""));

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
    const perCol = g.cols.some((c) => c.conds); // báo cáo động: mỗi cột có bộ lọc riêng, một chuyến có thể vào nhiều cột
    const m = new Map<string, Cell>();
    agg.set(d.id, m);
    for (const r of items) {
      if (!matchesRule(r, d.rule)) continue;
      if (perCol) {
        for (const c of g.cols) {
          if (!(c.conds ? condsMatch(c.conds, r) : colKeys(g, c).includes(fieldOf(g.by, r)))) continue;
          const k = `${g.id}:${c.id}`;
          const cell = m.get(k) ?? { m3: 0, ton: 0, tkm: 0, trips: 0 };
          cell.m3 += Number(r.totalM3 ?? 0);
          cell.ton += Number(r.totalTon ?? 0);
          cell.tkm += Number(r.totalTkm ?? 0);
          cell.trips += Number(r.trips ?? 0);
          m.set(k, cell);
        }
        continue;
      }
      let key = lookup.get(fieldOf(g.by, r));
      if (!key) {
        if (!g.other) continue;
        key = `${g.id}:${OTHER}`;
      }
      const cell = m.get(key) ?? { m3: 0, ton: 0, tkm: 0, trips: 0 };
      cell.m3 += Number(r.totalM3 ?? 0);
      cell.ton += Number(r.totalTon ?? 0);
      cell.tkm += Number(r.totalTkm ?? 0);
      cell.trips += Number(r.trips ?? 0);
      m.set(key, cell);
      if (key.endsWith(`:${OTHER}`) && (cell.m3 || cell.ton || cell.tkm)) usedOther.add(g.id);
    }
  }
  const columns: Column[] = layout.groups.flatMap((g) => [
    ...g.cols.map((c): Column => ({ key: `${g.id}:${c.id}`, group: g.id, label: c.label })),
    ...(g.other && usedOther.has(g.id) ? [{ key: `${g.id}:${OTHER}`, group: g.id, label: "Khác" }] : []),
  ]);
  const colMeasure = new Map<string, Measure>(layout.groups.flatMap((g) => g.cols.filter((c) => c.measure).map((c): [string, Measure] => [`${g.id}:${c.id}`, c.measure as Measure])));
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
    if (d.kind === "data") v = pick(agg.get(d.id)?.get(colKey), colMeasure.get(colKey) ?? d.measure ?? "m3");
    else if (d.kind === "sum") v = (d.of ?? []).reduce((s, x) => s + cell(x, colKey), 0);
    else if (d.kind === "ratio") {
      const num = byId.get(d.of?.[0] ?? "");
      const a = num ? agg.get(num.id)?.get(colKey) : undefined;
      const den = a ? a[d.per === "m3" ? "m3" : "ton"] : 0;
      v = num && a && den ? pick(a, num.measure ?? "tkm") / den : 0;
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
      n += pick(a, num.measure ?? "tkm");
      den += a?.[d.per === "m3" ? "m3" : "ton"] ?? 0;
    }
    return den ? n / den : 0;
  };

  /** tổng của dòng số liệu: cộng các cột; cột lấy cung độ thì tính lại từ tổng Tkm ÷ tổng tấn (không cộng các tỉ số) */
  const dataTotal = (d: RowDef, mine: string[], values: Record<string, number | null>) => {
    let sum = 0, tkm = 0, ton = 0, hasKm = false;
    for (const c of mine) {
      if ((colMeasure.get(c) ?? d.measure ?? "m3") === "km") {
        hasKm = true;
        const a = agg.get(d.id)?.get(c);
        tkm += a?.tkm ?? 0;
        ton += a?.ton ?? 0;
      } else sum += values[c] ?? 0;
    }
    return hasKm ? (ton ? tkm / ton : 0) + sum : sum;
  };

  const lines: Line[] = layout.rows.map((d) => {
    const values: Record<string, number | null> = {};
    let total: number | null = null;
    if (d.kind !== "section") {
      const mine = colsOf(d.group);
      for (const c of mine) values[c] = cell(d.id, c);
      total = d.kind === "ratio" ? ratioTotal(d) : d.kind === "data" ? dataTotal(d, mine, values) : mine.reduce((s, c) => s + (values[c] ?? 0), 0);
    }
    return { id: d.id, texts: d.texts ?? {}, calc: {}, src: {}, tt: d.tt, label: d.label, unit: d.unit, level: d.level, kind: d.kind, group: d.group, of: (d.of ?? []).filter((x) => byId.has(x)), values, total, note: "" }; // Ghi chú để trống: chủ dự án (2026-12-17) "bỏ nội dung trong ghi chú đi, chọn lọc ở phía trên" — quy tắc lọc chọn ở các ô lọc phía trên, không in ra tờ
  });
  // ── công thức kiểu Excel: cột Tổng cộng / Công thức ──────────────────────────────────────────────────────
  const entries: NameEntry[] = [];
  for (const c of layout.cols) {
    if (c.kind === "group") {
      const gl = layout.groups.find((g) => g.id === c.group)?.label ?? "";
      for (const col of columns.filter((x) => x.group === c.group)) entries.push({ name: col.label, kind: "data", id: col.key, groupLabel: gl });
    } else if (c.kind === "total" || c.kind === "formula") entries.push({ name: c.label, kind: "top", id: c.id, groupLabel: "" });
  }
  const calcTops = layout.cols.filter((c) => c.kind === "total" || c.kind === "formula");
  const formulaErrors: Record<string, string> = {};
  const asts = new Map<string, Ast | string>(); // nguồn → cây cú pháp hoặc thông báo lỗi
  const astOf = (src: string): Ast | string => {
    let a = asts.get(src);
    if (a === undefined) {
      const p = parseFormula(src);
      a = "ast" in p ? p.ast : p.error;
      asts.set(src, a);
    }
    return a;
  };
  for (const top of calcTops) {
    const src = (top.formula ?? "").trim();
    if (src) {
      const a = astOf(src);
      if (typeof a === "string") formulaErrors[top.id] = a;
    } else if (top.kind === "formula") formulaErrors[top.id] = "Chưa có công thức";
  }
  for (const line of lines) {
    const def = byId.get(line.id)!;
    const memoTop = new Map<string, CalcValue>();
    const busyTop = new Set<string>();
    const topValue = (id: string): CalcValue => {
      const hit = memoTop.get(id);
      if (hit !== undefined) return hit;
      const top = calcTops.find((c) => c.id === id);
      if (!top || line.kind === "section") return null;
      if (busyTop.has(id)) throw new FormulaError("Công thức tham chiếu vòng");
      const src = (def.formulas?.[id] ?? top.formula ?? "").trim();
      line.src[id] = src;
      let v: CalcValue;
      if (!src) v = top.kind === "total" ? line.total : null;
      else {
        const a = astOf(src);
        if (typeof a === "string") {
          formulaErrors[id] ??= a;
          v = "ERR";
        } else {
          busyTop.add(id);
          try {
            v = evalAst(a, env);
          } catch (e) {
            if (e instanceof FormulaError) {
              formulaErrors[id] ??= e.message;
              v = "ERR";
            } else throw e;
          } finally {
            busyTop.delete(id);
          }
        }
      }
      memoTop.set(id, v);
      return v;
    };
    // ô trống của dòng số liệu / tỉ số (giá trị 0) bị bỏ qua giống ô trống trong Excel
    const entryValue = (e: NameEntry): number | null => {
      if (e.kind === "top") {
        const v = topValue(e.id);
        if (v === "ERR") throw new FormulaError("Cột được tham chiếu bị lỗi");
        return v;
      }
      const v = line.values[e.id];
      if (v === undefined || v === null) return null;
      return v === 0 && line.kind !== "sum" ? null : v;
    };
    const named = (name: string): NameEntry => {
      const e = findEntry(entries, name);
      if (!e) throw new FormulaError(`Không có cột "${name}"`);
      return e;
    };
    const env = {
      cell: (name: string) => entryValue(named(name)),
      span: (a: string, b: string) => {
        const i = entries.indexOf(named(a)), j = entries.indexOf(named(b));
        return entries.slice(Math.min(i, j), Math.max(i, j) + 1).map(entryValue);
      },
      group: (name: string) => {
        const list = entries.filter((e) => e.kind === "data" && fold(e.groupLabel) === fold(name));
        if (!list.length) throw new FormulaError(`Không có nhóm cột "${name}"`);
        return list.map(entryValue);
      },
    };
    for (const top of calcTops) {
      try {
        line.calc[top.id] = topValue(top.id);
      } catch (e) {
        if (!(e instanceof FormulaError)) throw e;
        formulaErrors[top.id] ??= e.message;
        line.calc[top.id] = "ERR";
      }
    }
  }

  const tops: Top[] = layout.cols
    .map((c): Top => (c.kind === "group" ? { id: c.id, kind: "group", label: layout.groups.find((g) => g.id === c.group)?.label ?? "", group: c.group, span: columns.filter((x) => x.group === c.group).length } : { id: c.id, kind: c.kind, label: c.label, span: 1 }))
    .filter((t) => t.kind !== "group" || t.span > 0);
  return {
    tops,
    entries,
    formulaErrors,
    columns,
    lines,
    options,
    pending: 0,
  };
}

export const defaultChiTieuDoc = (year: number, month: number): ConveyorDoc => ({
  texts: {
    // 2026-12-20 ("đưa header, tiêu đề vào cho đủ"): đủ Tập đoàn / Công ty / Quốc hiệu / Tiêu ngữ / nơi, ngày như mẫu giấy Cao Sơn
    leftTop: "TẬP ĐOÀN CÔNG NGHIỆP\nTHAN - KHOÁNG SẢN VIỆT NAM",
    leftOrg: "CÔNG TY CỔ PHẦN THAN CAO SƠN - TKV",
    rightTop: "CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM",
    motto: "Độc lập - Tự do - Hạnh phúc",
    placeDate: `Cửa Ông, ngày …… tháng …… năm ${year}`,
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
  n === null ? "" : n === 0 ? "" : n.toLocaleString("vi-VN", { minimumFractionDigits: unit === "Km" ? 3 : 0, maximumFractionDigits: unit === "Km" ? 3 : /[%\/]/.test(unit) ? 1 : 0 });
