import { describe, expect, it } from "vitest";
import { vehicleKey, vtExcelCells } from "../src/modules/report/sheet/excelVt";

describe("số gõ tay của biên bản nghiệm thu nhiên liệu từng xe (file Excel tháng 11)", () => {
  it("ghép được tên xe ghi khác nhau", () => {
    expect(vehicleKey("Scan-0929")).toBe(vehicleKey("Scan-929"));
    expect(vehicleKey("Scan-4821")).toBe(vehicleKey("S4821"));
    expect(vehicleKey("CAT-094")).not.toBe(vehicleKey("CAT-94"));
  });

  it("nạp đúng dòng của xe, cột AH; xe lạ để trống; tháng khác không nạp", () => {
    const cells = vtExcelCells("NLTH-QTNL-VT1", "2026-11", ["CAT-107", "XE-LA", "CAT-106"], 10);
    expect(cells).toEqual({ "10,34": 9400, "12,34": 9766 });
    expect(vtExcelCells("NLTH-QTNL-VT1", "2026-12", ["CAT-106"], 10)).toBeNull();
  });
});
