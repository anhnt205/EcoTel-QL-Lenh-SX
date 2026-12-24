import { DUY_TU_KEY, DUY_TU_LABEL, fuelNormParts, isJobKey, jobColsOf, labelKey, labelToStore, storedLabelsOf, type JobCol } from "./coKhiLogic";
import { cleanShift, parseNumber, type DeptEntry } from "./entryLogic";

/**
 * Cơ khí cầu đường — NHẬP THEO THÁNG theo bố cục sheet "Chi tiết giờ gạt" (2026-12-16, chủ dự án: "Số máy, Hệ số loại, Ngày hoạt
 * động (đổ tự động ngày 1-30/31), Ca hoạt động, Giờ, CTKT1 … CTK (chọn sẵn đơn vị, thêm được), Phòng chống mưa bão … Gạt duy tu (gõ
 * tên, thêm tuỳ ý), Tổng giờ hoạt động, PV đơn vị khác, NL tồn đầu, NL lĩnh, NL định mức, Hệ số công ty điều chỉnh, NLĐM*HS, Nhiên
 * liệu tiêu thụ, NL tồn cuối, So sánh, So sánh áp HS, cột cuối để trống").
 *
 * Mỗi máy 1 dòng / ngày; đại lượng theo ca chia CA1 / CA2 / CA3 / CỘNG. Lưu vẫn là MỘT BẢN GHI / máy / ngày / ca (dept_entries CO_KHI)
 * — bảng tháng chỉ là cách nhìn của cùng dữ liệu. Cột giờ theo đơn vị / công việc là danh sách động (`JobCol`, coKhiLogic.ts).
 *
 * Công thức như file:
 *   Ca HĐ = 1 nếu ca có giờ (cột D–F)
 *   Gạt duy tu = Giờ − mọi cột đơn vị / công việc khác (cột BE)
 *   Tổng giờ HĐ = cộng mọi cột đơn vị / công việc kể cả duy tu (file BJ dùng để soát: Tổng − Giờ phải = 0)
 *   Tồn đầu CA1 = tồn cuối CA3 ngày trước (BL = CE dòng trên), CA2 = tồn cuối CA1, CA3 = tồn cuối CA2;
 *     ngày 1 CA1 = tồn cuối lần gần nhất của tháng trước (chưa có thì gõ tay)
 *   Tồn cuối: gõ khi đo; để trống = tồn đầu + lĩnh (không tiêu thụ)
 *   Tiêu thụ = tồn đầu + lĩnh − tồn cuối (BY–CA); CỘNG = tồn đầu CA1 + lĩnh cộng − tồn cuối CA3 (CB) = cộng 3 ca
 *   Định mức theo dòng máy × hệ số loại (BS–BV, coKhiLogic.fuelNormParts)
 *   ĐM × HS = ĐM cộng × HS cty (BX); So sánh = Tiêu thụ cộng − ĐM cộng (CF); So sánh áp HS = Tiêu thụ cộng − ĐM × HS (CG)
 *   Hệ số loại / HS cty: gõ ở một ngày thì áp cho các ngày sau (tới khi gõ số khác); đầu tháng lấy lần gần nhất tháng trước.
 */

export const SHIFTS = ["1", "2", "3"] as const;
export type Shift = (typeof SHIFTS)[number];
/** ô gõ theo ngày (số) */
export const DAY_INPUTS = ["kFactor", "coFactor"] as const;
/** ô chữ của cột cuối (không tiêu đề) — lưu ở bản ghi ca 1 */
export const DAY_NOTE = "dayNote";

/**
 * Cột NHIÊN LIỆU của bảng tháng (NL tồn đầu, lĩnh, định mức, ĐM*HS, tiêu thụ, tồn cuối, So sánh, So sánh áp HS) — hiện làm tròn số nguyên
 * (2026-12-24, chủ dự án: "Các số nhiên liệu làm tròn cho tôi"). Chỉ làm tròn lúc HIỆN; tính toán / lưu giữ nguyên số lẻ. Hệ số loại, HS công ty
 * điều chỉnh, giờ, ca không thuộc nhóm này.
 */
export const isFuelCol = (id: string) => /^(b[123]|li|dm|tt|e[123]|ss)/.test(id);

/** Số hiện trong bảng tháng: trống/null → ""; 0 → "" (trừ khi {@code zero}); cột nhiên liệu làm tròn số nguyên (nửa ra xa 0, như ROUND của Excel), cột khác tối đa 2 số lẻ. */
export function fmtMonthNum(n: number | null | undefined, fuel: boolean, zero = false): string {
  if (n === null || n === undefined || (!zero && n === 0)) return "";
  if (!fuel) return n.toLocaleString("vi-VN", { maximumFractionDigits: 2 });
  const r = Math.sign(n) * Math.round(Math.abs(n));
  return (r === 0 ? 0 : r).toLocaleString("vi-VN", { maximumFractionDigits: 0 });
}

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
  /** giờ theo từng cột đơn vị / công việc */
  jobs: Record<string, number | null>;
  duyTu: number | null;
  /**
   * TỔNG GIỜ HĐ như cột BJ của file = cộng các cột đơn vị / công việc + duy tu − Giờ (cột SOÁT: đúng thì = 0, để trống). Khác 0 khi
   * ca có giờ công việc mà chưa có Giờ (2026-12-17, chủ dự án: "xem lại công thức cột Giờ hoạt động đang sai").
   */
  total: number | null;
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
  /** tồn đầu ngày 1 CA1 gõ tay */
  beginTyped: boolean;
  /** LŨY KẾ: số ca hoạt động cộng dồn từ đầu tháng tới ngày này */
  caCum: number;
  note: string;
  /** PV đơn vị khác — MỘT ô theo ngày như cột BK của file (lưu ở bản ghi ca 1) */
  pv: number | null;
  shifts: Record<Shift, ShiftCalc>;
  /** giá trị từng ca của các đại lượng có cột CỘNG (để dòng CỘNG / TỔNG cộng cả từng cột CA1 / CA2 / CA3) */
  byShift: Record<string, number | null>;
  /** cột CỘNG của các đại lượng theo ca (khoá: caHd, hours, khoá cột việc, duyTu, total, pv, issued, norm, used) */
  sum: Record<string, number | null>;
  normAdj: number | null;
  diff: number | null;
  diffAdj: number | null;
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const add = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : r2(a + b));
const num = (cells: MonthCells, key: string) => parseNumber(cells[key] ?? "");
/** Ô tick CA HĐ: "1" / x / ✓ = có làm; "0" = không; trống = tự theo giờ (ca có giờ > 0). Dán số 1 từ file = tick. */
export const tickOf = (v: string | undefined): boolean | null => {
  const t = (v ?? "").trim().toLowerCase();
  if (!t) return null;
  return !["0", "-", "false", "không", "khong", "no"].includes(t);
};
const BASE_SUMS = ["caHd", "hours", DUY_TU_KEY, "total", "pv", "issued", "norm", "used"];
export const sumKeysOf = (jobs: readonly JobCol[]) => [...BASE_SUMS, ...jobs.map((j) => j.key)];

/** Tính cả tháng của MỘT máy (dòng theo ngày, chuỗi tồn đầu ← tồn cuối). */
export function calcMachine(machine: string, days: number, cells: MonthCells, prior: Prior | undefined, jobs: readonly JobCol[]): DayCalc[] {
  const out: DayCalc[] = [];
  const sumKeys = sumKeysOf(jobs);
  let k = prior?.kFactor ?? null;
  let co = prior?.coFactor ?? null;
  let prevEnd = prior?.fuelEnd ?? null;
  let cum = 0;
  for (let day = 1; day <= days; day++) {
    const kIn = num(cells, dayKey(day, "kFactor"));
    const coIn = num(cells, dayKey(day, "coFactor"));
    if (kIn !== null) k = kIn;
    if (coIn !== null) co = coIn;
    const beginIn = day === 1 ? num(cells, shiftKey(1, "1", "fuelBegin")) : null;
    const note = (cells[dayKey(day, DAY_NOTE)] ?? "").trim();
    const pv = num(cells, dayKey(day, "pvOther"));
    const shifts = {} as Record<Shift, ShiftCalc>;
    const sum: Record<string, number | null> = Object.fromEntries(sumKeys.map((s) => [s, null]));
    const byShift: Record<string, number | null> = {};
    for (const s of SHIFTS) {
      const n = (key: string) => num(cells, shiftKey(day, s, key));
      const hours = n("hours");
      const jobVals: Record<string, number | null> = Object.fromEntries(jobs.map((j) => [j.key, n(j.key)]));
      const others = jobs.reduce((acc, j) => acc + (jobVals[j.key] ?? 0), 0);
      const duyTu = hours === null ? null : r2(hours - others);
      const anyJob = jobs.some((j) => jobVals[j.key] !== null);
      const total = hours === null && !anyJob ? null : r2(others + (duyTu ?? 0) - (hours ?? 0));
      const begin = s === "1" && beginIn !== null ? beginIn : prevEnd;
      const issued = n("fuelIssued");
      const endIn = n("fuelEnd");
      const autoEnd = begin === null && issued === null ? null : r2((begin ?? 0) + (issued ?? 0));
      const end = endIn ?? autoEnd;
      // chưa biết tồn đầu, không lĩnh (máy mới vào bảng) → chưa tính được tiêu thụ (trước đây ra số âm = −tồn cuối)
      const used = end === null || (begin === null && issued === null) ? null : r2((begin ?? 0) + (issued ?? 0) - end);
      const norm = fuelNormParts(machine, k, [...jobs.map((j) => [j.bucket, jobVals[j.key]] as const), ["duyTu", duyTu] as const]);
      const tick = tickOf(cells[shiftKey(day, s, "caHd")]);
      const caHd = (tick ?? (hours !== null && hours > 0)) ? 1 : 0;
      // số 0 (file Excel ghi 0 ở ca không làm) và tồn cuối trùng tồn đầu + lĩnh không tạo bản ghi
      const nz = (v: number | null) => v !== null && v !== 0;
      const has =
        tick === true || nz(hours) || jobs.some((j) => nz(jobVals[j.key])) || nz(issued) || (endIn !== null && endIn !== autoEnd) || (s === "1" && (beginIn !== null || note !== "" || nz(pv)));
      shifts[s] = { caHd, hours, jobs: jobVals, duyTu, total, begin, issued, end, endTyped: endIn !== null, used, norm, has };
      prevEnd = end;
      const vals: Record<string, number | null> = { caHd, hours, ...jobVals, [DUY_TU_KEY]: duyTu, total, issued, norm, used: has ? used : null };
      for (const key of sumKeys) {
        if (key === "pv") continue;
        sum[key] = add(sum[key], vals[key]);
        byShift[`${key}|${s}`] = vals[key] ?? null;
      }
    }
    sum.pv = pv;
    cum += sum.caHd ?? 0;
    const normAdj = sum.norm === null ? null : r2(sum.norm * (co ?? 1));
    const any = sum.used !== null || sum.norm !== null;
    out.push({
      day,
      kFactor: k,
      kTyped: kIn !== null,
      coFactor: co,
      coTyped: coIn !== null,
      beginTyped: beginIn !== null,
      caCum: cum,
      note,
      pv,
      shifts,
      byShift,
      sum,
      normAdj,
      diff: any ? r2((sum.used ?? 0) - (sum.norm ?? 0)) : null,
      diffAdj: any ? r2((sum.used ?? 0) - (normAdj ?? 0)) : null,
    });
  }
  return out;
}

export interface Sums {
  sum: Record<string, number | null>;
  /** cộng theo từng ca: `${khoá}|${ca}` */
  byShift: Record<string, number | null>;
  normAdj: number | null;
  diff: number | null;
  diffAdj: number | null;
  /** tồn cuối CA3 ngày cuối có số (file: LOOKUP ô cuối) */
  lastEnd: number | null;
}

/** Cộng các ngày (dòng CỘNG của máy / TỔNG CỘNG). */
export function sumDays(list: DayCalc[]): Sums {
  const sum: Record<string, number | null> = {};
  const byShift: Record<string, number | null> = {};
  let normAdj: number | null = null;
  let diff: number | null = null;
  let diffAdj: number | null = null;
  let lastEnd: number | null = null;
  for (const d of list) {
    for (const [key, v] of Object.entries(d.sum)) sum[key] = add(sum[key] ?? null, v);
    for (const [key, v] of Object.entries(d.byShift)) byShift[key] = add(byShift[key] ?? null, v);
    normAdj = add(normAdj, d.normAdj);
    diff = add(diff, d.diff);
    diffAdj = add(diffAdj, d.diffAdj);
    if (d.shifts["3"].end !== null) lastEnd = d.shifts["3"].end;
  }
  return { sum, byShift, normAdj, diff, diffAdj, lastEnd };
}

/** Dữ liệu một bản ghi (máy / ngày / ca) để lưu — null nếu ca đó không có gì để lưu. */
export function shiftData(machine: string, machineLine: string, d: DayCalc, s: Shift, jobs: readonly JobCol[], duyTuLabel = DUY_TU_LABEL): Record<string, unknown> | null {
  const c = d.shifts[s];
  if (!c.has) return null;
  const co = d.coFactor ?? 1;
  // tên cột lưu ở khoá chữ `lbl_<khoá>` (máy chủ không nhận đối tượng lồng) — chỉ cột thêm và cột có sẵn đã đổi tên
  const labels: Record<string, string | null> = {};
  for (const j of jobs) if (c.jobs[j.key] !== null && c.jobs[j.key] !== undefined) labels[labelKey(j.key)] = labelToStore(j.key, j.label);
  if (c.duyTu !== null && duyTuLabel.trim() && duyTuLabel.trim() !== DUY_TU_LABEL) labels[labelKey(DUY_TU_KEY)] = duyTuLabel.trim();
  const data: Record<string, unknown> = {
    machine,
    machineLine,
    kFactor: d.kFactor,
    caHd: c.caHd ? 1 : null,
    hours: c.hours,
    ...c.jobs,
    [DUY_TU_KEY]: c.duyTu,
    // cột soát = 0 (đúng) thì không lưu
    hoursTotal: c.total || null,
    pvOther: s === "1" ? d.pv : null,
    fuelBegin: c.begin,
    fuelIssued: c.issued,
    fuelEnd: c.end,
    fuelUsed: c.used,
    fuelNorm: c.norm,
    coFactor: d.coFactor,
    fuelNormAdj: c.norm === null ? null : r2(c.norm * co),
    fuelDiff: c.used === null && c.norm === null ? null : r2((c.used ?? 0) - (c.norm ?? 0)),
    fuelDiffAdj: c.used === null && c.norm === null ? null : r2((c.used ?? 0) - (c.norm === null ? 0 : c.norm * co)),
    [DAY_NOTE]: s === "1" && d.note ? d.note : null,
    ...labels,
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
  /** cột đơn vị / công việc: có sẵn + cột thêm đã có số liệu (tháng trước + tháng này), tên theo bản ghi mới nhất */
  jobs: JobCol[];
  /** tên cột "Gạt duy tu …" (gõ được ở tiêu đề, lưu `lbl_duyTu`) */
  duyTuLabel: string;
}

/** Dựng ô của bảng tháng từ các bản ghi (tháng trước + tháng này). Ô tự lấy được (hệ số giữ nguyên, tồn cuối = tồn đầu + lĩnh) không ghi thành ô gõ. */
export function loadMonth(ym: string, days: number, list: DeptEntry[]): Loaded {
  const sorted = [...list].sort((a, b) => (stamp(a) < stamp(b) ? -1 : 1));
  const prior: Record<string, Prior> = {};
  const cells: Record<string, MonthCells> = {};
  const entries = new Map<string, DeptEntry>();
  const labels: Record<string, string> = {};
  const keys: string[] = [];
  for (const e of sorted) {
    const d = e.data ?? {};
    const machine = String(d.machine ?? "").trim();
    if (!machine) continue;
    for (const key of Object.keys(d)) if (isJobKey(key) && n0(d[key]) !== null) keys.push(key);
    Object.assign(labels, storedLabelsOf(d));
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
    for (const key of Object.keys(d)) {
      if (!(key === "caHd" || key === "hours" || key === "fuelIssued" || key === "fuelEnd" || isJobKey(key))) continue;
      const v = n0(d[key]);
      if (v !== null) c[shiftKey(day, s, key)] = String(v);
    }
    // PV đơn vị khác: một ô theo ngày (bản cũ lưu theo ca → cộng các ca)
    const pvv = n0(d.pvOther);
    if (pvv !== null) c[dayKey(day, "pvOther")] = String(r2(pvv + (num(c, dayKey(day, "pvOther")) ?? 0)));
    for (const key of DAY_INPUTS) {
      const v = n0(d[key]);
      if (v !== null) c[dayKey(day, key)] = String(v);
    }
    if (typeof d[DAY_NOTE] === "string" && (d[DAY_NOTE] as string).trim()) c[dayKey(day, DAY_NOTE)] = (d[DAY_NOTE] as string).trim();
    if (day === 1 && s === "1" && n0(d.fuelBegin) !== null) c[shiftKey(1, "1", "fuelBegin")] = String(n0(d.fuelBegin));
  }
  const jobs = jobColsOf(labels, keys);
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
    const calc = calcMachine(machine, days, c, p, jobs);
    for (const d of calc)
      for (const s of SHIFTS) {
        const x = d.shifts[s];
        if (x.endTyped && x.end !== null && x.begin !== null && r2(x.begin + (x.issued ?? 0)) === x.end) delete c[shiftKey(d.day, s, "fuelEnd")];
      }
  }
  return { cells, entries, prior, jobs, duyTuLabel: labels[DUY_TU_KEY] ?? DUY_TU_LABEL };
}

/** So hai bộ dữ liệu lưu (bỏ qua thứ tự khoá, so số theo giá trị, đối tượng so theo nội dung). */
export function sameData(a: Record<string, unknown> | null | undefined, b: Record<string, unknown> | null | undefined): boolean {
  const norm = (x: Record<string, unknown> | null | undefined): string => {
    const o: Record<string, string> = {};
    for (const [k, v] of Object.entries(x ?? {})) {
      if (v === null || v === undefined || v === "") continue;
      if (typeof v === "object") {
        o[k] = norm(v as Record<string, unknown>);
        continue;
      }
      const n = Number(v);
      o[k] = typeof v === "number" || (typeof v === "string" && v.trim() !== "" && Number.isFinite(n) && k !== "machine" && k !== "machineLine") ? String(r2(n)) : String(v);
    }
    return JSON.stringify(Object.keys(o).sort().map((k) => [k, o[k]]));
  };
  return norm(a) === norm(b);
}

/** Các ngày có ô đã gõ (khác rỗng) của một máy. */
export function daysWithData(c: MonthCells): number[] {
  const out = new Set<number>();
  for (const [k, v] of Object.entries(c)) if ((v ?? "").trim() !== "") out.add(Number(k.split(".")[0]));
  return [...out].filter((d) => Number.isInteger(d) && d > 0).sort((a, b) => a - b);
}

/**
 * CHUYỂN số liệu của bảng tháng sang tháng khác (2026-12-22, chủ dự án: "cái này nhập nhầm tháng", "bạn để chỉnh sửa là chỉnh sửa, chỉnh
 * gì cũng được, không trùng dữ liệu đã có là được"). Ô giữ nguyên ngày; số đầu tháng đang tự lấy (hệ số loại, hệ số cty, tồn đầu ngày 1)
 * được ghi thành ô gõ để sang tháng mới vẫn đúng số đang thấy. Trả lỗi nếu tháng đích đã có số cùng máy / ngày (trùng) hoặc ngày vượt
 * quá số ngày của tháng đích.
 */
export function planMonthMove(
  cells: Record<string, MonthCells>,
  calcOf: (machine: string) => DayCalc[],
  target: Pick<Loaded, "entries">,
  targetDays: number,
): { carried: Record<string, MonthCells>; clash: string[]; overflow: string[] } {
  const carried: Record<string, MonthCells> = {};
  const clash: string[] = [];
  const overflow: string[] = [];
  for (const [m, c] of Object.entries(cells)) {
    const ds = daysWithData(c);
    if (!ds.length) continue;
    const out: MonthCells = { ...c };
    const d1 = calcOf(m)[0];
    if (d1) {
      if (!(out[dayKey(1, "kFactor")] ?? "").trim() && d1.kFactor !== null) out[dayKey(1, "kFactor")] = String(d1.kFactor);
      if (!(out[dayKey(1, "coFactor")] ?? "").trim() && d1.coFactor !== null) out[dayKey(1, "coFactor")] = String(d1.coFactor);
      const b = d1.shifts["1"].begin;
      if (!(out[shiftKey(1, "1", "fuelBegin")] ?? "").trim() && b !== null) out[shiftKey(1, "1", "fuelBegin")] = String(b);
    }
    carried[m] = out;
    for (const d of ds) {
      if (d > targetDays) overflow.push(`${m} ngày ${d}`);
      else if (SHIFTS.some((s) => target.entries.has(`${m}|${d}|${s}`))) clash.push(`${m} ngày ${d}`);
    }
  }
  return { carried, clash, overflow };
}
