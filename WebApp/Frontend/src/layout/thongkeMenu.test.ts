import {
  buildMergedCatalog,
  canSeeThongKe,
  canSeeTkItem,
  canSeeTkModule,
  CATALOG_PATHS_MOVED_TO_TK,
  firstMenuPath,
  TK_OUTPUT_ROUTE,
  TK_OUTPUT_TABS,
  TK_CATALOG_GROUPS,
  TK_ENTRY_ITEMS,
  TK_ENTRY_MENU_LABEL,
  TK_REPORT_ITEMS,
  TK_REPORT_MENU_LABEL,
  TK_NAV_AFTER_CATALOG,
  TK_NAV_BEFORE_CATALOG,
  TK_TOP_ITEMS,
  tkPageRoute,
  TK_TOKEN_ITEM,
} from "./thongkeMenu";
import { allowAction, allowModule, canUseWeb, hasPermission, permissionMode, setAction, showModule } from "../permissions/access";
import { parseHiddenModules } from "../config/features";

// người dùng chưa cấu hình quyền mới (chạy theo vai trò cũ)
const legacy = (role: string) => ({ role, permissionMode: "legacy", permissions: {} });
// người dùng đã cấu hình quyền mới
const custom = (role: string, perms: Record<string, Partial<{ c: boolean; r: boolean; u: boolean; d: boolean }>>) => ({
  role,
  permissionMode: "custom",
  permissions: Object.fromEntries(
    Object.entries(perms).map(([k, v]) => [k, { c: false, r: false, u: false, d: false, ...v }]),
  ),
});

describe("thongkeMenu", () => {
  const all = [...TK_TOP_ITEMS, ...TK_CATALOG_GROUPS.flatMap((g) => g.items)];

  test("mọi đường dẫn Thống kê bắt đầu bằng / , không trùng nhau, và mọi mục có module riêng", () => {
    const tos = all.map((i) => i.to);
    tos.forEach((t) => expect(t.startsWith("/")).toBe(true));
    expect(new Set(tos).size).toBe(tos.length);
    all.forEach((i) => expect(i.module.startsWith("tk-")).toBe(true));
    // ngoại lệ duy nhất: Dashboard (2026-12-05) dùng CHUNG quyền Xem với Sản lượng thống kê (cùng dữ liệu)
    const own = all.filter((i) => i.to !== "/bao-cao/dashboard");
    expect(new Set(own.map((i) => i.module)).size).toBe(own.length);
    expect(all.find((i) => i.to === "/bao-cao/dashboard")?.module).toBe("tk-stat-report");
  });

  test("trang Điều phối nằm dưới /tk, khác tiền tố /thong-ke của ứng dụng Thống kê", () => {
    expect(tkPageRoute("/nhap-lieu/van-tai")).toBe("/tk/nhap-lieu/van-tai");
  });

  test("chỉ danh mục đã chuyển sang Thống kê mới bị ẩn khỏi menu cũ; Phòng ban/Chức vụ do Điều phối quản lý hẳn", () => {
    for (const keep of ["/vehicles", "/machines", "/users", "/jobs", "/materials", "/locations", "/models", "/travelLog", "/safetyMeasures", "/departments", "/positions"]) {
      expect(CATALOG_PATHS_MOVED_TO_TK).not.toContain(keep);
    }
  });

  test("Thống kê KHÔNG còn trang Phòng ban / Chức vụ / Tài khoản trong menu", () => {
    const tos = all.map((i) => i.to);
    for (const gone of ["/danh-muc/don-vi", "/danh-muc/chuc-vu", "/danh-muc/nguoi-dung"]) {
      expect(tos).not.toContain(gone);
    }
  });
});

describe("menu Danh mục gộp (Thống kê + Điều phối)", () => {
  const paths = (user: any) => buildMergedCatalog(user).flatMap((g) => g.items.map((i) => i.path));

  test("mục Thống kê đứng ngoài, không lặp lại trong menu Danh mục gộp", () => {
    const p = paths(legacy("admin"));
    for (const i of [...TK_NAV_BEFORE_CATALOG, ...TK_NAV_AFTER_CATALOG]) {
      expect(p).not.toContain(tkPageRoute(i.to));
    }
    expect(TK_NAV_BEFORE_CATALOG.map((i) => i.text)).toEqual(["Dashboard"]);
    // 2026-12-09: các màn Nhập liệu gom vào MỘT menu "Nhập liệu sản lượng"
    expect(TK_ENTRY_MENU_LABEL).toBe("Nhập liệu sản lượng");
    expect(TK_ENTRY_ITEMS.map((i) => i.text)).toEqual([
      "Nhập liệu Khai thác", "Nhập liệu Vận tải", "Nhập liệu Sàng tuyển tiêu thụ", "Nhập liệu Công trường Khoan", "Nhập liệu Cơ khí cầu đường",
    ]);
    for (const i of TK_ENTRY_ITEMS) expect(TK_NAV_AFTER_CATALOG).not.toContain(i);
    // 2026-12-20: bỏ mục riêng "Báo cáo thống kê" — các biểu (thư mục I–IV) nằm trong màn Đầu báo cáo
    expect(TK_NAV_AFTER_CATALOG.map((i) => i.text)).toEqual(["Đối chiếu", "Thống kê sản lượng"]);
    expect(TK_TOP_ITEMS.map((i) => i.module)).not.toContain("tk-stat-bc");
    expect(TK_REPORT_MENU_LABEL).toBe("Báo cáo");
    expect(TK_REPORT_ITEMS.map((i) => i.text)).toEqual(["Đầu báo cáo", "Thẻ kho than"]);
  });

  test("bố cục nhóm/thứ tự chốt 2026-11-09: 6 nhóm theo thứ tự, không còn nhóm tạm gom", () => {
    const groups = buildMergedCatalog(legacy("admin"));
    expect(groups.map((g) => g.label)).toEqual([
      "Loại hàng",
      "Vị trí",
      "Thiết bị",
      "Số Trắc địa",
      "Đơn vị",
      "Danh mục khác",
    ]);
    const texts = (label: string) => groups.find((g) => g.label === label)!.items.map((i) => i.text);
    expect(texts("Loại hàng")).toEqual([
      "Chủng loại hàng", "Nhóm chủng loại hàng", "Phân loại", "Ký hiệu bùn", "Sản phẩm nghiệm thu", "TTL CLH", "CLH mẫu 5a", "CLH mẫu 4a", "Mô hình", "Tỷ trọng",
    ]);
    expect(texts("Vị trí")).toEqual(["Nơi nhận tải / Vị trí xuất", "Nơi dỡ tải / Vị trí nhập", "Nơi chất tải", "Vị trí khoan", "Khu vực xúc", "Nhóm vỉa", "Nhóm kho xuất", "Nhóm kho nhập", "Tầng nhập"]);
    expect(texts("Thiết bị")).toEqual([
      "Xe", "Máy", "Chủng loại xe", "Chủng loại xe (NL)", "Chủng loại máy", "Chủng loại máy xúc", "Hạng xe/máy", "Hạng xe theo thời gian", "Nhóm hạng xe/máy", "Năng suất xe (3305)", "Năng suất xe (966)", "Định mức nhiên liệu",
    ]);
    expect(texts("Số Trắc địa")).toEqual(["STD (Đất CN)", "STD (Đất SX/Than SX)", "Áp Trắc địa"]);
    expect(texts("Đơn vị")).toEqual([
      "Phòng ban", "Chức danh", "Chức vụ", "Nhân viên", "Công việc", "Biện pháp an toàn", "Ca làm việc", "Kỳ báo cáo",
    ]);
    expect(texts("Danh mục khác")).toEqual([
      "Hệ số điều chỉnh", "Hệ số than nhập kho", "Hệ số đá thải", "Hệ số trừ đá", "Hệ số xít", "Định mức ca theo máy xúc", "Hệ số tấn DDLT", "Hệ số ĐMNL theo mùa", "Hệ số ĐMNL theo hạng xe",
      "Hệ số ĐMNL theo cải tạo ben", "Hệ số Than (CN-NK)", "Hệ số BSNL", "Hệ số điều chỉnh DMNL", "Hậu tố",
    ]);
  });

  test("Định mức nhiên liệu và Áp Trắc địa nằm trong Danh mục, không còn là nút riêng trên thanh menu", () => {
    const p = paths(legacy("admin"));
    expect(p).toContain(tkPageRoute("/danh-muc/dinh-muc-nhien-lieu"));
    expect(p).toContain(tkPageRoute("/danh-muc/ap-tracdia"));
    expect(TK_TOP_ITEMS.map((i) => i.to)).not.toContain("/danh-muc/dinh-muc-nhien-lieu");
    expect(TK_TOP_ITEMS.map((i) => i.to)).not.toContain("/danh-muc/ap-tracdia");
  });

  test("admin (chưa cấu hình) thấy cả danh mục Thống kê lẫn danh mục chỉ có ở Điều phối, gồm Phòng ban/Chức vụ/Cán bộ", () => {
    const p = paths(legacy("admin"));
    for (const x of ["/tk/danh-muc/chung-loai-hang", "/departments", "/positions", "/users", "/jobs", "/safetyMeasures"]) {
      expect(p).toContain(x);
    }
  });

  test("điều độ viên cũ giữ đúng quyền cũ (không thấy Công việc, Chức vụ...; nhóm Danh mục tạm gom đã bỏ nên cũng không có Vật liệu, Điểm đổ, Xe/Máy Điều phối...)", () => {
    const p = paths(legacy("dispatcher"));
    expect(p).toEqual(expect.arrayContaining(["/users", "/departments"]));
    for (const x of ["/materials", "/locations", "/jobs", "/safetyMeasures", "/travelLog", "/positions", "/vehicles", "/machines", "/models"]) {
      expect(p).not.toContain(x);
    }
  });

  test("nhân viên cũ không thấy menu danh mục nào", () => {
    expect(buildMergedCatalog(legacy("employee"))).toEqual([]);
    expect(canSeeThongKe(legacy("employee"))).toBe(false);
    expect(canSeeThongKe(legacy("dispatcher"))).toBe(true);
  });

  test("người đã được cấu hình quyền mới chỉ thấy mục có quyền Xem (không theo vai trò cũ)", () => {
    const u = custom("employee", { users: { r: true }, "tk-cargo-types": { r: true }, jobs: { c: true, r: true } });
    expect(paths(u).sort()).toEqual(["/jobs", "/tk/danh-muc/chung-loai-hang", "/users"].sort());
  });

  test("admin (mode full) thấy mọi mục dù vai trò", () => {
    const u = { role: "admin", permissionMode: "full", permissions: {} };
    expect(paths(u)).toContain("/positions");
    expect(paths(u)).toContain("/tk/danh-muc/ty-trong");
  });

  test("không có đường dẫn nào lặp trong menu gộp", () => {
    const p = paths(legacy("admin"));
    expect(new Set(p).size).toBe(p.length);
  });

  test("mục Thống kê ngoài thanh menu và tab báo cáo theo quyền module", () => {
    const u = custom("manager", { "tk-entry-transport": { r: true } });
    expect(canSeeTkModule(u, "tk-entry-transport")).toBe(true);
    expect(canSeeTkModule(u, "tk-entry-mining")).toBe(false);
    expect(canSeeThongKe(u)).toBe(true);
    expect(canSeeThongKe(custom("manager", { jobs: { r: true } }))).toBe(false);
  });
});

describe("permissions/access", () => {
  test("chế độ và quyền", () => {
    expect(permissionMode(undefined)).toBe("legacy");
    expect(permissionMode({ permissionMode: "custom" })).toBe("custom");
    expect(permissionMode({ permissionMode: "lạ" })).toBe("legacy");
    const u = custom("manager", { orders: { c: true, r: true } });
    expect(hasPermission(u, "orders", "c")).toBe(true);
    expect(hasPermission(u, "orders", "d")).toBe(false);
    expect(hasPermission(u, "jobs", "r")).toBe(false);
    expect(hasPermission({ permissionMode: "full" }, "bat-ky", "d")).toBe(true);
  });

  test("allowModule: legacy theo vai trò; custom theo quyền Xem", () => {
    expect(allowModule(legacy("manager"), "jobs", ["admin", "manager"])).toBe(true);
    expect(allowModule(legacy("dispatcher"), "jobs", ["admin", "manager"])).toBe(false);
    expect(allowModule(custom("dispatcher", { jobs: { r: true } }), "jobs", ["admin"])).toBe(true);
    expect(allowModule(custom("admin", {}), "jobs", ["admin"])).toBe(false);
  });

  test("canUseWeb: nhân viên chỉ vào web khi đã tick Phần mềm Thống kê; vai trò khác vào như cũ", () => {
    expect(canUseWeb({ role: "employee" })).toBe(false);
    expect(canUseWeb({ role: "employee", thongKeAccess: false })).toBe(false);
    expect(canUseWeb({ role: "Employee", thongKeAccess: true })).toBe(true);
    expect(canUseWeb({ role: "manager" })).toBe(true);
    expect(canUseWeb({ role: "admin", thongKeAccess: false })).toBe(true);
    expect(canUseWeb(undefined)).toBe(false);
  });

  test("showModule: người chưa cấu hình luôn thấy Tổng quan/Lệnh; đã cấu hình theo quyền Xem", () => {
    expect(showModule(undefined, "dashboard")).toBe(true);
    expect(showModule(legacy("employee"), "orders")).toBe(true);
    expect(showModule(custom("employee", { orders: { r: true } }), "dashboard")).toBe(false);
    expect(showModule(custom("employee", { orders: { r: true } }), "orders")).toBe(true);
  });

  test("allowAction: chưa cấu hình giữ quyết định cũ; đã cấu hình theo C/U/D", () => {
    expect(allowAction(legacy("admin"), "users", "d", true)).toBe(true);
    expect(allowAction(legacy("manager"), "users", "d", false)).toBe(false);
    expect(allowAction(custom("manager", { users: { r: true, d: true } }), "users", "d", false)).toBe(true);
    expect(allowAction(custom("admin", { users: { r: true } }), "users", "d", true)).toBe(false);
  });

  test("setAction: bật C/U/D tự bật Xem; tắt Xem tắt hết", () => {
    const base = { module: "x", c: false, r: false, u: false, d: false };
    expect(setAction(base, "u", true)).toMatchObject({ u: true, r: true });
    expect(setAction({ module: "x", c: true, r: true, u: true, d: true }, "r", false)).toMatchObject({
      c: false, r: false, u: false, d: false,
    });
  });
});

describe("admin giữ đúng menu cũ", () => {
  test("allowModule với admin (mode full) theo vai trò cũ: không thấy 'Công việc của tôi' (chỉ quản lý)", () => {
    const admin = { role: "admin", permissionMode: "full", permissions: {} };
    expect(allowModule(admin, "my-tasks", ["manager"])).toBe(false);
    expect(allowModule(admin, "system", ["admin"])).toBe(true);
    expect(showModule(admin, "dashboard")).toBe(true);
  });
});

// 2026-12-05 — "Bỏ menu tổng quan và lệnh sản xuất khỏi 6883" (VITE_HIDE_MODULES=dashboard,orders chỉ ở bản 6883)
describe("ẩn module theo bản build (VITE_HIDE_MODULES)", () => {
  const hidden = parseHiddenModules(" dashboard, orders ,");
  test("đọc danh sách module, bỏ khoảng trắng/ô rỗng; không đặt biến = không ẩn gì", () => {
    expect([...hidden]).toEqual(["dashboard", "orders"]);
    expect(parseHiddenModules(undefined).size).toBe(0);
    expect(parseHiddenModules("").size).toBe(0);
  });
  test("module bị ẩn không hiện với ai, kể cả admin; module khác như cũ", () => {
    const admin = { role: "admin", permissionMode: "full", permissions: {} };
    for (const u of [admin, legacy("manager"), custom("employee", { orders: { r: true }, dashboard: { r: true } })]) {
      expect(showModule(u, "dashboard", hidden)).toBe(false);
      expect(showModule(u, "orders", hidden)).toBe(false);
    }
    expect(showModule(admin, "dashboard", parseHiddenModules(""))).toBe(true);
  });
  test("'/' chuyển sang mục menu đầu tiên người dùng thấy", () => {
    expect(firstMenuPath(legacy("admin"))).toBe(tkPageRoute("/bao-cao/dashboard"));
    expect(firstMenuPath(custom("employee", { "tk-entry-mining": { r: true } }))).toBe(tkPageRoute("/nhap-lieu/khai-thac"));
    expect(firstMenuPath(custom("employee", { "tk-reconciliation": { r: true } }))).toBe(tkPageRoute("/nhap-lieu/doi-chieu"));
    expect(firstMenuPath(custom("employee", { "tk-trip-report": { r: true } }))).toBe(TK_OUTPUT_ROUTE);
    expect(firstMenuPath(custom("employee", { departments: { r: true } }))).toBe("/departments");
    expect(firstMenuPath(custom("employee", {}))).toBe("/notifications");
  });
});

describe("Thống kê sản lượng: trang 2 tab", () => {
  const item = TK_TOP_ITEMS.find((i) => i.text === "Thống kê sản lượng")!;

  test("mục menu trỏ tới trang riêng của Điều phối, không phải trang nhúng /tk/...", () => {
    expect(TK_OUTPUT_ROUTE).toBe("/thong-ke-san-luong");
    expect(item.route).toBe(TK_OUTPUT_ROUTE);
    expect(TK_NAV_AFTER_CATALOG.map((i) => i.text)).toContain("Thống kê sản lượng");
  });

  test("2 tab theo đúng thứ tự: Thống kê sản lượng (báo cáo thống kê) rồi Báo chuyến", () => {
    expect(TK_OUTPUT_TABS.map((t) => t.label)).toEqual(["Thống kê sản lượng", "Báo chuyến"]);
    expect(TK_OUTPUT_TABS.map((t) => t.to)).toEqual(["/bao-cao/thong-ke", "/nhap-lieu/bao-chuyen"]);
    expect(TK_OUTPUT_TABS.map((t) => t.module)).toEqual(["tk-stat-report", "tk-trip-report"]);
  });

  test("mục menu hiện khi có quyền Xem ở BẤT KỲ tab nào; không có tab nào thì ẩn", () => {
    expect(canSeeTkItem(custom("employee", { "tk-trip-report": { r: true } }), item)).toBe(true);
    expect(canSeeTkItem(custom("employee", { "tk-stat-report": { r: true } }), item)).toBe(true);
    expect(canSeeTkItem(custom("employee", { jobs: { r: true } }), item)).toBe(false);
    expect(canSeeTkItem(legacy("dispatcher"), item)).toBe(true);
    expect(canSeeTkItem(legacy("employee"), item)).toBe(false);
  });

  test("tab theo quyền riêng từng module", () => {
    const onlyTrips = custom("manager", { "tk-trip-report": { r: true } });
    expect(TK_OUTPUT_TABS.filter((t) => canSeeTkModule(onlyTrips, t.module)).map((t) => t.key)).toEqual(["bao-chuyen"]);
  });
});

describe("trang Token kết nối của Thống kê", () => {
  test("đứng riêng, không nằm trong Danh mục và không trùng mục Thống kê khác", () => {
    const catalog = buildMergedCatalog(legacy("admin")).flatMap((g) => g.items.map((i) => i.path));
    expect(catalog).not.toContain(tkPageRoute(TK_TOKEN_ITEM.to));
    expect([...TK_TOP_ITEMS, ...TK_CATALOG_GROUPS.flatMap((g) => g.items)].map((i) => i.to)).not.toContain(TK_TOKEN_ITEM.to);
  });
});
