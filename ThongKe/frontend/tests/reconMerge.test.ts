import { describe, it, expect } from "vitest";
import { mergeReconItems, normFloor } from "../src/modules/reconciliation/columns/reconMerge";
import type { ReconciliationItem } from "../src/modules/dataentry/types/thong-ke";

// 2026-12-04 — "nút tick gộp chuyến": Vận tải báo rời 2 + 4 + 3 = 9, Khai thác báo tổng 9 → một dòng, Khớp
const common = { year: 2026, month: 11, day: 1, shift: "Ca 1", vehicleNo: "975", tripCount: 0, cargoType: "", fleet: "" };
const vt = (id: number, trips: number, dump: string, extra: Partial<{ point: string; floor: string }> = {}): ReconciliationItem =>
  ({
    id: `VT_${id}`,
    commonKey: common,
    transportRecord: { cargoType: "Đất nổ mìn", tripCount: trips, loadStatus: "Đủ tải", receivingPointName: extra.point ?? "13-1.NCS", receivingFloor: extra.floor ?? "40" },
    status: "TRANSPORT_ONLY",
    backendRow: { excavatorName: "P30.", unloadingPointName: dump, unloadingFloor: "55", matched: false, transportReportTripId: id },
  }) as unknown as ReconciliationItem;
const kt = (id: number, trips: number, floor = "+40"): ReconciliationItem =>
  ({
    id: `KT_${id}`,
    commonKey: common,
    miningRecord: { material: "Đất nổ mìn", tripCount: trips, loadStatus: "Đủ tải", receivingPointName: "13-1.NCS", receivingFloor: floor },
    status: "MINING_ONLY",
    backendRow: { excavatorName: "P30.", matched: false, excavationReportTripId: id },
  }) as unknown as ReconciliationItem;

describe("Gộp chuyến ở Đối chiếu", () => {
  it("VT rời 2+4+3 và KT tổng 9 (tầng +40 = 40) → một dòng gộp, khớp", () => {
    const out = mergeReconItems([vt(1, 2, "Băng tải."), vt(2, 4, "Khe Chàm."), vt(3, 3, "Băng tải."), kt(9, 9)]);
    expect(out).toHaveLength(1);
    expect(out[0].transportRecord?.tripCount).toBe(9);
    expect(out[0].miningRecord?.tripCount).toBe(9);
    const b = out[0].backendRow as { matched: boolean; merged: boolean; unloadingPointName: string; mergedRows: number };
    expect(b.matched).toBe(true);
    expect(b.merged).toBe(true);
    expect(b.unloadingPointName).toBe("Băng tải., Khe Chàm.");
    expect(b.mergedRows).toBe(4);
  });

  it("khác Nơi nhận tải thì không gộp chung; tổng lệch thì không khớp", () => {
    const out = mergeReconItems([vt(1, 2, "A"), vt(2, 4, "A", { point: "10.ĐCS" }), kt(9, 3)]);
    expect(out).toHaveLength(2);
    const pair = out.find((x) => x.transportRecord && x.miningRecord)!;
    expect(pair.transportRecord?.tripCount).toBe(2);
    expect((pair.backendRow as { matched: boolean }).matched).toBe(false);
  });

  it("tầng so theo số", () => {
    expect(normFloor("+310")).toBe("310");
    expect(normFloor("-130")).toBe("-130");
  });
});
