import { describe, expect, it } from "vitest";
import { deleteMode } from "../src/modules/dataentry/hooks/useEntryPageLogic";

/**
 * Lỗi thật 6883 (2026-12-22): chọn dòng ở Bảng báo nhiên liệu rồi Xoá → xoá luôn cả ca kèm mọi chuyến (2 lần xoá mất 86 chuyến).
 * Chủ dự án: "xóa nhiên liệu thì xóa nhiên liệu của xe thôi".
 */
describe("nút Xoá ở Nhập liệu Vận tải", () => {
  it("chỉ chọn ở Bảng báo nhiên liệu → chỉ xoá số nhiên liệu, không xoá ca / chuyến", () => {
    expect(deleteMode(0, 3, true, true)).toBe("fuel");
  });
  it("chọn ở cả hai bảng → không xoá gì, bắt bỏ chọn một bên", () => {
    expect(deleteMode(2, 1, true, true)).toBe("mixed");
  });
  it("chỉ chọn chuyến → xoá chuyến như cũ", () => {
    expect(deleteMode(5, 0, true, true)).toBe("trips");
  });
  it("trang chưa có xoá nhiên liệu riêng (Khai thác) → giữ cách cũ", () => {
    expect(deleteMode(0, 3, false, true)).toBe("reports");
    expect(deleteMode(2, 0, false, false)).toBe("reports");
  });
});
