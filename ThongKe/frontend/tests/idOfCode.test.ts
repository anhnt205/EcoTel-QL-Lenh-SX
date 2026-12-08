import { describe, it, expect } from "vitest";
import { idOfCode } from "../src/modules/dataentry/shared/smartEntryLogic";

// 2026-12-08 — lỗi thật: dán "ĐĐLT.VIA" ở Nhập liệu Vận tải lưu thành SPNT_UOT.VIA (hai loại hàng TRÙNG TÊN "Đất đá lẫn than vỉa")
describe("idOfCode — mã → mã số, không tra ngược theo tên", () => {
  const list = [
    { id: 372, code: "SPNT_UOT.VIA", name: "Đất đá lẫn than vỉa" },
    { id: 222, code: "ĐĐLT.VIA", name: "Đất đá lẫn than vỉa" },
  ];
  it("mã nào ra đúng mục đó dù tên trùng", () => {
    expect(idOfCode(list, "ĐĐLT.VIA")).toBe("222");
    expect(idOfCode(list, "SPNT_UOT.VIA")).toBe("372");
  });
  it("không có trong danh mục thì giữ nguyên chữ", () => {
    expect(idOfCode(list, " XYZ ")).toBe("XYZ");
  });
});
