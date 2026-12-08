import { describe, it, expect } from "vitest";
import { formatCell } from "../src/modules/production/productionReportColumns";

// 2026-12-08 — chủ dự án: "bỏ bớt số 0 ở bảng sản lượng thống kê"
describe("formatCell — không bù số 0 cuối", () => {
  const col = { key: "x", label: "x", numeric: true, scale: 3 } as never;
  it("bỏ số 0 cuối, vẫn làm tròn tối đa scale", () => {
    expect(formatCell(5.2, col)).toBe("5,2");
    expect(formatCell(315, col)).toBe("315");
    expect(formatCell(0, { key: "h", label: "h", numeric: true, scale: 6 } as never)).toBe("0");
    expect(formatCell(1.23456, col)).toBe("1,235");
    expect(formatCell(null, col)).toBe("");
  });
});
