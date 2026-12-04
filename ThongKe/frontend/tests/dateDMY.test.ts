import { describe, it, expect } from "vitest";
import { fmtDMY, isoDay } from "../src/modules/catalog/design/dateDMY";

// 2026-12-04 — bảng Tỷ trọng / Mô hình: Từ ngày / Đến ngày dạng ngày/tháng/năm
describe("dateDMY", () => {
  it("yyyy-MM-dd → dd/MM/yyyy (bỏ phần giờ nếu có)", () => {
    expect(fmtDMY("2026-01-01")).toBe("01/01/2026");
    expect(fmtDMY("2026-03-31T00:00:00")).toBe("31/03/2026");
  });
  it("trống / sai dạng", () => {
    expect(fmtDMY(null)).toBe("");
    expect(fmtDMY("abc")).toBe("abc");
  });
  it("sắp xếp theo ngày thật", () => {
    const xs = ["2026-12-01", "2026-02-15"].map(isoDay).sort();
    expect(xs).toEqual(["2026-02-15", "2026-12-01"]);
  });
});
