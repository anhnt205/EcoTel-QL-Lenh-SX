import { describe, it, expect } from "vitest";
import { groupMergedItems, mergeProblem, normFloor } from "../src/modules/reconciliation/columns/reconMerge";
import type { ReconciliationItem } from "../src/modules/dataentry/types/thong-ke";

// 2026-12-04 — người dùng TỰ gộp chuyến: chỉ khi tổng hai bên bằng nhau và 4 ô khớp (vd Vận tải 2 + 3, Khai thác 5)
const common = { year: 2026, month: 11, day: 1, shift: "Ca 1", vehicleNo: "975", tripCount: 0, cargoType: "", fleet: "" };
const vt = (id: number, trips: number, extra: Partial<{ cargo: string; group: string; dump: string }> = {}): ReconciliationItem =>
  ({
    id: `VT_${id}`,
    commonKey: common,
    transportRecord: { cargoType: extra.cargo ?? "Đất nổ mìn", tripCount: trips, loadStatus: "Đủ tải", receivingPointName: "13-1.NCS", receivingFloor: "40" },
    status: "TRANSPORT_ONLY",
    backendRow: { excavatorName: "P30.", unloadingPointName: extra.dump ?? "Băng tải.", unloadingFloor: "55", transportReportTripId: id, mergeGroup: extra.group ?? null },
  }) as unknown as ReconciliationItem;
const kt = (id: number, trips: number, group?: string): ReconciliationItem =>
  ({
    id: `KT_${id}`,
    commonKey: common,
    miningRecord: { material: "Đất nổ mìn", tripCount: trips, loadStatus: "Đủ tải", receivingPointName: "13-1.NCS", receivingFloor: "+40" },
    status: "MINING_ONLY",
    backendRow: { excavatorName: "P30.", excavationReportTripId: id, mergeGroup: group ?? null },
  }) as unknown as ReconciliationItem;

describe("Gộp chuyến ở Đối chiếu (người dùng tự gộp)", () => {
  it("Vận tải 2 + 3, Khai thác 5, các ô khớp (tầng +40 = 40) → gộp được, gửi đủ id hai bên", () => {
    const r = mergeProblem([vt(1, 2), vt(2, 3), kt(9, 5)]);
    expect(r.problem).toBeNull();
    expect(r.transportTripIds).toEqual([1, 2]);
    expect(r.excavationTripIds).toEqual([9]);
  });

  it("tổng lệch → báo tổng hai bên", () => {
    expect(mergeProblem([vt(1, 2), vt(2, 3), kt(9, 6)]).problem).toContain("Vận tải 5, Khai thác 6");
  });

  it("khác Loại hàng → báo ô chưa khớp", () => {
    expect(mergeProblem([vt(1, 2), vt(2, 3, { cargo: "Than" }), kt(9, 5)]).problem).toContain("Loại hàng");
  });

  it("chỉ một bên → không gộp", () => {
    expect(mergeProblem([vt(1, 2), vt(2, 3)]).problem).toContain("CẢ HAI bên");
  });

  it("KHÔNG tự gộp: dòng chưa có mã nhóm giữ nguyên; dòng cùng mã nhóm → một dòng", () => {
    const plain = [vt(1, 2), vt(2, 3), kt(9, 5)];
    expect(groupMergedItems(plain)).toHaveLength(3);
    const out = groupMergedItems([vt(1, 2, { group: "G" }), vt(2, 3, { group: "G", dump: "Khe Chàm." }), kt(9, 5, "G"), vt(4, 1)]);
    expect(out).toHaveLength(2);
    expect(out[0].transportRecord?.tripCount).toBe(5);
    expect(out[0].miningRecord?.tripCount).toBe(5);
    const b = out[0].backendRow as { merged: boolean; matched: boolean; unloadingPointName: string; mergeGroup: string };
    expect(b.merged && b.matched).toBe(true);
    expect(b.mergeGroup).toBe("G");
    expect(b.unloadingPointName).toBe("Băng tải., Khe Chàm.");
  });

  it("tầng so theo số", () => {
    expect(normFloor("+310")).toBe("310");
    expect(normFloor("-130")).toBe("-130");
  });
});
