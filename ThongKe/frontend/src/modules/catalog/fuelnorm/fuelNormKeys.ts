import type { MatrixAxisEntry, MatrixGrid } from "../matrix/matrixService";

/**
 * Suy "bộ định mức theo Chủng loại xe (NL) + Hậu tố" từ quy ước khoá cột đã
 * có của lưới DMNL — KHÔNG phải một trục/bảng riêng ở backend.
 *
 * Khoá cột thật (`ProductionKeys.fuelNormVehicleKey` + `FuelNormInterpolator`
 * ở backend): {@code <mã Chủng loại xe (NL)><hậu tố>_<cung độ>}, vd
 * {@code CAT777E.BK_0,05}.
 *
 * HẬU TỐ Ở ĐÂY KHÔNG PHẢI KHU VỰC (QĐ-11). Trước 07/09/2026 file này ghi
 * hậu tố chỉ có `.CS`/`.KC` — SAI. Gốc của nhầm lẫn:
 * `RA_SOAT_CHUAN_HOA_DANH_MUC.md:375` đặt tiêu đề "Khoá cột lưới Mô hình /
 * DMNL có HẬU TỐ KHU VỰC" nhưng bên dưới chỉ trích công thức của Mô hình.
 * Bằng chứng sống (bảng tính dòng 1250): cùng một xe có `DA=CAT777E.CS`
 * (Mô hình) nhưng `DE=CAT777E.BK` (DMNL) — hai khoá khác nhau.
 *
 * Hậu tố thật do công thức `DE5` tự suy theo chuyến (chủng loại hàng, nơi
 * dỡ tải, SPNT, hạng xe). Người nhập danh mục không tính được điều đó, nên
 * ở đây chỉ liệt kê năm GIÁ TRỊ mà công thức có thể sinh ra, để khai đủ cột.
 *
 * Lưu ý: `.Dat` (nhánh xe cạp) và `.DAT` (nhánh Phân loại) là HAI chuỗi
 * KHÁC NHAU trong bảng tính — không gộp, không đổi hoa thường.
 */

/** Năm hậu tố mặc định + bất kỳ mã Phân loại nào người dùng khai ở danh mục Phân loại (hậu tố = MÃ phân loại). */
export type FuelNormSuffix = "Bun" | "Dat" | "BK" | "DAT" | "Than" | (string & {});

export const FUEL_NORM_SUFFIXES: { value: FuelNormSuffix; label: string }[] = [
  { value: "DAT", label: ".DAT (Phân loại Đất)" },
  { value: "Than", label: ".Than (Phân loại Than)" },
  { value: "BK", label: ".BK (dỡ băng tải / SPNT vỉa)" },
  { value: "Dat", label: ".Dat (xe cạp chở đất)" },
  { value: "Bun", label: ".Bun (HM400-2R hạng C chở bùn)" },
];

export const vehicleSuffixKeyOf = (vehicleCode: string, suffix: FuelNormSuffix): string =>
  `${vehicleCode}.${suffix}`;

/**
 * Tách `<mã xe><hậu tố>`.
 *
 * Thử hậu tố DÀI trước để `.Than` không bị `.DAT`/`.Dat` cắt nhầm, và so
 * PHÂN BIỆT hoa thường vì `.Dat` ≠ `.DAT`.
 */
const SUFFIXES_LONGEST_FIRST: FuelNormSuffix[] = ["Than", "DAT", "Dat", "Bun", "BK"];

export function parseVehicleSuffixKey(
  key: string,
): { vehicleCode: string; suffix: FuelNormSuffix } | null {
  for (const suffix of SUFFIXES_LONGEST_FIRST) {
    const tail = `.${suffix}`;
    if (key.endsWith(tail)) {
      return { vehicleCode: key.slice(0, -tail.length), suffix };
    }
  }
  // Hậu tố là mã Phân loại tự khai: tách tại dấu chấm CUỐI CÙNG
  const dot = key.lastIndexOf(".");
  if (dot > 0 && dot < key.length - 1) return { vehicleCode: key.slice(0, dot), suffix: key.slice(dot + 1) };
  return null;
}

/** Tách khoá cột tại dấu `_` CUỐI CÙNG — mirror `FuelNormInterpolator.distanceBandsOf`. */
export function parseColumnKey(
  colKey: string,
): { vehicleSuffixKey: string; distance: number } | null {
  const idx = colKey.lastIndexOf("_");
  if (idx < 0) return null;
  const vehicleSuffixKey = colKey.slice(0, idx);
  const distance = Number(colKey.slice(idx + 1).replace(",", "."));
  if (Number.isNaN(distance)) return null;
  return { vehicleSuffixKey, distance };
}

/** Ghép khoá cột mới — mirror `FuelNormInterpolator.columnKey`. */
export const buildColumnKey = (vehicleSuffixKey: string, distance: number): string =>
  `${vehicleSuffixKey}_${distance}`;

export interface FuelNormDataset {
  vehicleSuffixKey: string;
  vehicleCode: string;
  suffix: FuelNormSuffix;
  /** Cột của riêng bộ dữ liệu này, đã sắp theo cung độ tăng dần. */
  columns: (MatrixAxisEntry & { distance: number })[];
}

/** Nhóm cột của lưới theo tiền tố Chủng loại xe + Hậu tố, sắp theo mã xe rồi hậu tố. */
export function groupColumnsByVehicleSuffix(grid: MatrixGrid): FuelNormDataset[] {
  const byKey = new Map<string, FuelNormDataset>();
  for (const col of grid.cols) {
    const parsed = parseColumnKey(col.key);
    if (!parsed) continue;
    const vs = parseVehicleSuffixKey(parsed.vehicleSuffixKey);
    if (!vs) continue;
    let ds = byKey.get(parsed.vehicleSuffixKey);
    if (!ds) {
      ds = { vehicleSuffixKey: parsed.vehicleSuffixKey, vehicleCode: vs.vehicleCode, suffix: vs.suffix, columns: [] };
      byKey.set(parsed.vehicleSuffixKey, ds);
    }
    ds.columns.push({ ...col, distance: parsed.distance });
  }
  const list = Array.from(byKey.values());
  // Thứ tự NHÓM = thứ tự đã nhập (sortOrder nhỏ nhất của cột trong nhóm); cũ chưa có thứ tự thì theo mã xe rồi hậu tố. Muốn sắp xếp thì người dùng tự bấm sắp xếp.
  const firstOrder = (ds: FuelNormDataset) => ds.columns.reduce((m, c) => Math.min(m, typeof c.sortOrder === "number" ? c.sortOrder : Infinity), Infinity);
  list.forEach((ds) => ds.columns.sort((a, b) => a.distance - b.distance));
  list.sort((a, b) => {
    const fa = firstOrder(a);
    const fb = firstOrder(b);
    if (fa !== fb) return fa === Infinity ? 1 : fb === Infinity ? -1 : fa - fb;
    return a.vehicleCode.localeCompare(b.vehicleCode) || a.suffix.localeCompare(b.suffix);
  });
  return list;
}

// ── Nội suy song tuyến — CHỈ để xem trước trên UI, KHÔNG phải nguồn tính
// chính thức. Nguồn thật vẫn là FuelNormInterpolator.java (backend), engine
// sản lượng gọi thẳng lớp đó. Hàm dưới đây là bản port TypeScript của đúng
// thuật toán, dùng riêng cho panel xem trước ở màn Quản lý.

export interface InterpolationResult {
  value: number;
  distanceLow: number | null;
  distanceHigh: number | null;
  slopeLow: number | null;
  slopeHigh: number | null;
}

function floorOf(axis: number[], value: number): number | null {
  let best: number | null = null;
  for (const v of axis) if (v <= value) best = v;
  return best;
}

function ceilOf(axis: number[], value: number): number | null {
  for (const v of axis) if (v >= value) return v;
  return null;
}

function linear(
  x: number,
  x0: number | null,
  x1: number | null,
  y0: number | null,
  y1: number | null,
): number | null {
  if (x0 === null || x1 === null || y0 === null) return y0;
  if (x0 === x1) return y0;
  const ratio = (x - x0) / (x1 - x0);
  return y0 + ((y1 ?? y0) - y0) * ratio;
}

function distanceBandsOf(grid: MatrixGrid, vehicleSuffixKey: string): number[] {
  const prefix = `${vehicleSuffixKey}_`;
  const out: number[] = [];
  for (const col of grid.cols) {
    if (!col.key.startsWith(prefix)) continue;
    const v = Number(col.key.slice(prefix.length).replace(",", "."));
    if (!Number.isNaN(v)) out.push(v);
  }
  return out.sort((a, b) => a - b);
}

function slopeBandsOf(grid: MatrixGrid): number[] {
  return grid.rows
    .map((r) => r.numericValue)
    .filter((v): v is number => v !== null && v !== undefined)
    .sort((a, b) => a - b);
}

function cellAtSlope(grid: MatrixGrid, slopeBand: number | null, colKey: string): number | null {
  if (slopeBand === null) return null;
  const row = grid.rows.find((r) => r.numericValue !== null && r.numericValue === slopeBand);
  if (!row) return null;
  const value = grid.cells[row.key]?.[colKey];
  return value === undefined ? null : value;
}

function interpolateOverSlope(
  grid: MatrixGrid,
  vehicleSuffixKey: string,
  distanceBand: number | null,
  h1: number | null,
  h2: number | null,
  slope: number,
): number | null {
  if (distanceBand === null) return null;
  const colKey = buildColumnKey(vehicleSuffixKey, distanceBand);
  const at = cellAtSlope(grid, h1, colKey);
  const au = cellAtSlope(grid, h2, colKey);
  if (at === null && au === null) return null;
  if (at === null) return au;
  if (au === null) return at;
  return linear(slope, h1, h2, at, au);
}

/** Nội suy song tuyến trên 4 góc — xem trước, không phải nguồn tính chính thức. */
export function interpolateBilinear(
  grid: MatrixGrid,
  vehicleSuffixKey: string,
  routeDistance: number,
  slope: number,
): InterpolationResult | null {
  if (routeDistance === 0) {
    return { value: 0, distanceLow: null, distanceHigh: null, slopeLow: null, slopeHigh: null };
  }

  const distances = distanceBandsOf(grid, vehicleSuffixKey);
  if (distances.length === 0) return null;

  let hb = floorOf(distances, routeDistance);
  let ha = ceilOf(distances, routeDistance);
  if (hb === null) hb = ha;
  if (ha === null) ha = hb;

  const slopes = slopeBandsOf(grid);
  if (slopes.length === 0) return null;

  let h1 = floorOf(slopes, slope);
  let h2 = ceilOf(slopes, slope);
  if (h1 === null) h1 = h2;
  if (h2 === null) h2 = h1;

  let av = interpolateOverSlope(grid, vehicleSuffixKey, hb, h1, h2, slope);
  let ay = interpolateOverSlope(grid, vehicleSuffixKey, ha, h1, h2, slope);
  if (av === null && ay === null) return null;
  if (av === null) av = ay;
  if (ay === null) ay = av;

  const value = linear(routeDistance, hb, ha, av, ay);
  if (value === null) return null;
  return { value, distanceLow: hb, distanceHigh: ha, slopeLow: h1, slopeHigh: h2 };
}

/** Các bước nội suy theo đúng ký hiệu của tài liệu nghiệp vụ (Hb, Ha, h1, h2, Nb, Na, Nt) — dùng cho khung "Tính nội suy". */
export interface InterpolationSteps {
  /** Cung độ toàn tuyến = 0 → định mức tiêu hao cần tìm = 0. */
  zero: boolean;
  hb: number | null;
  ha: number | null;
  h1: number | null;
  h2: number | null;
  /** Cung độ / nâng tải nhập vào nằm NGOÀI khoảng của bảng → lấy mốc gần nhất (giống backend). */
  distanceOutside: boolean;
  slopeOutside: boolean;
  nbH1: number | null;
  nbH2: number | null;
  nb: number | null;
  naH1: number | null;
  naH2: number | null;
  na: number | null;
  nt: number | null;
}

/** Cột ứng với (nhóm xe + phân loại, cung độ) — so theo SỐ nên "0,05" và "0.05" là một. */
function colKeyAt(grid: MatrixGrid, vehicleSuffixKey: string, distance: number | null): string | null {
  if (distance === null) return null;
  const col = grid.cols.find((c) => {
    const p = parseColumnKey(c.key);
    return p !== null && p.vehicleSuffixKey === vehicleSuffixKey && p.distance === distance;
  });
  return col?.key ?? null;
}

/** Giá trị tại (độ dốc, cung độ); thiếu ô → null. */
function normAt(grid: MatrixGrid, vehicleSuffixKey: string, distance: number | null, slope: number | null): number | null {
  const colKey = colKeyAt(grid, vehicleSuffixKey, distance);
  if (colKey === null) return null;
  return cellAtSlope(grid, slope, colKey);
}

/** Nội suy theo độ dốc giữa h1 và h2 (h1 = h2 → lấy luôn giá trị tại h1; thiếu một đầu → lấy đầu kia). */
function overSlope(slope: number, h1: number | null, h2: number | null, v1: number | null, v2: number | null): number | null {
  if (v1 === null) return v2;
  if (v2 === null) return v1;
  if (h1 === null || h2 === null || h1 === h2) return v1;
  return v1 + (v2 - v1) * ((slope - h1) / (h2 - h1));
}

/**
 * Tính TỪNG BƯỚC nội suy cho một nhóm Chủng loại xe + Phân loại: Hb/Ha (cung độ cận trên/dưới), h1/h2 (dốc cận trước/sau),
 * Nb/Na (nhiên liệu tương ứng Hb/Ha, nội suy theo độ dốc) rồi Nt (nội suy theo cung độ toàn tuyến). Chỉ để tính nhanh trên UI.
 */
export function interpolateSteps(
  grid: MatrixGrid,
  vehicleSuffixKey: string,
  routeDistance: number,
  slope: number,
): InterpolationSteps | null {
  const empty: InterpolationSteps = {
    zero: false, hb: null, ha: null, h1: null, h2: null, distanceOutside: false, slopeOutside: false,
    nbH1: null, nbH2: null, nb: null, naH1: null, naH2: null, na: null, nt: null,
  };
  if (routeDistance === 0) return { ...empty, zero: true, nt: 0 };

  const distances = distanceBandsOf(grid, vehicleSuffixKey);
  const slopes = slopeBandsOf(grid);
  if (distances.length === 0 || slopes.length === 0) return null;

  let hb = floorOf(distances, routeDistance);
  let ha = ceilOf(distances, routeDistance);
  const distanceOutside = hb === null || ha === null;
  if (hb === null) hb = ha;
  if (ha === null) ha = hb;

  let h1 = floorOf(slopes, slope);
  let h2 = ceilOf(slopes, slope);
  const slopeOutside = h1 === null || h2 === null;
  if (h1 === null) h1 = h2;
  if (h2 === null) h2 = h1;

  const nbH1 = normAt(grid, vehicleSuffixKey, hb, h1);
  const nbH2 = normAt(grid, vehicleSuffixKey, hb, h2);
  const naH1 = normAt(grid, vehicleSuffixKey, ha, h1);
  const naH2 = normAt(grid, vehicleSuffixKey, ha, h2);
  const nb = overSlope(slope, h1, h2, nbH1, nbH2);
  const na = overSlope(slope, h1, h2, naH1, naH2);

  let nt: number | null;
  if (nb === null) nt = na;
  else if (na === null || hb === ha || hb === null || ha === null) nt = nb;
  else nt = nb + (na - nb) * ((routeDistance - hb) / (ha - hb));

  return { ...empty, hb, ha, h1, h2, distanceOutside, slopeOutside, nbH1, nbH2, nb, naH1, naH2, na, nt };
}

// ── Trạng thái + mã hiển thị ────────────────────────────────────────────────

export type FuelNormStatus = "upcoming" | "active" | "expired";

export function statusOf(effectiveFrom: string | null, effectiveTo: string | null): FuelNormStatus {
  const today = new Date().toISOString().slice(0, 10);
  if (effectiveFrom && effectiveFrom > today) return "upcoming";
  if (effectiveTo && effectiveTo < today) return "expired";
  return "active";
}

export const STATUS_LABEL: Record<FuelNormStatus, string> = {
  upcoming: "Sắp áp dụng",
  active: "Đang áp dụng",
  expired: "Hết hiệu lực",
};

/** Mã hiển thị — CHỈ để hiển thị, không lưu ở backend. */
export function deriveDisplayCode(vehicleCode: string, suffix: FuelNormSuffix, effectiveFrom: string | null): string {
  const year = effectiveFrom ? effectiveFrom.slice(0, 4) : "?";
  return `DMNL-${year}-${vehicleCode}-${suffix}`;
}
