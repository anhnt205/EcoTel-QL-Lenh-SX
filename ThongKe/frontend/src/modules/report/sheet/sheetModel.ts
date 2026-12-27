import { compileFormula, isErr, localFormula, type Value } from "./sheetFormula";
import { headerKind, roundedFormat, type NumKind } from "../reportRound";

export interface CellStyle {
  b?: 1; i?: 1; u?: 1; sz?: number; fc?: string; bg?: string;
  h?: "left" | "center" | "right" | "justify" | "fill"; v?: "top" | "middle" | "bottom"; w?: 1;
  /** bit: 1 trên, 2 phải, 4 dưới, 8 trái */
  bd?: number;
  nf?: string;
}
/** [hàng, cột, kiểu, loại?, giá trị?] — t: chữ, n: số, f: công thức, i: ô nhập (mẫu có số, bản mới để trống) */
export type CellRec = [number, number, number, ("t" | "n" | "f" | "i")?, (string | number)?];
export interface SheetModel {
  rows: number; cols: number; dataStart: number;
  widths: number[]; heights: Record<string, number>; hiddenCols: number[]; hiddenRows: number[];
  merges: [number, number, number, number][];
  styles: CellStyle[]; cells: CellRec[];
  /**
   * Cột CHỈ ĐỂ NHẬP (2026-12-23, chủ dự án về các cột hệ số của biểu nghiệm thu nhiên liệu: "bạn cho nhập tay nhé, nhưng không đưa vào báo cáo"):
   * vẫn nằm trong hiddenCols (bản xem, in, Excel không có), riêng màn nhập (bảng sửa được) hiện để gõ.
   */
  inputCols?: number[];
}
/** Vùng của tờ: các hàng có từ 3 ô có viền trở lên là thân bảng; phía trên là đầu trang, phía dưới là cuối trang (người ký). */
export function tableRegion(model: SheetModel): { top: number; bottom: number } | null {
  const perRow = new Map<number, number>();
  for (const x of model.cells) if (x[2] && (model.styles[x[2] - 1]?.bd ?? 0) > 0) perRow.set(x[0], (perRow.get(x[0]) ?? 0) + 1);
  const rows = [...perRow].filter(([, n]) => n >= 3).map(([r]) => r).sort((a, b) => a - b);
  if (!rows.length) return null;
  // Dòng chú thích đứng trên cùng (vd "ĐƠN VỊ: PHÒNG ĐKSX": một ô chữ ở cột đầu, không gộp ngang) không thuộc bảng dù file gốc kẻ viền dòng đó.
  const filledCells = (r: number) => model.cells.filter((x) => x[0] === r && x[3] !== undefined && x[4] !== undefined && x[4] !== "");
  const isCaption = (r: number) => {
    const f = filledCells(r);
    const h = f.length === 1 && f[0][2] ? model.styles[f[0][2] - 1]?.h : undefined;
    return f.length === 1 && f[0][3] === "t" && (h === undefined || h === "left" || /^\s*ĐƠN VỊ/i.test(String(f[0][4]))); // chữ căn trái hoặc "ĐƠN VỊ: …", không phải tiêu đề giữa bảng
  };
  let top = rows[0];
  while (top < rows[rows.length - 1] && isCaption(top) && filledCells(top + 1).length > 1) top++;
  return { top, bottom: rows[rows.length - 1] };
}

/**
 * Khung bảng của tờ: các hàng thân bảng (xem {@link tableRegion}) × các cột CÓ KẺ KHUNG. Mọi ô trong khung phải có đủ 4 đường kẻ,
 * kể cả ô trống mẫu không có kiểu (trước đây các ô đó mất đường kẻ — chủ dự án 2026-12-17: "kẻ lại hàng cột, tôi thấy mất").
 */
export function tableBox(model: SheetModel): { top: number; bottom: number; left: number; right: number } | null {
  const reg = tableRegion(model);
  if (!reg) return null;
  let left = Infinity;
  let right = 0;
  for (const x of model.cells) {
    if (x[0] < reg.top || x[0] > reg.bottom || !x[2] || (model.styles[x[2] - 1]?.bd ?? 0) === 0) continue;
    left = Math.min(left, x[1]);
    right = Math.max(right, x[1]);
  }
  return right ? { ...reg, left, right } : null;
}

/**
 * Cột TÍNH THỪA ngoài khung: nằm ngoài các cột có kẻ khung mà lại có ô số / công thức / ô nhập trong thân bảng (cột phụ của file Excel gốc,
 * không thuộc biểu in) — không hiện, không xuất Excel (chủ dự án: "cột tính thừa bên ngoài không kẻ bảng thì xóa đi"). Cột ngoài khung chỉ có
 * chữ ở đầu / cuối trang (tên người ký...) vẫn giữ.
 */
export function strayCols(model: SheetModel): number[] {
  const box = tableBox(model);
  if (!box) return [];
  const out = new Set<number>();
  for (const x of model.cells) {
    if (x[0] < box.top || x[0] > box.bottom || (x[1] >= box.left && x[1] <= box.right)) continue;
    if (x[3] === "f" || x[3] === "n" || x[3] === "i") out.add(x[1]);
  }
  return [...out].sort((a, b) => a - b);
}

/** Giá trị người dùng nhập đè lên mẫu: khóa "hàng,cột"; chuỗi bắt đầu "=" là công thức */
export type Overrides = Record<string, string | number>;
export const keyOf = (r: number, c: number) => `${r},${c}`;

export const colLetter = (n: number) => { let s = ""; for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s; return s; };

/** "THÁNG 9 NĂM 2026", "TH9 -2026", "T09-2026" trong chữ của mẫu → tháng / năm đang chọn */
export function retitle(text: string, year: number, month: number): string {
  return text
    // 2026-12-20 (rà soát biểu Kế toán): dòng nơi, ngày ký của mẫu ("Cửa Ông, ngày 12 tháng 10 năm 2026", "Cẩm phả, ngày 11 tháng 07 năm 2024")
    // là ngày của file gốc → để trống ngày / tháng cho người ký điền, năm theo kỳ báo cáo (như đầu biểu chuẩn, lib/paperHeading)
    .replace(/(ng[àa]y)\s*\d{1,2}\s+(th[áa]ng)\s*\d{1,2}\s+(n[ăa]m)\s*\d{4}/gi, (_m, a: string, b: string, c: string) => `${a} …… ${b} …… ${c} ${year}`)
    .replace(/(TH[ÁA]NG\s+)\d{1,2}(\s+N[ĂA]M\s+)\d{4}/gi, `$1${month}$2${year}`)
    // "THÁNG 09-2026", "THÁNG 09 - 2026" (mẫu nghiệm thu nhiên liệu): giữ kiểu 2 chữ số nếu mẫu viết vậy
    .replace(/(TH[ÁA]NG\s*)(\d{1,2})(\s*-\s*)\d{4}/gi, (_m, a: string, d: string, s: string) => `${a}${d.length === 2 ? String(month).padStart(2, "0") : month}${s}${year}`)
    .replace(/(\bTH)\d{1,2}(\s*-\s*)\d{4}/g, `$1${month}$2${year}`)
    .replace(/(\bT)\d{2}(-)\d{4}/g, `$1${String(month).padStart(2, "0")}$2${year}`);
}

export interface Prepared {
  model: SheetModel;
  /** vị trí ô trong mẫu */
  tpl: Map<number, CellRec>;
  /** ô gốc của vùng gộp → [số hàng, số cột]; ô bị phủ → true */
  span: Map<number, [number, number]>;
  covered: Set<number>;
}
const id = (r: number, c: number) => r * 4096 + c;

export function prepare(model: SheetModel): Prepared {
  const tpl = new Map<number, CellRec>();
  for (const x of model.cells) tpl.set(id(x[0], x[1]), x);
  const span = new Map<number, [number, number]>();
  const covered = new Set<number>();
  for (const [r1, c1, r2, c2] of model.merges) {
    span.set(id(r1, c1), [r2 - r1 + 1, c2 - c1 + 1]);
    for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) if (r !== r1 || c !== c1) covered.add(id(r, c));
  }
  return { model, tpl, span, covered };
}

/**
 * Ô gộp khi CÓ cột / dòng ẩn (2026-12-19, chủ dự án gửi ảnh biểu NTNL STTT: "thiết kế bảng bị vỡ"): mẫu gốc gộp cả cột ẩn (vd "SẢN LƯỢNG"
 * gộp cột 4–10 mà cột 6, 7 ẩn) — trước đây colSpan vẫn = 7 trong khi bảng chỉ vẽ 5 cột, ô tiêu đề lấn sang phải và cả hàng lệch cột. Ở đây
 * độ gộp chỉ đếm cột / dòng ĐANG HIỆN; ô gộp có ô gốc nằm ở cột / dòng ẩn thì vẽ ở ô hiện đầu tiên của vùng (lấy chữ + kiểu của ô gốc).
 * Trả: ô vẽ → [số dòng gộp, số cột gộp, mã ô gốc]; các ô còn lại trong vùng gộp → covered (không vẽ).
 */
export function visibleMerges(model: SheetModel, hiddenCols: ReadonlySet<number>, hiddenRows: ReadonlySet<number>): { at: Map<number, [number, number, number]>; covered: Set<number> } {
  const at = new Map<number, [number, number, number]>();
  const covered = new Set<number>();
  for (const [r1, c1, r2, c2] of model.merges) {
    const rs: number[] = [];
    const cs: number[] = [];
    for (let r = r1; r <= r2; r++) if (!hiddenRows.has(r)) rs.push(r);
    for (let c = c1; c <= c2; c++) if (!hiddenCols.has(c)) cs.push(c);
    for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) covered.add(id(r, c));
    if (!rs.length || !cs.length) continue; // cả vùng gộp đang ẩn
    covered.delete(id(rs[0], cs[0]));
    at.set(id(rs[0], cs[0]), [rs.length, cs.length, id(r1, c1)]);
  }
  return { at, covered };
}

export type Raw = { kind: "empty" } | { kind: "text"; text: string } | { kind: "num"; num: number } | { kind: "formula"; text: string; user: boolean };

/** "1.234,5" / "1234.5" / "12,5" → số; không phải số → null */
export function parseNumber(s: string): number | null {
  const t = s.trim().replace(/\s/g, "");
  if (!/^-?[\d.,]+%?$/.test(t)) return null;
  const pct = t.endsWith("%");
  let x = pct ? t.slice(0, -1) : t;
  if (x.includes(",") && x.includes(".")) x = x.replace(/\./g, "").replace(",", ".");
  else if (x.includes(",")) x = x.replace(",", ".");
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(x)) x = x.replace(/\./g, "");
  const n = Number(x);
  return Number.isFinite(n) ? (pct ? n / 100 : n) : null;
}

/** Chữ dán có nhiều ô (chép từ Excel: cột cách nhau tab, dòng cách nhau xuống dòng) → bảng các ô đã cắt trắng; chỉ một ô → null (dán như thường). */
export function pasteBlock(text: string): string[][] | null {
  const lines = text.replace(/\r\n?/g, "\n").replace(/\n$/, "");
  if (!lines.includes("\t") && !lines.includes("\n")) return null;
  return lines.split("\n").map((l) => l.split("\t").map((v) => v.trim()));
}

export function rawOf(p: Prepared, o: Overrides, r: number, c: number, year: number, month: number): Raw {
  const k = keyOf(r, c);
  if (k in o) {
    const v = o[k];
    if (typeof v === "number") return { kind: "num", num: v };
    if (v === "") return { kind: "empty" };
    if (v.startsWith("=")) return { kind: "formula", text: v.slice(1), user: true };
    const n = parseNumber(v);
    return n === null ? { kind: "text", text: v } : { kind: "num", num: n };
  }
  const t = p.tpl.get(id(r, c));
  if (!t || !t[3] || t[3] === "i") return { kind: "empty" };
  if (t[3] === "f") return { kind: "formula", text: String(t[4]), user: false };
  if (t[3] === "n") return { kind: "num", num: Number(t[4]) };
  return { kind: "text", text: r < p.model.dataStart ? retitle(String(t[4]), year, month) : String(t[4]) };
}

/** Bộ tính giá trị các ô (nhớ kết quả, chặn vòng lặp) cho mẫu + phần người dùng nhập */
export function evaluator(p: Prepared, o: Overrides, year: number, month: number) {
  const memo = new Map<number, Value>();
  const busy = new Set<number>();
  const get = (r: number, c: number): Value => {
    if (r < 1 || c < 1 || r > p.model.rows || c > p.model.cols) return null;
    const i = id(r, c);
    if (memo.has(i)) return memo.get(i)!;
    if (busy.has(i)) return { err: "#REF!" };
    const raw = rawOf(p, o, r, c, year, month);
    let v: Value = null;
    if (raw.kind === "num") v = raw.num;
    else if (raw.kind === "text") v = raw.text;
    else if (raw.kind === "formula") {
      busy.add(i);
      v = compileFormula(raw.user ? localFormula(raw.text) : raw.text)(get); // công thức người gõ: số kiểu Việt Nam (2026-12-24)
      busy.delete(i);
      if (v === null) v = 0;
    }
    memo.set(i, v);
    return v;
  };
  return get;
}

const nf = (fmt: string | undefined, n: number): string => {
  const f = fmt ?? "General";
  if (f === "General") return n.toLocaleString("vi-VN", { maximumFractionDigits: 3 });
  const pct = f.includes("%");
  const dec = /\.(0+|#+)/.exec(f.split(";")[0])?.[1].length ?? 0;
  const x = pct ? n * 100 : n;
  const s = x.toLocaleString("vi-VN", { minimumFractionDigits: /\.0/.test(f) ? dec : 0, maximumFractionDigits: dec, useGrouping: f.includes(",") });
  return pct ? `${s}%` : s;
};
export const formatValue = (v: Value, fmt: string | undefined): string => {
  if (v === null || v === "") return "";
  if (isErr(v)) return "";
  if (typeof v === "number") return nf(fmt, v);
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  return v;
};

/** Ô (r, c) nằm trong khung bảng — chỉ ô trong khung mới có đường kẻ (ngoài khung: đầu / cuối trang, không kẻ). */
/** Ô có kiểu ghi rõ bd = 0: KHÔNG kẻ dù nằm trong khung bảng (vd ô trống phía trên khối Than SX của mẫu PA, 2026-12-22 "bỏ mấy cái kẻ bảng thừa"). */
export const noFrame = (model: SheetModel, style?: number): boolean => !!style && model.styles[style - 1]?.bd === 0;

export function inBoxCell(model: SheetModel, r: number, c: number): boolean {
  const b = tableBox(model);
  return !!b && r >= b.top && r <= b.bottom && c >= b.left && c <= b.right;
}

const kindCache = new WeakMap<SheetModel, Map<number, NumKind>>();
/** Loại số của từng cột theo tiêu đề bảng (ô tiêu đề sát số liệu nhất quyết định trước); cột không có dấu hiệu = số lượng. */
function columnKinds(model: SheetModel): Map<number, NumKind> {
  let out = kindCache.get(model);
  if (out) return out;
  out = new Map();
  const top = tableBox(model)?.top ?? 1;
  const text = new Map(model.cells.filter((x) => x[3] === "t" && x[0] >= top && x[0] < model.dataStart).map((x) => [`${x[0]},${x[1]}`, String(x[4])]));
  for (let c = 1; c <= model.cols; c++) {
    for (let r = model.dataStart - 1; r >= top; r--) {
      const g = model.merges.find(([r1, c1, r2, c2]) => r >= r1 && r <= r2 && c >= c1 && c <= c2);
      const kind = headerKind(text.get(g ? `${g[0]},${g[1]}` : `${r},${c}`) ?? "");
      if (kind) { out.set(c, kind); break; }
    }
  }
  kindCache.set(model, out);
  return out;
}
/** Định dạng số của ô khi HIỆN và khi xuất Excel: vùng số liệu làm tròn theo reportRound.ts; phần đầu biểu giữ nguyên định dạng mẫu. */
export function cellFormat(model: SheetModel, r: number, c: number, nf: string | undefined): string | undefined {
  return r < model.dataStart ? nf : roundedFormat(nf, columnKinds(model).get(c) ?? "qty");
}
