import { describe, it, expect } from "vitest";
import { mapRowResponseToStandardTripReport } from "../src/modules/reconciliation/services/reconciliation.service";

// 2026-12-09 — ĐĐLT.VIA và SPNT_UOT.VIA cùng tên "Đất đá lẫn than vỉa": trang Báo chuyến phải hiện MÃ mới phân biệt được
describe("Báo chuyến: cột Loại hàng", () => {
  const row = (cargoTypeCode?: string) =>
    ({
      reportDate: "2026-12-01",
      shiftName: "1",
      transportReportTripId: 1,
      transportData: { cargoTypeCode, cargoTypeName: "Đất đá lẫn than vỉa", tripCount: 2 },
    }) as unknown as Parameters<typeof mapRowResponseToStandardTripReport>[0];

  it("hiện mã, giữ tên để rê chuột và tìm kiếm", () => {
    const side = mapRowResponseToStandardTripReport(row("ĐĐLT.VIA"), 0).transport;
    expect(side?.cargoType).toBe("ĐĐLT.VIA");
    expect(side?.cargoName).toBe("Đất đá lẫn than vỉa");
  });

  it("thiếu mã thì hiện tên", () => {
    expect(mapRowResponseToStandardTripReport(row(), 0).transport?.cargoType).toBe("Đất đá lẫn than vỉa");
  });
});
