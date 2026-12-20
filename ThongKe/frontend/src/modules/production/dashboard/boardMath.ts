// Bảng điều hành (tab của Dashboard, 2026-12-19) — kiểu dữ liệu + phép gom thuần (không React, không gọi API) để kiểm thử.
// Dữ liệu: GET /production/dispatch-board?date=&shift= (DispatchBoardService) — chuyến Nhập liệu Vận tải của một ngày.
// Cách gom giống hệt Bảng điều hành bên Lệnh (WebApp/Frontend/src/pages/dashboard/boardSummary.ts).

/** Sản lượng một loại vật liệu: Đất (m³) / Than (tấn). */
export interface Output {
  trips: number;
  cubicMeter: number;
  ton: number;
}
export const ZERO_OUTPUT: Output = { trips: 0, cubicMeter: 0, ton: 0 };

export interface BoardDept {
  code: string;
  name: string;
}

export interface BoardVehicle {
  id: string;
  code: string;
  vehicleNumber: string | null;
  model: string;
  department: BoardDept | null;
  trips: number;
  cubicMeter: number;
  ton: number;
  land: Output;
  coal: Output;
}

export interface BoardExcavator {
  id: string;
  code: string;
  name: string | null;
  model: string;
  department: BoardDept | null;
  locations: string[]; // nơi đổ
  fromLocations: string[]; // khu vực xúc
  vehicleCount: number;
  running: boolean; // có chuyến trong ngày (ca) đang xem
  trips: number;
  cubicMeter: number;
  ton: number;
  land: Output;
  coal: Output;
  vehicles: BoardVehicle[];
  floors?: string[]; // Tầng xúc (Nhập liệu Khai thác)
}

export interface BoardData {
  date: string;
  toDate?: string;
  shift: string | null;
  generatedAt: string;
  excavators: BoardExcavator[];
  noExcavatorTrips: number;
  failedTrips: number;
  /** Ngày gần nhất có chuyến (chỉ có khi ngày đang xem chưa có chuyến nào) — Thống kê nhập sau ca nên hôm nay hay trống. */
  latestDate?: string | null;
  panels?: BoardPanels;
}

export const fmt = (n: number, d = 1) => (n || 0).toLocaleString("vi-VN", { maximumFractionDigits: d });

/** Đất tính bằng m³; Than tính bằng tấn (không có tấn thì dùng m³). */
export const landText = (o?: Output) => (o && o.cubicMeter > 0 ? `${fmt(o.cubicMeter, 0)} m³` : "—");
export const coalText = (o?: Output) =>
  o && o.ton > 0 ? `${fmt(o.ton, 0)} tấn` : o && o.cubicMeter > 0 ? `${fmt(o.cubicMeter, 0)} m³` : "—";

/** Chuỗi để tìm kiếm: máy xúc, đơn vị, khu vực xúc / nơi đổ, mã / chủng loại / đơn vị của các xe. */
export const searchText = (e: BoardExcavator) =>
  [
    e.code,
    e.name,
    e.model,
    e.department?.code,
    e.department?.name,
    ...e.locations,
    ...e.fromLocations,
    ...e.vehicles.flatMap((v) => [v.code, v.vehicleNumber, v.model, v.department?.code]),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

const addOut = (a: Output, b?: Output): Output => ({
  trips: a.trips + (b?.trips || 0),
  cubicMeter: a.cubicMeter + (b?.cubicMeter || 0),
  ton: a.ton + (b?.ton || 0),
});

/** Cộng sản lượng Đất / Than của một danh sách (máy xúc hoặc xe). */
export function sumKinds(items: { land?: Output; coal?: Output }[]): { land: Output; coal: Output } {
  return items.reduce<{ land: Output; coal: Output }>(
    (s, it) => ({ land: addOut(s.land, it.land), coal: addOut(s.coal, it.coal) }),
    { land: ZERO_OUTPUT, coal: ZERO_OUTPUT },
  );
}

export interface VehicleTypeRow {
  model: string;
  count: number; // số xe (mỗi xe tính một lần dù chở cho nhiều máy xúc)
  trips: number;
  cubicMeter: number;
  ton: number;
  land: Output;
  coal: Output;
}

/** Bảng "Xe vận tải": theo chủng loại xe → số lượng và sản lượng. Nhiều xe nhất trước. */
export function vehicleTypeRows(excavators: BoardExcavator[]): VehicleTypeRow[] {
  const byModel = new Map<string, VehicleTypeRow & { ids: Set<string> }>();
  excavators.forEach((e) =>
    e.vehicles.forEach((v) => {
      const model = (v.model || "").trim() || "Chưa rõ loại";
      let row = byModel.get(model);
      if (!row) byModel.set(model, (row = { model, count: 0, trips: 0, cubicMeter: 0, ton: 0, land: ZERO_OUTPUT, coal: ZERO_OUTPUT, ids: new Set() }));
      row.ids.add(v.id);
      row.land = addOut(row.land, v.land);
      row.coal = addOut(row.coal, v.coal);
      // sản lượng ghi theo cặp (máy xúc, xe) nên cộng thẳng không bị trùng
      row.trips += v.trips;
      row.cubicMeter += v.cubicMeter;
      row.ton += v.ton;
    }),
  );
  return [...byModel.values()]
    .map(({ ids, ...r }) => ({ ...r, count: ids.size }))
    .sort((a, b) => b.count - a.count || b.cubicMeter - a.cubicMeter || a.model.localeCompare(b.model, "vi", { numeric: true }));
}

export interface UnitGroup {
  key: string;
  label: string;
  rank: number;
  excavators: BoardExcavator[];
}

const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase();

/** Đơn vị của máy xúc → khối hiển thị. Các công trường khai thác (CTKT1, CTKT2…) gộp chung một khối "Khai thác". */
export function unitOf(dept: BoardDept | null): { key: string; label: string; rank: number } {
  if (!dept || (!dept.code && !dept.name)) return { key: "", label: "Chưa rõ đơn vị", rank: 9 };
  const text = plain(`${dept.code} ${dept.name}`);
  if (/^ctkt/.test(plain(dept.code)) || text.includes("khai thac")) return { key: "KT", label: "Khai thác", rank: 0 };
  if (text.includes("sttt") || text.includes("sang tuyen")) return { key: "STTT", label: dept.name || dept.code, rank: 1 };
  if (text.includes("khoan")) return { key: "KHOAN", label: dept.name || dept.code, rank: 2 };
  return { key: dept.code || dept.name, label: dept.name || dept.code, rank: 3 };
}

const byCode = (a: string, b: string) => a.localeCompare(b, "vi", { numeric: true });

/** Các khối đơn vị, xếp từ trái qua phải: Khai thác, Sàng tuyển, Khoan, rồi các đơn vị còn lại theo tên. */
export function groupByUnit(excavators: BoardExcavator[]): UnitGroup[] {
  const groups = new Map<string, UnitGroup>();
  excavators.forEach((e) => {
    const u = unitOf(e.department);
    let g = groups.get(u.key);
    if (!g) groups.set(u.key, (g = { ...u, excavators: [] }));
    g.excavators.push(e);
  });
  groups.forEach((g) =>
    g.excavators.sort(
      (a, b) => byCode(a.department?.code || "", b.department?.code || "") || b.vehicleCount - a.vehicleCount || byCode(a.code, b.code),
    ),
  );
  return [...groups.values()].sort((a, b) => a.rank - b.rank || byCode(a.label, b.label));
}

export interface DeptNode {
  key: string;
  code: string;
  name: string;
  excavators: BoardExcavator[];
}

/** Chia máy xúc của một khối đơn vị theo công trường (CTKT1, CTKT2…) dạng cây; máy chưa có đơn vị xuống cuối. */
export function subgroupByDepartment(excavators: BoardExcavator[]): DeptNode[] {
  const nodes = new Map<string, DeptNode>();
  excavators.forEach((e) => {
    const code = e.department?.code || "";
    const name = e.department?.name || "";
    const key = code || name;
    let n = nodes.get(key);
    if (!n) nodes.set(key, (n = { key, code: code || name || "Chưa rõ", name: code ? name : "", excavators: [] }));
    n.excavators.push(e);
  });
  return [...nodes.values()].sort((a, c) => (a.key === "" ? 1 : 0) - (c.key === "" ? 1 : 0) || byCode(a.code, c.code));
}

/** Tổng của các máy đang hiện: số xe (mỗi xe một lần), chuyến, m³, tấn, Đất / Than. */
export function boardTotals(excavators: BoardExcavator[]) {
  const vehicles = new Set<string>();
  excavators.forEach((e) => e.vehicles.forEach((v) => vehicles.add(v.id)));
  return {
    vehicles: vehicles.size,
    running: excavators.filter((e) => e.running).length,
    trips: excavators.reduce((s, e) => s + e.trips, 0),
    m3: excavators.reduce((s, e) => s + e.cubicMeter, 0),
    ton: excavators.reduce((s, e) => s + e.ton, 0),
    ...sumKinds(excavators),
  };
}

/** Ngày sản xuất: ca 3 chạy 23:00–07:00, trước 07:00 tính là ngày hôm trước (như Bảng điều hành bên Lệnh). */
export function productionDay(now: Date = new Date()): string {
  const d = new Date(now);
  if (d.getHours() < 7) d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Cộng / trừ ngày trên chuỗi yyyy-MM-dd (theo giờ địa phương, không lệch múi giờ). */
export function shiftIsoDay(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, m - 1, d + n);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

// ───────── Các khối theo Nhập liệu của từng đơn vị (2026-12-19) ─────────

/** Phân xưởng vận tải: một đầu xe — Nhận (Nơi nhận tải) / Dỡ (Nơi dỡ tải), số chuyến, Đất / Than. */
export interface BoardCarrier {
  id: string;
  code: string;
  model: string;
  department: BoardDept | null;
  fromPoints: string[];
  toPoints: string[];
  trips: number;
  land: Output;
  coal: Output;
  /** Tổng Tkm (Đất + Than) của xe trong khoảng đang xem. */
  tkm: number;
}

/** Sàng tuyển tiêu thụ: một máy xúc — Đất (m³) / Than (tấn) theo Nhập liệu Sàng tuyển. */
export interface BoardStt {
  excavator: string;
  trips: number;
  vehicleCount: number;
  cubicMeter: number;
  ton: number;
}

/** Cơ khí cầu đường / Công trường khoan: một máy — giờ hoạt động, mét khoan (Khoan). */
export interface BoardWork {
  machine: string;
  group: string;
  place: string; // Vị trí khoan (Khoan)
  entries: number;
  hours: number;
  meters: number; // Sản lượng khoan (mks)
  fuel: number; // Nhiên liệu TH (Khoan) / tiêu thụ (Cơ khí), lít
}

export interface BoardPanels {
  mining: BoardExcavator[];
  carriers: BoardCarrier[];
  sangTuyen: BoardStt[];
  coKhi: BoardWork[];
  khoan: BoardWork[];
  /** Khối trống trong khoảng đang xem → ngày gần nhất có Nhập liệu của khối đó (SANG_TUYEN / CO_KHI / KHOAN). */
  latestEntry?: Record<string, string>;
}

/** Tổng Đất / Than / chuyến của một danh sách có `land` / `coal` / `trips`. */
export function sumOutputs(items: { trips: number; land: Output; coal: Output }[]) {
  const kinds = sumKinds(items);
  return { trips: items.reduce((s, i) => s + i.trips, 0), ...kinds };
}

/** Bỏ dấu + chữ thường để so khớp mã đơn vị (CKCĐ = ckcd). */
export const plainText = plain;

/** Ngày hôm nay lùi n ngày (yyyy-MM-dd). */
export const daysAgo = (n: number): string => shiftIsoDay(productionDay(), -n);
