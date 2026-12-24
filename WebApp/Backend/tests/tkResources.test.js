const { MODULES, TK_RESOURCES } = require("../config/modules");

// 2026-12-24: mục menu "Hệ số trừ đá" khai quyền "rock-deduction-coefficients" nhưng TK_RESOURCES thiếu → token Thống kê (kể cả admin)
// không có quyền, màn báo "Bạn không có quyền thực hiện thao tác này". Mọi resource Thống kê khai ở menu phải nằm trong TK_RESOURCES.
describe("TK_RESOURCES đủ mọi quyền Thống kê khai ở menu", () => {
  test("mỗi resource trong MODULES[].tk đều có trong TK_RESOURCES", () => {
    const all = new Set(TK_RESOURCES);
    const missing = MODULES.flatMap((m) => (m.tk || []).filter((r) => !all.has(r)).map((r) => `${m.key}: ${r}`));
    expect(missing).toEqual([]);
  });

  test("có quyền danh mục Hệ số trừ đá", () => {
    expect(TK_RESOURCES).toContain("rock-deduction-coefficients");
  });
});
