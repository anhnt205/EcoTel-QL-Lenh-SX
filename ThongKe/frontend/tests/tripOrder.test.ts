import { describe, it, expect } from "vitest";
import { sortFuelDayShiftAsc, sortTripsDayDescEntryAsc } from "../src/modules/dataentry/shared/constants";

// 2026-12-05 — Bảng báo nhiên liệu: ngày tăng dần, cùng ngày Ca 1 → 2 → 3, cùng ca theo thứ tự nhập
describe("Thứ tự bảng nhiên liệu", () => {
  it("ngày tháng năm tăng dần, rồi ca 1,2,3, rồi mã chuyến", () => {
    const rows = [
      { tripId: 9, year: 2026, month: 12, day: 2, shift: "1", v: "c" },
      { tripId: 7, year: 2026, month: 12, day: 1, shift: "Ca 3", v: "b3" },
      { tripId: 8, year: 2026, month: 12, day: 1, shift: "2", v: "b2" },
      { tripId: 6, year: 2026, month: 12, day: 1, shift: "1", v: "b1-later" },
      { tripId: 2, year: 2026, month: 12, day: 1, shift: "1", v: "b1" },
      { tripId: 1, year: 2025, month: 12, day: 31, shift: "3", v: "a" },
    ];
    expect(sortFuelDayShiftAsc(rows).map((r) => r.v)).toEqual(["a", "b1", "b1-later", "b2", "b3", "c"]);
  });
});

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
