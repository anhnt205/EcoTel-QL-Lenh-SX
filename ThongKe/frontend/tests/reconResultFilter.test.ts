import { describe, expect, it } from "vitest";
import { applyReconFilters, RESULT_COL } from "../src/modules/reconciliation/columns/reconFilters";
import { groupMatchedIds } from "../src/modules/reconciliation/columns/reconGroupMatch";
import { RECON_RESULT_LABEL } from "../src/modules/reconciliation/columns/reconResult";
import type { ReconciliationItem } from "../src/modules/dataentry/types/thong-ke";

// 2026-12-08 (chủ dự án: "Bạn cho tôi lọc ở cột Kết quả nhé") — lọc theo đúng biểu tượng ô đang hiện.
const key = { year: 2026, month: 12, day: 8, shift: "1", vehicleNo: "96" };
const vt = (n: number, cargo = "B.TRON") => ({ tripCount: n, cargoType: cargo, loadStatus: "Đầy", receivingPointName: "V1", receivingFloor: "100" });
const kt = (n: number, cargo = "B.TRON") => ({ tripCount: n, material: cargo, loadStatus: "Đầy", receivingPointName: "V1", receivingFloor: "100" });
const row = (id: string, p: Record<string, unknown>) =>
  ({ id, commonKey: key, reconciliationStatus: "PENDING", backendRow: { excavatorName: "P12" }, ...p }) as unknown as ReconciliationItem;

const items = [
  row("approved", { reconciliationStatus: "APPROVED", transportRecord: vt(3), miningRecord: kt(3), backendRow: { excavatorName: "P1", matched: true } }),
  row("matched", { transportRecord: vt(2), miningRecord: kt(2), backendRow: { excavatorName: "P2", matched: true } }),
  // VT 2 + 4 = KT 6 cùng nhóm → khớp tổng
  row("g1", { transportRecord: vt(2), miningRecord: kt(6), backendRow: { excavatorName: "P12", matched: false } }),
  row("g2", { transportRecord: vt(4), backendRow: { excavatorName: "P12" } }),
  row("missing", { transportRecord: vt(5, "NKSXLĐ."), backendRow: { excavatorName: "P9" } }),
  row("amb", { transportRecord: vt(1), miningRecord: kt(2), backendRow: { excavatorName: "P7", matched: false, pairingAmbiguous: true } }),
];
const ids = (rs: ReconciliationItem[]) => rs.map((r) => r.id);
const by = (label: string, gm?: Set<string>) => ids(applyReconFilters(items, { [RESULT_COL]: [label] }, undefined, gm));

describe("lọc cột Kết quả ở Đối chiếu", () => {
  it("mỗi giá trị lọc ra đúng loại dòng", () => {
    expect(by(RECON_RESULT_LABEL.approved)).toEqual(["approved"]);
    expect(by(RECON_RESULT_LABEL.matched)).toEqual(["matched"]);
    expect(by(RECON_RESULT_LABEL.group)).toEqual(["g1", "g2"]);
    expect(by(RECON_RESULT_LABEL.mismatch)).toEqual(["missing"]);
    expect(by(RECON_RESULT_LABEL.ambiguous)).toEqual(["amb"]);
  });

  it("khớp tổng nhóm tính trên mọi dòng TRƯỚC lọc cột — lọc thêm cột khác không làm dòng nhóm rơi sang Sai lệch", () => {
    const gm = groupMatchedIds(items);
    const onlyG1 = applyReconFilters(items, { [RESULT_COL]: [RECON_RESULT_LABEL.group], transTrips: ["2"] }, undefined, gm);
    expect(ids(onlyG1)).toEqual(["g1"]);
  });
});
