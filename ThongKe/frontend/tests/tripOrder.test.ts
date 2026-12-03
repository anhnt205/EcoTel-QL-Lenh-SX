import { describe, it, expect } from "vitest";
import { sortTripsDayDescEntryAsc } from "../src/modules/dataentry/shared/constants";

// 2026-12-04 — bảng xem chuyến: ngày mới trước, cùng ngày đúng thứ tự nhập
describe("Thứ tự bảng xem chuyến", () => {
  it("ngày giảm dần, cùng ngày theo thứ tự lưu (mã chuyến tăng)", () => {
    const rows = [
      { tripId: 12, year: 2026, month: 11, day: 1, v: "976" },
      { tripId: 5, year: 2026, month: 10, day: 31, v: "x" },
      { tripId: 10, year: 2026, month: 11, day: 1, v: "975" },
      { tripId: 11, year: 2026, month: 11, day: 1, v: "975" },
    ];
    expect(sortTripsDayDescEntryAsc(rows).map((r) => r.v)).toEqual(["975", "975", "976", "x"]);
  });
});
