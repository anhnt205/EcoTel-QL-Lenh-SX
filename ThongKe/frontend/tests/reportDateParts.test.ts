import { describe, it, expect } from "vitest";
import { isoDate, reportDatePart } from "../src/modules/reconciliation/columns/reportDateParts";

// 2026-12-04 — màn Báo chuyến tách "Thời gian" thành Năm / Tháng / Ngày (giống Báo cáo thống kê)
describe("reportDatePart", () => {
  it("tách ngày ISO, bỏ số 0 đầu", () => {
    expect(reportDatePart("2026-11-01", 0)).toBe("2026");
    expect(reportDatePart("2026-11-01", 1)).toBe("11");
    expect(reportDatePart("2026-03-05", 2)).toBe("5");
  });

  it("đọc được dạng DD/MM/YYYY", () => {
    expect(reportDatePart("05/03/2026", 1)).toBe("3");
    expect(reportDatePart("05/03/2026", 2)).toBe("5");
  });

  it("ngày trống / sai dạng → trống", () => {
    expect(reportDatePart(null, 0)).toBe("");
    expect(reportDatePart("abc", 2)).toBe("");
  });

  it("isoDate dùng để sắp xếp theo cả ngày (9 trước 10)", () => {
    expect(isoDate("2026-11-9").localeCompare(isoDate("2026-11-10"))).toBeLessThan(0);
  });
});
