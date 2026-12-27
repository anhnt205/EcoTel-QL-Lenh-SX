/**
 * SẢN LƯỢNG NHANH ở tab "Sản lượng" của Nhập liệu Vận tải / Khai thác (2026-12-06, chủ dự án: "sau khi khai thác hoặc vận
 * tải nhập xong thì 2 bên sẽ nhìn được sản lượng nhanh (theo số liệu họ nhập)… khi đã khớp số thì sản lượng cũng sẽ update
 * theo", "trong mỗi danh mục nhập liệu VT/KT tách thành 2 tab… 1 tab là Báo chuyến (màn hiện tại), 1 tab là Sản lượng",
 * "form xem Sản lượng nhanh sẽ như thế này" — 2 ảnh PivotTable Excel, "bạn dựng UI lên cho tôi nhé, tôi sẽ đẩy logic sau").
 *
 * GIAO DIỆN dựng theo 2 PivotTable: vùng lọc (mỗi trường một ô "(Tất cả) ▾") + bảng gom theo một trường + dòng Tổng cộng.
 * LOGIC TÍNH chưa có — chủ dự án đẩy sau: chỉ cần trả về các dòng {@link QuickProductionRow} (MỘT dòng = một chuyến / một
 * dòng báo chuyến đã tính) ở `quickProductionService.fetchRows`; lọc, gom nhóm, cộng tổng do file này làm.
 */

export type QuickSide = "transport" | "mining" | "sangTuyen" | "transportFuel" | "miningFuel";

/** Một dòng số liệu đã tính (một chuyến). Trường chữ = giá trị để LỌC / GOM; trường số = giá trị để CỘNG. */
export interface QuickProductionRow {
  /** id chuyến (để liệt kê chi tiết) */
  tripId?: number | null;
  /** Mô hình / Tỷ trọng (QA) / Tỷ trọng (Không QA) — Sàng tuyển tiêu thụ, máy chủ tính (2026-12-18) */
  model?: number | null;
  densityQa?: number | null;
  densityNoQa?: number | null;
  /** Nơi nhận tải (danh mục Nơi nhận tải) */
  receivingPoint?: string | null;
  /** lý do chuyến này chưa tính được (trùng QuickIssue.message) — máy chủ gửi riêng cho chuyến bị báo */
  issue?: string | null;
  /** yyyy-MM-dd */
  date: string;
  /** Ca (1, 2, 3…) */
  shift?: string | null;
  /** PXVT — phân xưởng vận tải (đơn vị quản lý xe) */
  pxvt?: string | null;
  /** QLY THIẾT BỊ — đơn vị quản lý thiết bị */
  deviceManager?: string | null;
  /** Máy xúc */
  excavator?: string | null;
  /** Khu vực xúc */
  area?: string | null;
  /** Phân loại (Đất/Than) */
  kind?: string | null;
  /** Tên gọi nơi dỡ tải */
  unloadingPoint?: string | null;
  /** Chủng loại xe + Hạng xe */
  vehicleTypeRank?: string | null;
  /** Số xe */
  vehicleCode?: string | null;
  /** Tầng dỡ tải */
  unloadingFloor?: string | null;
  /** Tầng nhận tải */
  receivingFloor?: string | null;
  /** Chủng loại hàng */
  cargoType?: string | null;
  /** Vị trí xuất (Sàng tuyển tiêu thụ) */
  fromPoint?: string | null;
  /** Vị trí nhập (Sàng tuyển tiêu thụ) */
  toPoint?: string | null;
  /** Loại nhập: Nhập chuyển tải / Nhập Than SX & SPNT (Sàng tuyển tiêu thụ) */
  entryType?: string | null;

  /** Số chuyến */
  trips?: number | null;
  /** Ca xe */
  shiftVehicles?: number | null;
  /** Tổng m3 */
  m3?: number | null;
  /** Tổng KLVC (tấn) */
  ton?: number | null;
  /** Tổng Tkm */
  tkm?: number | null;
  /** Nhiên liệu tiêu hao theo ĐM (lít) */
  fuel?: number | null;
  /** Tổng tấn (QA) — Sàng tuyển tiêu thụ */
  tonQa?: number | null;
  /** Tấn (TT) — Sàng tuyển tiêu thụ */
  tonTt?: number | null;
  // Nhiên liệu nhanh (2026-12-27), lít — một dòng = một phiếu (ngày, ca, xe / máy xúc); `fuel` = tiêu hao theo ĐM
  fuelStart?: number | null;
  fuelReceived?: number | null;
  fuelEnd?: number | null;
  fuelUsed?: number | null;
  /** NL quyết toán = ĐM + các khoản BSNL */
  fuelSettle?: number | null;
  /** tiêu thụ − quyết toán */
  fuelDiff?: number | null;
}

/** Trường để lọc / gom nhóm (gồm cả THÁNG và NGÀY suy từ `date`). */
export type DimKey =
  | "year"
  | "month"
  | "day"
  | "shift"
  | "pxvt"
  | "deviceManager"
  | "excavator"
  | "area"
  | "kind"
  | "unloadingPoint"
  | "vehicleTypeRank"
  | "vehicleCode"
  | "unloadingFloor"
  | "receivingFloor"
  | "receivingPoint"
  | "cargoType"
  | "fromPoint"
  | "toPoint"
  | "entryType"
  | "model"
  | "densityQa"
  | "densityNoQa";

export type MeasureKey = "trips" | "shiftVehicles" | "m3" | "ton" | "tkm" | "fuel" | "tonQa" | "tonTt" | "fuelStart" | "fuelReceived" | "fuelEnd" | "fuelUsed" | "fuelSettle" | "fuelDiff";

export const DIM_LABEL: Record<DimKey, string> = {
  // tên ô lọc theo chủ dự án (2026-12-06)
  year: "Năm",
  month: "Tháng",
  day: "Ngày",
  shift: "Ca",
  pxvt: "ĐVQL xe",
  deviceManager: "ĐVQL máy",
  excavator: "Máy xúc",
  area: "Khu vực xúc",
  kind: "Phân loại",
  unloadingPoint: "Nơi dỡ tải",
  vehicleTypeRank: "Chủng loại xe + Hạng xe",
  vehicleCode: "Số xe",
  unloadingFloor: "Tầng dỡ tải",
  receivingFloor: "Tầng nhận tải",
  receivingPoint: "Nơi nhận tải",
  cargoType: "Chủng loại hàng",
  fromPoint: "Vị trí xuất",
  toPoint: "Vị trí nhập",
  entryType: "Loại nhập",
  model: "Mô hình",
  densityQa: "Tỷ trọng (QA)",
  densityNoQa: "Tỷ trọng (Không QA)",
};

export interface MeasureDef {
  key: MeasureKey;
  label: string;
  /** số lẻ khi hiển thị */
  scale: number;
}

export const MEASURES: Record<MeasureKey, MeasureDef> = {
  trips: { key: "trips", label: "Số chuyến", scale: 0 },
  shiftVehicles: { key: "shiftVehicles", label: "Ca xe", scale: 0 },
  m3: { key: "m3", label: "Tổng m3", scale: 1 },
  ton: { key: "ton", label: "Tổng KLVC (tấn)", scale: 2 },
  tkm: { key: "tkm", label: "Tổng Tkm", scale: 0 },
  fuel: { key: "fuel", label: "NL tiêu hao theo ĐM (lít)", scale: 0 },
  tonQa: { key: "tonQa", label: "Tổng tấn (QA)", scale: 3 },
  tonTt: { key: "tonTt", label: "Tấn (TT)", scale: 3 },
  fuelStart: { key: "fuelStart", label: "NL tồn đầu", scale: 0 },
  fuelReceived: { key: "fuelReceived", label: "NL lĩnh", scale: 0 },
  fuelEnd: { key: "fuelEnd", label: "NL tồn cuối", scale: 0 },
  fuelUsed: { key: "fuelUsed", label: "NL tiêu thụ", scale: 0 },
  fuelSettle: { key: "fuelSettle", label: "Tổng NL quyết toán (xe)", scale: 0 },
  fuelDiff: { key: "fuelDiff", label: "Chênh lệch", scale: 0 },
};

export interface SideConfig {
  title: string;
  /** các ô lọc, đúng thứ tự trên PivotTable mẫu */
  filters: DimKey[];
  /** gom theo (mặc định) — dòng của bảng */
  groupBy: DimKey;
  /** các cột số */
  measures: MeasureKey[];
  /** khung xem chuyến: các cột đứng đầu (trước cột số) và các cột còn lại (sau cột số) */
  detailLead: DimKey[];
  detailRest: DimKey[];
  /** bảng nhiên liệu: mỗi dòng là một phiếu (không phải một chuyến) */
  fuelSheet?: boolean;
}

/** Bố cục theo đúng 2 PivotTable chủ dự án gửi. */
export const SIDE_CONFIG: Record<QuickSide, SideConfig> = {
  transport: {
    title: "SẢN LƯỢNG NHANH — VẬN TẢI",
    // thứ tự ô lọc theo chủ dự án (2026-12-06): Năm, Tháng, Ca, ĐVQL xe, ĐVQL máy, Máy xúc, Khu vực xúc, Phân loại,
    // Nơi dỡ tải, Chủng loại xe + Hạng xe, Số xe, Tầng dỡ tải, Tầng nhận tải, Chủng loại hàng
    filters: ["year", "month", "day", "shift", "pxvt", "deviceManager", "excavator", "area", "kind", "unloadingPoint", "vehicleTypeRank", "vehicleCode", "unloadingFloor", "receivingPoint", "receivingFloor", "cargoType"],
    // 2026-12-11 (chủ dự án gửi PivotTable "NSĐX": mỗi dòng một Số xe): mặc định gom theo Số xe; Ngày vẫn chọn được ở "Gom theo"
    groupBy: "vehicleCode",
    measures: ["trips", "shiftVehicles", "m3", "ton", "tkm", "fuel"],
    detailLead: ["day", "shift", "vehicleCode"],
    detailRest: ["pxvt", "vehicleTypeRank", "excavator", "deviceManager", "area", "receivingPoint", "receivingFloor", "unloadingFloor", "unloadingPoint", "cargoType", "kind"],
  },
  mining: {
    title: "SẢN LƯỢNG NHANH — KHAI THÁC",
    // cùng tên + thứ tự với Vận tải (thêm Ngày; bỏ Tầng dỡ tải — Khai thác không nhập)
    filters: ["year", "month", "day", "shift", "pxvt", "deviceManager", "excavator", "area", "kind", "unloadingPoint", "vehicleTypeRank", "vehicleCode", "receivingPoint", "receivingFloor", "cargoType"],
    groupBy: "excavator",
    // 2026-12-06: theo số Khai thác TỰ NHẬP — không có cung độ nên không có Tkm; thêm Số chuyến
    measures: ["trips", "m3", "ton"],
    detailLead: ["day", "shift", "vehicleCode"],
    detailRest: ["pxvt", "vehicleTypeRank", "excavator", "deviceManager", "area", "receivingPoint", "receivingFloor", "unloadingFloor", "unloadingPoint", "cargoType", "kind"],
  },
  // 2026-12-10 (chủ dự án: "biểu diễn sản lượng STTT giống bên Vận tải", PivotTable lọc ĐVQL máy / Số xe / Ngày): cùng mẫu, số liệu theo
  // dòng nhập Sàng tuyển tiêu thụ — Tổng tấn (QA) và Tấn (TT) do máy chủ tính sẵn khi nhập.
  sangTuyen: {
    title: "SẢN LƯỢNG NHANH — SÀNG TUYỂN TIÊU THỤ",
    filters: ["year", "month", "day", "shift", "entryType", "deviceManager", "excavator", "area", "pxvt", "vehicleTypeRank", "vehicleCode", "cargoType", "fromPoint", "toPoint", "model", "densityQa", "densityNoQa"],
    groupBy: "excavator",
    measures: ["trips", "m3", "tonQa", "tonTt"],
    detailLead: ["day", "shift", "vehicleCode"],
    detailRest: ["entryType", "excavator", "deviceManager", "pxvt", "vehicleTypeRank", "area", "cargoType", "fromPoint", "toPoint", "model", "densityQa", "densityNoQa"],
  },
  // 2026-12-27 (chủ dự án: "Nhiên liệu nhanh giống Sản lượng nhanh… cũng lọc nhanh giống Sản lượng"), mẫu PivotTable theo Số xe
  transportFuel: {
    title: "NHIÊN LIỆU NHANH — VẬN TẢI",
    filters: ["year", "month", "day", "shift", "pxvt", "vehicleTypeRank", "vehicleCode"],
    groupBy: "vehicleCode",
    measures: ["trips", "fuelStart", "fuelReceived", "fuelEnd", "fuelUsed", "fuel", "fuelSettle", "fuelDiff"],
    detailLead: ["day", "shift", "vehicleCode"],
    detailRest: ["pxvt", "vehicleTypeRank"],
    fuelSheet: true,
  },
  miningFuel: {
    title: "NHIÊN LIỆU NHANH — KHAI THÁC",
    filters: ["year", "month", "day", "shift", "deviceManager", "excavator", "receivingFloor"],
    groupBy: "excavator",
    measures: ["trips", "fuelStart", "fuelReceived", "fuelEnd", "fuelUsed"],
    detailLead: ["day", "shift", "excavator"],
    detailRest: ["deviceManager", "receivingFloor"],
    fuelSheet: true,
  },
};

export const BLANK = "(Trống)";

/** Giá trị chữ của một trường trên một dòng (Tháng = MM/yyyy, Ngày = số ngày như PivotTable mẫu). */
export function dimValue(row: QuickProductionRow, key: DimKey): string {
  if (key === "year") return row.date ? row.date.slice(0, 4) : BLANK;
  // có ô Năm riêng → Tháng chỉ là số tháng (như cột THANG của PivotTable)
  if (key === "month") return row.date ? String(Number(row.date.slice(5, 7))) : BLANK;
  if (key === "day") return row.date ? String(Number(row.date.slice(8, 10))) : BLANK;
  const v = row[key];
  return v == null || String(v).trim() === "" ? BLANK : String(v).trim();
}

/** Bộ lọc: trường → các giá trị ĐƯỢC CHỌN; không có trường = (Tất cả). */
export type QuickFilters = Partial<Record<DimKey, string[]>>;

export function applyFilters(rows: QuickProductionRow[], filters: QuickFilters, except?: DimKey): QuickProductionRow[] {
  const active = (Object.entries(filters) as [DimKey, string[] | undefined][]).filter(([k, v]) => k !== except && v);
  if (!active.length) return rows;
  const sets = active.map(([k, v]) => [k, new Set(v)] as const);
  return rows.filter((r) => sets.every(([k, s]) => s.has(dimValue(r, k))));
}

const collator = new Intl.Collator("vi", { numeric: true });

/** Giá trị khác nhau của một trường (sắp tự nhiên, "(Trống)" cuối). */
export function distinctValues(rows: QuickProductionRow[], key: DimKey): string[] {
  const set = new Set(rows.map((r) => dimValue(r, key)));
  const list = [...set].filter((v) => v !== BLANK);
  list.sort(collator.compare);
  if (set.has(BLANK)) list.push(BLANK);
  return list;
}

export interface PivotLine {
  /** khoá nhóm: một trường = chính giá trị đó; nhiều trường = các giá trị nối bằng KEY_SEP */
  key: string;
  /** giá trị từng trường gom (đúng thứ tự `groupBy`) — dùng để hiện thành các cột */
  parts: string[];
  values: Record<MeasureKey, number>;
  /** số dòng số liệu trong nhóm */
  count: number;
}

const zero = (): Record<MeasureKey, number> => ({ trips: 0, shiftVehicles: 0, m3: 0, ton: 0, tkm: 0, fuel: 0, tonQa: 0, tonTt: 0, fuelStart: 0, fuelReceived: 0, fuelEnd: 0, fuelUsed: 0, fuelSettle: 0, fuelDiff: 0 });
const num = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** Ký tự nối các giá trị của khoá nhóm khi gom theo NHIỀU trường (không bao giờ xuất hiện trong dữ liệu). */
export const KEY_SEP = "\u001f";

const dimList = (groupBy: DimKey | DimKey[]): DimKey[] => (Array.isArray(groupBy) ? groupBy : [groupBy]);

/** Khoá nhóm của một dòng theo các trường gom (một trường → chính giá trị đó, như trước). */
export function groupKeyOf(row: QuickProductionRow, groupBy: DimKey | DimKey[]): string {
  return dimList(groupBy)
    .map((d) => dimValue(row, d))
    .join(KEY_SEP);
}

/** So hai giá trị cùng một trường: tự nhiên (số theo số), "(Trống)" cuối. */
const cmpValue = (a: string, b: string) => (a === BLANK ? (b === BLANK ? 0 : 1) : b === BLANK ? -1 : collator.compare(a, b));

/**
 * Gom theo một hoặc NHIỀU trường (2026-12-18, chủ dự án: "tôi muốn hiện cột Máy xúc / Tầng nhận tải / Nơi nhận tải" — mỗi trường
 * gom là một cột của bảng, như kéo thêm trường vào vùng Hàng của PivotTable), cộng các cột số; trả các dòng (sắp theo từng
 * trường, từ trường đầu) + dòng Tổng cộng.
 */
export function pivot(rows: QuickProductionRow[], groupBy: DimKey | DimKey[]): { lines: PivotLine[]; total: PivotLine } {
  const dims = dimList(groupBy);
  const map = new Map<string, PivotLine>();
  const total: PivotLine = { key: "Tổng cộng", parts: [], values: zero(), count: 0 };
  for (const r of rows) {
    const parts = dims.map((d) => dimValue(r, d));
    const k = parts.join(KEY_SEP);
    let line = map.get(k);
    if (!line) {
      line = { key: k, parts, values: zero(), count: 0 };
      map.set(k, line);
    }
    line.count++;
    total.count++;
    for (const m of Object.keys(line.values) as MeasureKey[]) {
      const v = num(r[m]);
      line.values[m] += v;
      total.values[m] += v;
    }
  }
  const lines = [...map.values()].sort((a, b) => {
    for (let i = 0; i < dims.length; i++) {
      const c = cmpValue(a.parts[i], b.parts[i]);
      if (c) return c;
    }
    return 0;
  });
  return { lines, total };
}

/**
 * Các dòng (chuyến) CẤU THÀNH một ô của bảng — như nhấp đúp ô PivotTable Excel (2026-12-06, chủ dự án: "khi ấn vào từng
 * số liệu thì nó sẽ hiện lên các chuyến cấu thành lên số liệu đó"). `key` = null → dòng Tổng cộng (mọi dòng đang lọc).
 */
export function rowsOfGroup(rows: QuickProductionRow[], groupBy: DimKey | DimKey[], key: string | null): QuickProductionRow[] {
  return key == null ? rows : rows.filter((r) => groupKeyOf(r, groupBy) === key);
}

/** Cộng lại các dòng tổng hợp còn hiện (Tổng cộng sau khi lọc cột của bảng). */
export function sumLines(lines: PivotLine[]): PivotLine {
  const total: PivotLine = { key: "Tổng cộng", parts: [], values: zero(), count: 0 };
  for (const l of lines) {
    total.count += l.count;
    for (const m of Object.keys(total.values) as MeasureKey[]) total.values[m] += l.values[m];
  }
  return total;
}

/** Hiển thị số kiểu PivotTable mẫu: 0 → "-", còn lại tách nghìn theo vi-VN. */
export function formatMeasure(v: number, scale: number): string {
  if (!v) return "-";
  return v.toLocaleString("vi-VN", { minimumFractionDigits: scale, maximumFractionDigits: scale });
}

/**
 * Lọc các chuyến BỊ BÁO (2026-12-09, chủ dự án: "khi hiện báo vàng cho phép ấn vào vùng đó để lọc những chuyến bị báo").
 * `sel`: null = không lọc · ALL_ISSUES = mọi chuyến bị báo · còn lại = đúng một lý do.
 */
export const ALL_ISSUES = "*";
export const filterByIssue = (rows: QuickProductionRow[], sel: string | null): QuickProductionRow[] =>
  sel == null ? rows : rows.filter((r) => !!r.issue && (sel === ALL_ISSUES || r.issue === sel));

/**
 * THỨ TỰ MẶC ĐỊNH của các cột gom theo — giống thứ tự cột của bảng NHẬP LIỆU (2026-12-18, chủ dự án: "thứ tự trong bảng thì xếp
 * mặc định giống bảng nhập liệu"): Vận tải = Năm, Tháng, Ngày, Ca, Khu vực xúc, Máy xúc, Nơi nhận tải, Tầng nhận tải, Tầng dỡ tải,
 * Nơi dỡ tải, Loại hàng…; Khai thác = Năm, Tháng, Ngày, Ca, Máy xúc, Khu vực xúc, Nơi nhận tải, Tầng xúc, …; Sàng tuyển = như ô lọc.
 */
const ENTRY_ORDER: Record<QuickSide, DimKey[]> = {
  transport: ["year", "month", "day", "shift", "area", "excavator", "receivingPoint", "receivingFloor", "unloadingFloor", "unloadingPoint", "cargoType", "kind", "vehicleCode", "vehicleTypeRank", "pxvt", "deviceManager"],
  mining: ["year", "month", "day", "shift", "excavator", "area", "receivingPoint", "receivingFloor", "unloadingPoint", "cargoType", "kind", "vehicleCode", "vehicleTypeRank", "pxvt", "deviceManager"],
  sangTuyen: [],
  transportFuel: ["year", "month", "day", "shift", "vehicleCode", "vehicleTypeRank", "pxvt"],
  miningFuel: ["year", "month", "day", "shift", "excavator", "receivingFloor", "deviceManager"],
};

/** Sắp các trường gom theo thứ tự mặc định của bảng nhập liệu (trường không có trong mẫu xếp cuối theo thứ tự ô lọc). */
export function sortDims(side: QuickSide, keys: DimKey[]): DimKey[] {
  const order = ENTRY_ORDER[side].length ? ENTRY_ORDER[side] : SIDE_CONFIG[side].filters;
  const rank = (k: DimKey) => {
    const i = order.indexOf(k);
    return i < 0 ? order.length + SIDE_CONFIG[side].filters.indexOf(k) : i;
  };
  return [...keys].sort((a, b) => rank(a) - rank(b));
}
