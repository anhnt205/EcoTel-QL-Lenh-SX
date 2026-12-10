// Danh sách MODULE (chức năng) dùng cho phân quyền theo Phòng ban -> Chức vụ -> Cán bộ.
//
//  - Phòng ban chọn module nào được NHÌN THẤY (Department.allowedModules).
//  - Chức vụ thuộc 1 phòng ban, tick C/R/U/D cho từng module trong phạm vi phòng ban (Position.permissions).
//  - Cán bộ ăn theo chức vụ; bật "quyền riêng" thì chỉnh C/R/U/D riêng (User.customPermissions + permissions).
//
// Mỗi module = 1 mục trên menu / 1 màn hình. Module `tk-*` là các màn của phần mềm Thống kê: quyền của chúng
// được đổi thành quyền theo resource của Thống kê khi cấp token (xem services/tkToken.js), `tk` liệt kê các
// resource của Thống kê mà module đó điều khiển.
//
// `legacy`: vai trò được thấy module khi người dùng CHƯA được cấu hình quyền mới — giữ đúng hành vi cũ của
// menu theo 4 vai trò (admin/manager/dispatcher/employee). Người chưa cấu hình luôn chạy theo bảng này.

const ADM = ["admin", "manager"];
const ADM_DISP = ["admin", "manager", "dispatcher"];
const ALL = ["admin", "manager", "dispatcher", "employee"];

const G_OPS = "Điều hành";
const G_TK_ENTRY = "Thống kê — nhập liệu & báo cáo";
const G_MATERIAL = "Danh mục — Vật liệu, hàng hoá";
const G_LOCATION = "Danh mục — Vị trí";
const G_DEVICE = "Danh mục — Thiết bị";
const G_STD = "Danh mục — Số trắc địa (STD)";
const G_OTHER = "Danh mục — Khác";
const G_SYSTEM = "Danh mục — Hệ thống";
const G_DPMM = "Giao ca & vận hành (Điều phối)";

const m = (key, label, group, legacy, tk) => ({ key, label, group, legacy, ...(tk ? { tk } : {}) });

const MODULES = [
  // --- Điều hành ---
  m("dashboard", "Tổng quan", G_OPS, ALL),
  m("orders", "Lệnh sản xuất", G_OPS, ALL),
  m("my-tasks", "Công việc của tôi", G_OPS, ["manager"]),
  m("reports", "Tổng hợp báo cáo", G_OPS, ADM_DISP),
  m("system", "Hệ thống", G_OPS, ["admin"]),

  // --- Thống kê: nhập liệu & báo cáo ---
  m("tk-entry-mining", "Nhập liệu Khai thác", G_TK_ENTRY, ADM_DISP, ["excavation-reports"]),
  m("tk-entry-transport", "Nhập liệu Vận tải", G_TK_ENTRY, ADM_DISP, ["transport-reports"]),
  m("tk-entry-screening", "Nhập liệu Sàng tuyển tiêu thụ", G_TK_ENTRY, ADM_DISP, ["entry-sang-tuyen"]),
  m("tk-entry-drilling", "Nhập liệu Công trường Khoan", G_TK_ENTRY, ADM_DISP, ["entry-khoan"]),
  m("tk-entry-mechanical", "Nhập liệu Cơ khí cầu đường", G_TK_ENTRY, ADM_DISP, ["entry-co-khi"]),
  m("tk-reconciliation", "Đối chiếu", G_TK_ENTRY, ADM_DISP, ["reconciliation"]),
  m("tk-fuel-norm", "Định mức nhiên liệu", G_TK_ENTRY, ADM_DISP, ["matrix-catalogs"]),
  m("tk-survey", "Áp Trắc Địa", G_TK_ENTRY, ADM_DISP, ["production"]),
  m("tk-stat-report", "Sản lượng thống kê (tính sản lượng, chốt kỳ)", G_TK_ENTRY, ADM_DISP, ["production", "report-periods"]),
  m("tk-trip-report", "Báo chuyến", G_TK_ENTRY, ADM_DISP, ["reconciliation"]),
  m("tk-report-heads", "Báo cáo (đầu báo cáo)", G_TK_ENTRY, ADM_DISP, ["report-heads"]),

  // --- Danh mục: Vật liệu, hàng hoá ---
  m("tk-cargo-types", "Chủng loại hàng", G_MATERIAL, ADM_DISP, ["cargo-types"]),
  m("tk-cargo-groups", "Nhóm chủng loại hàng", G_MATERIAL, ADM_DISP, ["cargo-groups"]),
  m("tk-classifications", "Phân loại", G_MATERIAL, ADM_DISP, ["classifications"]),
  m("tk-mud-marks", "Ký hiệu bùn", G_MATERIAL, ADM_DISP, ["mud-marks"]),
  m("tk-acceptance-products", "Sản phẩm nghiệm thu", G_MATERIAL, ADM_DISP, ["acceptance-products"]),
  m("materials", "Vật liệu — tỷ trọng (Điều phối)", G_MATERIAL, ADM),

  // --- Danh mục: Vị trí ---
  m("tk-receiving-points", "Nơi nhận tải / Vị trí xuất", G_LOCATION, ADM_DISP, ["receiving-points"]),
  m("tk-unloading-points", "Nơi dỡ tải / Vị trí nhập", G_LOCATION, ADM_DISP, ["unloading-points"]),
  m("tk-pickup-points", "Nơi chất tải", G_LOCATION, ADM_DISP, ["pickup-points"]),
  m("tk-drilling-points", "Vị trí khoan", G_LOCATION, ADM_DISP, ["drilling-points"]),
  m("tk-excavation-areas", "Khu vực xúc", G_LOCATION, ADM_DISP, ["excavation-areas"]),
  m("tk-warehouse-export-groups", "Nhóm kho xuất", G_LOCATION, ADM_DISP, ["warehouse-export-groups"]),
  m("tk-warehouse-import-groups", "Nhóm kho nhập", G_LOCATION, ADM_DISP, ["warehouse-import-groups"]),
  m("tk-import-floors", "Tầng nhập", G_LOCATION, ADM_DISP, ["import-floors"]),
  m("locations", "Điểm đổ tải — khoảng cách, toạ độ (Điều phối)", G_LOCATION, ADM),

  // --- Danh mục: Thiết bị ---
  m("tk-devices-vehicle", "Thông tin xe", G_DEVICE, ADM_DISP, ["devices"]),
  m("tk-devices-machine", "Thông tin máy", G_DEVICE, ADM_DISP, ["devices"]),
  m("tk-vehicle-types", "Chủng loại xe", G_DEVICE, ADM_DISP, ["vehicle-types"]),
  // Đưa lại vào menu (2026-11-23); quyền đọc "vehicle-fuel-classes" cũng cấp cho ô chọn Chủng loại xe (NL) ở Xe, ĐMNL, Mô hình.
  m("tk-fuel-classes", "Chủng loại xe (NL)", G_DEVICE, ADM_DISP, ["vehicle-fuel-classes"]),
  m("tk-machine-types", "Chủng loại máy", G_DEVICE, ADM_DISP, ["machine-types"]),
  m("tk-excavator-types", "Chủng loại máy xúc", G_DEVICE, ADM_DISP, ["excavator-types"]),
  m("tk-vehicle-rank-groups", "Nhóm hạng xe/máy", G_DEVICE, ADM_DISP, ["vehicle-rank-groups"]),
  m("tk-vehicle-ranks", "Hạng xe/máy", G_DEVICE, ADM_DISP, ["vehicle-ranks"]),
  m("device-vehicles", "Xe — trạng thái, vị trí (Điều phối)", G_DEVICE, ADM_DISP),
  m("device-machines", "Máy — trạng thái, vị trí (Điều phối)", G_DEVICE, ADM_DISP),

  // --- Danh mục: STD ---
  m("tk-std-industrial", "STD (Đất CN)", G_STD, ADM_DISP, ["survey-standards"]),
  m("tk-std-production", "STD (Đất SX/Than SX)", G_STD, ADM_DISP, ["survey-standards"]),

  // --- Danh mục: Khác ---
  m("tk-ttl-clh", "TTL CLH", G_OTHER, ADM_DISP, ["ttl-clh-items"]),
  m("tk-seam-groups", "Nhóm vỉa", G_OTHER, ADM_DISP, ["seam-groups"]),
  m("tk-coefficients", "Hệ số", G_OTHER, ADM_DISP, ["coefficients"]),
  m("tk-coal-coefficients", "Hệ số Than TKE trừ đá / KCS", G_OTHER, ADM_DISP, ["coal-coefficients"]),
  m("tk-waste-rock-coefficients", "Hệ số đá thải", G_OTHER, ADM_DISP, ["waste-rock-coefficients"]),
  // 2026-11-30 (chủ dự án): 3 danh mục cho form Nhập liệu Khai thác tự tính
  m("tk-xit-coefficients", "Hệ số xít", G_OTHER, ADM_DISP, ["xit-coefficients"]),
  m("tk-mud-split-coefficients", "Hệ số tách bùn theo xe", G_OTHER, ADM_DISP, ["mud-split-coefficients"]),
  m("tk-shift-norms", "Định mức ca theo máy xúc", G_OTHER, ADM_DISP, ["shift-norms"]),
  m("tk-ddlt-coefficients", "Hệ số tấn DDLT", G_OTHER, ADM_DISP, ["ddlt-coefficients"]),
  m("tk-fuel-season-factors", "Hệ số ĐMNL theo mùa", G_OTHER, ADM_DISP, ["fuel-season-factors"]),
  m("tk-fuel-rank-factors", "Hệ số ĐMNL theo hạng xe", G_OTHER, ADM_DISP, ["fuel-rank-factors"]),
  m("tk-fuel-renovation-factors", "Hệ số ĐMNL theo cải tạo ben", G_OTHER, ADM_DISP, ["fuel-renovation-factors"]),
  m("tk-fuel-coal-factors", "Hệ số Than (CN-NK)", G_OTHER, ADM_DISP, ["fuel-coal-factors"]),
  m("tk-fuel-bsnl-factors", "Hệ số BSNL", G_OTHER, ADM_DISP, ["fuel-bsnl-factors"]),
  m("tk-report-periods", "Kỳ báo cáo", G_SYSTEM, ADM_DISP, ["report-periods"]),
  m("tk-model-periods", "Mô hình", G_OTHER, ADM_DISP, ["model-periods"]),
  m("tk-matrix-996", "Năng suất xe (3305)", G_OTHER, ADM_DISP, ["matrix-catalogs"]),
  m("tk-matrix-966", "Năng suất xe (966)", G_OTHER, ADM_DISP, ["matrix-catalogs"]),
  m("tk-matrix-nldm", "HS điều chỉnh NLĐM", G_OTHER, ADM_DISP, ["matrix-catalogs"]),
  m("tk-density", "Tỷ trọng", G_OTHER, ADM_DISP, ["density-parameters"]),
  m("tk-attrs-vehicle", "Thuộc tính sản lượng — Xe", G_OTHER, ADM_DISP, ["device-production-attributes"]),
  m("tk-attrs-machine", "Thuộc tính sản lượng — Máy xúc", G_OTHER, ADM_DISP, ["device-production-attributes"]),
  m("tk-shifts", "Ca làm việc", G_SYSTEM, ADM_DISP, ["shifts"]),
  m("tk-suffixes", "Hậu tố", G_OTHER, ADM_DISP, ["suffixes"]),

  // --- Danh mục: Hệ thống (do Điều phối quản lý hẳn) ---
  m("departments", "Phòng ban", G_SYSTEM, ADM_DISP),
  m("positions", "Chức danh", G_SYSTEM, ADM),
  m("official-positions", "Chức vụ", G_SYSTEM, ADM),
  m("users", "Cán bộ nhân viên", G_SYSTEM, ADM_DISP),

  // --- Giao ca & vận hành (chỉ có ở Điều phối) ---
  m("jobs", "Công việc", G_DPMM, ADM),
  m("safety-measures", "Biện pháp an toàn", G_DPMM, ADM),
  m("travel-logs", "Cung độ", G_DPMM, ADM),
  m("models", "Mô hình xe", G_DPMM, ADM_DISP),
];

// Phạm vi dữ liệu (2026-12-08, chủ dự án: "phân quyền thêm mục Phạm vi dữ liệu gồm option: Dữ liệu của chính người dùng,
// Đơn vị của người dùng, Toàn bộ … cho từng module"): chỉ các module có dữ liệu CHUYẾN do người dùng nhập mới có phạm vi —
// Thống kê lọc theo người nhập / đơn vị người nhập. Danh mục dùng chung và các trang Sản lượng ("thống kê thì theo thống kê")
// không có phạm vi.
const DATA_SCOPES = ["own", "unit", "all"];
const DATA_SCOPE_MODULES = ["tk-entry-mining", "tk-entry-transport", "tk-reconciliation", "tk-trip-report"];
for (const mod of MODULES) if (DATA_SCOPE_MODULES.includes(mod.key)) mod.dataScope = true;

const MODULE_KEYS = MODULES.map((x) => x.key);
const MODULE_BY_KEY = Object.fromEntries(MODULES.map((x) => [x.key, x]));

// Toàn bộ resource của Thống kê (khớp PermissionResources.ALL bên Thống kê).
const TK_RESOURCES = [
  "users", "departments", "positions", "shifts", "locations", "devices", "device-types",
  "materials", "cargo-groups", "cargo-types", "excavation-reports", "transport-reports",
  "reconciliation", "acceptance-products", "cargo-categories", "classifications", "suffixes", "mud-marks", "coefficients",
  "density-parameters", "device-production-attributes", "excavation-areas", "matrix-catalogs",
  "model-periods", "pickup-points", "drilling-points", "entry-sang-tuyen", "entry-khoan", "entry-co-khi", "production", "receiving-points", "report-periods",
  "seam-groups", "warehouse-export-groups", "warehouse-import-groups", "import-floors", "survey-standards", "ttl-clh-items", "unloading-points",
  "vehicle-category-classes", "vehicle-fuel-classes", "vehicle-rank-groups", "vehicle-ranks",
  "vehicle-types", "machine-types", "excavator-types", "excavator-buckets", "coal-coefficients", "waste-rock-coefficients",
  "fuel-season-factors", "fuel-rank-factors", "fuel-renovation-factors", "fuel-coal-factors", "fuel-bsnl-factors",
  "xit-coefficients", "mud-split-coefficients", "shift-norms", "ddlt-coefficients", "report-heads",
];

const isTkModule = (key) => key.startsWith("tk-");

module.exports = { MODULES, MODULE_KEYS, MODULE_BY_KEY, TK_RESOURCES, isTkModule, ADM, ADM_DISP, ALL, DATA_SCOPES, DATA_SCOPE_MODULES };
