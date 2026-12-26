/**
 * Khoá cột lưới "Năng suất xe (996)".
 *
 * Công thức thật (`BR5` của bảng tính):
 * ```
 * MATCH( LEFT($DA5, LEN($DA5)-3) & "." & AD5, NS.CLXE, 0)
 * ```
 * `LEFT(DA5, len-3)` cắt hậu tố `.CS`/`.KC` của cột DA, tức trả về mã
 * **Chủng loại xe** trần; `AD5` là Phân loại `DAT`/`Than`. Khoá đầy đủ:
 * {@code <mã Chủng loại xe>.<DAT|Than>}, vd {@code CAT777E.DAT}.
 *
 * SỬA NGÀY 07/09/2026 (QĐ-10 + QĐ-11). Bản dựng ngày 06/09 làm khoá
 * {@code <mã chủng loại hàng>_<mã phân loại>.<CS|KC>} theo đúng chữ trên
 * mockup — sai ba chỗ so với bảng tính:
 *  1. gốc là chủng loại **XE**, không phải chủng loại **HÀNG**;
 *  2. "Phân loại" là `DAT`/`Than` TỰ SUY từ Sản phẩm nghiệm thu, không
 *     phải danh mục người dùng chọn (QĐ-10);
 *  3. khoá này KHÔNG có hậu tố khu vực.
 */

/** Phân loại — hai giá trị duy nhất công thức `AD5` sinh ra (QĐ-10). */
export type VehicleOutputClassification = "DAT" | "Than";

export const VEHICLE_OUTPUT_CLASSIFICATIONS: {
  value: VehicleOutputClassification;
  label: string;
}[] = [
  { value: "DAT", label: "DAT (Đất)" },
  { value: "Than", label: "Than" },
];

/**
 * Nhóm khu vực xúc (QĐ-13). Rỗng = "Tất cả khu vực" → khoá KHÔNG có hậu tố (hành vi cũ, mọi dữ liệu đã có).
 * Có giá trị → khoá thêm hậu tố `.CS`/`.KC`; engine (FuelCalculator.productivityNorm) tra cột riêng theo nhóm trước,
 * không có thì lùi về cột chung.
 */
export type VehicleOutputArea = "" | "CS" | "KC";

export const VEHICLE_OUTPUT_AREAS: { value: "CS" | "KC"; label: string }[] = [
  { value: "CS", label: "CS" },
  { value: "KC", label: "KC" },
];

export const vehicleClassificationKeyOf = (
  vehicleTypeCode: string,
  classification: VehicleOutputClassification,
  area: VehicleOutputArea = "",
): string => `${vehicleTypeCode}.${classification}${area ? `.${area}` : ""}`;

/** Khoá cột của danh mục theo Hạng xe: `<mã chủng loại xe>.<mã hạng xe>` (mã chủng loại xe có thể chứa dấu chấm nên tách ở dấu chấm CUỐI). */
export const vehicleRankKeyOf = (vehicleTypeCode: string, rankCode: string): string => `${vehicleTypeCode}.${rankCode}`;

/** Tách khoá `<xe>.<hạng>` khi phần sau dấu chấm cuối là một mã Hạng xe có trong danh mục; không thì null (cột giữ nguyên khoá). */
export function parseVehicleRankKey(key: string, rankCodes: string[]): { vehicleTypeCode: string; rankCode: string } | null {
  const i = key.lastIndexOf(".");
  if (i <= 0) return null;
  const rankCode = key.slice(i + 1);
  return rankCodes.includes(rankCode) ? { vehicleTypeCode: key.slice(0, i), rankCode } : null;
}

/** Tách khoá cột về {mã xe, phân loại, khu vực}; null nếu cột không theo quy ước. */
export function parseVehicleOutputKey(
  key: string,
): { vehicleTypeCode: string; classification: VehicleOutputClassification; area: VehicleOutputArea } | null {
  let base = key;
  let area: VehicleOutputArea = "";
  for (const a of ["CS", "KC"] as const) {
    if (base.endsWith(`.${a}`)) {
      area = a;
      base = base.slice(0, -(a.length + 1));
      break;
    }
  }
  for (const c of ["Than", "DAT"] as VehicleOutputClassification[]) {
    const tail = `.${c}`;
    if (base.endsWith(tail)) {
      return { vehicleTypeCode: base.slice(0, -tail.length), classification: c, area };
    }
  }
  return null;
}

/**
 * Hai danh mục Năng suất xe dùng chung màn (2026-12-10, chủ dự án: "clone cho tôi 1 danh mục Năng suất xe 966 (giống 3305 khác là
 * nhóm là chủng loại xe + phân loại)"). Mỗi danh mục một lưới riêng (`code`), nháp và nhớ bố cục riêng.
 */
export interface VehicleOutputVariant {
  code: string;
  title: string;
  /** Phần thứ hai của tiêu đề nhóm cột: "Chủng loại xe + <secondLabel>". */
  secondLabel: string;
  /** "classification" = DAT / Than (+ khu vực CS/KC); "rank" = Hạng xe (danh mục Nhóm hạng xe/máy A, B, C), khoá `<mã chủng loại xe>.<mã hạng xe>` */
  secondKind: "classification" | "rank";
  draftKey: string;
  viewKey: string;
}
export const VEHICLE_OUTPUT_3305: VehicleOutputVariant = {
  code: "NANG_SUAT_XE",
  title: "Năng suất xe (3305)",
  secondLabel: "Nhóm hạng xe",
  secondKind: "classification",
  draftKey: "vehicle-output-add",
  viewKey: "view:vehicle-output",
};
export const VEHICLE_OUTPUT_966: VehicleOutputVariant = {
  code: "NANG_SUAT_XE_966",
  title: "Năng suất xe (966)",
  secondLabel: "Nhóm hạng xe",
  secondKind: "rank",
  draftKey: "vehicle-output-966-add",
  viewKey: "view:vehicle-output-966",
};

/**
 * Tách khoá cột về {mã xe, nhóm hai (DAT/Than hoặc mã hạng xe), khu vực} theo kiểu lưới: bản 966 (`isRank`) dùng `<xe>.<hạng>` có hạng trong
 * danh mục, bản 3305 dùng `<xe>.<DAT|Than>[.CS|KC]`. Dùng chung cho nạp bảng lúc Sửa và nhập thông minh (Ảnh/Excel) — trước đây nhập thông minh
 * luôn dùng cách của 3305 nên bản 966 bỏ rơi mọi cột (2026-12-27).
 */
export function parseGroupKey(
  key: string,
  isRank: boolean,
  rankCodes: string[],
): { vehicleTypeCode: string; classification: string; area: VehicleOutputArea } | null {
  if (isRank) {
    const r = parseVehicleRankKey(key, rankCodes);
    return r ? { vehicleTypeCode: r.vehicleTypeCode, classification: r.rankCode, area: "" } : null;
  }
  return parseVehicleOutputKey(key);
}
