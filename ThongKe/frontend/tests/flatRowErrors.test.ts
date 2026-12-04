import { describe, it, expect } from "vitest";
import { errorLines, problemOf, stripLocation, uniqProblems } from "../src/modules/dataentry/shared/flatRowErrors";

// 2026-12-04 — "hiện lỗi ghi rõ dòng nào, thiếu trường gì ra" (trước: "Bản ghi #25, chuyến #1: Nhóm hàng không được để trống")
describe("flatRowErrors", () => {
  it("bỏ tiền tố vị trí cũ (số phiếu/chuyến) — vị trí giờ ghi theo số dòng", () => {
    expect(stripLocation("Bản ghi #25, chuyến #1: Nhóm hàng không được để trống")).toBe("Nhóm hàng không được để trống");
    expect(stripLocation("Chuyến #1: Máy xúc \"P99\" không tồn tại trong hệ thống")).toBe("Máy xúc \"P99\" không tồn tại trong hệ thống");
    expect(stripLocation("Dòng 7: Số xe \"12C\" không có trong danh mục")).toBe("Số xe \"12C\" không có trong danh mục");
  });

  it("'không được để trống' → 'thiếu <tên cột>'", () => {
    expect(problemOf("Nơi dỡ tải", "Nơi dỡ tải không được để trống", ["unloadLocationName"])).toEqual({ keys: ["unloadLocationName"], msg: "thiếu Nơi dỡ tải" });
    expect(problemOf("Số chuyến", "Số chuyến phải lớn hơn hoặc bằng 1").msg).toBe("Số chuyến: Số chuyến phải lớn hơn hoặc bằng 1");
  });

  it("dòng thông báo ghi số dòng THẬT của bảng + mô tả dòng + các lỗi", () => {
    const lines = errorLines([
      { id: "a", n: 25, where: "xe 12C, 3/12, ca 1", problems: uniqProblems([{ msg: "thiếu Nhóm hàng" }, { msg: "thiếu Nhóm hàng" }, { msg: "thiếu Thẻ lương" }]) },
      { id: "b", n: 40, where: "", problems: [{ msg: "thiếu Ca" }] },
    ]);
    // 2026-12-05: "ghi dòng số: lỗi nhé (không cần 3/1 hay CS)" — bỏ phần (xe, ngày, ca)
    expect(lines).toEqual(["Dòng 25: thiếu Nhóm hàng; thiếu Thẻ lương", "Dòng 40: thiếu Ca"]);
  });

  it("nhiều dòng lỗi → cắt bớt + '… và N dòng lỗi khác'", () => {
    const errs = Array.from({ length: 5 }, (_, i) => ({ id: String(i), n: i + 1, where: "", problems: [{ msg: "x" }] }));
    expect(errorLines(errs, 3).at(-1)).toBe("… và 2 dòng lỗi khác");
  });
});

// 2026-12-05 — mẫu báo lỗi chung: lỗi "thiếu" (ô trống) chỉ báo khi bấm Xác nhận
import { isMissingProblem } from "../src/modules/dataentry/components/FlatRowErrors";
describe("isMissingProblem", () => {
  it("ô trống = thiếu; sai/không có trong danh mục = báo ngay; cờ missing ghi đè", () => {
    expect(isMissingProblem({ msg: "thiếu Số xe" })).toBe(true);
    expect(isMissingProblem({ msg: "Chủng loại hàng: «XYZ» không có trong danh mục" })).toBe(false);
    expect(isMissingProblem({ msg: "thiếu Nhóm hàng — CLH chưa gán", missing: false })).toBe(false);
    expect(isMissingProblem({ msg: "Năm/Tháng/Ngày không hợp lệ", missing: true })).toBe(true);
  });
});
