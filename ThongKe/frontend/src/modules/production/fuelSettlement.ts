import api from "@/config/api.config";

/**
 * BÁO CÁO QUYẾT TOÁN NHIÊN LIỆU các phân xưởng vận tải (2026-12-16). Máy chủ cộng sẵn theo (đơn vị × loại xe) từ Thống kê sản lượng
 * (`/api/production/fuel-settlement`); số lít THỰC HIỆN nhập tay. Mọi cột dẫn xuất và dòng tổng tính ở đây từ các số cộng đó — hàm thuần,
 * có test (tests/fuelSettlement.test.ts).
 */

/** Một dòng máy chủ trả: (đơn vị quản lý xe × loại xe). `actualLiters` null = chưa nhập tay. */
export interface SettlementServerRow {
  deptCode: string;
  deptName: string;
  vehicleKey: string;
  vehicleName: string;
  rankGroup: string;
  earthM3: number;
  earthTon: number;
  earthTkm: number;
  coalM3: number;
  coalTon: number;
  coalTkm: number;
  fuelNorm: number;
  shiftVehicles: number;
  actualLiters: number | null;
}

export interface SettlementOption {
  deptCode: string;
  deptName: string;
  vehicleKey: string;
  vehicleName: string;
  rankGroup: string;
}

/** Dòng GÕ TAY của khối PXVT6 / Đội xe VP (xe không nằm trong Thống kê sản lượng). `id` null = chưa lưu. */
export interface ManualRow {
  id: number | null;
  section: string;
  sortNo: number;
  name: string;
  note: string | null;
  /** Km tưới nước / phục vụ */
  kmPv: number | null;
  /** Giờ bơm, phục vụ */
  pumpHours: number | null;
  /** Giờ nổ máy */
  engineHours: number | null;
  /** NLĐM (lít) */
  fuelNorm: number | null;
  /** Thực hiện (lít) */
  actualLiters: number | null;
  shiftVehicles: number | null;
  /** Xe chạy xăng: lít (NLĐM, Thực hiện) KHÔNG cộng vào tổng nhóm như báo cáo mẫu, nhưng vẫn cộng vào CỘNG cuối; Ca xe vẫn cộng vào nhóm */
  petrol: boolean;
}

export interface SettlementReport {
  year: number;
  month: number;
  rows: SettlementServerRow[];
  options: SettlementOption[];
  manualRows: ManualRow[];
}

export type Classification = "" | "EARTH" | "COAL";

export interface SettlementQuery {
  year: number;
  month: number;
  departments: string[];
  vehicles: string[];
  classification: Classification;
  /** Khu vực xúc (id) — như thanh lọc của bảng tính mẫu; trống = không lọc */
  areaIds: number[];
}

/** Chuỗi rỗng không gửi được qua query string → `~` (khớp FuelSettlementController). */
const wire = (v: string[]) => v.map((s) => (s === "" ? "~" : s)).join(",");

export async function fetchSettlement(q: SettlementQuery): Promise<SettlementReport> {
  const params: Record<string, string | number> = { year: q.year, month: q.month };
  if (q.departments.length) params.departments = wire(q.departments);
  if (q.vehicles.length) params.vehicles = wire(q.vehicles);
  if (q.classification) params.classification = q.classification;
  if (q.areaIds.length) params.areaIds = q.areaIds.join(",");
  return (await api.get("/production/fuel-settlement", { params })).data?.data as SettlementReport;
}

export async function saveActual(year: number, month: number, deptCode: string, vehicleKey: string, liters: number | null): Promise<void> {
  await api.put("/production/fuel-settlement/actual", { year, month, deptCode, vehicleKey, liters });
}

/** Lưu một dòng gõ tay (id null = thêm mới); trả id dòng. */
export async function saveManualRow(year: number, month: number, row: ManualRow): Promise<number> {
  return (await api.put("/production/fuel-settlement/manual", { year, month, row })).data?.data as number;
}

/** Tạo sẵn các dòng mẫu (Xe nước, Xe phục vụ…) nếu tháng chưa có dòng gõ tay nào; true = vừa tạo. */
export async function ensureManualDefaults(year: number, month: number): Promise<boolean> {
  return (await api.post("/production/fuel-settlement/manual/defaults", null, { params: { year, month } })).data?.data === true;
}

export async function deleteManualRow(id: number): Promise<void> {
  await api.delete(`/production/fuel-settlement/manual/${id}`);
}

// ── cộng dồn + cột dẫn xuất ──────────────────────────────────────────────────────────────────────────────────────

export interface Totals {
  earthM3: number;
  earthTon: number;
  earthTkm: number;
  coalM3: number;
  coalTon: number;
  coalTkm: number;
  fuelNorm: number;
  shiftVehicles: number;
  /** tổng số lít thực hiện ĐÃ NHẬP; null = chưa dòng nào nhập */
  actual: number | null;
}

export const emptyTotals = (): Totals => ({ earthM3: 0, earthTon: 0, earthTkm: 0, coalM3: 0, coalTon: 0, coalTkm: 0, fuelNorm: 0, shiftVehicles: 0, actual: null });

export function addTo(t: Totals, r: Totals): void {
  t.earthM3 += r.earthM3;
  t.earthTon += r.earthTon;
  t.earthTkm += r.earthTkm;
  t.coalM3 += r.coalM3;
  t.coalTon += r.coalTon;
  t.coalTkm += r.coalTkm;
  t.fuelNorm += r.fuelNorm;
  t.shiftVehicles += r.shiftVehicles;
  if (r.actual != null) t.actual = (t.actual ?? 0) + r.actual;
}

const totalsOfRow = (r: SettlementServerRow, actual: number | null): Totals => ({
  earthM3: r.earthM3, earthTon: r.earthTon, earthTkm: r.earthTkm, coalM3: r.coalM3, coalTon: r.coalTon, coalTkm: r.coalTkm,
  fuelNorm: r.fuelNorm, shiftVehicles: r.shiftVehicles, actual,
});

export interface Metrics {
  earthKmBq: number | null;
  coalKmBq: number | null;
  totalTkm: number;
  /** NLĐM hiện hành (lít) — cột "NLĐM hiện hành" của Thống kê sản lượng */
  fuelNorm: number;
  /** NLĐM điều chỉnh (lít) — hiện hệ thống chưa có số điều chỉnh riêng nên bằng NLĐM hiện hành (như báo cáo mẫu tháng 11/2026) */
  fuelAdjusted: number;
  normPer1000: number | null;
  actual: number | null;
  actualPer1000: number | null;
  /** So sánh = Thực hiện − NLĐM điều chỉnh (lít) */
  diff: number | null;
  /** % ĐM = So sánh ÷ NLĐM điều chỉnh × 100 */
  diffPct: number | null;
  shiftVehicles: number;
}

const ratio = (a: number, b: number): number | null => (b > 0 ? a / b : null);

export function metricsOf(t: Totals): Metrics {
  const totalTkm = t.earthTkm + t.coalTkm;
  const fuelAdjusted = t.fuelNorm;
  const actual = t.actual;
  return {
    earthKmBq: ratio(t.earthTkm, t.earthTon),
    coalKmBq: ratio(t.coalTkm, t.coalTon),
    totalTkm,
    fuelNorm: t.fuelNorm,
    fuelAdjusted,
    normPer1000: ratio(fuelAdjusted * 1000, totalTkm),
    actual,
    actualPer1000: actual == null ? null : ratio(actual * 1000, totalTkm),
    diff: actual == null ? null : actual - fuelAdjusted,
    diffPct: actual == null || fuelAdjusted <= 0 ? null : ((actual - fuelAdjusted) / fuelAdjusted) * 100,
    shiftVehicles: t.shiftVehicles,
  };
}

// ── cây báo cáo: đơn vị → loại xe → tổng ─────────────────────────────────────────────────────────────────────────

export interface VehicleLine {
  deptCode: string;
  vehicleKey: string;
  /** "CAT773E (loại C)" */
  label: string;
  totals: Totals;
}

export interface DeptBlock {
  deptCode: string;
  label: string;
  totals: Totals;
  lines: VehicleLine[];
}

export interface SettlementTree {
  depts: DeptBlock[];
  grand: Totals;
}

export const UNASSIGNED_DEPT = "(Chưa gán đơn vị)";

/** Nhãn lọc "Chủng loại xe" và "Hạng xe" của một dòng tùy chọn (chưa khai thì có nhãn riêng để vẫn lọc được). */
export const typeOf = (o: SettlementOption): string => o.vehicleName || "(Chưa khai chủng loại xe)";
export const rankOf = (o: SettlementOption): string => o.rankGroup || "(Chưa có hạng xe)";

/** Không dòng nào khớp → mã không tồn tại, để máy chủ trả rỗng (danh sách rỗng nghĩa là KHÔNG lọc). */
const MATCH_NOTHING = "0001none";

/**
 * Đổi bộ lọc Chủng loại xe × Hạng xe thành danh sách loại xe (khóa "Chủng loại_Hạng") gửi máy chủ.
 * Chưa chọn gì ở cả hai = không lọc (rỗng); chọn một chiều thì chiều kia là tất cả.
 */
export function vehicleKeysFor(options: SettlementOption[], types: string[], ranks: string[]): string[] {
  if (!types.length && !ranks.length) return [];
  const keys = new Set<string>();
  for (const o of options) {
    if ((!types.length || types.includes(typeOf(o))) && (!ranks.length || ranks.includes(rankOf(o)))) keys.add(o.vehicleKey);
  }
  return keys.size ? [...keys] : [MATCH_NOTHING];
}

export const vehicleLabel = (name: string, rankGroup: string, key: string): string =>
  name ? (rankGroup ? `${name} (loại ${rankGroup})` : name) : key || "(Chưa khai chủng loại xe)";

/** Dựng cây từ các dòng máy chủ. Dòng giữ thứ tự máy chủ trả (đã xếp theo tên đơn vị, rồi loại xe). */
export function buildTree(rows: SettlementServerRow[]): SettlementTree {
  const depts: DeptBlock[] = [];
  const byCode = new Map<string, DeptBlock>();
  const grand = emptyTotals();
  for (const r of rows) {
    let block = byCode.get(r.deptCode);
    if (!block) {
      block = { deptCode: r.deptCode, label: r.deptName || UNASSIGNED_DEPT, totals: emptyTotals(), lines: [] };
      byCode.set(r.deptCode, block);
      depts.push(block);
    }
    const t = totalsOfRow(r, r.actualLiters);
    block.lines.push({ deptCode: r.deptCode, vehicleKey: r.vehicleKey, label: vehicleLabel(r.vehicleName, r.rankGroup, r.vehicleKey), totals: t });
    addTo(block.totals, t);
    addTo(grand, t);
  }
  return { depts, grand };
}

/** Đọc số người dùng gõ (vi-VN: 1.025.807 hoặc 1025807,5). Trống → null; sai → NaN. */
export function parseLiters(raw: string): number | null {
  const s = raw.trim().replace(/\s/g, "");
  if (s === "") return null;
  let n = s;
  if (n.includes(",")) n = n.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(n)) n = n.replace(/\./g, "");
  return /^\d+(\.\d+)?$/.test(n) ? Number(n) : NaN;
}

// ── khối gõ tay PXVT6 / Đội xe VP ───────────────────────────────────────────────────────────────────────────────

/** Nhóm dòng gõ tay luôn có sẵn (kể cả chưa có dòng) để bấm «Thêm dòng». */
export const DEFAULT_SECTIONS: readonly string[] = ["PXVT6", "Đội xe VP"];

export interface ManualSection {
  section: string;
  rows: ManualRow[];
  /** cộng NLĐM, Thực hiện, Ca xe của nhóm (km / giờ không cộng — khác đơn vị); lít của dòng xe xăng không nằm ở đây */
  totals: Totals;
  /** lít (NLĐM, Thực hiện) của các dòng xe xăng — chỉ vào CỘNG cuối */
  petrolTotals: Totals;
}

/** Cộng của một dòng gõ tay: chỉ NLĐM (lít), Thực hiện (lít), Ca xe — không có số vận chuyển. */
export const manualTotalsOf = (r: ManualRow): Totals => ({
  ...emptyTotals(),
  fuelNorm: r.fuelNorm ?? 0,
  shiftVehicles: r.shiftVehicles ?? 0,
  actual: r.actualLiters,
});

/** Gom dòng gõ tay theo nhóm: nhóm mặc định trước (theo thứ tự), rồi nhóm do người dùng tự đặt (theo thứ tự xuất hiện). */
export function groupManual(rows: ManualRow[]): ManualSection[] {
  const names = [...DEFAULT_SECTIONS];
  for (const r of rows) if (!names.includes(r.section)) names.push(r.section);
  return names.map((section) => {
    const mine = rows.filter((r) => r.section === section);
    const totals = emptyTotals();
    const petrolTotals = emptyTotals();
    for (const r of mine) {
      const t = manualTotalsOf(r);
      if (r.petrol) {
        // lít xe xăng tách riêng; Ca xe vẫn thuộc nhóm (báo cáo mẫu: PXVT6 Ca xe 1.793 gồm xe chạy xăng 187, lít 127.794 thì không)
        addTo(petrolTotals, { ...t, shiftVehicles: 0 });
        addTo(totals, { ...emptyTotals(), shiftVehicles: t.shiftVehicles });
      } else {
        addTo(totals, t);
      }
    }
    return { section, rows: mine, totals, petrolTotals };
  });
}

/** Dòng CỘNG cuối = các đơn vị (Thống kê sản lượng) + mọi nhóm gõ tay (kể cả lít xe xăng). Không sửa `base`. */
export function grandWithManual(base: Totals, sections: ManualSection[]): Totals {
  const out = { ...base };
  for (const s of sections) {
    addTo(out, s.totals);
    addTo(out, s.petrolTotals);
  }
  return out;
}
