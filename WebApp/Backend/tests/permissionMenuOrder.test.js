const { MODULES, MODULE_KEYS } = require("../config/modules");

// Bảng phân quyền phải xếp đúng như thanh menu (chủ dự án 2026-12-14: "phân quyền đúng như menu").
describe("danh mục phân quyền theo menu", () => {
  const groups = [...new Set(MODULES.map((m) => m.group))];
  const of = (g) => MODULES.filter((m) => m.group === g).map((m) => m.label);

  test("thứ tự nhóm khớp thanh menu: Dashboard → Nhập liệu → Danh mục (6 nhóm con) → Đối chiếu → Thống kê → Báo cáo → Hệ thống", () => {
    const menu = groups.filter((g) => g !== "Nhận lệnh (Lệnh sản xuất)" && g !== "Chưa có trên menu");
    expect(menu).toEqual([
      "Dashboard", "Nhập liệu sản lượng", "Danh mục › Loại hàng", "Danh mục › Vị trí", "Danh mục › Thiết bị", "Danh mục › Số Trắc địa",
      "Danh mục › Đơn vị", "Danh mục › Danh mục khác", "Đối chiếu", "Thống kê sản lượng", "Báo cáo", "Hệ thống",
    ]);
    expect(groups.slice(-2)).toEqual(["Nhận lệnh (Lệnh sản xuất)", "Chưa có trên menu"]);
    expect(of("Nhận lệnh (Lệnh sản xuất)")).toEqual(["Tổng quan", "Lệnh sản xuất", "Công việc của tôi (nhận lệnh)"]);
  });

  test("tên và thứ tự các mục con khớp menu", () => {
    expect(of("Nhập liệu sản lượng")).toEqual(["Nhập liệu Khai thác", "Nhập liệu Vận tải (Nội bộ)", "Nhập liệu Vận tải (Thuê ngoài)", "Nhập liệu Sàng tuyển tiêu thụ", "Nhập liệu Công trường Khoan", "Nhập liệu Cơ khí cầu đường"]);
    // 2026-12-19: Thẻ kho than nằm trong nhóm Báo cáo; "Báo cáo thống kê" (Bảng 5 HĐ 9197) là mục menu riêng nhưng cùng nhóm phân quyền Báo cáo
    expect(of("Báo cáo")).toEqual(["Báo cáo (menu Báo cáo: xem, lập, lưu các báo cáo)", "Báo cáo thống kê (biểu mẫu Bảng 5 HĐ 9197)", "Thẻ kho than", "Tổng hợp báo cáo"]);
    expect(of("Danh mục › Thiết bị")).toEqual([
      "Xe", "Máy", "Chủng loại xe", "Chủng loại xe (NL)", "Chủng loại máy", "Chủng loại máy xúc", "Năng suất xúc (966)", "Hạng xe/máy", "Hạng xe theo thời gian", "Nhóm hạng xe/máy", "Năng suất xe (3305)", "Năng suất xe (966)", "Định mức nhiên liệu",
    ]);
    expect(of("Danh mục › Số Trắc địa")).toEqual(["STD (Đất CN)", "STD (Đất SX/Than SX)", "Áp Trắc địa", "Áp Tkm"]);
    expect(of("Danh mục › Đơn vị").slice(0, 6)).toEqual(["Phòng ban", "Chức danh", "Chức vụ", "Nhân viên", "Công việc", "Biện pháp an toàn"]);
  });

  test("không mục nào bị mất hay trùng khoá", () => {
    expect(new Set(MODULE_KEYS).size).toBe(MODULES.length);
    expect(MODULES.length).toBe(85); // +1: Nhập liệu Vận tải (Thuê ngoài) (2026-12-28); +1: Áp Tkm (2026-12-28); +1: HSDML (2026-12-28); +2: Năng suất xúc (966), Hạng xe theo thời gian; +2: CLH mẫu 5a, CLH mẫu 4a (2026-12-21); +1: Hệ số trừ đá (2026-12-24)
  });
});
