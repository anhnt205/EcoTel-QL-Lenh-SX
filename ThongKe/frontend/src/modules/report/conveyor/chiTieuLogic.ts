/**
 * Báo cáo "Các chỉ tiêu khối lượng thực hiện" (2026-12-12, file Biên bản nghiệm thu CTPX, sheet T10): bảng dòng chỉ tiêu × cột đơn vị.
 * Bốc xúc: cột = đơn vị xúc (KT1, KT2, KT3, CKCĐ, STTT); Vận chuyển: cột = PXVT (VT1…). Số liệu = kết quả tính sản lượng của tháng.
 * MỖI DÒNG số liệu có QUY TẮC lấy số (sản phẩm nghiệm thu, nơi nhận tải có/không đuôi ".PA", nơi dỡ tải, chủng loại hàng, khu vực xúc) — mặc định
 * theo cột "Ghi chú" của file mẫu, người dùng đổi được ở khung bên trái. Dùng chung cho màn hình và Excel.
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

export type Group = "exc" | "veh";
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

const rule = (products: string[], pa: PaMode = "any", unload: UnloadMode = "any", off = false): RowRule => ({ products, pa, unload, unloadings: [], cargos: [], areas: [], ...(off ? { off } : {}) });

/** Quy tắc có sẵn: khóa → nhãn, nhóm cột, quy tắc mặc định (theo cột Ghi chú của file mẫu; các dòng vận chuyển suy theo tên dòng). */
export const RULE_DEFS: { key: string; label: string; group: Group; def: RowRule }[] = [
  { key: "than", label: "Than nguyên khai vỉa (bốc xúc)", group: "exc", def: rule(["Than_SX"]) },
  { key: "datsx", label: "Đất sản xuất (bốc xúc)", group: "exc", def: rule(["Dat_SX"], "except") },
  { key: "datpa", label: "KL xúc đất PA (bốc xúc)", group: "exc", def: rule(["Dat_SX"], "only") },
  { key: "datcn", label: "Đất công nghệ (bốc xúc)", group: "exc", def: rule(["Dat_CN"]) },
  { key: "vc-than", label: "V/c than nguyên khai lộ thiên", group: "veh", def: rule(["Than_SX"]) },
  { key: "vc-datsx", label: "V/c đất sản xuất", group: "veh", def: rule(["Dat_SX"], "except") },
  { key: "vc-bt", label: "V/c đất SX — đổ băng tải", group: "veh", def: rule(["Dat_SX"], "except", "conveyor") },
  { key: "vc-bai", label: "V/c đất SX — đổ bãi thải", group: "veh", def: rule(["Dat_SX"], "except", "other") },
  { key: "vc-lan", label: "V/c đất SX — đất đá lẫn than", group: "veh", def: rule(["Dat_SX"], "except", "any", true) },
  { key: "vc-pa", label: "V/c đất đá PA sụt lún", group: "veh", def: rule(["Dat_SX"], "only") },
  { key: "vc-cn", label: "V/c đất công nghệ", group: "veh", def: rule(["Dat_CN"]) },
];
export const DEFAULT_RULES: Rules = Object.fromEntries(RULE_DEFS.map((r) => [r.key, r.def]));

/** Rule đã lưu thiếu khóa / hỏng thì lùi về mặc định. */
export function mergeRules(saved: unknown): Rules {
  const s = (saved && typeof saved === "object" ? saved : {}) as Record<string, Partial<RowRule> | undefined>;
  const strs = (x: unknown) => (Array.isArray(x) ? x.filter((v): v is string => typeof v === "string") : []);
  return Object.fromEntries(
    RULE_DEFS.map(({ key, def }) => {
      const r = s[key];
      if (!r || typeof r !== "object") return [key, def];
      return [
        key,
        {
          products: strs(r.products),
          pa: r.pa === "only" || r.pa === "except" ? r.pa : "any",
          unload: r.unload === "conveyor" || r.unload === "other" ? r.unload : "any",
          unloadings: strs(r.unloadings),
          cargos: strs(r.cargos),
          areas: strs(r.areas),
          ...(r.off ? { off: true } : {}),
        } satisfies RowRule,
      ];
    }),
  );
}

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

/** Cột của mẫu: bốc xúc theo đơn vị xúc, vận chuyển theo PXVT. */
const EXC_COLS = ["KT1", "KT2", "KT3", "CKCĐ", "STTT"];
const VEH_COLS = ["VT1", "VT3", "VT4", "VT5", "VT6", "VT7", "VT9"];
export const OTHER = "__khac";

export interface Column {
  key: string;
  label: string;
  group: Group;
}

type Measure = "m3" | "ton" | "tkm";
interface RowDef {
  id: string;
  tt: string;
  label: string;
  unit: string;
  group: Group;
  level: 0 | 1 | 2;
  kind: "section" | "data" | "sum" | "ratio";
  rule?: string;
  measure?: Measure;
  /** kind sum: cộng các dòng này */
  of?: string[];
}
const veh = (id: string, tt: string, label: string, unit: string, ruleKey: string, level: 1 | 2): RowDef[] => [
  { id, tt, label, unit, group: "veh", level, kind: "data", rule: ruleKey, measure: unit === "Tấn" ? "ton" : "m3" },
  { id: `${id}-tkm`, tt: "", label: "TKM", unit: "TKm", group: "veh", level, kind: "data", rule: ruleKey, measure: "tkm" },
  { id: `${id}-km`, tt: "", label: "Cung độ", unit: "Km", group: "veh", level, kind: "ratio", rule: ruleKey },
];
const ROWS: RowDef[] = [
  { id: "A", tt: "A", label: "BỐC XÚC", unit: "", group: "exc", level: 0, kind: "section" },
  { id: "than", tt: "I", label: "THAN NGUYÊN KHAI VỈA", unit: "Tấn", group: "exc", level: 0, kind: "data", rule: "than", measure: "ton" },
  { id: "dat", tt: "II", label: "ĐẤT ĐÁ", unit: "M3", group: "exc", level: 0, kind: "sum", of: ["datsx", "datpa", "datcn"] },
  { id: "datsx", tt: "1", label: "Đất sản xuất", unit: "M3", group: "exc", level: 1, kind: "data", rule: "datsx", measure: "m3" },
  { id: "datpa", tt: "2", label: "KL xúc đất PA", unit: "M3", group: "exc", level: 1, kind: "data", rule: "datpa", measure: "m3" },
  { id: "datcn", tt: "3", label: "Đất công nghệ", unit: "M3", group: "exc", level: 1, kind: "data", rule: "datcn", measure: "m3" },
  { id: "B", tt: "B", label: "VẬN CHUYỂN", unit: "Tkm", group: "veh", level: 0, kind: "sum", of: ["vc1-tkm", "vc2"] },
  ...veh("vc1", "1", "V/c than NK lộ thiên", "Tấn", "vc-than", 1).map((r) => (r.id === "vc1-tkm" ? { ...r, label: "Tổng TKM Vận chuyển" } : r.id === "vc1-km" ? { ...r, label: "Cung độ vận chuyển" } : r)),
  { id: "vc2", tt: "2", label: "V/c đất bóc lộ thiên", unit: "Tkm", group: "veh", level: 0, kind: "sum", of: ["vc21-tkm", "vc22-tkm", "vc23-tkm"] },
  ...veh("vc21", "2.1", "V/c đất SX", "M3", "vc-datsx", 1),
  ...veh("vc21a", "a", "V/c đất đổ băng tải", "M3", "vc-bt", 2),
  ...veh("vc21b", "b", "V/c đất đổ bãi thải", "M3", "vc-bai", 2),
  ...veh("vc21c", "c", "V/c đất đá lẫn than", "M3", "vc-lan", 2),
  ...veh("vc22", "2.2", "V/c đất đá PA Sụt lún", "M3", "vc-pa", 1),
  ...veh("vc23", "2.3", "V/c đất công nghệ", "M3", "vc-cn", 1),
];

export interface Line {
  id: string;
  tt: string;
  label: string;
  unit: string;
  level: 0 | 1 | 2;
  kind: RowDef["kind"];
  group: Group;
  values: Record<string, number | null>;
  total: number | null;
  note: string;
}
export interface ChiTieuSheet {
  columns: Column[];
  lines: Line[];
  /** MỌI giá trị có số liệu (kể cả đang ẩn) để dựng bộ lọc / ô chọn của quy tắc */
  options: { areas: string[]; cargos: string[]; loadings: string[]; unloadings: string[]; products: string[] };
  pending: number;
}

const natural = (a: string, b: string) => a.localeCompare(b, "vi", { numeric: true, sensitivity: "base" });

/** hidden: areas = Khu vực xúc, cargos = Chủng loại hàng, floors = Nơi nhận tải, excavators = Nơi dỡ tải (giá trị người dùng TẮT). */
export function buildChiTieuSheet(rows: TargetRow[], hidden: ConveyorHidden = NO_HIDDEN, rulesParam?: unknown): ChiTieuSheet {
  const rules = mergeRules(rulesParam);
  const opt = (f: (r: TargetRow) => string | null) => [...new Set(rows.map((r) => f(r) ?? ""))].sort(natural);
  const options = { areas: opt((r) => r.area), cargos: opt((r) => r.cargo), loadings: opt((r) => r.loadingPoint), unloadings: opt((r) => r.unloadingPoint), products: opt((r) => r.acceptanceProduct) };
  const hiddenCargos = hidden.cargos ?? [];
  const items = rows.filter((r) => !hidden.areas.includes(r.area ?? "") && !hiddenCargos.includes(r.cargo ?? "") && !hidden.floors.includes(r.loadingPoint ?? "") && !hidden.excavators.includes(r.unloadingPoint ?? ""));

  // agg[quy tắc][cột] = {m3, ton, tkm}
  const agg = new Map<string, Map<string, { m3: number; ton: number; tkm: number }>>();
  const used = new Set<string>();
  const cols: Record<Group, string[]> = { exc: EXC_COLS.map(unitKey), veh: VEH_COLS.map(unitKey) };
  for (const def of RULE_DEFS) {
    const rl = rules[def.key];
    const m = new Map<string, { m3: number; ton: number; tkm: number }>();
    agg.set(def.key, m);
    for (const r of items) {
      if (!matchesRule(r, rl)) continue;
      const u = unitKey(def.group === "exc" ? r.excavatorUnit : r.vehicleUnit);
      const col = cols[def.group].includes(u) ? u : OTHER;
      const cell = m.get(col) ?? { m3: 0, ton: 0, tkm: 0 };
      cell.m3 += Number(r.totalM3 ?? 0);
      cell.ton += Number(r.totalTon ?? 0);
      cell.tkm += Number(r.totalTkm ?? 0);
      m.set(col, cell);
      if (col === OTHER && (cell.m3 || cell.ton || cell.tkm)) used.add(`${def.group}`);
    }
  }
  const columns: Column[] = [
    ...EXC_COLS.map((c): Column => ({ key: unitKey(c), label: c, group: "exc" })),
    ...(used.has("exc") ? [{ key: OTHER, label: "Khác", group: "exc" as const }] : []),
    ...VEH_COLS.map((c): Column => ({ key: unitKey(c), label: c, group: "veh" })),
    ...(used.has("veh") ? [{ key: OTHER, label: "Khác", group: "veh" as const }] : []),
  ];
  const colsOf = (g: Group) => columns.filter((c) => c.group === g).map((c) => c.key);

  const byId = new Map(ROWS.map((r) => [r.id, r]));
  const memo = new Map<string, number | null>();
  const cell = (id: string, col: string): number => {
    const k = `${id}|${col}`;
    if (memo.has(k)) return memo.get(k) ?? 0;
    const d = byId.get(id)!;
    let v = 0;
    if (d.kind === "data") v = agg.get(d.rule!)?.get(col)?.[d.measure!] ?? 0;
    else if (d.kind === "sum") v = d.of!.reduce((s, x) => s + cell(x, col), 0);
    else if (d.kind === "ratio") {
      const a = agg.get(d.rule!)?.get(col);
      v = a && a.ton ? a.tkm / a.ton : 0;
    }
    memo.set(k, v);
    return v;
  };
  const ratioTotal = (d: RowDef) => {
    let tkm = 0, ton = 0;
    for (const c of colsOf(d.group)) {
      const a = agg.get(d.rule!)?.get(c);
      tkm += a?.tkm ?? 0;
      ton += a?.ton ?? 0;
    }
    return ton ? tkm / ton : 0;
  };

  const lines: Line[] = ROWS.map((d) => {
    const values: Record<string, number | null> = {};
    let total: number | null = null;
    if (d.kind !== "section") {
      for (const c of colsOf(d.group)) values[c] = cell(d.id, c);
      total = d.kind === "ratio" ? ratioTotal(d) : colsOf(d.group).reduce((s, c) => s + (values[c] ?? 0), 0);
    }
    return { id: d.id, tt: d.tt, label: d.label, unit: d.unit, level: d.level, kind: d.kind, group: d.group, values, total, note: d.rule ? describeRule(rules[d.rule]) : "" };
  });
  return { columns, lines, options, pending: 0 };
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
  signers: [{ org: "Công ty Cổ Phần Than Cao Sơn-TKV", title: "NGƯỜI LẬP", name: "" }],
  reviewers: [],
  outM3: "",
  outTon: "",
  rules: DEFAULT_RULES,
});

export const fmtQty = (n: number | null, unit: string) =>
  n === null ? "" : n === 0 ? "" : n.toLocaleString("vi-VN", { minimumFractionDigits: 0, maximumFractionDigits: unit === "Km" ? 2 : unit === "Tkm" || unit === "TKm" ? 0 : 1 });
