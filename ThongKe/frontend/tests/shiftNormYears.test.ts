import { describe, it, expect } from "vitest";
import { groupIntoYears, periodToRange, rangeToPeriod } from "../src/modules/catalog/shiftnorm/shiftNormTypes";

// 2026-12-03 — Định mức ca theo máy xúc: danh sách theo NĂM, thời gian riêng theo THÁNG (giống Tỷ trọng / Mô hình)
describe("Định mức ca — năm chung + thời gian riêng theo tháng", () => {
  it("đổi qua lại 'MM/yyyy - MM/yyyy' ↔ khoảng ngày", () => {
    expect(periodToRange("01/2026 - 06/2026")).toEqual({ from: "2026-01-01", to: "2026-06-30" });
    expect(periodToRange("02/2028 - 02/2028")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(periodToRange("sai")).toBeNull();
    expect(rangeToPeriod("2026-07-01", "2026-12-31")).toBe("07/2026 - 12/2026");
  });
  it("gom theo năm của tháng bắt đầu, năm mới nhất lên đầu", () => {
    const rec = (id: number, period: string) => ({ id, period, excavatorId: 1, excavatorName: "P15", norm: 1000 });
    const ys = groupIntoYears([rec(1, "01/2025 - 12/2025"), rec(2, "01/2026 - 06/2026"), rec(3, "07/2026 - 12/2026")]);
    expect(ys.map((y) => [y.year, y.records.length])).toEqual([[2026, 2], [2025, 1]]);
  });
});
