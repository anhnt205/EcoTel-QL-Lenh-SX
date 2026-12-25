import { describe, it, expect } from "vitest";
import { excavationTripReportTripUpdateRequestSchema } from "../src/modules/dataentry/services/excavationTripReportService";

// 2026-12-25 — chủ dự án: "ấn chỉnh sửa xong không lưu". Form Chỉnh sửa gọi PUT /trips/{id}; Tầng xúc bị schema zod gạt bỏ
// (không có trong schema) nên máy chủ giữ tầng cũ → bảng ngoài vẫn "+0". Test này giữ cho Tầng xúc luôn đi cùng payload.
describe("Sửa 1 chuyến Khai thác — payload mang Tầng xúc", () => {
  const base = { vehicleId: 1, tripCount: 9, cargoTypeId: 2, loadLevelType: "FULL_LOAD" as const };

  it("giữ nguyên excavationFloor sau khi parse", () => {
    const out = excavationTripReportTripUpdateRequestSchema.parse({ ...base, excavationFloor: "-10" });
    expect(out.excavationFloor).toBe("-10");
  });

  it("không gửi Tầng xúc vẫn hợp lệ (máy chủ giữ tầng của phiếu)", () => {
    const out = excavationTripReportTripUpdateRequestSchema.parse(base);
    expect(out.excavationFloor).toBeUndefined();
  });
});
