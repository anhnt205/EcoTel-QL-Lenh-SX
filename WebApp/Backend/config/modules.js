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

const m = (key, label, group, legacy, tk) => ({ key, label, group, legacy, ...(tk ? { tk } : {}) });

// Thứ tự + tên nhóm khớp thanh menu dọc của giao diện (Dashboard, Nhập liệu sản lượng, Danh mục › từng nhóm, Đối chiếu, Thống kê sản lượng,
// Báo cáo, Hệ thống) — chủ dự án 2026-12-14: "phân quyền đúng như menu". "Quản lý thiết bị" mở phần mềm khác nên không có ô quyền ở đây.
// Khoá module KHÔNG đổi (quyền đã lưu theo khoá) — chỉ đổi nhóm, thứ tự và nhãn.
const MODULES = [
  // --- Dashboard ---
  m("tk-stat-report", "Dashboard + tab Sản lượng thống kê (tính sản lượng, chốt kỳ)", "Dashboard", ADM_DISP, ["production", "report-periods"]),

  // --- Nhập liệu sản lượng ---
  m("tk-entry-mining", "Nhập liệu Khai thác", "Nhập liệu sản lượng", ADM_DISP, ["excavation-reports"]),
  m("tk-entry-transport", "Nhập liệu Vận tải (Nội bộ)", "Nhập liệu sản lượng", ADM_DISP, ["transport-reports"]),
  // 2026-12-28: đơn vị thuê ngoài nhập số — dữ liệu tách riêng, chưa tính vào sản lượng / báo cáo
  m("tk-entry-transport-outsourced", "Nhập liệu Vận tải (Thuê ngoài)", "Nhập liệu sản lượng", ADM_DISP, ["outsourced-transport-reports"]),
  m("tk-entry-screening", "Nhập liệu Sàng tuyển tiêu thụ", "Nhập liệu sản lượng", ADM_DISP, ["entry-sang-tuyen"]),
  m("tk-entry-drilling", "Nhập liệu Công trường Khoan", "Nhập liệu sản lượng", ADM_DISP, ["entry-khoan"]),
  m("tk-entry-mechanical", "Nhập liệu Cơ khí cầu đường", "Nhập liệu sản lượng", ADM_DISP, ["entry-co-khi"]),

  // --- Danh mục › Loại hàng ---
  m("tk-cargo-types", "Chủng loại hàng", "Danh mục › Loại hàng", ADM_DISP, ["cargo-types"]),
  m("tk-cargo-groups", "Nhóm chủng loại hàng", "Danh mục › Loại hàng", ADM_DISP, ["cargo-groups"]),
  m("tk-classifications", "Phân loại", "Danh mục › Loại hàng", ADM_DISP, ["classifications"]),
  m("tk-mud-marks", "Ký hiệu bùn", "Danh mục › Loại hàng", ADM_DISP, ["mud-marks"]),
  m("tk-acceptance-products", "Sản phẩm nghiệm thu", "Danh mục › Loại hàng", ADM_DISP, ["acceptance-products"]),
  m("tk-ttl-clh", "TTL CLH", "Danh mục › Loại hàng", ADM_DISP, ["ttl-clh-items"]),
  m("tk-clh-mau-5a", "CLH mẫu 5a", "Danh mục › Loại hàng", ADM_DISP, ["clh-mau-5a-items"]),
  m("tk-clh-mau-4a", "CLH mẫu 4a", "Danh mục › Loại hàng", ADM_DISP, ["clh-mau-4a-items"]),
  m("tk-model-periods", "Mô hình", "Danh mục › Loại hàng", ADM_DISP, ["model-periods"]),
  m("tk-density", "Tỷ trọng", "Danh mục › Loại hàng", ADM_DISP, ["density-parameters"]),

  // --- Danh mục › Vị trí ---
  m("tk-receiving-points", "Nơi nhận tải / Vị trí xuất", "Danh mục › Vị trí", ADM_DISP, ["receiving-points"]),
  m("tk-unloading-points", "Nơi dỡ tải / Vị trí nhập", "Danh mục › Vị trí", ADM_DISP, ["unloading-points"]),
  m("tk-pickup-points", "Nơi chất tải", "Danh mục › Vị trí", ADM_DISP, ["pickup-points"]),
  m("tk-drilling-points", "Vị trí khoan", "Danh mục › Vị trí", ADM_DISP, ["drilling-points"]),
  m("tk-excavation-areas", "Khu vực xúc", "Danh mục › Vị trí", ADM_DISP, ["excavation-areas"]),
  m("tk-seam-groups", "Nhóm vỉa", "Danh mục › Vị trí", ADM_DISP, ["seam-groups"]),
  m("tk-warehouse-export-groups", "Nhóm kho xuất", "Danh mục › Vị trí", ADM_DISP, ["warehouse-export-groups"]),
  m("tk-warehouse-import-groups", "Nhóm kho nhập", "Danh mục › Vị trí", ADM_DISP, ["warehouse-import-groups"]),
  m("tk-import-floors", "Tầng nhập", "Danh mục › Vị trí", ADM_DISP, ["import-floors"]),

  // --- Danh mục › Thiết bị ---
  m("tk-devices-vehicle", "Xe", "Danh mục › Thiết bị", ADM_DISP, ["devices"]),
  m("tk-devices-machine", "Máy", "Danh mục › Thiết bị", ADM_DISP, ["devices"]),
  m("tk-vehicle-types", "Chủng loại xe", "Danh mục › Thiết bị", ADM_DISP, ["vehicle-types"]),
  m("tk-fuel-classes", "Chủng loại xe (NL)", "Danh mục › Thiết bị", ADM_DISP, ["vehicle-fuel-classes"]),
  m("tk-machine-types", "Chủng loại máy", "Danh mục › Thiết bị", ADM_DISP, ["machine-types"]),
  m("tk-excavator-types", "Chủng loại máy xúc", "Danh mục › Thiết bị", ADM_DISP, ["excavator-types"]),
  m("tk-excavator-productivity-966", "Năng suất xúc (966)", "Danh mục › Thiết bị", ADM_DISP, ["excavator-productivities-966"]), // 2026-12-27
  m("tk-vehicle-ranks", "Hạng xe/máy", "Danh mục › Thiết bị", ADM_DISP, ["vehicle-ranks"]),
  m("tk-vehicle-rank-periods", "Hạng xe theo thời gian", "Danh mục › Thiết bị", ADM_DISP, ["vehicle-rank-periods"]), // 2026-12-24
  m("tk-vehicle-rank-groups", "Nhóm hạng xe/máy", "Danh mục › Thiết bị", ADM_DISP, ["vehicle-rank-groups"]),
  m("tk-matrix-996", "Năng suất xe (3305)", "Danh mục › Thiết bị", ADM_DISP, ["matrix-catalogs"]),
  m("tk-matrix-966", "Năng suất xe (966)", "Danh mục › Thiết bị", ADM_DISP, ["matrix-catalogs"]),
  m("tk-fuel-norm", "Định mức nhiên liệu", "Danh mục › Thiết bị", ADM_DISP, ["matrix-catalogs"]),

  // --- Danh mục › Số Trắc địa ---
  m("tk-std-industrial", "STD (Đất CN)", "Danh mục › Số Trắc địa", ADM_DISP, ["survey-standards"]),
  m("tk-std-production", "STD (Đất SX/Than SX)", "Danh mục › Số Trắc địa", ADM_DISP, ["survey-standards"]),
  m("tk-survey", "Áp Trắc địa", "Danh mục › Số Trắc địa", ADM_DISP, ["production"]),
  m("tk-survey-tkm", "Áp Tkm", "Danh mục › Số Trắc địa", ADM_DISP, ["production"]),

  // --- Danh mục › Đơn vị ---
  m("departments", "Phòng ban", "Danh mục › Đơn vị", ADM_DISP),
  m("positions", "Chức danh", "Danh mục › Đơn vị", ADM),
  m("official-positions", "Chức vụ", "Danh mục › Đơn vị", ADM),
  m("users", "Nhân viên", "Danh mục › Đơn vị", ADM_DISP),
  m("jobs", "Công việc", "Danh mục › Đơn vị", ADM),
  m("safety-measures", "Biện pháp an toàn", "Danh mục › Đơn vị", ADM),
  m("tk-shifts", "Ca làm việc", "Danh mục › Đơn vị", ADM_DISP, ["shifts"]),
  m("tk-report-periods", "Kỳ báo cáo", "Danh mục › Đơn vị", ADM_DISP, ["report-periods"]),

  // --- Danh mục › Danh mục khác ---
  m("tk-coefficients", "Hệ số điều chỉnh", "Danh mục › Danh mục khác", ADM_DISP, ["coefficients"]),
  m("tk-coal-coefficients", "Hệ số than nhập kho", "Danh mục › Danh mục khác", ADM_DISP, ["coal-coefficients"]), // 2026-12-24 đổi tên (trước: Hệ số Than TKE trừ đá / KCS)
  m("tk-waste-rock-coefficients", "Hệ số đá thải", "Danh mục › Danh mục khác", ADM_DISP, ["waste-rock-coefficients"]),
  m("tk-rock-deduction-coefficients", "Hệ số trừ đá", "Danh mục › Danh mục khác", ADM_DISP, ["rock-deduction-coefficients"]), // 2026-12-24
  m("tk-xit-coefficients", "Hệ số xít", "Danh mục › Danh mục khác", ADM_DISP, ["xit-coefficients"]),
  m("tk-shift-norms", "Định mức ca theo máy xúc", "Danh mục › Danh mục khác", ADM_DISP, ["shift-norms"]),
  m("tk-ddlt-coefficients", "Hệ số tấn DDLT", "Danh mục › Danh mục khác", ADM_DISP, ["ddlt-coefficients"]),
  m("tk-fuel-season-factors", "Hệ số ĐMNL theo mùa", "Danh mục › Danh mục khác", ADM_DISP, ["fuel-season-factors"]),
  m("tk-fuel-rank-factors", "Hệ số ĐMNL theo hạng xe", "Danh mục › Danh mục khác", ADM_DISP, ["fuel-rank-factors"]),
  m("tk-fuel-renovation-factors", "Hệ số ĐMNL theo cải tạo ben", "Danh mục › Danh mục khác", ADM_DISP, ["fuel-renovation-factors"]),
  m("tk-fuel-coal-factors", "Hệ số Than (CN-NK)", "Danh mục › Danh mục khác", ADM_DISP, ["fuel-coal-factors"]),
  m("tk-fuel-hsdml-factors", "HSDML", "Danh mục › Danh mục khác", ADM_DISP, ["matrix-catalogs"]),
  m("tk-fuel-bsnl-factors", "Hệ số BSNL", "Danh mục › Danh mục khác", ADM_DISP, ["fuel-bsnl-factors"]),
  m("tk-matrix-nldm", "Hệ số điều chỉnh DMNL", "Danh mục › Danh mục khác", ADM_DISP, ["matrix-catalogs"]),
  m("tk-suffixes", "Hậu tố", "Danh mục › Danh mục khác", ADM_DISP, ["suffixes"]),

  // --- Đối chiếu ---
  m("tk-reconciliation", "Đối chiếu", "Đối chiếu", ADM_DISP, ["reconciliation"]),

  // --- Thống kê sản lượng ---
  m("tk-trip-report", "Tab Báo chuyến (tab Sản lượng thống kê dùng chung quyền với Dashboard)", "Thống kê sản lượng", ADM_DISP, ["reconciliation"]),

  // --- Báo cáo ---
  m("tk-report-heads", "Báo cáo (menu Báo cáo: xem, lập, lưu các báo cáo)", "Báo cáo", ADM_DISP, ["report-heads"]),
  m("tk-stat-bc", "Báo cáo thống kê (biểu mẫu Bảng 5 HĐ 9197)", "Báo cáo", ADM_DISP, ["report-heads"]),
  m("tk-entry-inventory", "Thẻ kho than", "Báo cáo", ADM_DISP, ["entry-the-kho"]),
  m("reports", "Tổng hợp báo cáo", "Báo cáo", ADM_DISP),

  // --- Hệ thống ---
  m("system", "Hệ thống", "Hệ thống", ["admin"]),

  // --- Nhận lệnh (Lệnh sản xuất) ---
  m("dashboard", "Tổng quan", "Nhận lệnh (Lệnh sản xuất)", ALL),
  m("orders", "Lệnh sản xuất", "Nhận lệnh (Lệnh sản xuất)", ALL),
  m("my-tasks", "Công việc của tôi (nhận lệnh)", "Nhận lệnh (Lệnh sản xuất)", ["manager"]),

  // --- Chưa có trên menu ---
  m("materials", "Vật liệu — tỷ trọng (Điều phối)", "Chưa có trên menu", ADM),
  m("locations", "Điểm đổ tải — khoảng cách, toạ độ (Điều phối)", "Chưa có trên menu", ADM),
  m("device-vehicles", "Xe — trạng thái, vị trí (Điều phối)", "Chưa có trên menu", ADM_DISP),
  m("device-machines", "Máy — trạng thái, vị trí (Điều phối)", "Chưa có trên menu", ADM_DISP),
  m("tk-mud-split-coefficients", "Hệ số tách bùn theo xe", "Chưa có trên menu", ADM_DISP, ["mud-split-coefficients"]),
  m("tk-attrs-vehicle", "Thuộc tính sản lượng — Xe", "Chưa có trên menu", ADM_DISP, ["device-production-attributes"]),
  m("tk-attrs-machine", "Thuộc tính sản lượng — Máy xúc", "Chưa có trên menu", ADM_DISP, ["device-production-attributes"]),
  m("travel-logs", "Cung độ", "Chưa có trên menu", ADM),
  m("models", "Mô hình xe", "Chưa có trên menu", ADM_DISP),
];

// Phạm vi dữ liệu (2026-12-08, chủ dự án: "phân quyền thêm mục Phạm vi dữ liệu gồm option: Dữ liệu của chính người dùng,
// Đơn vị của người dùng, Toàn bộ … cho từng module"): chỉ các module có dữ liệu CHUYẾN do người dùng nhập mới có phạm vi —
// Thống kê lọc theo người nhập / đơn vị người nhập. Danh mục dùng chung và các trang Sản lượng ("thống kê thì theo thống kê")
// không có phạm vi.
const DATA_SCOPES = ["own", "unit", "all"];
const DATA_SCOPE_MODULES = ["tk-entry-mining", "tk-entry-transport", "tk-entry-transport-outsourced", "tk-reconciliation", "tk-trip-report"];
for (const mod of MODULES) if (DATA_SCOPE_MODULES.includes(mod.key)) mod.dataScope = true;

const MODULE_KEYS = MODULES.map((x) => x.key);
const MODULE_BY_KEY = Object.fromEntries(MODULES.map((x) => [x.key, x]));

// Toàn bộ resource của Thống kê (khớp PermissionResources.ALL bên Thống kê).
const TK_RESOURCES = [
  "users", "departments", "positions", "shifts", "locations", "devices", "device-types",
  "materials", "cargo-groups", "cargo-types", "excavation-reports", "transport-reports", "outsourced-transport-reports",
  "reconciliation", "acceptance-products", "cargo-categories", "classifications", "suffixes", "mud-marks", "coefficients",
  "density-parameters", "device-production-attributes", "excavation-areas", "matrix-catalogs",
  "model-periods", "pickup-points", "drilling-points", "entry-sang-tuyen", "entry-khoan", "entry-co-khi", "entry-the-kho", "entry-nhien-lieu", "production", "receiving-points", "report-periods",
  "seam-groups", "warehouse-export-groups", "warehouse-import-groups", "import-floors", "survey-standards", "ttl-clh-items", "clh-mau-5a-items", "clh-mau-4a-items", "unloading-points",
  "vehicle-category-classes", "vehicle-fuel-classes", "vehicle-rank-groups", "vehicle-ranks", "vehicle-rank-periods",
  "vehicle-types", "machine-types", "excavator-types", "excavator-buckets", "coal-coefficients", "waste-rock-coefficients", "rock-deduction-coefficients",
  "fuel-season-factors", "fuel-rank-factors", "fuel-renovation-factors", "fuel-coal-factors", "fuel-bsnl-factors",
  "xit-coefficients", "mud-split-coefficients", "shift-norms", "ddlt-coefficients", "excavator-productivities-966", "report-heads",
];

const isTkModule = (key) => key.startsWith("tk-");

module.exports = { MODULES, MODULE_KEYS, MODULE_BY_KEY, TK_RESOURCES, isTkModule, ADM, ADM_DISP, ALL, DATA_SCOPES, DATA_SCOPE_MODULES };
