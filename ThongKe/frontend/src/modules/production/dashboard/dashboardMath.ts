import { compareViNumeric } from "@/lib/collator";

/**
 * Số liệu trang Dashboard (2026-12-05, chủ dự án: "thêm menu Dashboard: Card thông tin … Ngày xem: Từ ngày đến ngày, Lọc theo
 * đơn vị phân xưởng, lọc theo chủng loại xe").
 *
 * 2026-12-08 (chủ dự án: "nối Dashboard với sản lượng trong tab của nhập liệu vận tải. Theo tương đương đơn vị tính" + "Km =
 * Tổng CĐ toàn tuyến trong bảng nhập liệu vận tải"): nguồn = Sản lượng nhanh — Vận tải (chưa cần duyệt Đối chiếu), máy chủ
 * cộng sẵn theo ngày/ca/đơn vị/chủng loại xe (`/production/quick-transport`, QuickProductionService.transportDashboard).
 * m³ = Tổng m3 · tấn = Tổng KLVC · Tkm = Tổng Tkm · chuyến = Số chuyến · km = Tổng CĐ toàn tuyến · lít = NL tiêu hao theo ĐM.
 */
export interface DashRow {
  productionDate: string | null;
  shiftName: string | null;
  vehicleDepartmentName: string | null;
  excavatorDepartmentName: string | null;
  vehicleTypeName: string | null;
  tripCount: number | null;
  totalM3: number | null;
  totalTon: number | null;
  totalTkm: number | null;
  totalKmTransport: number | null;
  fuelBaseConsumption: number | null;
  /** 2026-12-09 — mẫu/tử số cho các chỉ tiêu BÌNH QUÂN và Than / Đất theo bảng Khai thác (xem QuickProductionService.DashRow) */
  kmTripCount?: number | null;
  vtTonThan?: number | null;
  vtFuelThan?: number | null;
  vtM3Dat?: number | null;
  vtFuelDat?: number | null;
  ktThanTon?: number | null;
  ktDatM3?: number | null;
  /** Tkm của các chuyến THAN có NL lĩnh — mẫu số của Nhiên liệu bình quân (than) = L/1000Tkm */
  vtTkmThan?: number | null;
}
type ProductionReportRow = DashRow;
export interface DashMetric {
  key: string;
  label: string;
  /** nhãn ngắn cho thẻ */
  short: string;
  unit: string;
  /** số lẻ khi hiển thị */
  scale: number;
  value: (r: ProductionReportRow) => number;
  /** có mẫu số = chỉ tiêu BÌNH QUÂN: hiển thị Σ value ÷ Σ den (không phải tổng) — 0 khi mẫu số = 0 */
  den?: (r: ProductionReportRow) => number;
  /** nhân tử ÷ mẫu với hệ số này (vd 1000 → "lít / 1000 Tkm"); mặc định 1 */
  perUnit?: number;
}

// số từ máy chủ có thể là chuỗi (BigDecimal) hoặc số
const num = (v: number | string | null | undefined) => {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : 0;
};

// Nhãn m³ / tấn theo đúng cột Sản lượng nhanh (Tổng m3 / Tổng KLVC gồm cả đất lẫn than — không còn tách "đất đá" / "than")
export const DASH_METRICS: DashMetric[] = [
  { key: "earthM3", label: "Tổng khối lượng", short: "Tổng m3", unit: "m³", scale: 1, value: (r) => num(r.totalM3) },
  { key: "coalTon", label: "Tổng khối lượng vận chuyển", short: "Tổng KLVC", unit: "tấn", scale: 1, value: (r) => num(r.totalTon) },
  // 2026-12-09: Than / Đất theo bảng KHAI THÁC (Tổng tấn của chuyến Than, Tổng m3 của chuyến Đất)
  { key: "thanKT", label: "Khối lượng vận chuyển than", short: "Than (KT)", unit: "tấn", scale: 1, value: (r) => num(r.ktThanTon) },
  { key: "datKT", label: "Khối lượng vận chuyển đất", short: "Đất (KT)", unit: "m³", scale: 1, value: (r) => num(r.ktDatM3) },
  { key: "trips", label: "Số chuyến", short: "Số chuyến", unit: "chuyến", scale: 0, value: (r) => num(r.tripCount) },
  // 2026-12-09: Km bình quân = Σ(CĐ × chuyến) ÷ Σ chuyến có khai CĐ; NL bình quân = NL theo ĐM ÷ tấn (chuyến Than) / ÷ m³ (chuyến Đất)
  { key: "kmAvg", label: "Km vận chuyển bình quân", short: "Km bình quân", unit: "km/chuyến", scale: 2, value: (r) => num(r.totalKmTransport), den: (r) => num(r.kmTripCount) },
  // 2026-12-10 (chủ dự án): Than = L/1000Tkm (NL lĩnh ÷ Tkm bảng nhập liệu vận tải × 1000), Đất = lít/100m³ (NL lĩnh ÷ m³ × 100) — "chia thêm 1000 và 100"
  { key: "fuelTkm", label: "Nhiên liệu bình quân (than)", short: "NL bình quân (than)", unit: "L/1000Tkm", scale: 2, value: (r) => num(r.vtFuelThan), den: (r) => num(r.vtTkmThan), perUnit: 1000 },
  { key: "fuelM3", label: "Nhiên liệu bình quân (đất)", short: "NL bình quân (đất)", unit: "L/100m³", scale: 2, value: (r) => num(r.vtFuelDat), den: (r) => num(r.vtM3Dat), perUnit: 100 },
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
  const num = DASH_METRICS.map(() => ({ all: 0, den: 0, byShift: {} as Record<string, [number, number]> }));
  for (const r of rows) {
    const shift = r.shiftName == null ? "" : String(r.shiftName);
    out.forEach((s, i) => {
      const v = s.metric.value(r);
      const d = s.metric.den ? s.metric.den(r) : 0;
      num[i].all += v;
      num[i].den += d;
      const cell = (num[i].byShift[shift] ??= [0, 0]);
      cell[0] += v;
      cell[1] += d;
    });
  }
  out.forEach((s, i) => {
    s.total = ratioOf(s.metric, num[i].all, num[i].den);
    for (const [sh, [v, d]] of Object.entries(num[i].byShift)) s.byShift[sh] = ratioOf(s.metric, v, d);
  });
  return out;
}

/** Giá trị hiển thị từ tử số / mẫu số cộng dồn: chỉ tiêu bình quân = tử ÷ mẫu (0 khi chưa có mẫu), còn lại = tổng. */
const ratioOf = (metric: DashMetric, sum: number, den: number): number => (metric.den ? (den > 0 ? (sum * (metric.perUnit ?? 1)) / den : 0) : sum);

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
  // tử / mẫu số cộng dồn theo điểm và theo ca (chỉ tiêu bình quân chia ở cuối; chỉ tiêu tổng thì mẫu số bỏ qua)
  const acc = new Map<string, { v: number; d: number; ca: Record<string, [number, number]> }>();
  for (const p of points) acc.set(p.key, { v: 0, d: 0, ca: {} });
  for (const r of rows) {
    const day = dayOf(r);
    const key = monthly ? day.slice(0, 7) : day;
    const a = acc.get(key);
    if (!a) continue;
    const v = metric.value(r);
    const dd = metric.den ? metric.den(r) : 0;
    const sh = r.shiftName == null ? "" : String(r.shiftName);
    a.v += v;
    a.d += dd;
    const c = (a.ca[sh] ??= [0, 0]);
    c[0] += v;
    c[1] += dd;
  }
  let runV = 0;
  let runD = 0;
  for (const p of points) {
    const a = acc.get(p.key)!;
    for (const [sh, [v, dd]] of Object.entries(a.ca)) p[`ca:${sh}`] = ratioOf(metric, v, dd);
    p.total = ratioOf(metric, a.v, a.d);
    runV += a.v;
    runD += a.d;
    p.cumulative = ratioOf(metric, runV, runD);
  }
  return points;
}

/**
 * Chuỗi LŨY KẾ cho biểu đồ duy nhất của Dashboard (2026-12-05: "Giữ lại 1 bảng lũy kế thôi. Theo ngày thì chọn trùng từ
 * ngày đến ngày là được"): Từ ngày = Đến ngày → lũy kế theo CA trong ngày đó (Ca 1, Ca 1+2, …); khác → theo ngày/tháng.
 */
export function cumulativeSeries(rows: ProductionReportRow[], metric: DashMetric, from: string, to: string, shifts: string[]): SeriesPoint[] {
  if (!from || from !== to) return rangeSeries(rows, metric, from, to, shifts);
  let runV = 0;
  let runD = 0;
  return shifts.map((s) => {
    let v = 0;
    let dd = 0;
    for (const r of rows) {
      if (dayOf(r) !== from || String(r.shiftName ?? "") !== s) continue;
      v += metric.value(r);
      dd += metric.den ? metric.den(r) : 0;
    }
    runV += v;
    runD += dd;
    return { key: s, label: `Ca ${s}`, total: ratioOf(metric, v, dd), cumulative: ratioOf(metric, runV, runD) } as SeriesPoint;
  });
}

export const formatNumber =(v: number, scale: number) =>
  v.toLocaleString("vi-VN", { minimumFractionDigits: 0, maximumFractionDigits: scale });
