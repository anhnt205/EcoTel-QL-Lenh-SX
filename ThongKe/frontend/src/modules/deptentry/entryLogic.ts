import type { RowProblem } from "@/modules/dataentry/shared/flatRowErrors";
import { canonicalOption, comboProblem, matchOption, normText, type MatchOpt } from "@/lib/optionMatch";
import { ENTRY_TYPE_KEY, type EntryConfig, type EntryField, type EntrySource } from "./entryConfigs";

/**
 * LOGIC THUẦN (không React, không gọi máy chủ) của biểu nhập liệu phân xưởng — cấu hình → cột, dòng nhập ↔ payload máy chủ,
 * kiểm từng dòng, đọc dòng Excel. Tách riêng để kiểm thử (tests/deptEntryLogic.test.ts) và để đổi cấu hình trường
 * (entryConfigs.ts) không đụng tới mã hiển thị.
 */

/** Dòng trong biểu nhập: mọi giá trị là CHỮ. Khoá `_…` là khoá nội bộ. Ô tích: "1" / "". Ô ngày: dd/MM/yyyy. */
export type DeptRow = Record<string, string>;

export interface Opt {
  value: string;
  label: string;
}

export type ColKind = "year" | "month" | "day" | "shift" | "text" | "num" | "combo" | "check" | "date" | "note";

export interface DeptCol {
  key: string;
  label: string;
  /** bề rộng mặc định trong biểu Tạo mới (px) */
  w: number;
  kind: ColKind;
  req?: boolean;
  /** ẩn sẵn */
  hidden?: boolean;
  /** tiêu đề nhóm / tên ngắn dưới nhóm (EntryField.group, EntryField.short) */
  group?: string;
  short?: string;
  /** cột SUY LUẬN từ ô khác (EntryField.deriveFrom): chỉ đọc, tô xám, không dán / điền cột / chép cột vào */
  derived?: boolean;
}

/** Máy chủ trả về cho một bản ghi (xem hợp đồng API /dept-entries). */
export interface DeptEntry {
  id: number;
  kind?: string;
  reportDate: string;
  shiftId?: number | null;
  shiftName?: string | null;
  note?: string | null;
  data?: Record<string, unknown> | null;
  createdAt?: string;
  updatedAt?: string;
  createdByName?: string | null;
}

/** Một phần tử của POST /bulk và thân PUT /{id}. */
export interface DeptPayload {
  reportDate: string;
  shiftId?: number;
  note?: string;
  data: Record<string, unknown>;
}

/** Ngữ cảnh tra danh mục khi kiểm / đổi dòng. */
export interface RowCtx {
  /** lựa chọn của từng ô chọn theo khoá trường */
  opts: Record<string, Opt[]>;
  /** lựa chọn Ca (giá trị "1", nhãn "Ca 1") */
  shifts: Opt[];
  /** hệ số định mức nhiên liệu theo tên chủng loại máy (chữ thường) */
  factors?: Map<string, number>;
}

// ── Ô tự tính trên máy người dùng (EntryField.formula) ───────────────────────────────────────────────────────
export const hasFormula = (config: EntryConfig) => config.fields.some((f) => f.formula);

/** Đầu vào của mọi công thức của dòng — đổi thì tính lại; dòng đang Sửa giữ số đã lưu cho tới khi đổi đầu vào. */
export const formulaSig = (config: EntryConfig, r: DeptRow): string =>
  config.fields
    .flatMap((f) =>
      !f.formula ? [] : f.formula.op === "calc" ? f.formula.inputs.map((k) => r[k]) : f.formula.op === "factor" ? [r[f.formula.a], r[f.formula.type], r[f.formula.plus ?? ""]] : [r[f.formula.a], r[f.formula.b]],
    )
    .map((v) => (v ?? "").trim())
    .join("|");

export function applyFormulas(config: EntryConfig, row: DeptRow, factors: Map<string, number> | undefined): DeptRow {
  let out = row;
  for (const f of config.fields) {
    const fm = f.formula;
    if (!fm) continue;
    let v: number | null = null;
    if (fm.op === "calc") {
      const cur = out;
      const res = fm.calc((k) => parseNumber(cur[k] ?? ""), cur);
      v = res === null || !Number.isFinite(res) ? null : res;
      const text = v === null ? "" : String(v);
      if ((out[f.key] ?? "") !== text) {
        if (out === row) out = { ...row };
        out[f.key] = text;
      }
      continue;
    }
    const a = parseNumber(out[fm.a] ?? "");
    if (fm.op === "factor") {
      const k = factors?.get((out[fm.type] ?? "").trim().toLowerCase());
      // a × hệ số + plus (NL ĐM = SL TH × hệ số + NL di chuyển) — trống cả hai thì để trống
      const plus = parseNumber(out[fm.plus ?? ""] ?? "");
      if (k !== undefined && (a !== null || plus !== null)) v = Math.round(((a ?? 0) * k + (plus ?? 0)) * 100) / 100;
    } else {
      const b = parseNumber(out[fm.b] ?? "");
      if (a !== null && b !== null) {
        if (fm.op === "minus") v = Math.round((a - b) * 100) / 100;
        else if (b !== 0) v = Math.round((a / b) * 100);
      }
    }
    const text = v === null ? "" : String(v);
    if ((out[f.key] ?? "") !== text) {
      if (out === row) out = { ...row };
      out[f.key] = text;
    }
  }
  return out;
}

const FIELD_W: Record<string, number> = { text: 140, number: 100, select: 150, checkbox: 70, date: 110 };
const KIND_OF: Record<EntryField["type"], ColKind> = { text: "text", number: "num", select: "combo", checkbox: "check", date: "date" };

let seq = 0;
export const uid = () => `d_${Date.now().toString(36)}_${(++seq).toString(36)}_${Math.random().toString(36).slice(2, 5)}`;

// ── Cột ───────────────────────────────────────────────────────────────────────────────────────────────────────
/** Cột của biểu Tạo mới, đúng thứ tự: Năm, Tháng, Ngày, Ca, các trường cấu hình, Ghi chú. */
/** Chia cột đang hiện thành đoạn cho tiêu đề hai tầng: cột liền nhau cùng nhóm → một đoạn; cột không nhóm → đoạn riêng. */
export function headerSegments<T extends { group?: string }>(cols: T[]): { group?: string; start: number; cols: T[] }[] {
  const out: { group?: string; start: number; cols: T[] }[] = [];
  cols.forEach((c, i) => {
    const last = out[out.length - 1];
    if (c.group && last?.group === c.group) last.cols.push(c);
    else out.push({ group: c.group, start: i, cols: [c] });
  });
  return out;
}

export function buildColumns(config: EntryConfig): DeptCol[] {
  return [
    { key: "year", label: "Năm", w: 78, kind: "year", req: true },
    { key: "month", label: "Tháng", w: 66, kind: "month", req: true },
    { key: "day", label: "Ngày", w: 66, kind: "day", req: true },
    { key: "shift", label: "Ca", w: 80, kind: "shift", req: true },
    ...config.fields.map(
      (f): DeptCol => ({ key: f.key, label: f.label, w: f.width ?? FIELD_W[f.type] ?? 130, kind: KIND_OF[f.type], req: !!f.required, hidden: !!f.defaultHidden && !f.required, group: f.group, short: f.short, derived: !!f.deriveFrom || !!f.computed || !!f.formula }),
    ),
    { key: "note", label: config.noteLabel ?? "Ghi chú", w: config.noteLabel ? 280 : 220, kind: "note" },
  ];
}

/** Khoá các cột ẩn sẵn (không gồm cột bắt buộc). */
export const defaultHiddenKeys = (config: EntryConfig): string[] => config.fields.filter((f) => f.defaultHidden && !f.required).map((f) => f.key);

/** Lỗi cấu hình (khoá trùng / trùng khoá cố định / thiếu nguồn ô chọn) — dùng trong kiểm thử để đổi cấu hình không làm hỏng trang. */
export function configProblems(config: EntryConfig): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const f of config.fields) {
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(f.key)) out.push(`khoá "${f.key}" không hợp lệ`);
    if (["year", "month", "day", "shift", "note"].includes(f.key)) out.push(`khoá "${f.key}" trùng cột cố định`);
    if (seen.has(f.key)) out.push(`khoá "${f.key}" bị trùng`);
    seen.add(f.key);
    if (f.type === "select" && !f.source && !(f.options?.length)) out.push(`ô chọn "${f.key}" thiếu source/options`);
  }
  return out;
}

// ── Danh mục → lựa chọn ───────────────────────────────────────────────────────────────────────────────────────
interface CodeNameLike {
  code?: string | null;
  name?: string | null;
  vehicleNumber?: string | null;
}
/** GIÁ TRỊ = MÃ (không có mã thì số xe / tên), NHÃN = "mã - tên". Trùng giá trị chỉ giữ mục đầu. */
export function optionsOf(items: CodeNameLike[], alwaysCodeName = false): Opt[] {
  const seen = new Set<string>();
  const out: Opt[] = [];
  for (const it of items) {
    const code = (it.code ?? "").trim();
    const name = (it.name ?? "").trim();
    const value = code || (it.vehicleNumber ?? "").trim() || name;
    if (!value || seen.has(value)) continue;
    seen.add(value);
    // alwaysCodeName (Chủng loại hàng, 2026-12-10 chủ dự án: "cứ hiện mã - tên, kể cả trùng"): có tên là LUÔN "mã - tên", kể cả mã trùng tên
    out.push({ value, label: name && (alwaysCodeName || name !== value) ? `${value} - ${name}` : value });
  }
  return out;
}

// ── Tự điền theo ô khác (EntryField.deriveFrom) ─────────────────────────────────────────────────────────────────
/** khoá trường đích → (mã ô nguồn viết thường → mã cần điền) */
export type DeriveMaps = Record<string, Map<string, string>>;
type LinkedItem = CodeNameLike & { id?: number } & Record<string, unknown>;
const valueOfItem = (it: CodeNameLike) => (it.code ?? "").trim() || (it.vehicleNumber ?? "").trim() || (it.name ?? "").trim();

/** Dựng bảng tự điền từ các danh mục đã tải (mỗi ô có `deriveFrom` một bảng). */
export function deriveMapsOf(config: EntryConfig, data: Partial<Record<EntrySource, LinkedItem[]>>): DeriveMaps {
  const out: DeriveMaps = {};
  for (const f of config.fields) {
    if (!f.deriveFrom) continue;
    const srcField = config.fields.find((x) => x.key === f.deriveFrom!.field);
    if (!srcField?.source) continue;
    const m = new Map<string, string>();
    if (f.source) {
      // ô chọn danh mục: thuộc tính của nguồn là ID bản ghi ở danh mục của chính ô này
      const targetCodeById = new Map<number, string>();
      for (const t of data[f.source] ?? []) if (typeof t.id === "number" && valueOfItem(t)) targetCodeById.set(t.id, valueOfItem(t));
      for (const it of data[srcField.source] ?? []) {
        const link = it[f.deriveFrom.link];
        const code = valueOfItem(it);
        const target = typeof link === "number" ? targetCodeById.get(link) : undefined;
        if (code && target) m.set(code.toLowerCase(), target);
      }
    } else {
      // ô chữ: lấy thẳng thuộc tính chữ của bản ghi nguồn (nhiều tên cách nhau "|" = thử lần lượt, như Vận tải: chủng loại xe, không có thì vật liệu)
      const props = f.deriveFrom.link.split("|");
      for (const it of data[srcField.source] ?? []) {
        const code = valueOfItem(it);
        const target = props.map((p) => it[p]).find((x) => typeof x === "string" && x.trim());
        if (code && typeof target === "string") m.set(code.toLowerCase(), target.trim());
      }
    }
    out[f.key] = m;
  }
  return out;
}

/**
 * Áp tự điền cho các dòng: ô nguồn của dòng ĐỔI so với lần thấy trước (`seen`: "mã dòng|khoá nguồn" → giá trị) và có trong bảng thì điền
 * ô đích; KHÔNG có trong bảng (hoặc ô nguồn bị xoá) thì XOÁ ô đích — vì ô đích chỉ đọc, không được để giá trị cũ của vị trí khác. Trả về mảng dòng MỚI nếu có dòng đổi, ngược lại null (để không vẽ lại thừa). `seen` được cập nhật tại chỗ.
 */
export function applyDerived(config: EntryConfig, maps: DeriveMaps, seen: Map<string, string>, rows: DeptRow[]): DeptRow[] | null {
  const derived = config.fields.filter((f) => f.deriveFrom);
  if (!derived.length) return null;
  const srcKeys = [...new Set(derived.map((f) => f.deriveFrom!.field))];
  let changed = false;
  const next = rows.map((r) => {
    let row = r;
    for (const srcKey of srcKeys) {
      const cur = (r[srcKey] ?? "").trim();
      const k = `${r._id}|${srcKey}`;
      if ((seen.get(k) ?? "") === cur) continue;
      seen.set(k, cur);
      for (const f of derived) {
        if (f.deriveFrom!.field !== srcKey) continue; // một ô nguồn có thể điền nhiều ô đích (Nhóm kho nhập + Tầng nhập)
        const target = (cur && maps[f.key]?.get(cur.toLowerCase())) || "";
        if ((row[f.key] ?? "") !== target) {
          if (row === r) row = { ...r };
          row[f.key] = target;
          changed = true;
        }
      }
    }
    return row;
  });
  return changed ? next : null;
}

/** Ghi nhớ giá trị nguồn HIỆN CÓ của các dòng (dòng đang Sửa / Sao chép không bị tự điền đè). */
export function seedDerivedSeen(config: EntryConfig, seen: Map<string, string>, rows: DeptRow[]) {
  for (const f of config.fields) {
    if (!f.deriveFrom) continue;
    for (const r of rows) seen.set(`${r._id}|${f.deriveFrom.field}`, (r[f.deriveFrom.field] ?? "").trim());
  }
}

/** Dòng đọc từ Excel: ô suy luận LUÔN theo ô nguồn (chỉ đọc — giá trị trong file bị bỏ qua; không có trong bảng thì để trống). */
export function overrideDerived(config: EntryConfig, maps: DeriveMaps, row: DeptRow): DeptRow {
  let out = row;
  for (const f of config.fields) {
    if (!f.deriveFrom) continue;
    const cur = (row[f.deriveFrom.field] ?? "").trim();
    const target = (cur && maps[f.key]?.get(cur.toLowerCase())) || "";
    if ((out[f.key] ?? "") !== target) {
      if (out === row) out = { ...row };
      out[f.key] = target;
    }
  }
  return out;
}

// ── Ô tính ở máy chủ (EntryField.computed) ──────────────────────────────────────────────────────────────────────
/** Khoá các ô máy chủ tính — trùng tên với trường của DeptDeriveResult ở máy chủ. */
export const COMPUTED_KEYS = ["model", "densityQa", "densityNoQa", "totalM3", "totalTonQa", "loadTt", "tonTt"] as const;
export const hasComputed = (config: EntryConfig) => config.fields.some((f) => f.computed);

/** Yêu cầu tính của một dòng (khớp DeptDeriveItem ở máy chủ). Số chuyến / Trừ vơi không đọc được thì bỏ. */
export interface DeriveRequestItem {
  reportDate: string | null;
  cargoType: string;
  vehicleNo: string;
  excavator: string;
  excavationArea: string;
  tripCount: number | null;
  deduction: number | null;
  /** KL qua cân/TĐ (tấn) — Tấn (TT) lấy nó nếu khác 0 */
  weighedTon: number | null;
  /** Trừ vơi (tấn) */
  deductionTon: number | null;
  /** Số cân (tab Nhập Than SX & SPNT) — Tổng tấn (QA) lấy nó nếu khác 0 */
  scaleNo: number | null;
  /** "THAN_SX" cho tab Nhập Than SX & SPNT (có trường Số cân), còn lại = tab Nhập chuyển tải */
  mode: "THAN_SX" | "CHUYEN_TAI";
}
const numOrNull = (s: string | undefined) => {
  const t = (s ?? "").trim().replace(/,/g, ".");
  return t !== "" && Number.isFinite(Number(t)) ? Number(t) : null;
};
export function deriveRequestOf(r: DeptRow, config: EntryConfig): DeriveRequestItem {
  return {
    reportDate: dateOfRow(r) || null,
    cargoType: (r.cargoType ?? "").trim(),
    vehicleNo: (r.vehicleNo ?? "").trim(),
    excavator: (r.excavator ?? "").trim(),
    excavationArea: (r.excavationArea ?? "").trim(),
    tripCount: numOrNull(r.tripCount),
    deduction: numOrNull(r.deductM3),
    weighedTon: numOrNull(r.weighedTon),
    deductionTon: numOrNull(r.deductTon),
    scaleNo: numOrNull(r.scaleNo),
    mode: config.fields.some((f) => f.key === "scaleNo") ? "THAN_SX" : "CHUYEN_TAI",
  };
}
/** Chữ ký đầu vào: đổi thì phải tính lại. Dòng chưa có gì để tính = "" (không gọi máy chủ). */
export function deriveSigOf(config: EntryConfig, r: DeptRow): string {
  const q = deriveRequestOf(r, config);
  if (!q.reportDate && !q.cargoType && !q.vehicleNo) return "";
  return JSON.stringify(q);
}
export type DeriveResultItem = Partial<Record<(typeof COMPUTED_KEYS)[number], number | string | null>>;
/** Ghi kết quả máy chủ vào các ô tính của dòng (null → ô trống). Giữ nguyên dòng nếu không có gì đổi. */
export function applyComputed(config: EntryConfig, row: DeptRow, res: DeriveResultItem | undefined): DeptRow {
  let out = row;
  for (const f of config.fields) {
    if (!f.computed) continue;
    const raw = res?.[f.key as (typeof COMPUTED_KEYS)[number]];
    const v = raw === null || raw === undefined || raw === "" || !Number.isFinite(Number(raw)) ? "" : String(Number(raw));
    if ((out[f.key] ?? "") !== v) {
      if (out === row) out = { ...row };
      out[f.key] = v;
    }
  }
  return out;
}

/** Lựa chọn cho từng ô chọn của cấu hình: theo `source` (danh mục đã tải) hoặc `options` cố định. */
export function fieldOptions(config: EntryConfig, sources: Partial<Record<EntrySource, Opt[]>>): Record<string, Opt[]> {
  const out: Record<string, Opt[]> = {};
  for (const f of config.fields) {
    if (f.type !== "select") continue;
    out[f.key] = f.source ? (sources[f.source] ?? []) : (f.options ?? []).map((v) => ({ value: v, label: v }));
  }
  return out;
}

// ── Ca ────────────────────────────────────────────────────────────────────────────────────────────────────────
/** "Ca 1" / "ca 1" → "1". */
export const cleanShift = (v: unknown): string => String(v ?? "").trim().replace(/^ca\s*/i, "").trim();

interface ShiftLike {
  id: number;
  name: number | string;
}
/** Ca tăng dần (Ca 1 → Ca 4), giá trị "1", nhãn "Ca 1". */
export function shiftOptionsOf(shifts: ShiftLike[]): Opt[] {
  const seen = new Set<string>();
  const out: Opt[] = [];
  for (const s of shifts) {
    const v = cleanShift(s.name);
    if (!v || seen.has(v)) continue;
    seen.add(v);
    out.push({ value: v, label: `Ca ${v}` });
  }
  return out.sort((a, b) => Number(a.value) - Number(b.value) || a.value.localeCompare(b.value));
}

/** Id ca theo giá trị ("1" / "Ca 1"); không có → undefined. */
export function shiftIdOf(shifts: ShiftLike[], value: string): number | undefined {
  const k = cleanShift(value).toLowerCase();
  if (!k) return undefined;
  return shifts.find((s) => cleanShift(s.name).toLowerCase() === k)?.id;
}

/** Quy chữ gõ/dán về giá trị Ca của danh mục ("ca 1" → "1"); không khớp thì giữ chữ đã bỏ tiền tố "Ca". */
export function canonShift(shifts: Opt[], raw: string): string {
  const t = cleanShift(raw);
  return matchOption(shifts, t).value ?? t;
}

// ── Số / ngày / ô tích ────────────────────────────────────────────────────────────────────────────────────────
/** "1.234,5" hoặc "1234.5" hoặc "12,5" → số; không phải số → null. Trống → null. */
export function parseNumber(raw: string): number | null {
  const s = (raw ?? "").trim().replace(/\s+/g, "");
  if (!s) return null;
  let t = s;
  if (t.includes(",") && t.includes(".")) {
    // kiểu cuối cùng là dấu thập phân
    t = t.lastIndexOf(",") > t.lastIndexOf(".") ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  } else if (t.includes(",")) t = t.replace(",", ".");
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export const isNumberText = (raw: string) => !(raw ?? "").trim() || parseNumber(raw) !== null;

const pad2 = (n: number | string) => String(n).padStart(2, "0");
const validYmd = (y: number, m: number, d: number) => {
  const t = new Date(y, m - 1, d);
  return y >= 1900 && y <= 2200 && t.getFullYear() === y && t.getMonth() + 1 === m && t.getDate() === d;
};

/**
 * Ngày gõ/dán/đọc từ Excel → "yyyy-MM-dd"; không đọc được → null. Nhận: yyyy-MM-dd, d/M/yyyy, d-M-yyyy, d.M.yyyy, số sê-ri Excel
 * (mốc 1899-12-30). Dạng x/y/zz (2 chữ số năm) không nhận — tránh hiểu nhầm.
 */
export function parseDateLoose(raw: string): string | null {
  const s = (raw ?? "").trim();
  if (!s) return null;
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/.exec(s);
  if (m && validYmd(+m[1], +m[2], +m[3])) return `${m[1]}-${pad2(m[2])}-${pad2(m[3])}`;
  m = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/.exec(s);
  if (m && validYmd(+m[3], +m[2], +m[1])) return `${m[3]}-${pad2(m[2])}-${pad2(m[1])}`;
  if (/^\d+(\.\d+)?$/.test(s)) {
    const serial = Number(s);
    if (serial > 20000 && serial < 80000) {
      const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(serial) * 86400000);
      return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
    }
  }
  return null;
}

/** "yyyy-MM-dd" → "dd/MM/yyyy" (không phải ISO thì giữ nguyên). */
export function isoToDMY(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec((iso ?? "").trim());
  return m ? `${m[3]}/${m[2]}/${m[1]}` : (iso ?? "");
}

export const truthy = (v: unknown): boolean => {
  const s = String(v ?? "").trim().toLowerCase();
  return s !== "" && !/^(0|không|khong|no|false|n|f)$/.test(s);
};

/** Ngày của dòng "yyyy-MM-dd" từ ô Năm/Tháng/Ngày; sai ngày (30/2…) → "". */
export function dateOfRow(r: DeptRow): string {
  const y = (r.year ?? "").trim();
  const m = (r.month ?? "").trim();
  const d = (r.day ?? "").trim();
  if (!/^\d{4}$/.test(y) || !/^\d{1,2}$/.test(m) || !/^\d{1,2}$/.test(d)) return "";
  return validYmd(+y, +m, +d) ? `${y}-${pad2(m)}-${pad2(d)}` : "";
}

// ── Dòng ──────────────────────────────────────────────────────────────────────────────────────────────────────
/** Dòng mới: Năm + Tháng chọn sẵn theo thời gian hiện tại, Ngày / Ca để trống cho người nhập chọn. */
export function newRow(config: EntryConfig, base: Partial<DeptRow> = {}): DeptRow {
  const d = new Date();
  return {
    _id: uid(),
    year: String(d.getFullYear()),
    month: String(d.getMonth() + 1),
    day: "",
    shift: "",
    note: "",
    ...Object.fromEntries(config.fields.map((f) => [f.key, ""])),
    ...base,
  };
}

/** Dòng chưa nhập gì thuộc phần dữ liệu (chỉ có Năm/Tháng/Ngày/Ca chọn sẵn) → bỏ qua khi lưu. */
export const isBlankRow = (config: EntryConfig, r: DeptRow): boolean => !(r.note ?? "").trim() && config.fields.every((f) => !(r[f.key] ?? "").trim());

/** Bản ghi máy chủ → dòng nhập (để Sửa / Sao chép). `_entryId` = mã bản ghi (Sao chép thì bỏ). */
export function entryToRow(config: EntryConfig, e: DeptEntry): DeptRow {
  const [y, m, d] = (e.reportDate ?? "").split("-");
  const data = e.data ?? {};
  const row: DeptRow = {
    _id: uid(),
    _entryId: String(e.id),
    year: y ? String(Number(y)) : "",
    month: m ? String(Number(m)) : "",
    day: d ? String(Number(d.slice(0, 2))) : "",
    shift: cleanShift(e.shiftName),
    note: e.note ?? "",
  };
  if (config.sheet && data.sheetOrder !== null && data.sheetOrder !== undefined) row._order = String(data.sheetOrder);
  for (const f of config.fields) {
    const v = data[f.key];
    if (v === null || v === undefined) row[f.key] = "";
    else if (f.type === "checkbox") row[f.key] = truthy(v) ? "1" : "";
    else if (f.type === "date") row[f.key] = isoToDMY(String(v));
    else row[f.key] = String(v);
  }
  return row;
}

/** Sao chép: giữ nội dung, bỏ mã bản ghi (thành dòng mới). */
export const asCopy = (r: DeptRow): DeptRow => {
  const { _entryId, ...rest } = r;
  void _entryId;
  return { ...rest, _id: uid() };
};

// ── Kiểm từng dòng ────────────────────────────────────────────────────────────────────────────────────────────
/**
 * Lỗi của một dòng. Ô TRỐNG bắt buộc = "thiếu …" (chỉ báo khi bấm Xác nhận); giá trị sai (không phải số, ngày sai, không có trong
 * danh mục) báo ngay — xem FlatRowErrors.
 */
export function rowProblems(config: EntryConfig, r: DeptRow, ctx: RowCtx): RowProblem[] {
  const p: RowProblem[] = [];
  const y = (r.year ?? "").trim();
  const m = (r.month ?? "").trim();
  const d = (r.day ?? "").trim();
  if (!dateOfRow(r)) {
    const names = { year: "Năm", month: "Tháng", day: "Ngày" } as const;
    const miss = (["year", "month", "day"] as const).filter((k) => !(r[k] ?? "").trim());
    p.push(
      miss.length
        ? { keys: [...miss], msg: `thiếu ${miss.map((k) => names[k]).join("/")}`, missing: true }
        : { keys: ["year", "month", "day"], msg: `Năm/Tháng/Ngày không hợp lệ (${d}/${m}/${y})` },
    );
  }
  const shift = (r.shift ?? "").trim();
  if (!shift) p.push({ keys: ["shift"], msg: "thiếu Ca", missing: true });
  else if (ctx.shifts.length && !matchOption(ctx.shifts, cleanShift(shift)).value) p.push({ keys: ["shift"], msg: `Ca: «${shift}» không có trong danh mục` });

  for (const f of config.fields) {
    const raw = (r[f.key] ?? "").trim();
    if (!raw) {
      if (f.required && f.type !== "checkbox") p.push({ keys: [f.key], msg: `thiếu ${f.label}`, missing: true });
      continue;
    }
    if (f.type === "number" && parseNumber(raw) === null) p.push({ keys: [f.key], msg: `${f.label}: «${raw}» không phải số` });
    else if (f.type === "date" && !parseDateLoose(raw)) p.push({ keys: [f.key], msg: `${f.label}: «${raw}» không phải ngày (dùng dd/MM/yyyy)` });
    else if (f.type === "select") {
      const msg = comboProblem(f.label, ctx.opts[f.key] ?? [], raw);
      if (msg) p.push({ keys: [f.key], msg });
    }
  }
  return p;
}

// ── Dòng → payload ────────────────────────────────────────────────────────────────────────────────────────────
/** Giá trị lưu của một ô chọn: mã khớp trong danh mục (không khớp thì giữ chữ đã gõ — dòng như vậy đã bị rowProblems chặn). */
const codeOf = (opts: readonly MatchOpt[] | undefined, raw: string) => (opts?.length ? canonicalOption(opts, raw) : raw.trim());

/**
 * Dòng nhập → phần tử gửi máy chủ. `forUpdate` (PUT): ô trống gửi `null` (xoá giá trị cũ dù máy chủ thay hay gộp), Ghi chú luôn gửi;
 * tạo mới (POST /bulk): ô trống bỏ hẳn khỏi `data`.
 */
export function rowToPayload(config: EntryConfig, r: DeptRow, ctx: RowCtx, shiftId: number | undefined, forUpdate = false): DeptPayload {
  const data: Record<string, unknown> = {};
  if (config.variantLabel) data[ENTRY_TYPE_KEY] = config.variantLabel; // loại nhập (màn nhiều loại)
  for (const f of config.fields) {
    const raw = (r[f.key] ?? "").trim();
    let v: unknown = null;
    if (f.type === "checkbox") v = r[f.key] === "1";
    else if (!raw) v = null;
    else if (f.type === "number") v = parseNumber(raw);
    else if (f.type === "date") v = parseDateLoose(raw);
    else if (f.type === "select") v = codeOf(ctx.opts[f.key], raw);
    else v = raw;
    if (v === null && !forUpdate) continue;
    data[f.key] = v;
  }
  const note = (r.note ?? "").trim();
  const out: DeptPayload = { reportDate: dateOfRow(r), data };
  if (shiftId !== undefined) out.shiftId = shiftId;
  if (note || forUpdate) out.note = note;
  return out;
}

/** Chia mảng thành lô. */
export function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

// ── Dán từ Excel ──────────────────────────────────────────────────────────────────────────────────────────────
/** Một ô dán (chữ) → phần cập nhật dòng, theo kiểu cột. Cột tự động không có ở biểu này. */
export function pastePatch(c: DeptCol, v: string, ctx: RowCtx, opts?: Opt[]): Partial<DeptRow> {
  switch (c.kind) {
    case "year":
      return { year: v };
    case "month":
    case "day":
      return { [c.key]: /^\d+$/.test(v) ? String(Number(v)) : v };
    case "shift":
      return { shift: canonShift(ctx.shifts, v) };
    case "combo":
      return { [c.key]: canonicalOption(opts ?? [], v) };
    case "check":
      return { [c.key]: truthy(v) ? "1" : "" };
    case "date": {
      const iso = parseDateLoose(v);
      return { [c.key]: iso ? isoToDMY(iso) : v };
    }
    default:
      return { [c.key]: v };
  }
}

// ── Excel ─────────────────────────────────────────────────────────────────────────────────────────────────────
/** Tiêu đề cột trong file Excel = đúng tiêu đề cột của bảng: Năm, Tháng, Ngày, Ca, các trường, Ghi chú. */
export function excelColumns(config: EntryConfig): { key: string; header: string; col: DeptCol }[] {
  return buildColumns(config).map((col) => ({ key: col.key, header: col.label, col }));
}

/** Tiêu đề (đã chuẩn hoá: bỏ dấu, hoa thường, bỏ dấu * bắt buộc) → khoá cột. */
export function headerLookup(config: EntryConfig): Map<string, string> {
  const m = new Map<string, string>();
  // tên cũ trước, tên hiện tại sau (tên hiện tại thắng nếu trùng)
  for (const f of config.fields) for (const a of f.aliases ?? []) m.set(normHeader(a), f.key);
  for (const c of excelColumns(config)) m.set(normHeader(c.header), c.key);
  return m;
}
export const normHeader = (s: unknown): string => normText(String(s ?? "").replace(/\*/g, "").replace(/\s+/g, " "));

/**
 * Một dòng của sheet (tiêu đề → giá trị) → dòng nhập. Tiêu đề lạ bị bỏ qua. `any` = có ít nhất một ô có chữ.
 * Ô ngày đọc linh hoạt (dd/MM/yyyy, yyyy-MM-dd, số sê-ri Excel) rồi đổi về dd/MM/yyyy; ô chọn quy về MÃ theo danh mục.
 */
export function rowFromExcelRecord(config: EntryConfig, rec: Record<string, unknown>, lookup: Map<string, string>, ctx: RowCtx): { row: DeptRow; any: boolean } {
  const row = newRow(config, { year: "", month: "", day: "" });
  let any = false;
  const cols = new Map(buildColumns(config).map((c) => [c.key, c]));
  for (const [header, value] of Object.entries(rec)) {
    const key = lookup.get(normHeader(header));
    if (!key) continue;
    const text = value === null || value === undefined ? "" : typeof value === "number" ? String(value) : String(value).trim();
    if (!text) continue;
    any = true;
    const col = cols.get(key)!;
    Object.assign(row, pastePatch(col, text, ctx, ctx.opts[key]));
  }
  return { row, any };
}

/** Giá trị một ô khi XUẤT Excel: số lấy giá trị thật từ `data`, còn lại lấy chữ máy chủ đã tính (`cells`). */
export function excelCellValue(col: DeptCol, cells: Record<string, string> | undefined, data: Record<string, unknown> | undefined): string | number {
  const text = cells?.[col.key] ?? "";
  if (col.kind === "num") {
    const raw = data?.[col.key];
    if (typeof raw === "number" && Number.isFinite(raw)) return raw;
    const n = parseNumber(text);
    return n === null ? text : n;
  }
  if (col.kind === "year" || col.kind === "month" || col.kind === "day") {
    const n = /^\d+$/.test(text) ? Number(text) : NaN;
    return Number.isFinite(n) ? n : text;
  }
  return text;
}

/** Chữ các cột của MỘT bản ghi (năm / tháng / ngày / ca / ghi chú + mọi khoá trong data) — cùng dạng `cells` máy chủ trả cho bảng; dùng khi Tải xuống dòng không nằm trong trang đang xem. */
export function cellsOfEntry(e: DeptEntry): Record<string, string> {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(e.reportDate ?? "");
  const c: Record<string, string> = {
    year: m ? String(Number(m[1])) : "",
    month: m ? String(Number(m[2])) : "",
    day: m ? String(Number(m[3])) : "",
    shift: e.shiftName == null ? "" : String(e.shiftName),
    note: e.note ?? "",
  };
  for (const [k, v] of Object.entries(e.data ?? {})) if (!(k in c)) c[k] = v === null || v === undefined ? "" : typeof v === "boolean" ? (v ? "Có" : "") : String(v);
  return c;
}

/** Khoảng giới hạn một lần Tải xuống / Tải lên. */
export const EXPORT_MAX_ROWS = 50_000;
/**
 * Cỡ một trang khi duyệt hết bảng (Tải xuống, bảng tháng Cơ khí, Sản lượng…). PHẢI ≤ GridEngine.MAX_PAGE_SIZE của máy chủ (500): máy chủ cắt
 * cỡ trang về 500 mà vòng lặp lại tính trang theo 1000 → bỏ sót dòng. Lỗi thật 2026-12-22: tháng 12 Cơ khí 1.680 dòng chỉ tải được 1.000
 * (thiếu 1–13/12) → Sản lượng máy 155.12 ra 12 ngày / 16 ca thay vì 17 / 24, bảng tháng mất các ô đã nhập.
 */
export const EXPORT_PAGE_SIZE = 500;
export const IMPORT_MAX_ROWS = 20_000;
export const BULK_BATCH = 200;
