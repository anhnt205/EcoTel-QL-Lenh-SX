import { describe, expect, it } from "vitest";
import { applyReconFilters, RESULT_COL } from "../src/modules/reconciliation/columns/reconFilters";
import { RECON_RESULT_LABEL } from "../src/modules/reconciliation/columns/reconResult";
import type { ReconciliationItem } from "../src/modules/dataentry/types/thong-ke";

// 2026-12-19 (chủ dự án: "lọc giống bên Sàng tuyển, bỏ logic duyệt") — Khớp / Lệch / Chỉ có Vận tải / Chỉ có Khai thác.
const key = { year: 2026, month: 12, day: 8, shift: "1", vehicleNo: "96" };
const vt = (n: number, cargo = "B.TRON") => ({ tripCount: n, cargoType: cargo, loadStatus: "Đầy", receivingPointName: "V1", receivingFloor: "100" });
const kt = (n: number, cargo = "B.TRON") => ({ tripCount: n, material: cargo, loadStatus: "Đầy", receivingPointName: "V1", receivingFloor: "100" });
const row = (id: string, p: Record<string, unknown>) =>
  ({ id, commonKey: key, reconciliationStatus: "PENDING", backendRow: { excavatorName: "P12" }, ...p }) as unknown as ReconciliationItem;

const items = [
  // đã duyệt cũ vẫn chỉ tính theo khớp / lệch
  row("approved", { reconciliationStatus: "APPROVED", transportRecord: vt(3), miningRecord: kt(3), backendRow: { excavatorName: "P1", matched: true } }),
  row("matched", { transportRecord: vt(2), miningRecord: kt(2), backendRow: { excavatorName: "P2", matched: true } }),
  row("diff", { transportRecord: vt(2), miningRecord: kt(6), backendRow: { excavatorName: "P12", matched: false } }),
  row("onlyVt", { transportRecord: vt(5, "NKSXLĐ."), backendRow: { excavatorName: "P9" } }),
  row("onlyKt", { miningRecord: kt(1), backendRow: { excavatorName: "P9" } }),
  row("amb", { transportRecord: vt(1), miningRecord: kt(2), backendRow: { excavatorName: "P7", matched: false, pairingAmbiguous: true } }),
];
const ids = (rs: ReconciliationItem[]) => rs.map((r) => r.id);
const by = (label: string) => ids(applyReconFilters(items, { [RESULT_COL]: [label] }));

describe("lọc cột Kết quả ở Đối chiếu", () => {
  it("mỗi giá trị lọc ra đúng loại dòng (không còn Đã duyệt / Khớp tổng nhóm / Không chắc chắn)", () => {
    expect(by(RECON_RESULT_LABEL.matched)).toEqual(["approved", "matched"]);
    expect(by(RECON_RESULT_LABEL.mismatch)).toEqual(["diff", "amb"]);
    expect(by(RECON_RESULT_LABEL.onlyTransport)).toEqual(["onlyVt"]);
    expect(by(RECON_RESULT_LABEL.onlyMining)).toEqual(["onlyKt"]);
    expect(Object.values(RECON_RESULT_LABEL)).toEqual(["Khớp", "Lệch", "Chỉ có Vận tải", "Chỉ có Khai thác"]);
  });

  // 2026-12-23 (chủ dự án: "mấy chuyến so tổng khớp thì tick xanh") — VT 13 + 1 chuyến cùng loại hàng/nơi nhận = KT 14 chuyến: cả ba dòng là Khớp
  it("khớp tổng theo nhóm (VT 13 + 1 = KT 14) cũng tính Khớp, nhóm lệch tổng thì vẫn Lệch", () => {
    const g = (id: string, p: Record<string, unknown>, ex: string) => row(id, { ...p, backendRow: { excavatorName: ex, matched: false } });
    const grouped = [
      g("s1", { transportRecord: vt(13), miningRecord: kt(14) }, "P30"),
      g("s2", { transportRecord: vt(1) }, "P30"),
      g("d1", { transportRecord: vt(16), miningRecord: kt(14) }, "P31"),
      g("d2", { transportRecord: vt(1) }, "P31"),
    ];
    const label = (l: string) => ids(applyReconFilters(grouped, { [RESULT_COL]: [l] }));
    expect(label(RECON_RESULT_LABEL.matched)).toEqual(["s1", "s2"]);
    expect(label(RECON_RESULT_LABEL.onlyTransport)).toEqual(["d2"]);
    expect(label(RECON_RESULT_LABEL.mismatch)).toEqual(["d1"]);
  });
});
