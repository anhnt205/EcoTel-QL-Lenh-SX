import { DUY_TU_KEY, JOB_KEYS, duyTuOf, fuelNormOf } from "./coKhiLogic";
import { cleanShift, parseNumber, type DeptEntry } from "./entryLogic";

/**
 * Cơ khí cầu đường — NHẬP THEO THÁNG đúng bố cục sheet "Chi tiết giờ gạt" (2026-12-16, chủ dự án: "đổ như file … mỗi thiết bị
 * 30/31 ngày", "cột trên như này", "thứ tự thiết bị như trong file").
 *
 * Mỗi máy 1 dòng / ngày; mỗi đại lượng chia CA1 / CA2 / CA3 / CỘNG. Lưu vẫn là MỘT BẢN GHI / máy / ngày / ca (dept_entries CO_KHI,
 * cùng khoá dữ liệu với bảng ca) — bảng tháng chỉ là cách nhìn khác của cùng dữ liệu.
 *
 * Công thức như file:
 *   Ca HĐ = 1 nếu ca có giờ; Lũy kế = Ca HĐ cộng (cột H = G)
 *   Gạt duy tu = Giờ − mọi công việc khác (cột BE)
 *   Tồn đầu CA1 = tồn cuối CA3 ngày trước (BL = CE dòng trên), CA2 = tồn cuối CA1, CA3 = tồn cuối CA2;
 *     ngày 1 CA1 = tồn cuối lần gần nhất của tháng trước (chưa có thì gõ tay)
 *   Tồn cuối: gõ khi đo; để trống = tồn đầu + lĩnh (không tiêu thụ) — file Excel gõ lại cùng số mỗi ca
 *   Tiêu thụ = tồn đầu + lĩnh − tồn cuối; Định mức theo dòng máy × hệ số loại (coKhiLogic.fuelNormOf)
 *   ĐM × HS = ĐM cộng × HS cty; So sánh = Tiêu thụ cộng − ĐM cộng; So sánh áp HS = Tiêu thụ cộng − ĐM × HS
 *   Hệ số loại / HS cty: gõ ở một ngày thì áp cho các ngày sau (tới khi gõ số khác); đầu tháng lấy lần gần nhất tháng trước.
 */

export const SHIFTS = ["1", "2", "3"] as const;
export type Shift = (typeof SHIFTS)[number];
/** ô gõ theo ca */
export const SHIFT_INPUTS = ["hours", ...JOB_KEYS, "fuelIssued", "fuelEnd"] as const;
/** ô gõ theo ngày */
export const DAY_INPUTS = ["kFactor", "coFactor", "pvOther"] as const;

/** Ô của một máy trong tháng: `${ngày}.${ca}.${khoá}` (theo ca) hoặc `${ngày}.${khoá}` (theo ngày); tồn đầu gõ tay: `1.1.fuelBegin`. */
export type MonthCells = Record<string, string>;
export const shiftKey = (day: number, shift: string, key: string) => `${day}.${shift}.${key}`;
export const dayKey = (day: number, key: string) => `${day}.${key}`;

/** Số liệu đầu tháng lấy từ lần gần nhất trước tháng (cùng máy). */
export interface Prior {
  kFactor: number | null;
  coFactor: number | null;
  fuelEnd: number | null;
}

export interface ShiftCalc {
  caHd: number;
  hours: number | null;
  jobs: Record<string, number | null>;
  duyTu: number | null;
  begin: number | null;
  issued: number | null;
  end: number | null;
  /** tồn cuối do người dùng gõ (false = tự lấy tồn đầu + lĩnh) */
  endTyped: boolean;
  used: number | null;
  norm: number | null;
  /** ca có số liệu cần lưu */
  has: boolean;
}

export interface DayCalc {
  day: number;
  kFactor: number | null;
  kTyped: boolean;
  coFactor: number | null;
  coTyped: boolean;
  pvOther: number | null;
  /** tồn đầu ngày 1 CA1 gõ tay */
  beginTyped: boolean;
  shifts: Record<Shift, ShiftCalc>;
  /** cột CỘNG của các đại lượng theo ca */
  sum: Record<string, number | null>;
  normAdj: number | null;
  diff: number | null;
  diffAdj: number | null;
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const add = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : r2(a + b));
const num = (cells: MonthCells, key: string) => parseNumber(cells[key] ?? "");
/** khoá của cột CỘNG: giờ, từng việc, duy tu, ca HĐ, lĩnh, định mức, tiêu thụ */
export const SUM_KEYS = ["caHd", "hours", ...JOB_KEYS, DUY_TU_KEY, "issued", "norm", "used"] as const;

/** Tính cả tháng của MỘT máy (dòng theo ngày, chuỗi tồn đầu ← tồn cuối). */
export function calcMachine(machine: string, days: number, cells: MonthCells, prior: Prior | undefined): DayCalc[] {
  const out: DayCalc[] = [];
  let k = prior?.kFactor ?? null;
  let co = prior?.coFactor ?? null;
  let prevEnd = prior?.fuelEnd ?? null;
  for (let day = 1; day <= days; day++) {
    const kIn = num(cells, dayKey(day, "kFactor"));
    const coIn = num(cells, dayKey(day, "coFactor"));
    if (kIn !== null) k = kIn;
    if (coIn !== null) co = coIn;
    const beginIn = day === 1 ? num(cells, shiftKey(1, "1", "fuelBegin")) : null;
    const shifts = {} as Record<Shift, ShiftCalc>;
    const sum: Record<string, number | null> = Object.fromEntries(SUM_KEYS.map((s) => [s, null]));
    for (const s of SHIFTS) {
      const n = (key: string) => (key === "kFactor" ? k : num(cells, shiftKey(day, s, key)));
      const hours = n("hours");
      const jobs: Record<string, number | null> = Object.fromEntries(JOB_KEYS.map((j) => [j, n(j)]));
      const duyTu = duyTuOf(n);
      const begin = s === "1" && beginIn !== null ? beginIn : prevEnd;
      const issued = n("fuelIssued");
      const endIn = n("fuelEnd");
      const autoEnd = begin === null && issued === null ? null : r2((begin ?? 0) + (issued ?? 0));
      const end = endIn ?? autoEnd;
      const used = end === null ? null : r2((begin ?? 0) + (issued ?? 0) - end);
      const norm = fuelNormOf(machine, (key) => (key === DUY_TU_KEY ? duyTu : n(key)));
      const caHd = hours !== null && hours > 0 ? 1 : 0;
      // số 0 (file Excel ghi 0 ở ca không làm) và tồn cuối trùng tồn đầu + lĩnh không tạo bản ghi
      const nz = (v: number | null) => v !== null && v !== 0;
      const has = nz(hours) || JOB_KEYS.some((j) => nz(jobs[j])) || nz(issued) || (endIn !== null && endIn !== autoEnd) || (s === "1" && beginIn !== null);
      shifts[s] = { caHd, hours, jobs, duyTu, begin, issued, end, endTyped: endIn !== null, used, norm, has };
      prevEnd = end;
      const vals: Record<string, number | null> = { caHd, hours, ...jobs, [DUY_TU_KEY]: duyTu, issued, norm, used: has ? used : null };
      for (const key of SUM_KEYS) sum[key] = add(sum[key], vals[key]);
    }
    const normAdj = sum.norm === null ? null : r2(sum.norm * (co ?? 1));
    const any = sum.used !== null || sum.norm !== null;
    out.push({
      day,
      kFactor: k,
      kTyped: kIn !== null,
      coFactor: co,
      coTyped: coIn !== null,
      pvOther: num(cells, dayKey(day, "pvOther")),
      beginTyped: beginIn !== null,
      shifts,
      sum,
      normAdj,
      diff: any ? r2((sum.used ?? 0) - (sum.norm ?? 0)) : null,
      diffAdj: any ? r2((sum.used ?? 0) - (normAdj ?? 0)) : null,
    });
  }
  return out;
}

/** Cộng các ngày (dòng CỘNG của máy / TỔNG CỘNG). `lastEnd` = tồn cuối CA3 ngày cuối có số (file: LOOKUP ô cuối). */
export function sumDays(list: DayCalc[]): { sum: Record<string, number | null>; normAdj: number | null; diff: number | null; diffAdj: number | null; pvOther: number | null; lastEnd: number | null } {
  const sum: Record<string, number | null> = Object.fromEntries(SUM_KEYS.map((s) => [s, null]));
  let normAdj: number | null = null;
  let diff: number | null = null;
  let diffAdj: number | null = null;
  let pvOther: number | null = null;
  let lastEnd: number | null = null;
  for (const d of list) {
    for (const key of SUM_KEYS) sum[key] = add(sum[key], d.sum[key]);
    normAdj = add(normAdj, d.normAdj);
    diff = add(diff, d.diff);
    diffAdj = add(diffAdj, d.diffAdj);
    pvOther = add(pvOther, d.pvOther);
    if (d.shifts["3"].end !== null) lastEnd = d.shifts["3"].end;
  }
  return { sum, normAdj, diff, diffAdj, pvOther, lastEnd };
}

/** Dữ liệu một bản ghi (máy / ngày / ca) để lưu — null nếu ca đó không có gì để lưu. */
export function shiftData(machine: string, machineLine: string, d: DayCalc, s: Shift): Record<string, unknown> | null {
  const c = d.shifts[s];
  const pv = s === "1" ? d.pvOther : null;
  if (!c.has && pv === null) return null;
  const co = d.coFactor ?? 1;
  const data: Record<string, unknown> = {
    machine,
    machineLine,
    kFactor: d.kFactor,
    hours: c.hours,
    ...c.jobs,
    [DUY_TU_KEY]: c.duyTu,
    pvOther: pv,
    fuelBegin: c.begin,
    fuelIssued: c.issued,
    fuelEnd: c.end,
    fuelUsed: c.used,
    fuelNorm: c.norm,
    coFactor: d.coFactor,
    fuelNormAdj: c.norm === null ? null : r2(c.norm * co),
    fuelDiff: c.used === null && c.norm === null ? null : r2((c.used ?? 0) - (c.norm ?? 0)),
    fuelDiffAdj: c.used === null && c.norm === null ? null : r2((c.used ?? 0) - (c.norm === null ? 0 : c.norm * co)),
  };
  for (const key of Object.keys(data)) if (data[key] === null || data[key] === undefined) delete data[key];
  return data;
}

/** "yyyy-mm-dd" → ngày trong tháng nếu thuộc tháng `ym` ("yyyy-mm"). */
const dayIn = (ym: string, iso: string) => (iso.slice(0, 7) === ym ? Number(iso.slice(8, 10)) : 0);
const stamp = (e: DeptEntry) => `${e.reportDate}|${cleanShift(e.shiftName).padStart(2, "0")}|${String(e.id).padStart(12, "0")}`;
const n0 = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null);

export interface Loaded {
  /** ô theo máy */
  cells: Record<string, MonthCells>;
  /** bản ghi đang có theo `${máy}|${ngày}|${ca}` (bản mới nhất nếu trùng) */
  entries: Map<string, DeptEntry>;
  prior: Record<string, Prior>;
}

/** Dựng ô của bảng tháng từ các bản ghi (tháng trước + tháng này). Ô tự lấy được (hệ số giữ nguyên, tồn cuối = tồn đầu + lĩnh) không ghi thành ô gõ. */
export function loadMonth(ym: string, days: number, list: DeptEntry[]): Loaded {
  const sorted = [...list].sort((a, b) => (stamp(a) < stamp(b) ? -1 : 1));
  const prior: Record<string, Prior> = {};
  const cells: Record<string, MonthCells> = {};
  const entries = new Map<string, DeptEntry>();
  for (const e of sorted) {
    const d = e.data ?? {};
    const machine = String(d.machine ?? "").trim();
    if (!machine) continue;
    const day = dayIn(ym, e.reportDate);
    if (e.reportDate < `${ym}-01`) {
      const p = (prior[machine] ??= { kFactor: null, coFactor: null, fuelEnd: null });
      p.kFactor = n0(d.kFactor) ?? p.kFactor;
      p.coFactor = n0(d.coFactor) ?? p.coFactor;
      p.fuelEnd = n0(d.fuelEnd) ?? p.fuelEnd;
      continue;
    }
    const s = cleanShift(e.shiftName);
    if (!day || day > days || !(SHIFTS as readonly string[]).includes(s)) continue;
    entries.set(`${machine}|${day}|${s}`, e);
    const c = (cells[machine] ??= {});
    for (const key of ["hours", ...JOB_KEYS, "fuelIssued", "fuelEnd"]) {
      const v = n0(d[key]);
      if (v !== null) c[shiftKey(day, s, key)] = String(v);
    }
    for (const key of DAY_INPUTS) {
      const v = n0(d[key]);
      if (v !== null) c[dayKey(day, key)] = String(v);
    }
    if (day === 1 && s === "1" && n0(d.fuelBegin) !== null) c[shiftKey(1, "1", "fuelBegin")] = String(n0(d.fuelBegin));
  }
  // bỏ ô "gõ" trùng với giá trị tự lấy → sửa một ngày trước thì các ngày sau tự đi theo
  for (const [machine, c] of Object.entries(cells)) {
    const p = prior[machine];
    let k = p?.kFactor ?? null;
    let co = p?.coFactor ?? null;
    for (let day = 1; day <= days; day++) {
      const kv = num(c, dayKey(day, "kFactor"));
      if (kv !== null && kv === k) delete c[dayKey(day, "kFactor")];
      else if (kv !== null) k = kv;
      const cv = num(c, dayKey(day, "coFactor"));
      if (cv !== null && cv === co) delete c[dayKey(day, "coFactor")];
      else if (cv !== null) co = cv;
    }
    if (p?.fuelEnd !== null && p?.fuelEnd !== undefined && num(c, shiftKey(1, "1", "fuelBegin")) === p.fuelEnd) delete c[shiftKey(1, "1", "fuelBegin")];
    // tồn cuối trùng tồn đầu + lĩnh (không tiêu thụ) → coi là tự lấy
    const calc = calcMachine(machine, days, c, p);
    for (const d of calc)
      for (const s of SHIFTS) {
        const x = d.shifts[s];
        if (x.endTyped && x.end !== null && x.begin !== null && r2(x.begin + (x.issued ?? 0)) === x.end) delete c[shiftKey(d.day, s, "fuelEnd")];
      }
  }
  return { cells, entries, prior };
}

/** So hai bộ dữ liệu lưu (bỏ qua thứ tự khoá, so số theo giá trị). */
export function sameData(a: Record<string, unknown> | null | undefined, b: Record<string, unknown> | null | undefined): boolean {
  const norm = (x: Record<string, unknown> | null | undefined) => {
    const o: Record<string, string> = {};
    for (const [k, v] of Object.entries(x ?? {})) {
      if (v === null || v === undefined || v === "") continue;
      const n = Number(v);
      o[k] = typeof v === "number" || (typeof v === "string" && v.trim() !== "" && Number.isFinite(n) && k !== "machine" && k !== "machineLine") ? String(r2(n)) : String(v);
    }
    return JSON.stringify(Object.keys(o).sort().map((k) => [k, o[k]]));
  };
  return norm(a) === norm(b);
}
