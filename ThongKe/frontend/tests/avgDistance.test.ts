import { describe, expect, it } from "vitest";
import { ALL_REPORT_COLUMNS, avgDistance } from "@/modules/production/productionReportColumns";

describe("CĐBQ = Tkm ÷ tấn", () => {
  it("chia đúng, thiếu số hoặc tấn = 0 thì trống", () => {
    expect(avgDistance(97015.0687, 17603.2505)).toBeCloseTo(5.5112, 3);
    expect(avgDistance(10, 0)).toBeNull();
    expect(avgDistance(null, 5)).toBeNull();
    expect(avgDistance(5, null)).toBeNull();
  });
  it("có cột CĐBQ ngay sau Tổng Tkm", () => {
    const keys = ALL_REPORT_COLUMNS.map((c) => c.key);
    expect(keys[keys.indexOf("totalTkm") + 1]).toBe("avgDistanceKm");
  });
});
