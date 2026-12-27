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
describe("dòng tổng m3 / tấn 1 chữ số thập phân; Tổng Tkm 2 chữ số", () => {
  it("chỉ 2 cột Tổng m3 / Tổng KLVC làm tròn 1 ở dòng tổng", () => {
    expect([...TOTAL_ROUND1_KEYS].sort()).toEqual(["totalM3", "totalTon"]);
  });
  // 2026-12-28 — chủ dự án: "hiển thị 2 số thập phân" (cột Tổng Tkm)
  it("Tổng Tkm hiện tối đa 2 chữ số thập phân", () => {
    const tkm = ALL_REPORT_COLUMNS.find((c) => c.key === "totalTkm")!;
    expect(formatCell(34.5444, tkm)).toBe("34,54");
    expect(formatCell(69.0888, tkm)).toBe("69,09");
    expect(formatCell(44562.6373, tkm)).toBe("44.562,64");
  });
  it("Trừ vơi và Đá thải (m3) hiện đủ 6 chữ số thập phân", () => {
    const ded = ALL_REPORT_COLUMNS.find((c) => c.key === "deductionAmount")!;
    const wm3 = ALL_REPORT_COLUMNS.find((c) => c.key === "wasteRockM3")!;
    expect(formatCell(22.927016, ded)).toBe("22,927016");
    expect(formatCell(22.927016, wm3)).toBe("22,927016");
  });
});

// 2026-12-25 — chủ dự án: "hiển thị 3 chữ số thập phân" (HSTĐ m3 / tấn / tkm) và "tương tự" cho Tổng km vận chuyển
describe("HSTĐ và Tổng km vận chuyển luôn hiện đủ 3 chữ số thập phân", () => {
  const col = (key: string) => ALL_REPORT_COLUMNS.find((c) => c.key === key)!;
  it("0,99 hiện 0,990; 10,8 hiện 10,800; 44 hiện 44,000", () => {
    expect(formatCell(0.99, col("apHsTon"))).toBe("0,990");
    expect(formatCell(0.981, col("apHsM3"))).toBe("0,981");
    expect(formatCell(0.99, col("apHsTkm"))).toBe("0,990");
    expect(formatCell(10.8, col("totalKmTransport"))).toBe("10,800");
    expect(formatCell(44, col("totalKmTransport"))).toBe("44,000");
  });
  it("cột khác vẫn bỏ số 0 đuôi", () => {
    expect(formatCell(5.2, col("totalM3"))).toBe("5,2");
  });
});

// 2026-12-25 — chủ dự án: "hiển thị 5 chữ số thập phân, còn nhân nguyên bản" (HS.Tdia.Tan / HS.Tdia.Tkm)
describe("HS.Tdia.Tan / HS.Tdia.Tkm luôn hiện đủ 5 chữ số thập phân", () => {
  const col = (key: string) => ALL_REPORT_COLUMNS.find((c) => c.key === key)!;
  it("1 hiện 1,00000; 0,98765432 hiện 0,98765", () => {
    expect(formatCell(1, col("hsTdiaTan"))).toBe("1,00000");
    expect(formatCell(1, col("hsTdiaTkm"))).toBe("1,00000");
    expect(formatCell(0.98765432, col("hsTdiaTan"))).toBe("0,98765");
  });
});
