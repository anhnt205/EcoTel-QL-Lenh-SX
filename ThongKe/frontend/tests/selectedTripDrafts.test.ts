import { describe, expect, it } from "vitest";
import { draftsForSelectedTrips } from "../src/modules/dataentry/shared/selectedTripDrafts";

/** Hồi quy 2026-12-23: "ấn chỉnh sửa không đúng dữ liệu đã chọn" — tick nhiều chuyến thì form sửa chỉ có ĐÚNG các chuyến đã tick. */
type Report = { id: number; shift: string; trips: { id: number; excavator: string }[] };
const map = (r: Report) => ({
  _tempId: `sess_edit_${r.id}`,
  reportId: r.id,
  shift: r.shift,
  trips: r.trips.map((t) => ({ _tempId: `trip_edit_${t.id}`, excavator: t.excavator })),
});

const reports: Report[] = [
  { id: 1, shift: "1", trips: [{ id: 11, excavator: "MS3" }, { id: 12, excavator: "MX9" }, { id: 13, excavator: "MS3" }] },
  { id: 2, shift: "2", trips: [{ id: 21, excavator: "MX9" }, { id: 22, excavator: "MS3" }] },
];

describe("Chỉnh sửa nhiều chuyến đã tick", () => {
  it("chỉ mở đúng các chuyến đã tick, mỗi chuyến một dòng sửa theo chuyến — chuyến khác cùng phiếu không hiện", () => {
    const drafts = draftsForSelectedTrips(reports, [{ tripId: 11 }, { tripId: 13 }, { tripId: 22 }], map);
    expect(drafts.map((d) => d.singleTripId)).toEqual([11, 13, 22]);
    expect(drafts.map((d) => d.trips.map((t) => t._tempId))).toEqual([["trip_edit_11"], ["trip_edit_13"], ["trip_edit_22"]]);
    expect(drafts.every((d) => d.trips.every((t) => t.excavator === "MS3"))).toBe(true);
    // giữ thông tin đầu phiếu (ca, mã phiếu) của đúng phiếu chứa chuyến
    expect(drafts.map((d) => [d.reportId, d.shift])).toEqual([[1, "1"], [1, "1"], [2, "2"]]);
    // khoá phiếu nháp không trùng nhau dù cùng một phiếu gốc
    expect(new Set(drafts.map((d) => d._tempId)).size).toBe(3);
  });

  it("giữ thứ tự các dòng đã tick, bỏ dòng trùng / không có mã chuyến / không tìm thấy", () => {
    const drafts = draftsForSelectedTrips(reports, [{ tripId: 22 }, { tripId: 11 }, { tripId: 22 }, {}, { tripId: 999 }], map);
    expect(drafts.map((d) => d.singleTripId)).toEqual([22, 11]);
  });
});
