import type { ProductionReportRow } from "../productionService";
import { classifyEarthCoal } from "../productionReportColumns";
import { compareViNumeric } from "@/lib/collator";

/**
 * Số liệu trang Dashboard (2026-12-05, chủ dự án: "thêm menu Dashboard: Card thông tin: Sản lượng đất đá, mét khoan ...
 * Biểu đồ tương ứng. Lấy thông tin từ sản lượng thống kê lên"; vẽ lại cùng ngày: "Ngày xem: Từ ngày đến ngày, Lọc theo đơn
 * vị phân xưởng, lọc theo chủng loại xe"). CHỈ cộng các dòng của bảng Sản lượng thống kê (`/production/results/by-date`)
 * — không tính gì mới. Đất/Than phân loại đúng quy tắc của bảng (classifyEarthCoal).
 * "Mét khoan" KHÔNG có trong số liệu Thống kê (không có nguồn) nên chưa có thẻ.
 */
export interface DashMetric {
  key: string;
  label: string;
  /** nhãn ngắn cho thẻ */
  short: string;
  unit: string;
  /** số lẻ khi hiển thị */
  scale: number;
  value: (r: ProductionReportRow) => number;
}

const num = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const isEarth = (r: ProductionReportRow) => classifyEarthCoal(r.acceptanceProduct) === "Đất";

export const DASH_METRICS: DashMetric[] = [
  { key: "earthM3", label: "Khối lượng đất đá thực hiện", short: "Đất đá", unit: "m³", scale: 1, value: (r) => (isEarth(r) ? num(r.totalM3) : 0) },
  { key: "coalTon", label: "Trọng lượng than thực hiện", short: "Than", unit: "tấn", scale: 1, value: (r) => (isEarth(r) ? 0 : num(r.totalTon)) },
  { key: "tkm", label: "Sản lượng vận chuyển than, đất", short: "Vận chuyển", unit: "Tkm", scale: 1, value: (r) => num(r.totalTkm) },
  { key: "trips", label: "Số chuyến", short: "Số chuyến", unit: "chuyến", scale: 0, value: (r) => num(r.tripCount) },
  { key: "km", label: "Tổng km vận chuyển", short: "Km vận chuyển", unit: "km", scale: 1, value: (r) => num(r.totalKmTransport) },
  { key: "fuel", label: "NL tiêu hao theo ĐM", short: "Nhiên liệu ĐM", unit: "lít", scale: 1, value: (r) => num(r.fuelBaseConsumption) },
];

/** yyyy-MM-dd của dòng (ngày sản xuất). */
export const dayOf = (r: ProductionReportRow): string => (r.productionDate ?? "").slice(0, 10);

/** Ngày gần nhất có số liệu — không có dòng nào thì null. */
export function latestDate(rows: ProductionReportRow[]): string | null {
  let best: string | null = null;
  for (const r of rows) {
    const d = dayOf(r);
    if (d && (best == null || d > best)) best = d;
  }
  return best;
}

/** Khoảng mặc định: từ ngày 1 tới ngày gần nhất có số liệu (không có số liệu: tháng hiện tại tới hôm nay). */
export function defaultRange(rows: ProductionReportRow[], today: string): { from: string; to: string } {
  const to = latestDate(rows) ?? today;
  return { from: `${to.slice(0, 7)}-01`, to };
}

export interface DashFilter {
  from: string;
  to: string;
  /** đơn vị quản lý (phân xưởng) của XE hoặc của MÁY XÚC; rỗng = tất cả */
  unit?: string;
  /** chủng loại xe; rỗng = tất cả */
  vehicleType?: string;
}

/** Dòng thoả khoảng ngày + đơn vị + chủng loại xe. */
export function filterRows(rows: ProductionReportRow[], f: DashFilter): ProductionReportRow[] {
  return rows.filter((r) => {
    const d = dayOf(r);
    if (!d || d < f.from || d > f.to) return false;
    if (f.unit && r.vehicleDepartmentName !== f.unit && r.excavatorDepartmentName !== f.unit) return false;
    if (f.vehicleType && r.vehicleTypeName !== f.vehicleType) return false;
    return true;
  });
}

const distinct = (xs: (string | null | undefined)[]) =>
  Array.from(new Set(xs.map((x) => (x ?? "").trim()).filter(Boolean))).sort(compareViNumeric);

/** Danh sách đơn vị (phân xưởng) có trong số liệu — đơn vị của xe và của máy xúc. */
export const unitsOf = (rows: ProductionReportRow[]) =>
  distinct(rows.flatMap((r) => [r.vehicleDepartmentName, r.excavatorDepartmentName]));
/** Danh sách chủng loại xe có trong số liệu. */
export const vehicleTypesOf = (rows: ProductionReportRow[]) => distinct(rows.map((r) => r.vehicleTypeName));
/** Các ca có trong số liệu, xếp tự nhiên (1, 2, 3, …). */
export const shiftsOf = (rows: ProductionReportRow[]) => distinct(rows.map((r) => (r.shiftName == null ? "" : String(r.shiftName))));

export interface MetricSummary {
  metric: DashMetric;
  byShift: Record<string, number>;
  total: number;
}

/** Từng chỉ tiêu trên các dòng ĐÃ LỌC: theo ca + tổng. */
export function summarize(rows: ProductionReportRow[]): MetricSummary[] {
  const out = DASH_METRICS.map((metric) => ({ metric, byShift: {} as Record<string, number>, total: 0 }));
  for (const r of rows) {
    const shift = r.shiftName == null ? "" : String(r.shiftName);
    for (const s of out) {
      const v = s.metric.value(r);
      s.total += v;
      s.byShift[shift] = (s.byShift[shift] ?? 0) + v;
    }
  }
  return out;
}

export interface SeriesPoint {
  /** yyyy-MM-dd (theo ngày) hoặc yyyy-MM (theo tháng) */
  key: string;
  /** dd/MM hoặc MM/yyyy */
  label: string;
  total: number;
  cumulative: number;
  /** giá trị tách theo ca: khoá `ca:<tên ca>` */
  [shiftKey: `ca:${string}`]: number;
}

/** Khoảng dài hơn số ngày này thì biểu đồ gộp theo THÁNG (không vẽ hàng trăm cột ngày). */
export const DAILY_LIMIT_DAYS = 62;

const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** Chuỗi theo ngày (khoảng ≤ 62 ngày) hoặc theo tháng trong [from, to]: giá trị theo ca, tổng, lũy kế. */
export function rangeSeries(rows: ProductionReportRow[], metric: DashMetric, from: string, to: string, shifts: string[]): SeriesPoint[] {
  if (!from || !to || from > to) return [];
  const monthly = daysBetween(from, to) + 1 > DAILY_LIMIT_DAYS;
  const points: SeriesPoint[] = [];
  const index = new Map<string, SeriesPoint>();
  const push = (key: string, label: string) => {
    const p = { key, label, total: 0, cumulative: 0 } as SeriesPoint;
    for (const s of shifts) p[`ca:${s}`] = 0;
    points.push(p);
    index.set(key, p);
  };
  if (monthly) {
    for (let m = from.slice(0, 7); m <= to.slice(0, 7); ) {
      push(m, `${m.slice(5, 7)}/${m.slice(0, 4)}`);
      const [y, mm] = m.split("-").map(Number);
      m = mm === 12 ? `${y + 1}-01` : `${y}-${String(mm + 1).padStart(2, "0")}`;
    }
  } else {
    for (let d = from; d <= to; d = addDays(d, 1)) push(d, `${d.slice(8, 10)}/${d.slice(5, 7)}`);
  }
  for (const r of rows) {
    const d = dayOf(r);
    const p = index.get(monthly ? d.slice(0, 7) : d);
    if (!p) continue;
    const v = metric.value(r);
    const k = `ca:${r.shiftName == null ? "" : String(r.shiftName)}` as const;
    p[k] = (p[k] ?? 0) + v;
    p.total += v;
  }
  let run = 0;
  for (const p of points) {
    run += p.total;
    p.cumulative = run;
  }
  return points;
}

/**
 * Chuỗi LŨY KẾ cho biểu đồ duy nhất của Dashboard (2026-12-05: "Giữ lại 1 bảng lũy kế thôi. Theo ngày thì chọn trùng từ
 * ngày đến ngày là được"): Từ ngày = Đến ngày → lũy kế theo CA trong ngày đó (Ca 1, Ca 1+2, …); khác → theo ngày/tháng.
 */
export function cumulativeSeries(rows: ProductionReportRow[], metric: DashMetric, from: string, to: string, shifts: string[]): SeriesPoint[] {
  if (!from || from !== to) return rangeSeries(rows, metric, from, to, shifts);
  let run = 0;
  return shifts.map((s) => {
    const total = rows.reduce((acc, r) => (dayOf(r) === from && String(r.shiftName ?? "") === s ? acc + metric.value(r) : acc), 0);
    run += total;
    return { key: s, label: `Ca ${s}`, total, cumulative: run } as SeriesPoint;
  });
}

export const formatNumber =(v: number, scale: number) =>
  v.toLocaleString("vi-VN", { minimumFractionDigits: 0, maximumFractionDigits: scale });
