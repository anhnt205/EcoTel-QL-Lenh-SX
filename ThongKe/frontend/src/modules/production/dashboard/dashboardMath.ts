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
  /** chủng loại MÁY XÚC của chuyến (2026-12-22, chủ dự án: "Cho lọc chủng loại máy xúc bên cạnh") */
  excavatorTypeName?: string | null;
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
  /** Tkm của các chuyến (Than + Đất) thuộc phiếu đã khai nhiên liệu — mẫu số của Nhiên liệu bình quân Vận tải = Σ NL SỬ DỤNG ÷ Σ Tkm × 1000 (vtFuelThan/Dat = NL sử dụng của phiếu chia theo số chuyến, đổi 2026-12-21 từ NL lĩnh) */
  vtTkm?: number | null;
  /** NL SỬ DỤNG của báo cáo máy xúc (chia theo số chuyến) và sản lượng m³ (Đất + Than) của đúng các chuyến đó — NL bình quân Khai thác = L/1000m³ (2026-12-22; trước: chỉ Đất, L/100m³) */
  ktFuelDat?: number | null;
  ktM3Fuel?: number | null;
  /** 2026-12-22 ("2 bên lấy dữ liệu riêng biệt nhau"): Tổng m3 (Đất + Than) của bảng Khai thác */
  ktTotalM3?: number | null;
  /** nguồn dòng gom: VT = bảng Nhập liệu Vận tải, KT = bảng Nhập liệu Khai thác (không có = dòng cũ, tính cho cả hai) */
  source?: "VT" | "KT" | null;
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
  /** nhóm thẻ trên Dashboard (2026-12-10): Vận tải / Khai thác */
  group: "Vận tải" | "Khai thác";
  /** nhân tử ÷ mẫu với hệ số này (vd 1000 → "lít / 1000 Tkm"); mặc định 1 */
  perUnit?: number;
}

// số từ máy chủ có thể là chuỗi (BigDecimal) hoặc số
const num = (v: number | string | null | undefined) => {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : 0;
};

// Nhãn m³ / tấn theo đúng cột Sản lượng nhanh (Tổng m3 / Tổng KLVC gồm cả đất lẫn than — không còn tách "đất đá" / "than")
// 2026-12-10 (chủ dự án: "Bảng đó chia nhóm ra: Vận tải và khai thác"): Vận tải = số chuyến, khối lượng vận chuyển, km bình quân, NL bình quân
// L/1000Tkm (Σ NL lĩnh ÷ Σ Tkm × 1000, bảng Nhập liệu Vận tải); Khai thác = m³, Than, Đất, NL bình quân L/100m³ (Σ NL tiêu hao máy xúc ÷ Σ m³ Đất × 100).
export const DASH_METRICS: DashMetric[] = [
  { key: "trips", group: "Vận tải", label: "Số chuyến", short: "Số chuyến", unit: "chuyến", scale: 0, value: (r) => num(r.tripCount) },
  // 2026-12-10 (chủ dự án: "Khối lượng vận chuyển đơn vị là TKm chứ không phải tấn"): cộng Tổng Tkm của bảng Nhập liệu Vận tải, đơn vị Tkm
  { key: "coalTon", group: "Vận tải", label: "Khối lượng vận chuyển", short: "KL vận chuyển", unit: "Tkm", scale: 1, value: (r) => num(r.totalTkm) },
  // Km bình quân = Σ(CĐ × chuyến) ÷ Σ chuyến có khai CĐ
  { key: "kmAvg", group: "Vận tải", label: "Km vận chuyển bình quân", short: "Km bình quân", unit: "km/chuyến", scale: 2, value: (r) => num(r.totalKmTransport), den: (r) => num(r.kmTripCount) },
  { key: "fuelTkm", group: "Vận tải", label: "Nhiên liệu bình quân (vận tải)", short: "NL bình quân (VT)", unit: "L/1000Tkm", scale: 2, value: (r) => num(r.vtFuelThan) + num(r.vtFuelDat), den: (r) => num(r.vtTkm), perUnit: 1000 },
  // 2026-12-22 ("2 bên lấy dữ liệu riêng biệt nhau"): Tổng m3 theo bảng KHAI THÁC (trước: Tổng m3 của bảng Vận tải)
  { key: "earthM3", group: "Khai thác", label: "Tổng khối lượng", short: "Tổng m3", unit: "m³", scale: 1, value: (r) => num(r.ktTotalM3) },
  // 2026-12-09: Than / Đất theo bảng KHAI THÁC (Tổng tấn của chuyến Than, Tổng m3 của chuyến Đất)
  { key: "thanKT", group: "Khai thác", label: "Khối lượng khai thác than", short: "Than (KT)", unit: "tấn", scale: 1, value: (r) => num(r.ktThanTon) },
  { key: "datKT", group: "Khai thác", label: "Khối lượng khai thác đất", short: "Đất (KT)", unit: "m³", scale: 1, value: (r) => num(r.ktDatM3) },
  // 2026-12-22 (chủ dự án: "nhiên liệu bình quân là nhiên liệu sử dụng / 1000 m3 (sản lượng m3)"): Σ NL sử dụng máy xúc ÷ Σ sản lượng m³ (Đất + Than) × 1000
  { key: "fuelM3", group: "Khai thác", label: "Nhiên liệu bình quân (khai thác)", short: "NL bình quân (KT)", unit: "L/1000m³", scale: 2, value: (r) => num(r.ktFuelDat), den: (r) => num(r.ktM3Fuel), perUnit: 1000 },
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
  /** chủng loại máy xúc; rỗng = tất cả */
  excavatorType?: string;
}

/** Dòng thoả khoảng ngày + đơn vị + chủng loại xe. */
export function filterRows(rows: ProductionReportRow[], f: DashFilter): ProductionReportRow[] {
  return rows.filter((r) => {
    const d = dayOf(r);
    if (!d || d < f.from || d > f.to) return false;
    if (f.unit && r.vehicleDepartmentName !== f.unit && r.excavatorDepartmentName !== f.unit) return false;
    if (f.vehicleType && r.vehicleTypeName !== f.vehicleType) return false;
    if (f.excavatorType && r.excavatorTypeName !== f.excavatorType) return false;
    return true;
  });
}

/**
 * 2026-12-22 (chủ dự án: "Chủng loại xe lọc theo Vận tải còn Chủng loại xúc lọc theo Khai thác"): mỗi ô chủng loại chỉ lọc
 * nhóm thẻ của nó — Chủng loại xe → các chỉ tiêu Vận tải, Chủng loại máy xúc → các chỉ tiêu Khai thác. Ngày + đơn vị lọc cả hai.
 */
/**
 * 2026-12-22 (chủ dự án: "ấn đơn vị vận tải thì bên vận tải nhảy số, ấn khai thác thì bên khai thác nhảy số"): ĐƠN VỊ cũng lọc
 * theo nhóm — đơn vị quản lý XE chỉ lọc nhóm Vận tải (so với đơn vị xe), đơn vị quản lý MÁY XÚC chỉ lọc nhóm Khai thác (so với
 * đơn vị máy xúc); nhóm kia giữ nguyên số. Một đơn vị vừa có xe vừa có máy xúc thì lọc cả hai, mỗi nhóm theo đúng cột của nó.
 */
export function filterForGroup(rows: ProductionReportRow[], f: DashFilter, group: DashMetric["group"]): ProductionReportRow[] {
  const vt = group === "Vận tải";
  const unit = f.unit && (vt ? vehicleUnitsOf(rows) : excavatorUnitsOf(rows)).includes(f.unit) ? f.unit : "";
  const type = vt ? f.vehicleType : f.excavatorType;
  return rows.filter((r) => {
    if (!inGroup(r, vt ? "VT" : "KT")) return false; // "2 bên lấy dữ liệu riêng biệt nhau"
    const d = dayOf(r);
    if (!d || d < f.from || d > f.to) return false;
    if (unit && (vt ? r.vehicleDepartmentName : r.excavatorDepartmentName) !== unit) return false;
    if (type && (vt ? r.vehicleTypeName : r.excavatorTypeName) !== type) return false;
    return true;
  });
}

/** Dòng thuộc nguồn này — dòng không ghi nguồn (bản cũ) tính cho cả hai. */
const inGroup = (r: ProductionReportRow, src: "VT" | "KT") => !r.source || r.source === src;

/** Đơn vị quản lý xe (dòng Vận tải) / đơn vị quản lý máy xúc (dòng Khai thác) có trong số liệu. */
export const vehicleUnitsOf = (rows: ProductionReportRow[]) => distinct(rows.filter((r) => inGroup(r, "VT")).map((r) => r.vehicleDepartmentName));
export const excavatorUnitsOf = (rows: ProductionReportRow[]) => distinct(rows.filter((r) => inGroup(r, "KT")).map((r) => r.excavatorDepartmentName));

/** Tổng hợp theo nhóm: chỉ tiêu Vận tải tính trên dòng lọc Vận tải, chỉ tiêu Khai thác trên dòng lọc Khai thác. */
export function summarizeSplit(vt: ProductionReportRow[], kt: ProductionReportRow[]): MetricSummary[] {
  const a = summarize(vt);
  const b = summarize(kt);
  return a.map((s, i) => (s.metric.group === "Vận tải" ? s : b[i]));
}

/** NL theo từng đầu xe (VT) / đầu máy xúc (KT) cả khoảng ngày — QuickProductionService.DeviceFuel. */
export interface DeviceFuel {
  group: "VT" | "KT";
  code: string | null;
  typeName: string | null;
  department: string | null;
  /** lít — null khi chưa có phiếu nào khai nhiên liệu */
  liters: number | string | null;
  /** mẫu số: Tkm (VT) / sản lượng m³ (KT) của đúng các chuyến có khai nhiên liệu */
  base: number | string | null;
  /** Tkm (VT) / sản lượng m³ (KT) mọi chuyến */
  output: number | string | null;
}

export interface DeviceFuelLine {
  code: string;
  type: string;
  liters: number | null;
  base: number;
  output: number;
  /** L/1000Tkm (VT) hoặc L/1000m³ (KT); null khi chưa khai NL */
  avg: number | null;
}

/**
 * Bảng nổi khi rê chuột vào ô NL bình quân (2026-12-22, chủ dự án: "di chuột vào ô nhiên liệu bình quân đó sẽ nổi lên bảng
 * theo từng đầu máy / đầu xe"): VT = từng xe (lọc đơn vị xe + chủng loại xe), KT = từng máy xúc (lọc đơn vị máy + chủng loại máy).
 * Xe/máy có NL xếp trước theo bình quân giảm dần; chưa khai NL xếp cuối theo mã.
 */
export function deviceFuelLines(devices: DeviceFuel[], group: "VT" | "KT", f: { unit?: string; vehicleType?: string; excavatorType?: string }): DeviceFuelLine[] {
  const type = group === "VT" ? f.vehicleType : f.excavatorType;
  const per = 1000; // L/1000Tkm (VT) · L/1000m³ (KT)
  const lines = new Map<string, DeviceFuelLine>();
  for (const d of devices) {
    if (d.group !== group) continue;
    if (f.unit && (d.department ?? "") !== f.unit) continue;
    if (type && (d.typeName ?? "") !== type) continue;
    const code = (d.code ?? "").trim() || "(không mã)";
    const l = lines.get(code) ?? { code, type: d.typeName ?? "", liters: null, base: 0, output: 0, avg: null };
    if (d.liters != null) l.liters = (l.liters ?? 0) + num(d.liters);
    l.base += num(d.base);
    l.output += num(d.output);
    lines.set(code, l);
  }
  const out = Array.from(lines.values());
  for (const l of out) l.avg = l.liters != null && l.base > 0 ? (l.liters * per) / l.base : null;
  return out.sort((a, b) =>
    a.avg == null || b.avg == null ? (a.avg == null ? 1 : 0) - (b.avg == null ? 1 : 0) || compareViNumeric(a.code, b.code) : b.avg - a.avg,
  );
}

export interface DeviceFuelGroup {
  type: string;
  /** Σ NL của các xe/máy CÓ khai NL; null khi cả chủng loại chưa khai */
  liters: number | null;
  /** Σ mẫu số của các xe/máy có NL */
  base: number;
  /** Σ Tkm / m³ mọi xe/máy */
  output: number;
  avg: number | null;
  items: DeviceFuelLine[];
}

/**
 * Cây chủng loại → đầu xe / đầu máy (2026-12-22, chủ dự án: "group theo từng chủng loại, hiện số của chủng loại luôn" + "máy hay
 * xe đều thế nhé, kiểu biểu đồ cây ấy"): số chủng loại = Σ NL ÷ Σ mẫu số × 1000 (không lấy trung bình các bình quân). Chủng loại có NL
 * xếp theo bình quân giảm dần, chưa khai NL xếp cuối; trong mỗi chủng loại giữ thứ tự của {@link deviceFuelLines}.
 */
export function groupDeviceFuel(lines: DeviceFuelLine[]): DeviceFuelGroup[] {
  const by = new Map<string, DeviceFuelGroup>();
  for (const l of lines) {
    const type = l.type || "(chưa khai chủng loại)";
    const g = by.get(type) ?? { type, liters: null, base: 0, output: 0, avg: null, items: [] };
    if (l.liters != null) {
      g.liters = (g.liters ?? 0) + l.liters;
      g.base += l.base;
    }
    g.output += l.output;
    g.items.push(l);
    by.set(type, g);
  }
  const out = Array.from(by.values());
  for (const g of out) g.avg = g.liters != null && g.base > 0 ? (g.liters * 1000) / g.base : null;
  return out.sort((a, b) =>
    a.avg == null || b.avg == null ? (a.avg == null ? 1 : 0) - (b.avg == null ? 1 : 0) || compareViNumeric(a.type, b.type) : b.avg - a.avg,
  );
}

const distinct = (xs: (string | null | undefined)[]) =>
  Array.from(new Set(xs.map((x) => (x ?? "").trim()).filter(Boolean))).sort(compareViNumeric);

/** Danh sách đơn vị (phân xưởng) có trong số liệu — đơn vị của xe và của máy xúc. */
export const unitsOf = (rows: ProductionReportRow[]) =>
  distinct(rows.flatMap((r) => [r.vehicleDepartmentName, r.excavatorDepartmentName]));
/** Danh sách chủng loại xe có trong số liệu. */
export const vehicleTypesOf = (rows: ProductionReportRow[]) => distinct(rows.filter((r) => inGroup(r, "VT")).map((r) => r.vehicleTypeName));
/** Danh sách chủng loại máy xúc có trong số liệu (dòng Khai thác). */
export const excavatorTypesOf = (rows: ProductionReportRow[]) => distinct(rows.filter((r) => inGroup(r, "KT")).map((r) => r.excavatorTypeName));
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
