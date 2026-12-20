/**
 * Biểu 1.3 "Báo cáo đối soát số liệu 03 nguồn và xử lý sai lệch" dạng tờ báo cáo (2026-12-20, chủ dự án: "Chỗ này lập thành báo
 * cáo cho tôi. Học theo các form khác"). Số liệu lấy từ màn Đối chiếu, KHÔNG tính lại đối chiếu:
 *  - /reconciliation/vehicle-summary: tổng chuyến Vận tải ↔ Khai thác theo Ngày + Ca + Số xe + Máy xúc (cách so chủ dự án chốt
 *    2026-11-30) → chênh lệch, % lệch, mức xanh / vàng / đỏ;
 *  - /reconciliation (all=true): trạng thái duyệt từng dòng → cột Xử lý (Đã duyệt / Chờ duyệt / Yêu cầu sửa / Chờ duyệt lại).
 * Chưa có màn khai báo ngưỡng (HĐ mục 2.1) nên ngưỡng mức vàng là hằng số YELLOW_MAX_PCT, in rõ trên tờ báo cáo.
 * Hàm thuần, có test (tests/doiSoat.test.ts).
 */

/** Lệch ≤ ngưỡng này (%) là mức Vàng "cần xem xét"; lớn hơn là Đỏ "bất thường". */
export const YELLOW_MAX_PCT = 10;

export type Level = "Xanh" | "Vàng" | "Đỏ";

export interface SummaryIn {
  reportDate: string;
  shiftName: string | number | null;
  vehicleCode: string | null;
  excavatorName: string | null;
  transportTrips: number | null;
  excavationTrips: number | null;
  transportCargo?: string | null;
  excavationCargo?: string | null;
}

export interface RecIn {
  reportDate?: string | null;
  shiftName?: string | number | null;
  vehicleCode?: string | null;
  excavatorName?: string | null;
  status?: string | null;
}

export interface DetailRow {
  date: string;
  shift: string;
  vehicle: string;
  excavator: string;
  vt: number | null;
  kt: number | null;
  diff: number;
  pct: number | null;
  level: Level;
  reason: string;
  cargo: string;
  handling: string;
}

export interface DayRow {
  date: string;
  shift: string;
  pairs: number;
  vt: number;
  kt: number;
  diff: number;
  pct: number | null;
  green: number;
  yellow: number;
  red: number;
  approved: number;
  pending: number;
  revision: number;
}

const s = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const keyOf = (date: unknown, shift: unknown, vehicle: unknown, excavator: unknown) => [s(date), s(shift), s(vehicle), s(excavator)].join("\u0001");
const round1 = (n: number) => Math.round(n * 10) / 10;

/** % lệch = |VT − KT| ÷ max(VT, KT); null khi một bên chưa nhập (không chia được, xếp Đỏ). */
export function levelOf(vt: number | null, kt: number | null): { pct: number | null; level: Level; reason: string } {
  if (vt == null && kt == null) return { pct: null, level: "Đỏ", reason: "Hai bên chưa nhập" };
  if (vt == null) return { pct: null, level: "Đỏ", reason: "Vận tải chưa báo" };
  if (kt == null) return { pct: null, level: "Đỏ", reason: "Khai thác chưa báo" };
  const base = Math.max(vt, kt);
  const pct = base === 0 ? 0 : round1((Math.abs(vt - kt) / base) * 100);
  if (pct === 0) return { pct, level: "Xanh", reason: "Khớp" };
  const reason = vt > kt ? "Vận tải nhiều hơn" : "Khai thác nhiều hơn";
  return { pct, level: pct <= YELLOW_MAX_PCT ? "Vàng" : "Đỏ", reason };
}

/** Trạng thái xử lý của cả nhóm dòng Đối chiếu cùng khoá (ưu tiên việc còn tồn). */
export function handlingOf(statuses: string[]): "Yêu cầu sửa" | "Chờ duyệt lại" | "Đã duyệt" | "Chờ duyệt" {
  if (statuses.includes("REVISION_REQUESTED")) return "Yêu cầu sửa";
  if (statuses.includes("AWAITING_REAPPROVAL")) return "Chờ duyệt lại";
  if (statuses.length > 0 && statuses.every((x) => x === "APPROVED")) return "Đã duyệt";
  return "Chờ duyệt";
}

function cargoText(a?: string | null, b?: string | null): string {
  const x = s(a);
  const y = s(b);
  if (x === y) return x;
  return [x && `VT: ${x}`, y && `KT: ${y}`].filter(Boolean).join(" / ");
}

const byDateShift = <T extends { date: string; shift: string }>(a: T, b: T) =>
  a.date.localeCompare(b.date) || a.shift.localeCompare(b.shift, "vi", { numeric: true });

/** Dựng hai bảng của tờ báo cáo: tổng hợp theo Ngày + Ca, và chi tiết từng cặp Xe – Máy xúc. */
export function buildDoiSoat(summary: SummaryIn[], rec: RecIn[], shift = ""): { days: DayRow[]; detail: DetailRow[] } {
  const statusBy = new Map<string, string[]>();
  for (const r of rec) {
    const k = keyOf(r.reportDate, r.shiftName, r.vehicleCode, r.excavatorName);
    const list = statusBy.get(k) ?? [];
    list.push(s(r.status) || "PENDING");
    statusBy.set(k, list);
  }
  const detail: DetailRow[] = [];
  const dayMap = new Map<string, DayRow>();
  for (const r of summary) {
    const sh = s(r.shiftName);
    if (shift && sh !== shift) continue;
    const vt = r.transportTrips ?? null;
    const kt = r.excavationTrips ?? null;
    const { pct, level, reason } = levelOf(vt, kt);
    const handling = handlingOf(statusBy.get(keyOf(r.reportDate, r.shiftName, r.vehicleCode, r.excavatorName)) ?? []);
    const row: DetailRow = {
      date: s(r.reportDate), shift: sh, vehicle: s(r.vehicleCode), excavator: s(r.excavatorName),
      vt, kt, diff: (vt ?? 0) - (kt ?? 0), pct, level, reason, cargo: cargoText(r.transportCargo, r.excavationCargo), handling,
    };
    detail.push(row);
    const dk = `${row.date}\u0001${sh}`;
    let d = dayMap.get(dk);
    if (!d) dayMap.set(dk, (d = { date: row.date, shift: sh, pairs: 0, vt: 0, kt: 0, diff: 0, pct: null, green: 0, yellow: 0, red: 0, approved: 0, pending: 0, revision: 0 }));
    d.pairs++;
    d.vt += vt ?? 0;
    d.kt += kt ?? 0;
    if (level === "Xanh") d.green++;
    else if (level === "Vàng") d.yellow++;
    else d.red++;
    if (handling === "Đã duyệt") d.approved++;
    else if (handling === "Yêu cầu sửa") d.revision++;
    else d.pending++;
  }
  const days = [...dayMap.values()].sort(byDateShift);
  for (const d of days) {
    d.diff = d.vt - d.kt;
    const base = Math.max(d.vt, d.kt);
    d.pct = base === 0 ? null : round1((Math.abs(d.diff) / base) * 100);
  }
  const rank: Record<Level, number> = { "Đỏ": 0, "Vàng": 1, "Xanh": 2 };
  detail.sort((a, b) => byDateShift(a, b) || rank[a.level] - rank[b.level] || a.vehicle.localeCompare(b.vehicle, "vi", { numeric: true }));
  return { days, detail };
}

/** Cộng dòng tổng của bảng Ngày + Ca. */
export function totalOf(days: DayRow[]): DayRow {
  const t: DayRow = { date: "", shift: "", pairs: 0, vt: 0, kt: 0, diff: 0, pct: null, green: 0, yellow: 0, red: 0, approved: 0, pending: 0, revision: 0 };
  for (const d of days) {
    t.pairs += d.pairs; t.vt += d.vt; t.kt += d.kt; t.green += d.green; t.yellow += d.yellow; t.red += d.red;
    t.approved += d.approved; t.pending += d.pending; t.revision += d.revision;
  }
  t.diff = t.vt - t.kt;
  const base = Math.max(t.vt, t.kt);
  t.pct = base === 0 ? null : round1((Math.abs(t.diff) / base) * 100);
  return t;
}

/**
 * Khoá sổ hằng tháng (Danh mục › Khoá sửa dữ liệu, lockDay = D): số liệu tháng M khoá khi đã qua ngày D của tháng M+1.
 * lockDay null = không khoá.
 */
export function isLocked(date: string, lockDay: number | null | undefined, today = new Date()): boolean {
  if (!lockDay) return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return false;
  const lockAt = new Date(Number(m[1]), Number(m[2]), lockDay, 23, 59, 59); // tháng sau (Date tháng 0-based)
  return today.getTime() > lockAt.getTime();
}
