import { describe, expect, it } from "vitest";
import { tripIdsToSubmit } from "../src/modules/dataentry/shared/submitTrips";

// "Lưu là nháp, Báo chuyến mới gửi" (chốt 2026-11-27): chỉ chuyến CHƯA BÁO (DRAFT) được gửi sang Đối chiếu.
describe("tripIdsToSubmit — chọn chuyến để Báo chuyến", () => {
  const rows = [
    { id: "r1", tripId: 11, status: "DRAFT" },
    { id: "r2", tripId: 12, status: "PENDING" },
    { id: "r3", tripId: 13, status: "DRAFT" },
    { id: "r4", tripId: 14, status: "APPROVED" },
    { id: "r5", tripId: 15, status: "REVISION_REQUESTED" },
    { id: "r6", tripId: 11, status: "DRAFT" }, // cùng chuyến hiển thị 2 dòng → chỉ gửi 1 lần
  ];
  it("không chọn dòng nào → mọi chuyến Chưa báo đang hiển thị", () => {
    expect(tripIdsToSubmit(rows, new Set())).toEqual({ ids: [11, 13], fromSelection: false });
  });
  it("có chọn → chỉ chuyến Chưa báo trong các dòng đã chọn", () => {
    expect(tripIdsToSubmit(rows, new Set(["r2", "r3", "r4"]))).toEqual({ ids: [13], fromSelection: true });
  });
  it("chọn toàn dòng đã báo/đã duyệt → không có gì để gửi", () => {
    expect(tripIdsToSubmit(rows, new Set(["r2", "r4", "r5"]))).toEqual({ ids: [], fromSelection: true });
  });
  it("dòng thiếu tripId bị bỏ qua", () => {
    expect(tripIdsToSubmit([{ id: "x", status: "DRAFT" }], new Set()).ids).toEqual([]);
  });
});
