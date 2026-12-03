import { describe, it, expect } from "vitest";
import { groupMatchedIds } from "../src/modules/reconciliation/columns/reconGroupMatch";
import type { ReconciliationItem } from "../src/modules/dataentry/types/thong-ke";

// 2026-12-04 — ảnh chủ dự án: xe 96 / P12, Vận tải 2 + 4 + 3, Khai thác 9, các trường trùng → nhóm khớp tổng (tick gợi ý)
const ck = { year: 2026, month: 11, day: 1, shift: "Ca 1", vehicleNo: "96", tripCount: 0, cargoType: "", fleet: "" };
const rec = (cargo: string, trips: number, floor = "40") => ({ cargoType: cargo, material: cargo, tripCount: trips, loadStatus: "Đủ tải", receivingPointName: "13-1.NCS", receivingFloor: floor });
const row = (id: string, vt: number | null, kt: number | null, extra: { cargo?: string; approved?: boolean; ktFloor?: string } = {}) =>
  ({
    id,
    commonKey: ck,
    transportRecord: vt == null ? undefined : rec(extra.cargo ?? "Đất nổ mìn", vt),
    miningRecord: kt == null ? undefined : rec("Đất nổ mìn", kt, extra.ktFloor ?? "+40"),
    reconciliationStatus: extra.approved ? "APPROVED" : "PENDING",
    backendRow: { excavatorName: "P12." },
  }) as unknown as ReconciliationItem;

describe("Khớp tổng nhóm", () => {
  it("VT 2+4+3 = KT 9, các trường trùng (tầng +40 = 40) → cả 3 dòng khớp; dòng đã duyệt cùng xe không tính", () => {
    const ids = groupMatchedIds([
      row("a7", 1, 1, { cargo: "Đất nổ mìn công nghệ", approved: true }),
      row("a8", 2, 9),
      row("a9", 4, null),
      row("a10", 3, null),
    ]);
    expect([...ids].sort()).toEqual(["a10", "a8", "a9"]);
  });

  it("tổng lệch hoặc khác Loại hàng → không khớp", () => {
    expect(groupMatchedIds([row("a", 2, 9), row("b", 4, null)]).size).toBe(0);
    expect(groupMatchedIds([row("a", 2, 9), row("b", 4, null), row("c", 3, null, { cargo: "Than" })]).size).toBe(0);
  });
});
