// Menu của phần mềm Thống kê (THONGKE-CAOSON) hiển thị trong header Điều phối.
//
// `to` là đường dẫn BÊN TRONG ứng dụng Thống kê (không có tiền tố) — lấy từ
// THONGKE-CAOSON/frontend/src/constants/routes.ts và layouts/catalog-menu.ts.
// Khi Thống kê thêm/đổi route thì sửa ở đây cho khớp. Điều phối chỉ chứa
// trang nhúng `/tk/*` -> khung iframe `/thong-ke/*`, không biết nội dung trang.
//
// Mỗi mục gắn với 1 `module` phân quyền (khớp Backend/config/modules.js): người đã được cấu hình quyền mới chỉ
// thấy mục mình có quyền Xem; người chưa cấu hình thấy theo vai trò cũ (admin/manager/dispatcher).

import { allowModule } from "../permissions/access";

export interface TkMenuItem {
  text: string;
  to: string;
  /** khoá module phân quyền */
  module: string;
  /** trang riêng của Điều phối (không phải trang nhúng /tk/...); mặc định tkPageRoute(to) */
  route?: string;
  /** hiện khi có quyền Xem ở BẤT KỲ module nào trong danh sách (mặc định chỉ `module`) */
  anyModule?: string[];
}

export interface TkMenuGroup {
  label: string;
  items: TkMenuItem[];
}

const TK_LEGACY_ROLES = ["admin", "manager", "dispatcher"] as const;
/** Nhóm do Điều phối quản lý hẳn (phòng ban, chức vụ, nhân viên, công việc, biện pháp an toàn). */
const UNIT_GROUP_LABEL = "Đơn vị";

/** Thứ tự nhóm trong menu Danh mục gộp (nhóm rỗng sau khi lọc quyền bị bỏ). */
const MERGED_GROUP_ORDER = [
  "Loại hàng",
  "Vị trí",
  "Thiết bị",
  "Số Trắc địa",
  UNIT_GROUP_LABEL,
  "Danh mục khác",
] as const;

// Các mục cấp cao nhất (không nằm trong nhóm danh mục).
export const TK_TOP_ITEMS: TkMenuItem[] = [
  // Dashboard sản lượng (2026-12-05, chủ dự án: "thêm menu Dashboard … Lấy thông tin từ sản lượng thống kê lên"):
  // cùng quyền Xem với Sản lượng thống kê; đứng ĐẦU menu (thay chỗ "Tổng quan" đã bỏ ở 6883)
  { text: "Dashboard", to: "/bao-cao/dashboard", module: "tk-stat-report" },
  // 2026-12-09 (chủ dự án: "group chung vào 1 menu to Nhập liệu sản lượng"): các mục Nhập liệu gom thành MỘT menu — xem TK_ENTRY_ITEMS
  { text: "Nhập liệu Khai thác", to: "/nhap-lieu/khai-thac", module: "tk-entry-mining" },
  { text: "Nhập liệu Vận tải (Nội bộ)", to: "/nhap-lieu/van-tai", module: "tk-entry-transport" },
  { text: "Nhập liệu Vận tải (Thuê ngoài)", to: "/nhap-lieu/thue-ngoai-van-tai", module: "tk-entry-transport-outsourced" }, // 2026-12-28
  { text: "Nhập liệu Sàng tuyển tiêu thụ", to: "/nhap-lieu/sang-tuyen-tieu-thu", module: "tk-entry-screening" },
  { text: "Nhập liệu Công trường Khoan", to: "/nhap-lieu/khoan", module: "tk-entry-drilling" },
  { text: "Nhập liệu Cơ khí cầu đường", to: "/nhap-lieu/co-khi-cau-duong", module: "tk-entry-mechanical" },
  // 2026-12-19 (chủ dự án: "Thẻ kho than ở phần Báo cáo nhé"): Thẻ kho than nằm trong menu Báo cáo — xem TK_REPORT_ITEMS
  { text: "Thẻ kho than", to: "/nhap-lieu/the-kho", module: "tk-entry-inventory" },
  // "Định mức nhiên liệu" và "Áp Trắc địa" nay nằm TRONG menu Danh mục (nhóm Thiết bị / Số Trắc địa) — chủ dự án chốt 2026-11-09.
  { text: "Đối chiếu", to: "/nhap-lieu/doi-chieu", module: "tk-reconciliation" },
  // Trang 2 tab (Sản lượng thống kê | Báo chuyến) — xem pages/thongke/OutputStats.tsx
  {
    text: "Thống kê sản lượng",
    to: "/bao-cao/thong-ke",
    module: "tk-stat-report",
    route: "/thong-ke-san-luong",
    anyModule: ["tk-stat-report", "tk-trip-report"],
  },
  // 2026-12-19 (chủ dự án: "Đưa thành một mục riêng báo cáo thống kê"): 13 biểu mẫu Bảng 5 HĐ 9197 là MỘT mục menu riêng,
  // đứng ngoài nhóm "Báo cáo" (Đầu báo cáo + Thẻ kho than giữ nguyên). Danh sách thư mục nằm trong trang Thống kê.
  // 2026-12-20 (chủ dự án: "Bỏ menu báo cáo thống kê đi" … "đưa hết vào Đầu báo cáo. Và chia thư mục ra"): không còn mục
  // "Báo cáo thống kê" — các biểu (thư mục I–IV) nằm trong màn Đầu báo cáo của Thống kê. Quyền API tk-stat-bc vẫn giữ.
  // 2026-12-11 (chủ dự án: "Tạo menu Báo cáo cho tôi, để tôi tạo các đầu báo cáo")
  { text: "Đầu báo cáo", to: "/bao-cao/dau-bao-cao", module: "tk-report-heads" },
];

// Nhóm "Danh mục" của Thống kê — danh mục gốc dùng chung, Điều phối chỉ giữ bản sao chỉ-đọc.
// KHÔNG gồm Phòng ban / Chức vụ / Tài khoản: ba mục này Điều phối quản lý hẳn (kèm phân quyền).
// Bố cục nhóm/thứ tự do chủ dự án chốt 2026-11-09 (xem MERGED_GROUP_ORDER bên dưới cho thứ tự nhóm).
export const TK_CATALOG_GROUPS: TkMenuGroup[] = [
  {
    label: "Loại hàng",
    items: [
      { text: "Chủng loại hàng", to: "/danh-muc/chung-loai-hang", module: "tk-cargo-types" },
      { text: "Nhóm chủng loại hàng", to: "/danh-muc/nhom-chung-loai-hang", module: "tk-cargo-groups" },
      { text: "Phân loại", to: "/danh-muc/phan-loai", module: "tk-classifications" },
      { text: "Ký hiệu bùn", to: "/danh-muc/ky-hieu-bun", module: "tk-mud-marks" },
      { text: "Sản phẩm nghiệm thu", to: "/danh-muc/san-pham-nghiem-thu", module: "tk-acceptance-products" },
      { text: "TTL CLH", to: "/danh-muc/ttl-clh", module: "tk-ttl-clh" },
      { text: "CLH mẫu 5a", to: "/danh-muc/clh-mau-5a", module: "tk-clh-mau-5a" },
      { text: "CLH mẫu 4a", to: "/danh-muc/clh-mau-4a", module: "tk-clh-mau-4a" },
      { text: "Mô hình", to: "/danh-muc/mo-hinh", module: "tk-model-periods" },
      { text: "Tỷ trọng", to: "/danh-muc/ty-trong", module: "tk-density" },
    ],
  },
  {
    label: "Vị trí",
    items: [
      { text: "Nơi nhận tải / Vị trí xuất", to: "/danh-muc/noi-nhan-tai", module: "tk-receiving-points" },
      { text: "Nơi dỡ tải / Vị trí nhập", to: "/danh-muc/noi-do-tai", module: "tk-unloading-points" },
      { text: "Nơi chất tải", to: "/danh-muc/noi-chat-tai", module: "tk-pickup-points" },
      { text: "Vị trí khoan", to: "/danh-muc/vi-tri-khoan", module: "tk-drilling-points" },
      { text: "Khu vực xúc", to: "/danh-muc/khu-vuc-xuc", module: "tk-excavation-areas" },
      { text: "Nhóm vỉa", to: "/danh-muc/nhom-via", module: "tk-seam-groups" },
      { text: "Nhóm kho xuất", to: "/danh-muc/nhom-kho-xuat", module: "tk-warehouse-export-groups" },
      { text: "Nhóm kho nhập", to: "/danh-muc/nhom-kho-nhap", module: "tk-warehouse-import-groups" },
      { text: "Tầng nhập", to: "/danh-muc/tang-nhap", module: "tk-import-floors" },
    ],
  },
  {
    label: "Thiết bị",
    items: [
      { text: "Xe", to: "/danh-muc/thong-tin-xe", module: "tk-devices-vehicle" },
      { text: "Máy", to: "/danh-muc/thong-tin-may", module: "tk-devices-machine" },
      { text: "Chủng loại xe", to: "/danh-muc/chung-loai-xe", module: "tk-vehicle-types" },
      { text: "Chủng loại xe (NL)", to: "/danh-muc/chung-loai-xe-nl", module: "tk-fuel-classes" },
      { text: "Chủng loại máy", to: "/danh-muc/chung-loai-may", module: "tk-machine-types" },
      { text: "Chủng loại máy xúc", to: "/danh-muc/chung-loai-may-xuc", module: "tk-excavator-types" },
      { text: "Năng suất xúc (966)", to: "/danh-muc/nang-suat-xuc-966", module: "tk-excavator-productivity-966" }, // 2026-12-27
      { text: "Hạng xe/máy", to: "/danh-muc/hang-xe", module: "tk-vehicle-ranks" },
      { text: "Hạng xe theo thời gian", to: "/danh-muc/hang-xe-theo-thoi-gian", module: "tk-vehicle-rank-periods" }, // 2026-12-24
      { text: "Nhóm hạng xe/máy", to: "/danh-muc/nhom-hang-xe", module: "tk-vehicle-rank-groups" },
      { text: "Năng suất xe (3305)", to: "/danh-muc/nang-suat-xe", module: "tk-matrix-996" },
      { text: "Năng suất xe (966)", to: "/danh-muc/nang-suat-xe-966", module: "tk-matrix-966" },
      { text: "Định mức nhiên liệu", to: "/danh-muc/dinh-muc-nhien-lieu", module: "tk-fuel-norm" },
    ],
  },
  {
    label: "Số Trắc địa",
    items: [
      { text: "STD (Đất CN)", to: "/danh-muc/std-dat-cn", module: "tk-std-industrial" },
      { text: "STD (Đất SX/Than SX)", to: "/danh-muc/std-dat-sx-than-sx", module: "tk-std-production" },
      { text: "Áp Trắc địa", to: "/danh-muc/ap-tracdia", module: "tk-survey" },
      { text: "Áp Tkm", to: "/danh-muc/ap-tkm", module: "tk-survey-tkm" }, // 2026-12-28, cùng quyền dữ liệu với Áp Trắc địa
    ],
  },
  {
    label: "Danh mục khác",
    items: [
      { text: "Hệ số điều chỉnh", to: "/danh-muc/he-so", module: "tk-coefficients" },
      { text: "Hệ số than nhập kho", to: "/danh-muc/he-so-than", module: "tk-coal-coefficients" }, // 2026-12-24 đổi tên
      { text: "Hệ số đá thải", to: "/danh-muc/he-so-da-thai", module: "tk-waste-rock-coefficients" },
      { text: "Hệ số trừ đá", to: "/danh-muc/he-so-tru-da", module: "tk-rock-deduction-coefficients" }, // 2026-12-24
      { text: "Hệ số xít", to: "/danh-muc/he-so-xit", module: "tk-xit-coefficients" },
      { text: "Định mức ca theo máy xúc", to: "/danh-muc/dinh-muc-ca", module: "tk-shift-norms" },
      { text: "Hệ số tấn DDLT", to: "/danh-muc/he-so-tan-ddlt", module: "tk-ddlt-coefficients" },
      { text: "Hệ số ĐMNL theo mùa", to: "/danh-muc/he-so-dmnl-mua", module: "tk-fuel-season-factors" },
      { text: "Hệ số ĐMNL theo hạng xe", to: "/danh-muc/he-so-dmnl-hang-xe", module: "tk-fuel-rank-factors" },
      { text: "Hệ số ĐMNL theo cải tạo ben", to: "/danh-muc/he-so-dmnl-cai-tao-ben", module: "tk-fuel-renovation-factors" },
      { text: "Hệ số Than (CN-NK)", to: "/danh-muc/he-so-than-cn-nk", module: "tk-fuel-coal-factors" },
      { text: "HSDML", to: "/danh-muc/he-so-hsdml", module: "tk-fuel-hsdml-factors" }, // 2026-12-28
      { text: "Hệ số BSNL", to: "/danh-muc/he-so-bsnl", module: "tk-fuel-bsnl-factors" },
      { text: "Hệ số điều chỉnh DMNL", to: "/danh-muc/hs-dieu-chinh-nldm", module: "tk-matrix-nldm" },
      { text: "Hậu tố", to: "/danh-muc/hau-to", module: "tk-suffixes" },
    ],
  },
  // Chuyển từ "Danh mục khác" sang nhóm Đơn vị theo yêu cầu 2026-11-24; đứng SAU các mục Điều phối (xem buildMergedCatalog).
  {
    label: UNIT_GROUP_LABEL,
    items: [
      { text: "Ca làm việc", to: "/danh-muc/ca-lam-viec", module: "tk-shifts" },
      { text: "Kỳ báo cáo", to: "/danh-muc/ky-bao-cao", module: "tk-report-periods" },
    ],
  },
];

/** Đường dẫn trang Điều phối chứa khung nhúng của 1 trang Thống kê. */
export const TK_ROUTE_PREFIX = "/tk";
export const tkPageRoute = (to: string) => `${TK_ROUTE_PREFIX}${to}`;

/** Đường dẫn ứng dụng Thống kê thật (reverse proxy) dùng làm src của iframe. */
export const TK_APP_PREFIX = "/thong-ke";

/**
 * Các đường dẫn danh mục Điều phối đã chuyển sang Thống kê (ẩn khỏi menu cũ khi nhúng). Phòng ban và Chức vụ
 * KHÔNG còn trong danh sách: Điều phối quản lý hẳn hai danh mục này.
 */
export const CATALOG_PATHS_MOVED_TO_TK = ["/shifts", "/deviceTypes", "/deviceModels"];

// ---------------------------------------------------------------------------
// Bố cục menu khi nhúng (giống PM Thống kê): các mục Thống kê nằm NGOÀI thanh
// menu; "Danh mục" của Thống kê GỘP CHUNG với "Danh mục" của Điều phối thành
// MỘT menu "Danh mục" duy nhất.
//
// Thanh menu: Tổng quan | Lệnh sản xuất | [Công việc của tôi] |
//   Nhập liệu Khai thác | Nhập liệu Vận tải | DANH MỤC (gộp, gồm Định mức nhiên liệu và Áp Trắc địa) |
//   Đối chiếu | Thống kê sản lượng | Báo cáo | Hệ thống
// ---------------------------------------------------------------------------

/** Ký duyệt báo cáo (2026-12-27): ai dùng được Thống kê đều thấy — máy chủ chỉ trả biên bản gửi cho / do chính họ trình. */
export const TK_SIGN_ITEM = { text: "Ký duyệt", to: "/bao-cao/ky-duyet" };

/** Mục Thống kê đứng TRƯỚC menu Danh mục (theo thứ tự thanh menu của PM Thống kê). */
export const TK_NAV_BEFORE_CATALOG: TkMenuItem[] = TK_TOP_ITEMS.filter((i) => ["/bao-cao/dashboard"].includes(i.to));

/** Tên menu gom các màn Nhập liệu (2026-12-09, chủ dự án: "group chung vào 1 menu to Nhập liệu sản lượng"). */
export const TK_ENTRY_MENU_LABEL = "Nhập liệu sản lượng";
/** Các màn Nhập liệu nằm trong menu "Nhập liệu sản lượng" (đứng sau Dashboard, trước Danh mục). */
export const TK_ENTRY_ITEMS: TkMenuItem[] = TK_TOP_ITEMS.filter((i) => i.to.startsWith("/nhap-lieu/") && i.module.startsWith("tk-entry-") && i.module !== "tk-entry-inventory");

/** Tên menu Báo cáo (2026-12-19): gom "Đầu báo cáo" (từ 2026-12-20 gồm cả các biểu thư mục I–IV) và "Thẻ kho than". */
export const TK_REPORT_MENU_LABEL = "Báo cáo";
export const TK_REPORT_ITEMS: TkMenuItem[] = [
  ...TK_TOP_ITEMS.filter((i) => i.module === "tk-report-heads"),
  ...TK_TOP_ITEMS.filter((i) => i.module === "tk-entry-inventory"),
];
// "Thống kê sản lượng" đứng ngoài thanh menu, mở trang có 2 tab: "Thống kê sản lượng" (báo cáo thống kê) và
// "Báo chuyến" (xem pages/thongke/OutputStats.tsx).
export const TK_OUTPUT_ROUTE = "/thong-ke-san-luong";
export const TK_OUTPUT_TABS = [
  { key: "san-luong", label: "Thống kê sản lượng", to: "/bao-cao/thong-ke", module: "tk-stat-report" },
  { key: "bao-chuyen", label: "Báo chuyến", to: "/nhap-lieu/bao-chuyen", module: "tk-trip-report" },
] as const;
export const TK_REPORT_MODULE = "tk-stat-report";
/** Mục Thống kê đứng SAU menu Danh mục. */
export const TK_NAV_AFTER_CATALOG: TkMenuItem[] = TK_TOP_ITEMS.filter((i) => !TK_NAV_BEFORE_CATALOG.includes(i) && !TK_ENTRY_ITEMS.includes(i) && !TK_REPORT_ITEMS.includes(i));

export interface MergedCatalogItem {
  text: string;
  /** đường dẫn đích trong ứng dụng Điều phối (đã gồm tiền tố /tk với trang Thống kê) */
  path: string;
  source: "thongke" | "dieuphoi";
  module: string;
}

export interface MergedCatalogGroup {
  label: string;
  items: MergedCatalogItem[];
}

interface DpmmCatalogItem {
  text: string;
  path: string;
  module: string;
  /** vai trò Điều phối được thấy mục này khi người dùng CHƯA được cấu hình quyền mới (hành vi cũ) */
  roles: readonly string[];
}

const ADM = ["admin", "manager"] as const;
const ADM_DISP = ["admin", "manager", "dispatcher"] as const;

/**
 * Các mục danh mục do ĐIỀU PHỐI quản lý, xếp theo nhóm (khoá = tên nhóm). Bố cục chốt 2026-11-09:
 *  - nhóm "Đơn vị": Phòng ban, Chức vụ, Nhân viên, Công việc, Biện pháp an toàn;
 *  - các mục vận hành trùng tên với mục Thống kê (Vật liệu, Điểm đổ tải, Xe/Máy trạng thái vị trí, Cung độ, Mô hình xe)
 *    không có trong bố cục chốt nên gom tạm xuống nhóm cuối, nhãn ghi "(Điều phối)" để không nhầm.
 */
const DPMM_GROUP_ITEMS: Record<string, DpmmCatalogItem[]> = {
  [UNIT_GROUP_LABEL]: [
    { text: "Phòng ban", path: "/departments", module: "departments", roles: ADM_DISP },
    { text: "Chức danh", path: "/positions", module: "positions", roles: ADM },
    { text: "Chức vụ", path: "/official-positions", module: "official-positions", roles: ADM },
    { text: "Nhân viên", path: "/users", module: "users", roles: ADM_DISP },
    { text: "Công việc", path: "/jobs", module: "jobs", roles: ADM },
    { text: "Biện pháp an toàn", path: "/safetyMeasures", module: "safety-measures", roles: ADM },
  ],
};

const dpmmItem = (i: DpmmCatalogItem): MergedCatalogItem => ({
  text: i.text,
  path: i.path,
  module: i.module,
  source: "dieuphoi",
});

/**
 * Menu "Danh mục" gộp, đã lọc theo quyền của người dùng (`user`: kết quả /auth/me gồm role, permissionMode,
 * permissions). Nhóm rỗng bị bỏ. Thứ tự nhóm theo MERGED_GROUP_ORDER; trong mỗi nhóm mục Thống kê đứng trước,
 * mục Điều phối đứng sau.
 */
export function buildMergedCatalog(user: any): MergedCatalogGroup[] {
  const groups: MergedCatalogGroup[] = MERGED_GROUP_ORDER.map((label) => {
    const tk: MergedCatalogItem[] = (TK_CATALOG_GROUPS.find((g) => g.label === label)?.items ?? [])
      .filter((i) => allowModule(user, i.module, TK_LEGACY_ROLES))
      .map((i) => ({ text: i.text, path: tkPageRoute(i.to), source: "thongke" as const, module: i.module }));
    const dp: MergedCatalogItem[] = (DPMM_GROUP_ITEMS[label] ?? [])
      .filter((i) => allowModule(user, i.module, i.roles))
      .map(dpmmItem);
    // Nhóm Đơn vị: mục Điều phối (Phòng ban, Chức danh, ...) đứng trước, Ca làm việc / Kỳ báo cáo của Thống kê đứng sau.
    return { label, items: label === UNIT_GROUP_LABEL ? [...dp, ...tk] : [...tk, ...dp] };
  });
  return groups.filter((g) => g.items.length > 0);
}

/** Có thấy mục Thống kê `module` không (menu ngoài thanh menu và tab Báo cáo thống kê). */
export const canSeeTkModule = (user: any, module: string) => allowModule(user, module, TK_LEGACY_ROLES);

/** Có thấy mục menu `item` không (theo `anyModule` nếu có, không thì theo `module`). */
export const canSeeTkItem = (user: any, item: TkMenuItem) =>
  (item.anyModule || [item.module]).some((m) => canSeeTkModule(user, m));

/**
 * Trang mở đầu khi "Tổng quan" bị ẩn (VITE_HIDE_MODULES, xem config/features.ts): mục Thống kê đầu tiên người dùng thấy
 * trên menu, không có thì mục Danh mục đầu tiên, cuối cùng là Thông báo (ai cũng mở được).
 */
export function firstMenuPath(user: any): string {
  const tk = [...TK_NAV_BEFORE_CATALOG, ...TK_ENTRY_ITEMS, ...TK_NAV_AFTER_CATALOG, ...TK_REPORT_ITEMS].find((i) => canSeeTkItem(user, i));
  if (tk) return tk.route ?? tkPageRoute(tk.to);
  return buildMergedCatalog(user)[0]?.items[0]?.path ?? "/notifications";
}

/** Có thấy ít nhất một màn Thống kê không (dùng để quyết định hiện khung nhúng). */
export const canSeeThongKe = (user: any) =>
  [...TK_TOP_ITEMS, ...TK_CATALOG_GROUPS.flatMap((g) => g.items)].some((i) => canSeeTkItem(user, i));
