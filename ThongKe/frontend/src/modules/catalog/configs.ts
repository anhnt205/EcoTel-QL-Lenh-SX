import { ROUTES } from "@/constants/routes";
import type { CatalogConfig, CatalogField } from "./types";

/** Ba trường dùng chung của các danh mục địa điểm. */
const placeFields = (label: string) => [
  { key: "code", label: `Mã ${label}`, required: true, type: "text" as const, width: "min-w-[160px]" },
  { key: "name", label: label.charAt(0).toUpperCase() + label.slice(1), required: true, type: "text" as const, width: "min-w-[180px]" },
  { key: "note", label: "Ghi chú", type: "text" as const, width: "min-w-[200px]" },
];

export const excavationAreaConfig: CatalogConfig = {
  basePath: "/excavation-areas",
  title: "Khu vực xúc",
  nounPhrase: "khu vực xúc",
  breadcrumb: ["Danh mục", "Khai thác"],
  searchPlaceholder: "Tìm kiếm theo mã khu vực xúc, khu vực xúc",
  // "Nhóm khu vực" (CS/KC) là chiều mà MỌI công thức sản lượng so sánh —
  // bảng tính so `D5="CS"`/`"KC"` trong khi danh mục thật có nhiều khu.
  // Xem QĐ-13. Không khai nhóm thì engine không tính được chuyến đó.
  fields: [
    { key: "code", label: "Mã khu vực xúc", required: true, type: "text", width: "min-w-[160px]" },
    { key: "name", label: "Khu vực xúc", required: true, type: "text", width: "min-w-[180px]" },
    {
      key: "areaGroup",
      label: "Nhóm khu vực (CS/KC)",
      type: "select",
      optionsFrom: "area-groups",
      width: "min-w-[170px]",
    },
    { key: "note", label: "Ghi chú", type: "text", width: "min-w-[200px]" },
  ],
};

export const receivingPointConfig: CatalogConfig = {
  basePath: "/receiving-points",
  title: "Nơi nhận tải / Vị trí xuất",
  nounPhrase: "nơi nhận tải",
  breadcrumb: ["Danh mục", "Khai thác"],
  searchPlaceholder: "Tìm kiếm theo mã nơi nhận tải, nơi nhận tải, nhóm vỉa",
  fields: [
    { key: "code", label: "Mã nơi nhận tải", required: true, type: "text", width: "min-w-[160px]" },
    { key: "name", label: "Nơi nhận tải", required: true, type: "text", width: "min-w-[160px]" },
    { key: "seamGroupId", label: "Nhóm vỉa", type: "select", optionsPath: "/seam-groups", width: "min-w-[140px]" },
    // 2026-12-09 (chủ dự án: "ở danh mục Nơi nhận tải chọn thêm Nhóm kho xuất")
    { key: "warehouseExportGroupId", label: "Nhóm kho xuất", type: "select", optionsPath: "/warehouse-export-groups", width: "min-w-[150px]" },
    { key: "note", label: "Ghi chú", type: "text", width: "min-w-[180px]" },
  ],
};

export const unloadingPointConfig: CatalogConfig = {
  basePath: "/unloading-points",
  title: "Nơi dỡ tải / Vị trí nhập",
  nounPhrase: "nơi dỡ tải",
  breadcrumb: ["Danh mục", "Khai thác"],
  searchPlaceholder: "Tìm kiếm theo mã nơi dỡ tải, nơi dỡ tải",
  // 2026-12-09 (chủ dự án: "ở danh mục Nơi dỡ tải chọn thêm Nhóm kho nhập và Tầng nhập") — chèn trước "Ghi chú" (cột cuối của placeFields)
  fields: [
    ...placeFields("nơi dỡ tải").slice(0, 2),
    { key: "warehouseImportGroupId", label: "Nhóm kho nhập", type: "select", optionsPath: "/warehouse-import-groups", width: "min-w-[150px]" },
    { key: "importFloorId", label: "Tầng nhập", type: "select", optionsPath: "/import-floors", width: "min-w-[130px]" },
    { key: "suffix", label: "Hậu tố", type: "select", optionsFrom: "/suffixes/values", width: "min-w-[110px]" },
    ...placeFields("nơi dỡ tải").slice(2),
  ],
};

export const pickupPointConfig: CatalogConfig = {
  basePath: "/pickup-points",
  title: "Nơi chất tải",
  nounPhrase: "nơi chất tải",
  breadcrumb: ["Danh mục", "Khai thác"],
  searchPlaceholder: "Tìm kiếm theo mã nơi chất tải, nơi chất tải",
  fields: placeFields("nơi chất tải"),
};

// 2026-12-09 (chủ dự án: "thêm danh mục Vị trí khoan vào nhóm Vị trí, gồm Mã vị trí khoan, Vị trí khoan, Ghi chú")
export const drillingPointConfig: CatalogConfig = {
  basePath: "/drilling-points",
  title: "Vị trí khoan",
  nounPhrase: "vị trí khoan",
  breadcrumb: ["Danh mục", "Vị trí"],
  searchPlaceholder: "Tìm kiếm theo mã vị trí khoan, vị trí khoan",
  fields: placeFields("vị trí khoan"),
};

// 2026-12-09 (chủ dự án: "thêm danh mục Nhóm kho xuất, Nhóm kho nhập (giống Nhóm vỉa), danh mục Tầng nhập")
export const warehouseExportGroupConfig: CatalogConfig = {
  basePath: "/warehouse-export-groups",
  title: "Nhóm kho xuất",
  nounPhrase: "nhóm kho xuất",
  breadcrumb: ["Danh mục", "Khai thác"],
  searchPlaceholder: "Tìm kiếm theo mã nhóm kho xuất, nhóm kho xuất",
  fields: [
    { key: "code", label: "Mã nhóm kho xuất", required: true, type: "text", width: "min-w-[170px]" },
    { key: "name", label: "Nhóm kho xuất", required: true, type: "text", width: "min-w-[170px]" },
    { key: "note", label: "Ghi chú", type: "text", width: "min-w-[200px]" },
  ],
};

export const warehouseImportGroupConfig: CatalogConfig = {
  basePath: "/warehouse-import-groups",
  title: "Nhóm kho nhập",
  nounPhrase: "nhóm kho nhập",
  breadcrumb: ["Danh mục", "Khai thác"],
  searchPlaceholder: "Tìm kiếm theo mã nhóm kho nhập, nhóm kho nhập",
  fields: [
    { key: "code", label: "Mã nhóm kho nhập", required: true, type: "text", width: "min-w-[170px]" },
    { key: "name", label: "Nhóm kho nhập", required: true, type: "text", width: "min-w-[170px]" },
    { key: "note", label: "Ghi chú", type: "text", width: "min-w-[200px]" },
  ],
};

export const importFloorConfig: CatalogConfig = {
  basePath: "/import-floors",
  title: "Tầng nhập",
  nounPhrase: "tầng nhập",
  breadcrumb: ["Danh mục", "Khai thác"],
  searchPlaceholder: "Tìm kiếm theo mã tầng nhập, tầng nhập",
  fields: [
    { key: "code", label: "Mã tầng nhập", required: true, type: "text", width: "min-w-[160px]" },
    { key: "name", label: "Tầng nhập", required: true, type: "text", width: "min-w-[160px]" },
    { key: "note", label: "Ghi chú", type: "text", width: "min-w-[200px]" },
  ],
};

export const cargoTypeConfig: CatalogConfig = {
  basePath: "/cargo-types",
  title: "Chủng loại hàng",
  nounPhrase: "chủng loại hàng",
  breadcrumb: ["Danh mục", "Thống kê sản lượng"],
  searchPlaceholder: "Tìm kiếm theo mã, tên chủng loại hàng...",
  description: "Quản lý danh mục chủng loại hàng",
  designWidths: [150, 205, 195, 165, 138, 120, 120, 130, 110, 105],
  fields: [
    { key: "code", label: "Mã chủng loại hàng", required: true, type: "text", width: "min-w-[150px]" },
    { key: "name", label: "Chủng loại hàng", required: true, type: "text", width: "min-w-[150px]" },
    { key: "cargoGroupId", label: "Nhóm chủng loại hàng", required: true, type: "select", optionsPath: "/cargo-groups", width: "min-w-[170px]" },
    { key: "acceptanceProductId", label: "Sản phẩm nghiệm thu", type: "select", optionsPath: "/acceptance-products", width: "min-w-[160px]" },
    { key: "ttlClhId", label: "TTL CLH", type: "select", optionsPath: "/ttl-clh-items", width: "min-w-[120px]" },
    { key: "clhMau4aId", label: "CLH mẫu 4a", type: "select", optionsPath: "/clh-mau-4a-items", width: "min-w-[120px]" },
    { key: "clhMau5aId", label: "CLH mẫu 5a", type: "select", optionsPath: "/clh-mau-5a-items", width: "min-w-[120px]" },
    { key: "mudMarkId", label: "Ký hiệu bùn", type: "select", optionsPath: "/mud-marks", width: "min-w-[130px]" },
    { key: "suffix", label: "Hậu tố", type: "select", optionsFrom: "/suffixes/values", width: "min-w-[110px]" },
    { key: "description", label: "Ghi chú", type: "text", width: "min-w-[150px]" },
  ],
};

// ── Nhóm A: 3 danh mục đơn giản của phần Thống kê sản lượng ─────────────
// "Nhóm chủng loại hàng" dùng lại bảng cargo_groups ĐÃ CÓ (đừng tạo bảng
// mới — xem DESIGN_DANH_MUC_SANLUONG.md mục 1.1).

export const cargoGroupConfig: CatalogConfig = {
  basePath: "/cargo-groups",
  title: "Nhóm chủng loại hàng",
  nounPhrase: "nhóm chủng loại hàng",
  breadcrumb: ["Danh mục", "Thống kê sản lượng"],
  searchPlaceholder: "Tìm kiếm theo mã nhóm, nhóm chủng loại hàng",
  fields: [
    { key: "code", label: "Mã nhóm chủng loại hàng", required: true, type: "text", width: "min-w-[190px]" },
    { key: "name", label: "Nhóm chủng loại hàng", required: true, type: "text", width: "min-w-[180px]" },
    { key: "classificationId", label: "Phân loại", type: "select", optionsPath: "/classifications", width: "min-w-[160px]" },
    { key: "suffix", label: "Hậu tố", type: "select", optionsFrom: "/suffixes/values", width: "min-w-[110px]" },
    { key: "description", label: "Ghi chú", type: "text", width: "min-w-[200px]" },
  ],
};

export const acceptanceProductConfig: CatalogConfig = {
  basePath: "/acceptance-products",
  title: "Sản phẩm nghiệm thu",
  nounPhrase: "sản phẩm nghiệm thu",
  breadcrumb: ["Danh mục", "Thống kê sản lượng"],
  searchPlaceholder: "Tìm kiếm theo mã, sản phẩm nghiệm thu",
  fields: [
    { key: "code", label: "Mã sản phẩm nghiệm thu", required: true, type: "text", width: "min-w-[190px]" },
    { key: "name", label: "Sản phẩm nghiệm thu", required: true, type: "text", width: "min-w-[180px]" },
    { key: "note", label: "Ghi chú", type: "text", width: "min-w-[200px]" },
  ],
};

export const ttlClhConfig: CatalogConfig = {
  basePath: "/ttl-clh-items",
  title: "TTL CLH",
  nounPhrase: "TTL CLH",
  breadcrumb: ["Danh mục", "Thống kê sản lượng"],
  searchPlaceholder: "Tìm kiếm theo TTL CLH",
  fields: [
    { key: "code", label: "Mã TTL CLH", required: true, type: "text", width: "min-w-[170px]" },
    { key: "name", label: "TTL CLH", required: true, type: "text", width: "min-w-[160px]" },
    { key: "note", label: "Ghi chú", type: "text", width: "min-w-[200px]" },
  ],
};

export const clhMau5aConfig: CatalogConfig = {
  basePath: "/clh-mau-5a-items",
  title: "CLH mẫu 5a",
  nounPhrase: "CLH mẫu 5a",
  breadcrumb: ["Danh mục", "Thống kê sản lượng"],
  searchPlaceholder: "Tìm kiếm theo mã, tên CLH mẫu 5a",
  fields: [
    { key: "code", label: "Mã CLH mẫu 5a", required: true, type: "text", width: "min-w-[170px]" },
    { key: "name", label: "Tên CLH mẫu 5a", required: true, type: "text", width: "min-w-[160px]" },
    { key: "note", label: "Ghi chú", type: "text", width: "min-w-[200px]" },
  ],
};

export const clhMau4aConfig: CatalogConfig = {
  basePath: "/clh-mau-4a-items",
  title: "CLH mẫu 4a",
  nounPhrase: "CLH mẫu 4a",
  breadcrumb: ["Danh mục", "Thống kê sản lượng"],
  searchPlaceholder: "Tìm kiếm theo mã, tên CLH mẫu 4a",
  fields: [
    { key: "code", label: "Mã CLH mẫu 4a", required: true, type: "text", width: "min-w-[170px]" },
    { key: "name", label: "Tên CLH mẫu 4a", required: true, type: "text", width: "min-w-[160px]" },
    { key: "note", label: "Ghi chú", type: "text", width: "min-w-[200px]" },
  ],
};

// ── Lớp 1 của B1: các danh mục phẳng phục vụ khoá ghép và công thức ────────
// Xem docs/RA_SOAT_CHUAN_HOA_DANH_MUC.md mục 3.3.

export const seamGroupConfig: CatalogConfig = {
  basePath: "/seam-groups",
  title: "Nhóm vỉa",
  nounPhrase: "nhóm vỉa",
  breadcrumb: ["Danh mục", "Thống kê sản lượng"],
  searchPlaceholder: "Tìm kiếm theo mã nhóm vỉa, nhóm vỉa",
  fields: [
    { key: "code", label: "Mã nhóm vỉa", required: true, type: "text", width: "min-w-[170px]" },
    { key: "name", label: "Nhóm vỉa", required: true, type: "text", width: "min-w-[170px]" },
    { key: "note", label: "Ghi chú", type: "text", width: "min-w-[200px]" },
  ],
};

export const vehicleTypeConfig: CatalogConfig = {
  basePath: "/vehicle-types",
  title: "Chủng loại xe",
  nounPhrase: "chủng loại xe",
  breadcrumb: ["Danh mục", "Thống kê sản lượng"],
  searchPlaceholder: "Tìm kiếm theo mã chủng loại xe, chủng loại xe",
  fields: placeFields("chủng loại xe"),
};

/** Chủng loại máy (2026-11-24) — tương tự Chủng loại xe; gán cho máy ở cột "Chủng loại máy" của danh mục Máy. */
export const machineTypeConfig: CatalogConfig = {
  basePath: "/machine-types",
  title: "Chủng loại máy",
  nounPhrase: "chủng loại máy",
  breadcrumb: ["Danh mục", "Thống kê sản lượng"],
  searchPlaceholder: "Tìm kiếm theo mã chủng loại máy, chủng loại máy",
  // 2026-12-09: thêm "Hệ số định mức nhiên liệu" (nhập cho chủng loại máy khoan, các loại khác để trống)
  fields: [
    { key: "code", label: "Mã chủng loại máy", required: true, type: "text", width: "min-w-[160px]" },
    { key: "name", label: "Chủng loại máy", required: true, type: "text", width: "min-w-[180px]" },
    { key: "fuelNormFactor", label: "Hệ số định mức nhiên liệu", type: "number", width: "min-w-[200px]" },
    { key: "note", label: "Ghi chú", type: "text", width: "min-w-[200px]" },
  ],
};

/** Chủng loại máy xúc (2026-11-24): mã, tên, Gầu xúc (m³), ghi chú. Gán cho máy ở cột "Chủng loại máy xúc" của danh mục Máy; Gầu xúc của máy lấy theo đây. */
export const excavatorTypeConfig: CatalogConfig = {
  basePath: "/excavator-types",
  title: "Chủng loại máy xúc",
  nounPhrase: "chủng loại máy xúc",
  breadcrumb: ["Danh mục", "Thống kê sản lượng"],
  searchPlaceholder: "Tìm kiếm theo mã chủng loại máy xúc, chủng loại máy xúc",
  fields: [
    { key: "code", label: "Mã chủng loại máy xúc", required: true, type: "text", width: "min-w-[190px]" },
    { key: "name", label: "Chủng loại máy xúc", required: true, type: "text", width: "min-w-[190px]" },
    { key: "bucketCapacity", label: "Gầu xúc (m³)", type: "number", width: "min-w-[140px]" },
    { key: "note", label: "Ghi chú", type: "text", width: "min-w-[200px]" },
  ],
};

export const mudMarkConfig: CatalogConfig = {
  basePath: "/mud-marks",
  title: "Ký hiệu bùn",
  nounPhrase: "ký hiệu bùn",
  breadcrumb: ["Danh mục", "Thống kê sản lượng"],
  searchPlaceholder: "Tìm kiếm theo ký hiệu bùn, ghi chú",
  fields: [
    { key: "name", label: "Ký hiệu bùn", required: true, type: "text", width: "min-w-[200px]" },
    { key: "note", label: "Ghi chú", type: "text", width: "min-w-[240px]" },
  ],
};

export const suffixConfig: CatalogConfig = {
  basePath: "/suffixes",
  title: "Hậu tố",
  nounPhrase: "hậu tố",
  breadcrumb: ["Danh mục", "Danh mục khác"],
  searchPlaceholder: "Tìm kiếm theo hậu tố, ghi chú",
  fields: [
    { key: "suffix", label: "Hậu tố", required: true, type: "text", width: "min-w-[200px]" },
    { key: "note", label: "Ghi chú", type: "text", width: "min-w-[240px]" },
  ],
};

export const classificationConfig: CatalogConfig = {
  basePath: "/classifications",
  title: "Phân loại",
  nounPhrase: "phân loại",
  breadcrumb: ["Danh mục", "Thống kê sản lượng"],
  searchPlaceholder: "Tìm kiếm theo mã phân loại, phân loại",
  fields: placeFields("phân loại"),
};

/** Đầu báo cáo do người dùng tự tạo — hiện ở menu Báo cáo (2026-12-11). */
export const reportHeadConfig: CatalogConfig = {
  basePath: "/report-heads",
  title: "Quản lý báo cáo",
  nounPhrase: "báo cáo",
  breadcrumb: ["Báo cáo"],
  searchPlaceholder: "Tìm kiếm theo mã, tên báo cáo",
  description: "Thêm, sửa, xóa báo cáo trong danh sách; bấm tên báo cáo để mở",
  fields: [
    placeFields("báo cáo")[0],
    { ...placeFields("báo cáo")[1], label: "Tên báo cáo (tên sheet)" },
    { key: "groupName", label: "Nhóm báo cáo (tên file)", type: "text" as const, width: "min-w-[240px]" },
    placeFields("báo cáo")[2],
  ],
  labelKey: "name",
  rowLink: { key: "name", to: (row) => `${ROUTES.BAO_CAO.DAU_BAO_CAO}/${row.id}` },
};

export const vehicleRankGroupConfig: CatalogConfig = {
  basePath: "/vehicle-rank-groups",
  title: "Nhóm hạng xe/máy",
  nounPhrase: "nhóm hạng xe/máy",
  breadcrumb: ["Danh mục", "Thống kê sản lượng"],
  searchPlaceholder: "Tìm kiếm theo mã nhóm, nhóm hạng xe/máy",
  fields: placeFields("nhóm hạng xe/máy"),
};

export const vehicleRankConfig: CatalogConfig = {
  basePath: "/vehicle-ranks",
  title: "Hạng xe/máy",
  nounPhrase: "hạng xe/máy",
  breadcrumb: ["Danh mục", "Thống kê sản lượng"],
  searchPlaceholder: "Tìm kiếm theo mã hạng, nhóm hạng xe/máy",
  fields: [
    { key: "code", label: "Hạng xe/máy", required: true, type: "text", width: "min-w-[140px]" },
    { key: "vehicleRankGroupId", label: "Nhóm hạng xe/máy", required: true, type: "select", optionsPath: "/vehicle-rank-groups", width: "min-w-[180px]" },
    { key: "note", label: "Ghi chú", type: "text", width: "min-w-[200px]" },
  ],
};

// Danh mục "Chủng loại xe (NL)" (trước là "Chủng loại xe + DMNL"): từng bị bỏ khỏi menu 2026-11-15, đưa lại 2026-11-23 theo yêu cầu.
// Bảng/API /vehicle-fuel-classes là nguồn của cột "Chủng loại xe (NL)" ở Xe, Định mức nhiên liệu, HS điều chỉnh NLĐM. (Mô hình dùng danh mục "Chủng loại xe" /vehicle-types, không phải (NL) — 2026-11-26.)
export const vehicleFuelClassConfig: CatalogConfig = {
  basePath: "/vehicle-fuel-classes",
  title: "Chủng loại xe (NL)",
  nounPhrase: "chủng loại xe (NL)",
  breadcrumb: ["Danh mục", "Thiết bị"],
  searchPlaceholder: "Tìm kiếm theo mã, chủng loại xe (NL)",
  fields: [
    { key: "code", label: "Mã chủng loại xe (NL)", required: true, type: "text", width: "min-w-[200px]" },
    { key: "name", label: "Chủng loại xe (NL)", required: true, type: "text", width: "min-w-[190px]" },
    { key: "note", label: "Ghi chú", type: "text", width: "min-w-[200px]" },
  ],
};


export const vehicleCategoryClassConfig: CatalogConfig = {
  basePath: "/vehicle-category-classes",
  title: "Chủng loại xe + Phân loại",
  nounPhrase: "chủng loại xe + phân loại",
  breadcrumb: ["Danh mục", "Thống kê sản lượng"],
  searchPlaceholder: "Tìm kiếm theo mã, chủng loại xe + phân loại",
  fields: [
    { key: "code", label: "Mã chủng loại xe + phân loại", required: true, type: "text", width: "min-w-[210px]" },
    { key: "name", label: "Chủng loại xe + phân loại", required: true, type: "text", width: "min-w-[200px]" },
    { key: "note", label: "Ghi chú", type: "text", width: "min-w-[200px]" },
  ],
};

export const coefficientConfig: CatalogConfig = {
  basePath: "/coefficients",
  title: "Hệ số",
  nounPhrase: "hệ số",
  breadcrumb: ["Danh mục", "Thống kê sản lượng"],
  searchPlaceholder: "Tìm kiếm theo mã hệ số, hệ số",
  fields: [
    { key: "code", label: "Mã hệ số", required: true, type: "text", width: "min-w-[150px]" },
    { key: "name", label: "Tên hệ số", required: true, type: "text", width: "min-w-[200px]" },
    { key: "value", label: "Giá trị", required: true, type: "number", width: "min-w-[120px]" },
    { key: "note", label: "Ghi chú", type: "text", width: "min-w-[200px]" },
  ],
};

// Hệ số than nhập kho (2026-12-24, chủ dự án: "Hệ số than nhập kho chính là Hệ số kcs/ than tke trừ đá đã làm, thay tên sửa đi thôi"; "tke trừ
// đá = Khối lượng than sau khi trừ đá, than kcs = Khối lượng than nhập kho thực tế"): tấn than sản xuất nhân Nhập kho ÷ Sau trừ đá (theo tháng)
// — xem CoalCoefficient (backend). Tên cột API giữ nguyên (thanTkeTruDa, kcs).
export const coalCoefficientConfig: CatalogConfig = {
  basePath: "/coal-coefficients",
  title: "Hệ số than nhập kho",
  nounPhrase: "hệ số than nhập kho",
  breadcrumb: ["Danh mục", "Thống kê sản lượng"],
  searchPlaceholder: "Tìm kiếm theo thời gian, ghi chú",
  // Không có cột mã: mỗi dòng là một khoảng thời gian.
  uniqueCodeKey: null,
  labelKey: "period",
  fields: [
    // Một cột "Thời gian": chọn tháng/năm bắt đầu - tháng/năm kết thúc (lưu dạng "MM/yyyy - MM/yyyy")
    { key: "period", label: "Thời gian", required: true, type: "monthRange", placeholder: "MM/yyyy - MM/yyyy", width: "min-w-[330px]" },
    // Cột Loại (1 = KV xúc CS, 2 = KV xúc KC) bỏ khỏi màn (2026-12-24, chủ dự án: "bỏ cột loại đi") — phần mềm tự sinh dòng theo khu vực xúc;
    // thêm mới không gửi Loại = 1 (CS), sửa giữ Loại của dòng.
    // tự lấy: Tổng KLVC NKSXLĐ sau trừ đá, chưa nhân hệ số; cửa sổ Chỉnh sửa hiện ô chỉ xem (2026-12-24: "khi ấn chỉnh sửa thì hiển thị cả ô … dạng only view")
    { key: "thanTkeTruDa", label: "Khối lượng than sau khi trừ đá (tấn)", type: "number", readOnly: true, formView: true, width: "min-w-[230px]" },
    { key: "kcs", label: "Khối lượng than nhập kho thực tế (tấn)", required: true, type: "number", width: "min-w-[250px]" },
    // Hệ số nhân thật sự dùng khi tính tấn than (2026-12-22, chủ dự án: "thêm 1 cột Hệ số bên phải, trước cột Ghi chú"): Nhập kho ÷ Sau trừ đá — tự tính, không nhập
    { key: "ratio", label: "Hệ số than nhập kho (nhập kho ÷ sau trừ đá)", type: "number", readOnly: true, computed: { num: "kcs", den: "thanTkeTruDa", scale: 6 }, width: "min-w-[190px]" },
    { key: "note", label: "Ghi chú", type: "text", width: "min-w-[200px]" },
  ],
};

// Đá thải (m3) = Đá thải (tấn) ÷ Hệ số đá thải của khu vực xúc trong tháng — xem WasteRockCoefficient (backend).
export const wasteRockCoefficientConfig: CatalogConfig = {
  basePath: "/waste-rock-coefficients",
  title: "Hệ số đá thải",
  nounPhrase: "hệ số đá thải",
  breadcrumb: ["Danh mục", "Thống kê sản lượng"],
  searchPlaceholder: "Tìm kiếm theo thời gian, khu vực xúc",
  // Không có cột mã: mỗi dòng là một khoảng thời gian của một khu vực xúc.
  uniqueCodeKey: null,
  labelKey: "period",
  fields: [
    { key: "period", label: "Thời gian", required: true, type: "monthRange", placeholder: "MM/yyyy - MM/yyyy", width: "min-w-[330px]" },
    { key: "excavationAreaId", label: "Khu vực xúc", required: true, type: "select", optionsPath: "/excavation-areas", width: "min-w-[180px]" },
    { key: "coefficient", label: "Hệ số đá thải", required: true, type: "number", width: "min-w-[150px]" },
    { key: "note", label: "Ghi chú", type: "text", width: "min-w-[200px]" },
  ],
};

// Hệ số trừ đá (2026-12-24, chủ dự án: "Hệ số trừ đá (thay KCS:TKE) = Khối lượng KCS (tự nhập)/ Tổng KLVC (tấn) của chủng loại hàng NKSXLĐ
// (Sản lượng thống kê trước trừ đá) (theo tháng)"): Tổng tấn và Hệ số do máy chủ tính theo khoảng thời gian của dòng — xem
// RockDeductionCoefficientService (backend). Tháng có hệ số: Đá thải (tấn) = Hệ số × Tổng KLVC TKE ban đầu chưa trừ đá; tấn than sau trừ đá vẫn nhân Hệ số than nhập kho.
export const rockDeductionCoefficientConfig: CatalogConfig = {
  basePath: "/rock-deduction-coefficients",
  title: "Hệ số trừ đá",
  nounPhrase: "hệ số trừ đá",
  breadcrumb: ["Danh mục", "Thống kê sản lượng"],
  searchPlaceholder: "Tìm kiếm theo thời gian, ghi chú",
  uniqueCodeKey: null,
  labelKey: "period",
  fields: [
    { key: "period", label: "Thời gian", required: true, type: "monthRange", placeholder: "MM/yyyy - MM/yyyy", width: "min-w-[330px]" },
    // giống Hệ số than nhập kho (2026-12-24, chủ dự án: "Hệ số trừ đá = Khối lượng đá / Tổng klvc (tấn) của chủng loại hàng nksxlđ … cũng theo từng tháng
    // tương tự Hệ số than nhập kho"): Tổng KLVC phần mềm tự lấy theo tháng, cửa sổ Thêm/Sửa hiện chỉ xem; hệ số tự hiện khi gõ Khối lượng đá
    { key: "coalTonBeforeRock", label: "Tổng KLVC NKSXLĐ (tấn, trước trừ đá)", type: "number", readOnly: true, formView: true, width: "min-w-[240px]" },
    { key: "kcsTon", label: "Khối lượng đá (tấn)", required: true, type: "number", width: "min-w-[170px]" },
    { key: "coefficient", label: "Hệ số trừ đá (khối lượng đá ÷ tổng KLVC)", type: "number", readOnly: true, computed: { num: "kcsTon", den: "coalTonBeforeRock", scale: 6 }, width: "min-w-[190px]" },
    { key: "note", label: "Ghi chú", type: "text", width: "min-w-[200px]" },
  ],
};

// ── Hệ số ĐMNL / BSNL tạo động (thay cho hằng số trong code) — xem FuelNormFactor (backend) ──────────────────────
const periodField = {
  key: "period",
  label: "Thời gian",
  required: true,
  type: "monthRange" as const,
  placeholder: "MM/yyyy - MM/yyyy",
  width: "min-w-[330px]",
};

export const fuelSeasonFactorConfig: CatalogConfig = {
  basePath: "/fuel-season-factors",
  title: "Hệ số ĐMNL theo mùa",
  nounPhrase: "hệ số ĐMNL theo mùa",
  breadcrumb: ["Danh mục", "Thống kê sản lượng"],
  searchPlaceholder: "Tìm kiếm theo tháng, ghi chú",
  description: "Chọn các tháng trong năm và hệ số nhân vào ĐMNL. Cứ đến đúng các tháng đó mỗi năm là áp hệ số của mùa, không gắn với năm cụ thể.",
  uniqueCodeKey: null,
  labelKey: "months",
  fields: [
    { key: "months", label: "Tháng", required: true, type: "text", multiSource: "months", placeholder: "Chọn tháng (1–12)", width: "min-w-[260px]" },
    { key: "factor", label: "Hệ số (nhân vào ĐMNL)", required: true, type: "number", width: "min-w-[180px]" },
    { key: "note", label: "Ghi chú", type: "text", width: "min-w-[200px]" },
  ],
};

export const fuelRankFactorConfig: CatalogConfig = {
  basePath: "/fuel-rank-factors",
  title: "Hệ số ĐMNL theo hạng xe",
  nounPhrase: "hệ số ĐMNL theo hạng xe",
  breadcrumb: ["Danh mục", "Thống kê sản lượng"],
  searchPlaceholder: "Tìm kiếm theo thời gian, hạng xe",
  uniqueCodeKey: null,
  groupBy: "period",
  labelKey: "period",
  fields: [
    periodField,
    { key: "vehicleRankName", label: "Hạng xe/máy", required: true, type: "text", multiSource: "vehicleRanks", placeholder: "Chọn một hoặc nhiều hạng", width: "min-w-[220px]" },
    { key: "factor", label: "Hệ số (nhân vào ĐMNL)", required: true, type: "number", width: "min-w-[180px]" },
    { key: "note", label: "Ghi chú", type: "text", width: "min-w-[200px]" },
  ],
};

export const fuelRenovationFactorConfig: CatalogConfig = {
  basePath: "/fuel-renovation-factors",
  title: "Hệ số ĐMNL theo cải tạo ben",
  nounPhrase: "hệ số ĐMNL theo cải tạo ben",
  breadcrumb: ["Danh mục", "Thống kê sản lượng"],
  searchPlaceholder: "Tìm kiếm theo thời gian, ghi chú",
  uniqueCodeKey: null,
  labelKey: "period",
  fields: [
    periodField,
    { key: "factor", label: "Hệ số (xe Cải tạo toa)", required: true, type: "number", width: "min-w-[180px]" },
    { key: "note", label: "Ghi chú", type: "text", width: "min-w-[200px]" },
  ],
};

const coalVehicleField = (placeholder: string): CatalogField => ({
  multiSource: "vehicleKinds",
  key: "vehicleType",
  label: "Chủng loại xe",
  required: true,
  type: "text",
  placeholder,
  width: "min-w-[240px]",
});

/** SPNT/CN — điều kiện ĐẦU TIÊN của HS Than: chọn trước, rồi mới đến các điều kiện bên dưới (2026-12-25). */
const coalProductField: CatalogField = {
  key: "acceptanceProductId",
  label: "SPNT/CN",
  required: true,
  type: "select",
  optionsPath: "/acceptance-products",
  width: "min-w-[130px]",
};

export const DISTANCE_OPERATORS = [
  { value: "<", label: "< (nhỏ hơn)" },
  { value: "<=", label: "≤ (nhỏ hơn hoặc bằng)" },
  { value: ">", label: "> (lớn hơn)" },
  { value: ">=", label: "≥ (lớn hơn hoặc bằng)" },
];

/**
 * HS Than (CN-NK): MỘT danh mục duy nhất (2026-12-25, chủ dự án: "3 cái này gộp vào 1 cái thôi"). Mọi điều kiện ngoài SPNT/CN và
 * Chủng loại xe để trống = không xét, đã khai thì chuyến phải thoả TẤT CẢ; các dòng xét theo Thứ tự xét, dòng thoả đầu tiên thắng;
 * không dòng nào thoả = 1. Phải khớp FuelNormFactorSet.coalFactor phía backend.
 */
export const fuelCoalFactorConfig: CatalogConfig = {
  basePath: "/fuel-coal-factors",
  title: "Hệ số Than (CN-NK)",
  nounPhrase: "hệ số Than (CN-NK)",
  breadcrumb: ["Danh mục", "Thống kê sản lượng"],
  searchPlaceholder: "Tìm kiếm theo thời gian, SPNT/CN, chủng loại xe, chủng loại hàng, ghi chú",
  uniqueCodeKey: null,
  groupBy: "period",
  labelKey: "period",
  fields: [
    periodField,
    coalProductField,
    coalVehicleField("HD465*, VolvoA40F"),
    { key: "areaGroup", label: "Khu vực xúc (nhóm)", type: "select", options: [{ value: "CS", label: "CS" }, { value: "KC", label: "KC" }], width: "min-w-[160px]" },
    { key: "cargo", label: "Chủng loại hàng", type: "text", multiSource: "cargoTypes", placeholder: "SPNT.Baichua", width: "min-w-[200px]" },
    { key: "distanceOperator", label: "Dấu cung độ", type: "select", options: DISTANCE_OPERATORS, width: "min-w-[170px]" },
    { key: "maxDistanceKm", label: "Cung độ toàn tuyến (km)", type: "number", width: "min-w-[190px]" },
    { key: "priority", label: "Thứ tự xét", type: "number", width: "min-w-[110px]" },
    { key: "factor", label: "Hệ số", required: true, type: "number", width: "min-w-[110px]" },
    { key: "note", label: "Ghi chú", type: "text", width: "min-w-[200px]" },
  ],
};

/**
 * Hệ số than quy đổi (2026-12-27, chủ dự án: "tạo danh mục Hệ số than quy đổi để user có thể tạo động"): M3 than quy đổi = Tổng KLVC (tấn) ÷ hệ số,
 * chỉ cho dòng Phân loại THAN. Mỗi dòng: khoảng thời gian + (tuỳ chọn) Chủng loại hàng; các dòng xét theo Thứ tự xét, dòng thoả đầu tiên thắng;
 * không dòng nào thoả = không quy đổi (M3 tính vượt lấy Tổng m3). Phải khớp FuelNormFactorSet.coalConvertFactor phía backend.
 */
export const fuelCoalConvertFactorConfig: CatalogConfig = {
  basePath: "/fuel-coal-convert-factors",
  title: "Hệ số than quy đổi",
  nounPhrase: "hệ số than quy đổi",
  breadcrumb: ["Danh mục", "Thống kê sản lượng"],
  searchPlaceholder: "Tìm kiếm theo thời gian, chủng loại hàng, ghi chú",
  description:
    "M3 than quy đổi = Tổng KLVC (tấn) ÷ Hệ số, chỉ cho chuyến Phân loại Than. Để trống Chủng loại hàng = áp cho mọi hàng; các dòng xét theo Thứ tự xét (số nhỏ trước), dòng thoả đầu tiên thắng; không dòng nào thoả = không quy đổi. Ghi nhiều hàng cách nhau bằng dấu phẩy, dấu * ở cuối = bắt đầu bằng.",
  uniqueCodeKey: null,
  groupBy: "period",
  labelKey: "period",
  fields: [
    periodField,
    { key: "cargo", label: "Chủng loại hàng", type: "text", multiSource: "cargoTypes", placeholder: "spnt.via", width: "min-w-[220px]" },
    { key: "priority", label: "Thứ tự xét", type: "number", width: "min-w-[110px]" },
    { key: "factor", label: "Hệ số (chia)", required: true, type: "number", width: "min-w-[130px]" },
    { key: "note", label: "Ghi chú", type: "text", width: "min-w-[200px]" },
  ],
};

/** HSDML (2026-12-28): khoá Chủng loại xe (NL) + Hạng xe + Phân loại; NLĐM đã ĐCHS theo tháng = HSDML × Tổng NLĐM hiện hành_Ngthu. */
export const fuelHsdmlFactorConfig: CatalogConfig = {
  basePath: "/fuel-hsdml-factors",
  title: "HSDML",
  nounPhrase: "HSDML",
  breadcrumb: ["Danh mục", "Thống kê sản lượng"],
  searchPlaceholder: "Tìm kiếm theo thời gian, chủng loại xe, hạng, ghi chú",
  description:
    "Tra theo khoá Chủng loại xe (NL) + Hạng xe + Phân loại, lấy hệ số KC hoặc CS theo khu vực xúc của chuyến. NLĐM đã ĐCHS theo tháng = HSDML × Tổng NLĐM hiện hành_Ngthu. Khoá chưa khai thì các cột dùng HSDML để trống.",
  uniqueCodeKey: null,
  groupBy: "period",
  labelKey: "period",
  fields: [
    periodField,
    { key: "vehicleType", label: "Chủng loại xe (NL)", required: true, type: "text", multiSource: "vehicleTypes", placeholder: "Chọn chủng loại xe", width: "min-w-[220px]" },
    { key: "rankLetter", label: "Hạng xe", required: true, type: "select", options: ["A", "B", "C"].map((v) => ({ value: v, label: v })), width: "min-w-[110px]" },
    { key: "classification", label: "Phân loại", required: true, type: "select", options: [{ value: "DAT", label: "Đất" }, { value: "Than", label: "Than" }], width: "min-w-[130px]" },
    { key: "factor", label: "Hệ số KC", required: true, type: "number", width: "min-w-[110px]" },
    { key: "factorCs", label: "Hệ số CS", required: true, type: "number", width: "min-w-[110px]" },
    { key: "note", label: "Ghi chú", type: "text", width: "min-w-[200px]" },
  ],
};

/**
 * Hệ số BSNL: MỖI LOẠI một cấu hình riêng với đúng các trường phù hợp (cùng bảng `fuel_norm_factors`, tách bằng
 * `bsnlType` cố định). Phải khớp FuelBsnlType.uses… phía backend — backend xoá trắng trường không thuộc loại.
 */
export const BSNL_TYPES = ["Roda", "Ngày mưa", "Bổ túc", "SC, BD", "Khác", "SPNT", "Bùn", "D.uot"] as const;
export type BsnlTypeLabel = (typeof BSNL_TYPES)[number];

const bsnlNote: Record<BsnlTypeLabel, string> = {
  Roda: "Chỉ tính cho chuyến có Mức tải = Roda (2/3). Mỗi chuyến như vậy = Tỷ lệ × Nhiên liệu tiêu hao theo ĐM.",
  "Ngày mưa": "Chỉ tính cho chuyến được tích Ngày mưa. Mỗi chuyến như vậy = Tỷ lệ × Nhiên liệu tiêu hao theo ĐM.",
  "Bổ túc": "Chỉ tính cho chuyến được tích Xe bổ túc. Mỗi chuyến như vậy = Tỷ lệ × Nhiên liệu tiêu hao theo ĐM.",
  "SC, BD": "Tỷ lệ × Nhiên liệu tiêu hao theo ĐM, theo Chủng loại xe. Các dòng xét theo Thứ tự xét (số nhỏ trước), dòng thoả đầu tiên thắng; để trống Chủng loại xe = áp cho mọi xe. Không dòng nào thoả = 0.",
  Khác: "Tỷ lệ × Nhiên liệu tiêu hao theo ĐM, theo Số xe (vd 965*). Các dòng xét theo Thứ tự xét, dòng thoả đầu tiên thắng. Không dòng nào thoả = 0.",
  SPNT: "Tỷ lệ × Nhiên liệu tiêu hao theo ĐM, theo Chủng loại xe và Chủng loại hàng. Các dòng xét theo Thứ tự xét, dòng thoả đầu tiên thắng. Không dòng nào thoả = 0.",
  "D.uot": "Chỉ tính cho chuyến có Chủng loại hàng D.uot (ĐẤT ƯỚT) — Tỷ lệ × Nhiên liệu tiêu hao theo ĐM, theo Chủng loại xe và Chủng loại hàng. Các dòng xét theo Thứ tự xét, dòng thoả đầu tiên thắng. Không dòng nào thoả = 0.",
  Bùn: "Tỷ lệ (hệ số bùn) × Nhiên liệu tiêu hao theo ĐM, theo Chủng loại xe và Chủng loại hàng; có thể làm tròn. Các dòng xét theo Thứ tự xét, dòng thoả đầu tiên thắng. Không dòng nào thoả = 0.",
};

const BSNL_RATE_FIELD = { key: "factor", label: "Tỷ lệ (× NL tiêu hao theo ĐM)", required: true, type: "number" as const, width: "min-w-[210px]" };
const BSNL_NOTE_FIELD = { key: "note", label: "Ghi chú", type: "text" as const, width: "min-w-[200px]" };
const BSNL_PRIORITY_FIELD = { key: "priority", label: "Thứ tự xét", type: "number" as const, width: "min-w-[110px]" };
const BSNL_VEHICLE_TYPE_FIELD = { key: "vehicleType", label: "Chủng loại xe", type: "text" as const, multiSource: "vehicleTypes" as const, placeholder: "HD465-7*, CAT773E", width: "min-w-[220px]" };
const BSNL_CARGO_FIELD = { key: "cargo", label: "Chủng loại hàng", type: "text" as const, multiSource: "cargoTypes" as const, placeholder: "spnt.via, spnt_uot.via", width: "min-w-[220px]" };

export function fuelBsnlFactorConfigFor(type: BsnlTypeLabel): CatalogConfig {
  const conditionFields: CatalogField[] =
    type === "SC, BD"
      ? [BSNL_VEHICLE_TYPE_FIELD, BSNL_PRIORITY_FIELD]
      : type === "Khác"
        ? [{ key: "vehicleCode", label: "Số xe", type: "text", multiSource: "vehicles", placeholder: "965*", width: "min-w-[220px]" }, BSNL_PRIORITY_FIELD]
        : type === "SPNT"
          ? [BSNL_VEHICLE_TYPE_FIELD, BSNL_CARGO_FIELD, BSNL_PRIORITY_FIELD]
          : type === "D.uot"
            ? [BSNL_VEHICLE_TYPE_FIELD, BSNL_CARGO_FIELD, BSNL_PRIORITY_FIELD]
          : type === "Bùn"
            ? [
                BSNL_VEHICLE_TYPE_FIELD,
                BSNL_CARGO_FIELD,
                BSNL_PRIORITY_FIELD,
                { key: "roundDigits", label: "Làm tròn (số lẻ)", type: "number", width: "min-w-[130px]" },
              ]
            : [];
  return {
    basePath: "/fuel-bsnl-factors",
    title: `Hệ số BSNL — ${type}`,
    nounPhrase: `hệ số BSNL ${type}`,
    breadcrumb: ["Danh mục", "Thống kê sản lượng"],
    searchPlaceholder: "Tìm kiếm theo thời gian, ghi chú",
    description: `${bsnlNote[type]} Ghi nhiều giá trị cách nhau bằng dấu phẩy, dấu * ở cuối = bắt đầu bằng.`,
    uniqueCodeKey: null,
    groupBy: "period",
    labelKey: "period",
    fixedValues: { bsnlType: type },
    fields: [periodField, ...conditionFields, BSNL_RATE_FIELD, BSNL_NOTE_FIELD],
  };
}

/** Giữ tên cũ cho nơi khác còn tham chiếu (mặc định tab đầu). */
export const fuelBsnlFactorConfig: CatalogConfig = fuelBsnlFactorConfigFor("Roda");

export const reportPeriodConfig: CatalogConfig = {
  basePath: "/report-periods",
  title: "Kỳ báo cáo",
  nounPhrase: "kỳ báo cáo",
  breadcrumb: ["Danh mục", "Thống kê sản lượng"],
  searchPlaceholder: "Tìm kiếm theo tên kỳ, năm",
  // Không có cột mã: trường đầu là "Năm", nhiều kỳ cùng năm là bình thường.
  uniqueCodeKey: null,
  labelKey: "displayName",
  fields: [
    { key: "year", label: "Năm", required: true, type: "number", width: "min-w-[100px]" },
    { key: "month", label: "Tháng", required: true, type: "number", width: "min-w-[100px]" },
    { key: "periodIndex", label: "Số kỳ", required: true, type: "number", width: "min-w-[100px]" },
    { key: "fromDate", label: "Từ ngày", required: true, type: "date", width: "min-w-[150px]" },
    { key: "toDate", label: "Đến ngày", required: true, type: "date", width: "min-w-[150px]" },
    { key: "displayName", label: "Tên hiển thị", type: "text", width: "min-w-[200px]" },
    { key: "note", label: "Ghi chú", type: "text", width: "min-w-[180px]" },
  ],
};

/**
 * Tỷ trọng — tham số khai báo theo thời gian (QĐ-04).
 *
 * Khoá là `Chủng loại hàng × Khu vực xúc × khoảng hiệu lực`, nên KHÔNG có
 * cột mã duy nhất: cùng một chủng loại hàng xuất hiện nhiều lần ở các khoảng
 * thời gian khác nhau là hoàn toàn hợp lệ.
 *
 * Ba cột Nhóm CLH / SPNT / TTL CLH là giá trị kéo theo Chủng loại hàng, để
 * người nhập đối chiếu — chỉ đọc, không vào biểu mẫu và không vào file Excel.
 *
 * Khu vực xúc để trống nghĩa là áp cho mọi khu vực; khi tra, bản ghi có khu
 * vực cụ thể được ưu tiên.
 */
export const densityParameterConfig: CatalogConfig = {
  basePath: "/density-parameters",
  title: "Tỷ trọng",
  nounPhrase: "tỷ trọng",
  breadcrumb: ["Danh mục", "Thống kê sản lượng"],
  searchPlaceholder: "Tìm theo mã/tên chủng loại hàng, khu vực xúc",
  uniqueCodeKey: null,
  labelKey: "cargoTypeName",
  fields: [
    { key: "cargoTypeId", label: "Chủng loại hàng", required: true, type: "select", optionsPath: "/cargo-types", width: "min-w-[180px]" },
    { key: "cargoGroupName", label: "Nhóm CLH", type: "text", readOnly: true, width: "min-w-[140px]" },
    { key: "acceptanceProduct", label: "SPNT", type: "text", readOnly: true, width: "min-w-[120px]" },
    { key: "ttlClh", label: "TTL CLH", type: "text", readOnly: true, width: "min-w-[120px]" },
    { key: "excavationAreaId", label: "Khu vực xúc", type: "select", optionsPath: "/excavation-areas", placeholder: "Tất cả khu vực", width: "min-w-[160px]" },
    { key: "effectiveFrom", label: "Từ ngày", required: true, type: "date", width: "min-w-[150px]" },
    { key: "effectiveTo", label: "Đến ngày", required: true, type: "date", width: "min-w-[150px]" },
    { key: "densityWet", label: "Tỷ trọng (quy ẩm)", type: "number", width: "min-w-[150px]" },
    { key: "densityDry", label: "Tỷ trọng (không quy ẩm)", type: "number", width: "min-w-[170px]" },
    { key: "note", label: "Ghi chú", type: "text", width: "min-w-[160px]" },
  ],
};

// ── Hai màn STD (số liệu Trắc địa) ─────────────────────────────────────────
// Dùng chung bảng `survey_standards`, phân biệt bằng `catalogType` qua
// `fixedValues` — người dùng không phải chọn, và không thể chọn nhầm.

/** Các cột của khối ĐẤT, dùng chung cho cả hai màn (chỉ khác nhãn). */
const earthFields = (label: string): CatalogField[] => [
  { key: "earthAcceptanceProduct", label: `${label} (SPNT)`, type: "text", width: "min-w-[150px]" },
  { key: "earthM3", label: `${label} (m3)`, type: "number", width: "min-w-[130px]" },
  { key: "earthDesignVolume", label: "V Tke", type: "number", width: "min-w-[110px]" },
  { key: "earthDeviation", label: "Clech (đất)", type: "number", width: "min-w-[120px]" },
  { key: "earthTon", label: `${label} (tấn)`, type: "number", width: "min-w-[130px]" },
  { key: "earthHaulDistance", label: "CD đất", type: "number", width: "min-w-[110px]" },
  { key: "earthBulkDensity", label: "Thể trọng đất (TĐ)", type: "number", width: "min-w-[160px]" },
  { key: "earthTkm", label: `${label} (tkm)`, type: "number", width: "min-w-[130px]" },
];

const stdCommonFields: CatalogField[] = [
  { key: "seamGroupExcavatorKey", label: "Nhóm vỉa + Máy xúc", required: true, type: "text", width: "min-w-[240px]" },
  { key: "effectiveFrom", label: "Từ ngày", required: true, type: "date", width: "min-w-[150px]" },
  { key: "effectiveTo", label: "Đến ngày", required: true, type: "date", width: "min-w-[150px]" },
];

export const surveyStandardDatCnConfig: CatalogConfig = {
  basePath: "/survey-standards",
  title: "STD (Đất CN)",
  nounPhrase: "dòng STD (Đất CN)",
  breadcrumb: ["Danh mục", "Thống kê sản lượng"],
  searchPlaceholder: "Tìm theo khoá Nhóm vỉa + Máy xúc",
  uniqueCodeKey: null,
  labelKey: "seamGroupExcavatorKey",
  fixedValues: { catalogType: "DAT_CN" },
  fields: [
    ...stdCommonFields,
    ...earthFields("Đất CN"),
    { key: "note", label: "Ghi chú", type: "text", width: "min-w-[160px]" },
  ],
};

export const surveyStandardDatSxConfig: CatalogConfig = {
  basePath: "/survey-standards",
  title: "STD (Đất SX/Than SX)",
  nounPhrase: "dòng STD (Đất SX/Than SX)",
  breadcrumb: ["Danh mục", "Thống kê sản lượng"],
  searchPlaceholder: "Tìm theo khoá Nhóm vỉa + Máy xúc",
  uniqueCodeKey: null,
  labelKey: "seamGroupExcavatorKey",
  fixedValues: { catalogType: "DAT_SX_THAN_SX" },
  fields: [
    ...stdCommonFields,
    ...earthFields("Đất SX"),
    // Khối THAN — chỉ màn này có. Thứ tự cột giữ đúng như đặc tả docx dòng
    // 228–235 để đối chiếu với bảng gốc cho nhanh.
    { key: "coalAcceptanceProduct", label: "Than SX (SPNT)", type: "text", width: "min-w-[150px]" },
    { key: "coalM3", label: "Than SX (m3)", type: "number", width: "min-w-[130px]" },
    { key: "coalBulkDensity", label: "Thể trọng than (TĐ)", type: "number", width: "min-w-[170px]" },
    { key: "coalTon", label: "Than SX (tấn)", type: "number", width: "min-w-[130px]" },
    { key: "coalDesignVolume", label: "Q Tke", type: "number", width: "min-w-[110px]" },
    { key: "coalDeviation", label: "Clech (than)", type: "number", width: "min-w-[130px]" },
    { key: "coalHaulDistance", label: "CD than", type: "number", width: "min-w-[110px]" },
    { key: "coalTkm", label: "Than SX (tkm)", type: "number", width: "min-w-[140px]" },
    { key: "note", label: "Ghi chú", type: "text", width: "min-w-[160px]" },
  ],
};

// ── Thuộc tính sản lượng của thiết bị (mục S3) ─────────────────────────────
//
// Thiết bị vốn CHỈ ĐỌC trong hệ (dữ liệu có sẵn, không có màn thêm/sửa).
// Nhưng công thức sản lượng cần hạng xe, chất lượng, hai cách phân nhóm
// chủng loại xe và gầu xúc — nên có màn riêng chỉ để bổ sung những trường đó.
// `canCreate: false` vì màn này không tạo ra thiết bị mới.
//
// Cột "Mã thiết bị" dùng `formHidden`: có trong bảng và trong file Excel (file
// nhập cần mã để biết ghi vào thiết bị nào) nhưng không sửa được ở đây.

const deviceIdentityFields: CatalogField[] = [
  { key: "code", label: "Mã thiết bị", type: "text", formHidden: true, width: "min-w-[140px]" },
  { key: "name", label: "Tên thiết bị", type: "text", readOnly: true, width: "min-w-[160px]" },
  { key: "departmentName", label: "Đơn vị quản lý", type: "text", readOnly: true, width: "min-w-[160px]" },
];

export const vehicleProductionAttrConfig: CatalogConfig = {
  basePath: "/device-production-attributes",
  title: "Thuộc tính sản lượng — Xe",
  nounPhrase: "thuộc tính sản lượng của xe",
  breadcrumb: ["Danh mục", "Thống kê sản lượng"],
  searchPlaceholder: "Tìm theo mã xe, tên, số xe",
  uniqueCodeKey: null,
  labelKey: "code",
  canCreate: false,
  canDelete: false,
  fixedValues: { categoryGroup: "XE" },
  guideNotes: [
    "- File nhập THAY THẾ toàn bộ thuộc tính sản lượng của thiết bị, không phải bổ sung.",
    "- Vì vậy phải giữ ĐỦ các cột: cột nào bị xoá khỏi file thì giá trị cũ của cột đó sẽ bị xoá theo.",
    "- Cách an toàn: chọn dòng trong bảng rồi Tải xuống, sửa trên chính file đó, rồi Tải lên.",
    "- \"Hạng xe/máy\" nay lấy theo danh mục Hạng xe/máy (nhập ĐÚNG mã hạng), không còn gõ tự do.",
  ],
  fields: [
    ...deviceIdentityFields,
    { key: "vehicleNumber", label: "Số xe", type: "text", readOnly: true, width: "min-w-[120px]" },
    // Ba khoá dưới đây là BA danh mục KHÁC NHAU, không phải ba tên gọi của một
    // thứ (QĐ-11) — cùng một chiếc xe có thể xếp khác nhau ở từng lưới:
    //   • Chủng loại xe (NL) → gốc khoá cột lưới Định mức nhiên liệu (cột DQ)
    //   • Chủng loại xe      → gốc khoá cột lưới Mô hình và Năng suất xe (cột DA)
    //   • Hạng xe            → ghép với Chủng loại xe thành khoá DC
    { key: "vehicleTypeId", label: "Chủng loại xe", type: "select", optionsPath: "/vehicle-types", width: "min-w-[180px]" },
    { key: "fuelClassId", label: "Chủng loại xe (NL)", type: "select", optionsPath: "/vehicle-fuel-classes", width: "min-w-[190px]" },
    { key: "vehicleRankId", label: "Hạng xe/máy", type: "select", optionsPath: "/vehicle-ranks", width: "min-w-[130px]" },
    { key: "categoryClassId", label: "Chủng loại xe + Phân loại", type: "select", optionsPath: "/vehicle-category-classes", readOnly: true, derived: { parts: [{ fromKey: "fuelClassId", field: "code" }, { fromKey: "vehicleRankId", field: "vehicleRankGroupCode" }], sep: "_" }, width: "min-w-[200px]" },
    { key: "qualityLevel", label: "Chất lượng", type: "text", width: "min-w-[140px]" },
    // Tick = "CaiToa" (đúng giá trị mà FuelCalculator.carRenovationFactor nhận ra); bỏ tick = để trống — giống cột ở danh mục Xe
    { key: "carRenovation", label: "Cải tạo toa", type: "checkbox", checkedValue: "CaiToa", width: "min-w-[140px]" },
  ],
};

export const machineProductionAttrConfig: CatalogConfig = {
  basePath: "/device-production-attributes",
  title: "Thuộc tính sản lượng — Máy xúc",
  nounPhrase: "thuộc tính sản lượng của máy xúc",
  breadcrumb: ["Danh mục", "Thống kê sản lượng"],
  searchPlaceholder: "Tìm theo mã máy, máy",
  uniqueCodeKey: null,
  labelKey: "code",
  canCreate: false,
  canDelete: false,
  fixedValues: { categoryGroup: "MAY" },
  guideNotes: [
    "- File nhập THAY THẾ toàn bộ thuộc tính sản lượng của thiết bị, không phải bổ sung.",
    "- Cách an toàn: chọn dòng trong bảng rồi Tải xuống, sửa trên chính file đó, rồi Tải lên.",
  ],
  fields: [
    ...deviceIdentityFields,
    // Máy xúc chỉ cần gầu xúc; hạng xe / chủng loại xe là chuyện của xe tải.
    { key: "bucketCapacity", label: "Gầu xúc (m³)", type: "number", width: "min-w-[140px]" },
  ],
};

// ── Ca làm việc, Xe, Máy (CRUD tay; backend /api/shifts, /api/devices) ─────────────────────────────

export const shiftConfig: CatalogConfig = {
  basePath: "/shifts",
  title: "Ca làm việc",
  nounPhrase: "ca làm việc",
  breadcrumb: ["Danh mục", "Danh mục khác"],
  searchPlaceholder: "Tìm kiếm ca làm việc",
  description: "Quản lý danh mục ca làm việc và thời gian bắt đầu, kết thúc",
  canExcel: false,
  labelKey: "name",
  designWidths: [160, 220, 220],
  fields: [
    { key: "name", label: "Ca", required: true, type: "number", width: "min-w-[120px]" },
    { key: "startTime", label: "Giờ bắt đầu", type: "text", placeholder: "HH:mm, vd 06:00", width: "min-w-[140px]" },
    { key: "endTime", label: "Giờ kết thúc", type: "text", placeholder: "HH:mm, vd 14:00", width: "min-w-[140px]" },
  ],
};

const DEVICE_STATUS_OPTIONS = [
  { value: "AVAILABLE", label: "Chờ điều động" },
  { value: "IN_USE", label: "Đang hoạt động" },
  { value: "MAINTENANCE", label: "SC; BD" },
  { value: "BROKEN", label: "Hỏng" },
  { value: "RETIRED", label: "Niêm cất" },
];

// Cột gộp từ màn "Thuộc tính sản lượng" (2026-11-09): Mã thiết bị = Biển số, Tên thiết bị = Tên xe/máy, Đơn vị quản lý = Đơn vị
// → chỉ giữ một cột; các cột chưa có (Chủng loại xe NL, Chủng loại xe, Hạng xe, Chủng loại xe + Phân loại, Chất lượng,
// Cải tạo toa, Gầu xúc) được thêm vào đây. Backend ghi qua DeviceService.applyProductionAttributes theo `categoryGroup`.
const deviceFields = (kind: "XE" | "MAY"): CatalogField[] => [
  // "Số xe/Số máy" = gộp cột Biển số (mã thiết bị, khóa) và cột Số xe cũ: hiển thị Số xe, trống thì lấy mã; mã chỉ đặt lúc thêm mới.
  { key: "vehicleNumber", label: kind === "XE" ? "Số xe" : "Số máy", required: true, type: "text", width: "min-w-[130px]" },
  { key: "name", label: kind === "XE" ? "Số hiệu xe" : "Số hiệu máy", type: "text", width: "min-w-[180px]" }, // 2026-11-23: "Tên xe" → "Số hiệu xe"; 2026-11-24: "Tên máy" → "Số hiệu máy" (khoá `name` giữ nguyên)

  // Màn Xe không hiển thị Loại xe / Chủng loại (2026-11-09). Màn Máy: gộp Loại máy + Chủng loại thành MỘT cột "Chủng loại máy" (dữ liệu: 126/126 máy có loại, 0 máy có chủng loại).
  ...(kind === "MAY"
    ? ([
        { key: "machineTypeId", label: "Chủng loại máy", type: "select", optionsPath: "/machine-types", width: "min-w-[160px]" },
        // Chủng loại máy xúc chỉ chọn được khi Chủng loại máy là "Máy xúc"; Gầu xúc (m³) CHỈ ĐỌC, tự hiện theo chủng loại máy xúc đã chọn
        { key: "excavatorTypeId", label: "Chủng loại máy xúc", type: "select", optionsPath: "/excavator-types", enabledWhen: { key: "machineTypeId", labelIncludes: "máy xúc" }, width: "min-w-[180px]" },
        { key: "bucketCapacity", label: "Gầu xúc (m³)", type: "number", readOnly: true, derived: { parts: [{ fromKey: "excavatorTypeId", field: "bucketCapacity" }], keepExisting: true }, width: "min-w-[140px]" },
        { key: "vehicleRankId", label: "Hạng xe/máy", type: "select", optionsPath: "/vehicle-ranks", width: "min-w-[130px]" },
      ] as CatalogField[])
    : []),
  ...(kind === "XE"
    ? ([
        { key: "vehicleTypeId", label: "Chủng loại xe", type: "select", optionsPath: "/vehicle-types", width: "min-w-[180px]" },
        { key: "fuelClassId", label: "Chủng loại xe (NL)", type: "select", optionsPath: "/vehicle-fuel-classes", width: "min-w-[190px]" },
        // 2026-12-24 (chủ dự án: "Cho 1 danh mục riêng đi, chỗ màn Xe chỉ để hiển thị thôi"): Hạng xe nhập ở danh mục Hạng xe theo thời gian;
        // ở đây CHỈ HIỂN THỊ hạng đang hiệu lực hôm nay (máy chủ trả về), không gửi lên, không có trong file Excel
        { key: "vehicleRankId", label: "Hạng xe/máy", type: "select", optionsPath: "/vehicle-ranks", readOnly: true, formView: true, width: "min-w-[130px]" },
        // Tự nối "Chủng loại xe (NL)_Nhóm hạng xe của Hạng xe/máy" (vd CAT773E_C) — chỉ đọc, đứng sau Hạng xe/máy (2026-11-24)
        { key: "categoryClassId", label: "Chủng loại xe + Phân loại", type: "select", optionsPath: "/vehicle-category-classes", readOnly: true, derived: { parts: [{ fromKey: "fuelClassId", field: "code" }, { fromKey: "vehicleRankId", field: "vehicleRankGroupCode" }], sep: "_" }, width: "min-w-[210px]" },
        {
          key: "qualityLevel",
          label: "Chất lượng",
          type: "select",
          options: [
            { value: "A", label: "A" },
            { value: "B", label: "B" },
            { value: "C", label: "C" },
          ],
          width: "min-w-[140px]",
        },
        // Tick = "CaiToa" (đúng giá trị mà FuelCalculator.carRenovationFactor nhận ra); bỏ tick = để trống
        { key: "carRenovation", label: "Cải tạo toa", type: "checkbox", checkedValue: "CaiToa", width: "min-w-[140px]" },
      ] as CatalogField[])
    : []),
  { key: "fuelType", label: "Nhiên liệu", type: "text", width: "min-w-[110px]" },
  ...(kind === "XE" ? ([{ key: "capacity", label: "Trọng tải", type: "number", width: "min-w-[100px]" }] as CatalogField[]) : []),
  { key: "departmentId", label: "Đơn vị quản lý", type: "select", optionsPath: "/departments", width: "min-w-[170px]" },
  { key: "cumulativeHours", label: "Giờ hoạt động lũy kế", type: "number", readOnly: true, width: "min-w-[170px]" },
  { key: "status", label: "Trạng thái", type: "select", options: DEVICE_STATUS_OPTIONS, width: "min-w-[140px]" },
];

export const vehicleConfig: CatalogConfig = {
  basePath: "/devices",
  title: "Xe",
  nounPhrase: "xe",
  breadcrumb: ["Danh mục", "Thiết bị"],
  searchPlaceholder: "Tìm kiếm xe",
  description: "Quản lý danh mục xe, gồm cả thuộc tính sản lượng: chủng loại xe, hạng xe, chất lượng, cải tạo toa",
  excelUpsert: true, // Tải lên Excel: Số xe/Số máy đã có → cập nhật (chỉ các cột có trong file), chưa có → thêm mới
  guideNotes: [
    "- Dòng có Số xe/Số máy ĐÃ CÓ trong danh mục sẽ được CẬP NHẬT; dòng chưa có sẽ được THÊM MỚI.",
    "- Cột nào không đưa vào file thì giữ nguyên giá trị hiện có; cột có trong file mà để trống thì giá trị đó bị XOÁ.",
    "- Cách an toàn: chọn các dòng trong bảng, Tải xuống, sửa trên chính file đó rồi Tải lên.",
    "- Các cột chọn từ danh mục (Chủng loại, Hạng xe/máy, Đơn vị...) nhập đúng MÃ hoặc TÊN đã có; Chất lượng chọn A/B/C; Cải tạo toa ghi x nếu có.",
  ],
  labelKey: "vehicleNumber",
  valueFallbacks: { vehicleNumber: "code" },
  deviceHoursByCode: true,
  uniqueCodeKey: "vehicleNumber",
  fixedValues: { categoryGroup: "XE" },
  fields: deviceFields("XE"),
};

export const machineConfig: CatalogConfig = {
  basePath: "/devices",
  title: "Máy",
  nounPhrase: "máy",
  breadcrumb: ["Danh mục", "Thiết bị"],
  searchPlaceholder: "Tìm kiếm máy",
  description: "Quản lý danh mục máy xúc và các thuộc tính phục vụ tính sản lượng",
  excelUpsert: true, // Tải lên Excel: Số xe/Số máy đã có → cập nhật (chỉ các cột có trong file), chưa có → thêm mới
  guideNotes: [
    "- Dòng có Số xe/Số máy ĐÃ CÓ trong danh mục sẽ được CẬP NHẬT; dòng chưa có sẽ được THÊM MỚI.",
    "- Cột nào không đưa vào file thì giữ nguyên giá trị hiện có; cột có trong file mà để trống thì giá trị đó bị XOÁ.",
    "- Cách an toàn: chọn các dòng trong bảng, Tải xuống, sửa trên chính file đó rồi Tải lên.",
    "- Các cột chọn từ danh mục (Chủng loại, Hạng xe/máy, Đơn vị...) nhập đúng MÃ hoặc TÊN đã có; Chất lượng chọn A/B/C; Cải tạo toa ghi x nếu có.",
  ],
  labelKey: "vehicleNumber",
  valueFallbacks: { vehicleNumber: "code" },
  deviceHoursByCode: true,
  uniqueCodeKey: "vehicleNumber",
  fixedValues: { categoryGroup: "MAY" },
  fields: deviceFields("MAY"),
};

// ── 2026-11-30 (chủ dự án): 3 danh mục cho form Nhập liệu Khai thác TỰ TÍNH — xem ThongKe/docs/KHAI_THAC_TU_TINH.md ──

// Thay hằng số U1/V1 của sheet THAN (Book3.xlsx): Xít (tấn STx) = Than xít STx × (Xít (tấn) ÷ Than xít (tấn)) của Nơi chuyển đến trong tháng.
export const xitCoefficientConfig: CatalogConfig = {
  basePath: "/xit-coefficients",
  title: "Hệ số xít",
  nounPhrase: "hệ số xít",
  breadcrumb: ["Danh mục", "Thống kê sản lượng"],
  searchPlaceholder: "Tìm kiếm theo thời gian, nơi chuyển đến",
  description: "Theo tháng, theo Nơi chuyển đến (sàng tuyển): Hệ số xít = Xít (tấn) ÷ Than xít (tấn). Dùng tính Xít (tấn ST1/ST2) ở Nhập liệu Khai thác than.",
  uniqueCodeKey: null,
  labelKey: "period",
  fields: [
    { key: "period", label: "Thời gian", required: true, type: "monthRange", placeholder: "MM/yyyy - MM/yyyy", width: "min-w-[330px]" },
    { key: "unloadingPointId", label: "Nơi chuyển đến", required: true, type: "select", optionsPath: "/unloading-points", width: "min-w-[180px]" },
    { key: "slot", label: "Cột", required: true, type: "select", options: [{ value: "ST1", label: "ST1" }, { value: "ST2", label: "ST2" }], width: "min-w-[100px]" },
    { key: "xitTon", label: "Xít (tấn)", required: true, type: "number", width: "min-w-[130px]" },
    { key: "coalXitTon", label: "Than xít (tấn)", required: true, type: "number", width: "min-w-[140px]" },
    { key: "ratio", label: "Hệ số xít", type: "number", readOnly: true, width: "min-w-[120px]" },
    { key: "note", label: "Ghi chú", type: "text", width: "min-w-[200px]" },
  ],
};

// Sheet ĐẤT cột "định mức ca" = VLOOKUP(Máy xúc, bảng định mức).
export const shiftNormConfig: CatalogConfig = {
  basePath: "/shift-norms",
  title: "Định mức ca theo máy xúc",
  nounPhrase: "định mức ca",
  breadcrumb: ["Danh mục", "Thống kê sản lượng"],
  searchPlaceholder: "Tìm kiếm theo thời gian, máy xúc",
  description: "Theo tháng, theo Máy xúc. Hiện ở cột Định mức ca của Nhập liệu Khai thác đất.",
  uniqueCodeKey: null,
  labelKey: "period",
  fields: [
    { key: "period", label: "Thời gian", required: true, type: "monthRange", placeholder: "MM/yyyy - MM/yyyy", width: "min-w-[330px]" },
    { key: "excavatorId", label: "Máy xúc", required: true, type: "select", optionsPath: "/devices", optionsParams: { categoryGroup: "MAY" }, width: "min-w-[150px]" },
    { key: "norm", label: "Định mức ca", required: true, type: "number", width: "min-w-[140px]" },
    { key: "note", label: "Ghi chú", type: "text", width: "min-w-[200px]" },
  ],
};

// Thay hằng số sheet ĐẤT (Book3.xlsx): Tấn DDLT = Tổng m3 × T1 (2,282); TD.Tấn ĐLT = Td.Tổng m3 × U1 (2,284) — Excel áp cho KC.SPNT, SPNT.
export const ddltCoefficientConfig: CatalogConfig = {
  basePath: "/ddlt-coefficients",
  title: "Hệ số tấn DDLT",
  nounPhrase: "hệ số tấn DDLT",
  breadcrumb: ["Danh mục", "Thống kê sản lượng"],
  searchPlaceholder: "Tìm kiếm theo thời gian, chủng loại hàng",
  description: "Theo tháng, theo Chủng loại hàng (đất đá lẫn than): Tấn DDLT = Tổng m3 × Hệ số Tấn DDLT; TD.Tấn ĐLT = Td.Tổng m3 × Hệ số TD.Tấn ĐLT. Hàng không khai = 0.",
  uniqueCodeKey: null,
  labelKey: "period",
  fields: [
    { key: "period", label: "Thời gian", required: true, type: "monthRange", placeholder: "MM/yyyy - MM/yyyy", width: "min-w-[330px]" },
    { key: "cargoTypeId", label: "Chủng loại hàng", required: true, type: "select", optionsPath: "/cargo-types", width: "min-w-[180px]" },
    { key: "tonFactor", label: "Hệ số Tấn DDLT", required: true, type: "number", width: "min-w-[150px]" },
    { key: "surveyTonFactor", label: "Hệ số TD.Tấn ĐLT", required: true, type: "number", width: "min-w-[160px]" },
    { key: "note", label: "Ghi chú", type: "text", width: "min-w-[200px]" },
  ],
};

/**
 * Năng suất xúc (966) — 2026-12-27 (chủ dự án, theo bảng Excel): mỗi dòng một Chủng loại máy xúc (Gầu xúc m³ lấy theo chủng loại),
 * năng suất theo Hạng máy A / B / C (m³/ca) và Đơn giá tương ứng DG_A / DG_B / DG_C (đồng/m³). Theo thời gian (khoảng tháng).
 */
export const excavatorProductivity966Config: CatalogConfig = {
  basePath: "/excavator-productivities-966",
  title: "Năng suất xúc (966)",
  nounPhrase: "năng suất xúc",
  breadcrumb: ["Danh mục", "Thống kê sản lượng"],
  searchPlaceholder: "Tìm kiếm theo thời gian, chủng loại máy xúc",
  description: "Theo thời gian, theo Chủng loại máy xúc: năng suất (m³/ca) và đơn giá (đồng/m³) theo Hạng máy A / B / C.",
  uniqueCodeKey: null,
  labelKey: "period",
  commonKeys: ["period"], // Thời gian nhập chung MỘT lần ở trên bảng Thêm mới (không còn là cột, không có trong Nhập liệu thông minh)
  fields: [
    { key: "period", label: "Thời gian", required: true, type: "monthRange", placeholder: "MM/yyyy - MM/yyyy", width: "min-w-[330px]" },
    { key: "excavatorTypeId", label: "Chủng loại máy xúc", required: true, type: "select", optionsPath: "/excavator-types", width: "min-w-[190px]" },
    { key: "bucketCapacity", label: "Gầu xúc (m³)", type: "number", readOnly: true, derived: { parts: [{ fromKey: "excavatorTypeId", field: "bucketCapacity" }], keepExisting: true }, width: "min-w-[130px]" },
    { key: "productivityA", label: "Hạng A (m³/ca)", type: "number", width: "min-w-[130px]" },
    { key: "productivityB", label: "Hạng B (m³/ca)", type: "number", width: "min-w-[130px]" },
    { key: "productivityC", label: "Hạng C (m³/ca)", type: "number", width: "min-w-[130px]" },
    { key: "priceA", label: "DG_A (đ/m³)", type: "number", width: "min-w-[120px]" },
    { key: "priceB", label: "DG_B (đ/m³)", type: "number", width: "min-w-[120px]" },
    { key: "priceC", label: "DG_C (đ/m³)", type: "number", width: "min-w-[120px]" },
    { key: "note", label: "Ghi chú", type: "text", width: "min-w-[200px]" },
  ],
};
