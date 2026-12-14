import { isOffMenu } from "./useModules";

describe("bảng phân quyền chỉ hiện module có trên menu", () => {
  test("module bị ẩn khi build (VITE_HIDE_MODULES) không hiện ở bảng phân quyền", () => {
    const hidden = new Set(["dashboard", "orders"]);
    expect(isOffMenu("dashboard", hidden, true)).toBe(true);
    expect(isOffMenu("orders", hidden, true)).toBe(true);
    expect(isOffMenu("my-tasks", hidden, true)).toBe(false);
  });
  test("trang Tổng hợp báo cáo đã gỡ khỏi menu thì ẩn, bật lại thì hiện", () => {
    expect(isOffMenu("reports", new Set(), false)).toBe(true);
    expect(isOffMenu("reports", new Set(), true)).toBe(false);
  });
});
