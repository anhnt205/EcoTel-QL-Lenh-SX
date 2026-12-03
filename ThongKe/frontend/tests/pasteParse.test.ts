import { describe, it, expect } from "vitest";
import { parsePastedDate, parsePastedMonthRange } from "../src/lib/pasteParse";

// 2026-12-03 — "tất cả các danh mục có UI tạo mới, check lại": dán ô Thời gian (tháng) và ô ngày copy từ Excel
describe("Dán ô Thời gian theo tháng", () => {
  it("khoảng tháng nhiều cách viết", () => {
    const r = { from: "2026-01-01", to: "2026-06-30" };
    expect(parsePastedMonthRange("01/2026 - 06/2026")).toEqual(r);
    expect(parsePastedMonthRange("1/2026 – 6/2026")).toEqual(r);
    expect(parsePastedMonthRange("01/2026-06/2026")).toEqual(r);
    expect(parsePastedMonthRange("06/2026 - 01/2026")).toEqual(r); // đảo
    expect(parsePastedMonthRange("2026-01 - 2026-06")).toEqual(r);
  });
  it("một tháng, tháng 2 năm nhuận", () => {
    expect(parsePastedMonthRange("02/2028")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
  });
  it("không hợp lệ", () => {
    expect(parsePastedMonthRange("13/2026")).toBeNull();
    expect(parsePastedMonthRange("abc")).toBeNull();
  });
});

describe("Dán ô ngày", () => {
  it("dd/MM/yyyy, d/M/yyyy, dấu - và ., yyyy-MM-dd", () => {
    expect(parsePastedDate("05/03/2026")).toBe("2026-03-05");
    expect(parsePastedDate("5/3/2026")).toBe("2026-03-05");
    expect(parsePastedDate("05.03.2026")).toBe("2026-03-05");
    expect(parsePastedDate("2026-03-05")).toBe("2026-03-05");
  });
  it("ngày không tồn tại → null", () => {
    expect(parsePastedDate("31/02/2026")).toBeNull();
    expect(parsePastedDate("2026/13/01")).toBeNull();
  });
});
