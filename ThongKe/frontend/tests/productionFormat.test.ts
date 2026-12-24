import { describe, it, expect } from "vitest";
import { ALL_REPORT_COLUMNS, TOTAL_ROUND1_KEYS, formatCell } from "../src/modules/production/productionReportColumns";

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

// 2026-12-24 — chủ dự án: "cả 3 m3, tấn, tkm làm tròn 1 chữ số thập phân", "Chỉ dòng tổng"; Trừ vơi / Đá thải (m3) không làm tròn
describe("dòng tổng m3 / tấn / Tkm 1 chữ số thập phân, từng dòng giữ nguyên", () => {
  it("chỉ 3 cột Tổng m3 / Tổng KLVC / Tổng Tkm làm tròn 1 ở dòng tổng", () => {
    expect([...TOTAL_ROUND1_KEYS].sort()).toEqual(["totalM3", "totalTkm", "totalTon"]);
    const tkm = ALL_REPORT_COLUMNS.find((c) => c.key === "totalTkm")!;
    expect(formatCell(44562.6373, { ...tkm, scale: 1 })).toBe("44.562,6");
    expect(formatCell(44562.6373, tkm)).toBe("44.562,6373"); // từng dòng: 4 chữ số như cũ
  });
  it("Trừ vơi và Đá thải (m3) hiện đủ 6 chữ số thập phân", () => {
    const ded = ALL_REPORT_COLUMNS.find((c) => c.key === "deductionAmount")!;
    const wm3 = ALL_REPORT_COLUMNS.find((c) => c.key === "wasteRockM3")!;
    expect(formatCell(22.927016, ded)).toBe("22,927016");
    expect(formatCell(22.927016, wm3)).toBe("22,927016");
  });
});
