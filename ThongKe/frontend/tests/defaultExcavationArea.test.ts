import { describe, it, expect } from "vitest";
import { DEFAULT_EXCAVATION_AREA, isBlankTransportRow, withDefaultExcavationArea } from "../src/modules/dataentry/shared/constants";

// 2026-12-03 — Nhập liệu Vận tải: Khu vực xúc chọn sẵn CS, người dùng chọn lại được.
describe("Khu vực xúc mặc định CS", () => {
  it("trống → CS, có giá trị → giữ nguyên", () => {
    expect(DEFAULT_EXCAVATION_AREA).toBe("CS");
    expect(withDefaultExcavationArea("")).toBe("CS");
    expect(withDefaultExcavationArea(undefined)).toBe("CS");
    expect(withDefaultExcavationArea("  ")).toBe("CS");
    expect(withDefaultExcavationArea("KC")).toBe("KC");
  });
  it("dòng chỉ có khu vực xúc chọn sẵn vẫn là dòng trống (không lưu chuyến rỗng)", () => {
    expect(isBlankTransportRow({ year: "2026", month: "12", excavationArea: "CS" })).toBe(true);
    expect(isBlankTransportRow({ excavationArea: "CS", vehicleNo: "C123" })).toBe(false);
    expect(isBlankTransportRow({ excavationArea: "KC", tripCount: "2" })).toBe(false);
  });
});
