import { describe, it, expect } from "vitest";
import { dateWindows } from "../src/modules/dataentry/shared/savedTripDuplicates";

// 2026-12-09 — máy chủ chỉ trả tối đa 93 ngày một lần: dòng nhập trải dài hơn phải hỏi thành nhiều khoảng
describe("dateWindows", () => {
  it("gộp ngày gần nhau, tách khi vượt 93 ngày, bỏ trống và trùng", () => {
    expect(dateWindows(["2026-03-01", "", "2026-01-01", "2026-01-01"])).toEqual([["2026-01-01", "2026-03-01"]]);
    // 01/01 → 03/04 là đúng 93 ngày tính cả hai đầu; 04/04 sang khoảng mới
    expect(dateWindows(["2026-01-01", "2026-04-03", "2026-04-04"])).toEqual([
      ["2026-01-01", "2026-04-03"],
      ["2026-04-04", "2026-04-04"],
    ]);
    expect(dateWindows([])).toEqual([]);
  });
});
