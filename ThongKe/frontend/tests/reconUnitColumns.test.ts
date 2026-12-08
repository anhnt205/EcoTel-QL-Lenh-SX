import { describe, it, expect } from "vitest";
import { COMMON_SUB_FIELDS } from "../src/modules/reconciliation/columns/reconciliationColumns";
import { RECON_FILTER_TEXT } from "../src/modules/reconciliation/columns/reconFilters";
import { SPAN_COLS } from "../src/modules/reconciliation/columns/reconSpans";
import { mapRowResponseToReconciliationItem } from "../src/modules/reconciliation/services/reconciliation.service";
import type { ReconciliationItem } from "../src/modules/dataentry/types/thong-ke";

// 2026-12-05 — "bổ sung thêm ĐVQL xe và ĐVQL vào bảng đối chiếu nhé, để ở phần thông tin chung"
const item = (b: Record<string, unknown>) =>
  ({ commonKey: { year: 2026, month: 12, day: 5, shift: "1", vehicleNo: "X01" }, backendRow: b }) as unknown as ReconciliationItem;

describe("Đối chiếu — ĐVQL xe / ĐVQL máy ở Thông tin chung", () => {
  it("nằm trong Thông tin chung, ngay sau Số xe / Máy xúc", () => {
    const ids = COMMON_SUB_FIELDS.map((f) => f.id);
    expect(ids.indexOf("vehicleUnit")).toBe(ids.indexOf("vehicleNo") + 1);
    expect(ids.indexOf("excavatorUnit")).toBe(ids.indexOf("excavatorEquipment") + 1);
    expect(COMMON_SUB_FIELDS.find((f) => f.id === "vehicleUnit")?.label).toBe("ĐVQL xe");
    expect(COMMON_SUB_FIELDS.find((f) => f.id === "excavatorUnit")?.label).toBe("ĐVQL máy");
  });

  it("hiện mã đơn vị máy chủ trả về; lọc theo đúng chữ hiển thị; gộp ô như Số xe", () => {
    const it1 = item({ vehicleUnitCode: "PXVT1", excavatorUnitCode: "PXKT2" });
    for (const [id, want] of [["vehicleUnit", "PXVT1"], ["excavatorUnit", "PXKT2"]] as const) {
      const f = COMMON_SUB_FIELDS.find((x) => x.id === id)!;
      expect(f.render(it1)).toBe(want);
      expect(RECON_FILTER_TEXT[id](it1)).toBe(want);
      expect(SPAN_COLS as readonly string[]).toContain(id);
    }
  });

  it("Người nhập chuyến ở cả nhóm Vận tải và Khai thác — 'thẻ lương - tên', lọc theo đúng chữ đó", () => {
    const it3 = mapRowResponseToReconciliationItem({
      reportDate: "2026-12-05", shiftName: 1, vehicleCode: "X01", matched: false,
      transportReportTripId: 1, excavationReportTripId: 2,
      transportData: { tripCount: 3, createdBySalaryCode: "5769", createdByFullName: "Lê Văn Thắng" },
      excavationData: { tripCount: 3, createdByFullName: "Trần B" },
    }, 0);
    expect(it3.transportRecord?.enteredBy).toBe("5769 - Lê Văn Thắng");
    expect(it3.miningRecord?.enteredBy).toBe("Trần B");
    expect(RECON_FILTER_TEXT.transEnteredBy(it3)).toBe("5769 - Lê Văn Thắng");
    expect(RECON_FILTER_TEXT.miningEnteredBy(it3)).toBe("Trần B");
  });

  // 2026-12-05 — "dữ liệu ở bảng hiển thị theo mã thôi nhé"
  it("Khu vực xúc / Máy xúc / Nơi dỡ tải / Loại hàng / Nơi nhận tải hiện MÃ và lọc theo MÃ; chưa có mã thì tên", () => {
    const it4 = mapRowResponseToReconciliationItem({
      reportDate: "2026-12-05", shiftName: 1, vehicleCode: "X01", matched: false, transportReportTripId: 1,
      excavationAreaName: "Cao Sơn", excavationAreaCode: "CS", excavatorName: "Máy xúc 7", excavatorCode: "MX07",
      unloadingPointName: "Bãi thải Đông", unloadingPointCode: "BTD",
      transportData: { tripCount: 3, cargoTypeName: "Đất nổ mìn", cargoTypeCode: "Nomin.", receivingPointName: "Vỉa 14", receivingPointCode: "V14" },
      excavationData: { tripCount: 3, cargoTypeName: "Đất nổ mìn" },
    }, 0);
    const show = (id: string) => COMMON_SUB_FIELDS.find((f) => f.id === id)!.render(it4);
    expect([show("excavationArea"), show("excavatorEquipment"), show("unloadLocationName")]).toEqual(["CS", "MX07", "BTD"]);
    expect(RECON_FILTER_TEXT.excavatorEquipment(it4)).toBe("MX07");
    expect(RECON_FILTER_TEXT.transCargo(it4)).toBe("Nomin.");
    expect(RECON_FILTER_TEXT.transReceivingPoint(it4)).toBe("V14");
    expect(RECON_FILTER_TEXT.miningCargo(it4)).toBe("Đất nổ mìn"); // chưa có mã → tên
    // 2026-12-08 ("phải tra theo mã chứ, mã là duy nhất"): giá trị để sửa/lưu là MÃ, chưa có mã mới dùng tên
    expect(it4.transportRecord?.cargoType).toBe("Nomin.");
    expect(it4.miningRecord?.material).toBe("Đất nổ mìn");
  });

  it("thiết bị chưa gán đơn vị → ô hiện '-', lọc là trống", () => {
    const it2 = item({});
    expect(COMMON_SUB_FIELDS.find((x) => x.id === "vehicleUnit")!.render(it2)).toBe("-");
    expect(RECON_FILTER_TEXT.excavatorUnit(it2)).toBe("");
  });
});
