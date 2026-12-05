import type { ProductionReportRow } from "../productionService";
import { classifyEarthCoal } from "../productionReportColumns";
import { compareViNumeric } from "@/lib/collator";

/**
 * Số liệu trang Dashboard (2026-12-05, chủ dự án: "thêm menu Dashboard: Card thông tin: Sản lượng đất đá, mét khoan ...
 * Biểu đồ tương ứng. Lấy thông tin từ sản lượng thống kê lên"). CHỈ cộng các dòng của bảng Sản lượng thống kê
 * (`/production/results/by-date`) — không tính gì mới. Đất/Than phân loại đúng quy tắc của bảng (classifyEarthCoal).
 * "Mét khoan" KHÔNG có trong số liệu Thống kê (không có nguồn) nên chưa có thẻ.
 */
export interface DashMetric {
  key: string;
  label: string;
  unit: string;
  /** số lẻ khi hiển thị */
  scale: number;
  value: (r: ProductionReportRow) => number;
}

const num = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const isEarth = (r: ProductionReportRow) => classifyEarthCoal(r.acceptanceProduct) === "Đất";

export const DASH_METRICS: DashMetric[] = [
  { key: "earthM3", label: "Khối lượng đất đá thực hiện", unit: "m³", scale: 1, value: (r) => (isEarth(r) ? num(r.totalM3) : 0) },
  { key: "coalTon", label: "Trọng lượng than thực hiện", unit: "tấn", scale: 1, value: (r) => (isEarth(r) ? 0 : num(r.totalTon)) },
  { key: "tkm", label: "Sản lượng vận chuyển than, đất", unit: "Tkm", scale: 1, value: (r) => num(r.totalTkm) },
  { key: "trips", label: "Số chuyến", unit: "chuyến", scale: 0, value: (r) => num(r.tripCount) },
  { key: "km", label: "Tổng km vận chuyển", unit: "km", scale: 1, value: (r) => num(r.totalKmTransport) },
  { key: "fuel", label: "NL tiêu hao theo ĐM", unit: "lít", scale: 1, value: (r) => num(r.fuelBaseConsumption) },
];

/** yyyy-MM-dd của dòng (ngày sản xuất). */
export const dayOf = (r: ProductionReportRow): string => (r.productionDate ?? "").slice(0, 10);

/** Ngày gần nhất có số liệu (mặc định của Dashboard) — không có dòng nào thì null. */
export function latestDate(rows: ProductionReportRow[]): string | null {
  let best: string | null = null;
  for (const r of rows) {
    const d = dayOf(r);
    if (d && (best == null || d > best)) best = d;
  }
  return best;
}

/** Các ca có trong số liệu, xếp tự nhiên (1, 2, 3, …). */
export function shiftsOf(rows: ProductionReportRow[]): string[] {
  return Array.from(new Set(rows.map((r) => String(r.shiftName ?? "")).filter(Boolean))).sort(compareViNumeric);
}

export interface MetricSummary {
  metric: DashMetric;
  byShift: Record<string, number>;
  day: number;
  /** lũy kế từ ngày 1 của tháng tới hết ngày đang xem */
  monthToDate: number;
}

/** Từng chỉ tiêu: theo ca của NGÀY `date`, cả ngày, lũy kế tháng tới ngày đó. */
export function summarize(rows: ProductionReportRow[], date: string): MetricSummary[] {
  const monthStart = `${date.slice(0, 7)}-01`;
  const out = DASH_METRICS.map((metric) => ({ metric, byShift: {} as Record<string, number>, day: 0, monthToDate: 0 }));
  for (const r of rows) {
    const d = dayOf(r);
    if (!d || d < monthStart || d > date) continue;
    const shift = String(r.shiftName ?? "");
    for (const s of out) {
      const v = s.metric.value(r);
      s.monthToDate += v;
      if (d === date) {
        s.day += v;
        s.byShift[shift] = (s.byShift[shift] ?? 0) + v;
      }
    }
  }
  return out;
}

export interface DayPoint {
  /** yyyy-MM-dd */
  date: string;
  /** dd/MM */
  label: string;
  /** giá trị trong ngày, tách theo ca: khoá `ca:<tên ca>` */
  [shiftKey: `ca:${string}`]: number;
  total: number;
  cumulative: number;
}

/** Mỗi ngày của tháng chứa `date` (từ ngày 1 tới `date`): giá trị theo ca, cả ngày, lũy kế. */
export function monthSeries(rows: ProductionReportRow[], metric: DashMetric, date: string, shifts: string[]): DayPoint[] {
  const [y, m, d] = date.split("-").map(Number);
  if (!y || !m || !d) return [];
  const prefix = date.slice(0, 7);
  const points: DayPoint[] = [];
  const index = new Map<string, DayPoint>();
  for (let day = 1; day <= d; day++) {
    const iso = `${prefix}-${String(day).padStart(2, "0")}`;
    const p = { date: iso, label: `${String(day).padStart(2, "0")}/${String(m).padStart(2, "0")}`, total: 0, cumulative: 0 } as DayPoint;
    for (const s of shifts) p[`ca:${s}`] = 0;
    points.push(p);
    index.set(iso, p);
  }
  for (const r of rows) {
    const p = index.get(dayOf(r));
    if (!p) continue;
    const v = metric.value(r);
    const k = `ca:${String(r.shiftName ?? "")}` as const;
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

export const formatNumber = (v: number, scale: number) =>
  v.toLocaleString("vi-VN", { minimumFractionDigits: 0, maximumFractionDigits: scale });
