/** Một dòng Hạng xe theo thời gian — khớp VehicleRankPeriodService.toResponse. Ngày dạng yyyy-MM-dd. */
export interface VehicleRankPeriodResponse {
  id: number;
  groupFrom: string;
  groupTo: string;
  deviceId: number;
  /** "Số xe" như màn Xe (Số xe, trống thì mã thiết bị) */
  vehicleNumber: string;
  /** Đơn vị quản lý của xe (chỉ hiện) */
  departmentName?: string | null;
  /** Chủng loại xe (chỉ hiện) */
  vehicleTypeName?: string | null;
  vehicleRankId: number;
  vehicleRankCode: string;
  effectiveFrom: string;
  effectiveTo: string;
  note?: string | null;
}

/** Một LƯỢT nhập = một Thời gian chung (một dòng ở màn danh sách). */
export interface VehicleRankBatch {
  key: string;
  groupFrom: string;
  groupTo: string;
  records: VehicleRankPeriodResponse[];
}

/** Gom bản ghi phẳng theo Thời gian chung, lượt mới nhất lên đầu. */
export function groupIntoBatches(records: VehicleRankPeriodResponse[]): VehicleRankBatch[] {
  const map = new Map<string, VehicleRankBatch>();
  for (const r of records) {
    const key = `${r.groupFrom}|${r.groupTo}`;
    let b = map.get(key);
    if (!b) {
      b = { key, groupFrom: r.groupFrom, groupTo: r.groupTo, records: [] };
      map.set(key, b);
    }
    b.records.push(r);
  }
  return [...map.values()].sort((a, b) => (a.groupFrom === b.groupFrom ? b.groupTo.localeCompare(a.groupTo) : b.groupFrom.localeCompare(a.groupFrom)));
}

const DAY_MS = 86_400_000;
const parse = (s: string) => new Date(`${s}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

export const addDays = (s: string, n: number) => iso(new Date(parse(s).getTime() + n * DAY_MS));
export const daysBetween = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / DAY_MS);

/** Ngày cuối tháng của ngày đã cho. */
const endOfMonthOf = (s: string) => {
  const d = parse(s);
  return iso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)));
};
const isMonthAligned = (from: string, to: string) => from.slice(8) === "01" && to === endOfMonthOf(to);
const addMonthsKeepDay = (s: string, n: number, toEnd: boolean) => {
  const d = parse(s);
  const first = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));
  if (toEnd) return endOfMonthOf(iso(first));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return iso(new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(d.getUTCDate(), last))));
};

/**
 * Dời một ngày khi SAO CHÉP lượt sang ngay sau Thời gian chung cũ: Thời gian chung trọn tháng (01 → cuối tháng) thì dời theo SỐ THÁNG
 * (12/2026 → 01/2027, cuối tháng vẫn là cuối tháng); không trọn tháng thì dời theo số ngày.
 */
export function shiftForCopy(groupFrom: string, groupTo: string): (day: string) => string {
  if (!isDay(groupFrom) || !isDay(groupTo)) return (d) => d;
  if (isMonthAligned(groupFrom, groupTo)) {
    const months = (Number(groupTo.slice(0, 4)) - Number(groupFrom.slice(0, 4))) * 12 + Number(groupTo.slice(5, 7)) - Number(groupFrom.slice(5, 7)) + 1;
    return (d) => (isDay(d) ? addMonthsKeepDay(d, months, d === endOfMonthOf(d)) : d);
  }
  const n = daysBetween(groupFrom, groupTo) + 1;
  return (d) => (isDay(d) ? addDays(d, n) : d);
}

/** Tách [from, to] thành hai nửa theo ngày; null khi chỉ có 1 ngày. */
export function splitByDay(from: string, to: string): { firstTo: string; secondFrom: string } | null {
  if (!isDay(from) || !isDay(to)) return null;
  const n = daysBetween(from, to);
  if (n < 1) return null;
  const firstTo = addDays(from, Math.floor(n / 2));
  return { firstTo, secondFrom: addDays(firstTo, 1) };
}
