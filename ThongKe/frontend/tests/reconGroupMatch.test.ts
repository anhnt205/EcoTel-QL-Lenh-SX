import { describe, it, expect } from "vitest";
import { approveProblem, groupMatchedIds } from "../src/modules/reconciliation/columns/reconGroupMatch";
import type { ReconciliationItem } from "../src/modules/dataentry/types/thong-ke";

// 2026-12-04 — khớp tổng THEO LOẠI HÀNG trong nhóm ngày/ca/xe/máy xúc (tick gợi ý, người dùng tự duyệt)
const ck = { year: 2026, month: 11, day: 1, shift: "Ca 1", vehicleNo: "96", tripCount: 0, cargoType: "", fleet: "" };
const rec = (cargo: string, trips: number, floor = "40") => ({ cargoType: cargo, material: cargo, tripCount: trips, loadStatus: "Đủ tải", receivingPointName: "13-1.NCS", receivingFloor: floor });
const row = (id: string, vt: [string, number] | null, kt: [string, number] | null, approved = false) =>
  ({
    id,
    commonKey: ck,
    transportRecord: vt == null ? undefined : rec(vt[0], vt[1]),
    miningRecord: kt == null ? undefined : rec(kt[0], kt[1], "+40"),
    reconciliationStatus: approved ? "APPROVED" : "PENDING",
    backendRow: { excavatorName: "P12." },
  }) as unknown as ReconciliationItem;

describe("Khớp tổng theo loại hàng", () => {
  it("ảnh xe 96: VT 2+4+3 = KT 9 cùng loại hàng (tầng +40 = 40) → 3 dòng tick; dòng đã duyệt cũ cũng tính (đã bỏ logic duyệt)", () => {
    const ids = groupMatchedIds([
      row("a7", ["Đất nổ mìn công nghệ", 1], ["Đất nổ mìn công nghệ", 1], true),
      row("a8", ["Đất nổ mìn", 2], ["Đất nổ mìn", 9]),
      row("a9", ["Đất nổ mìn", 4], null),
      row("a10", ["Đất nổ mìn", 3], null),
    ]);
    expect([...ids].sort()).toEqual(["a10", "a7", "a8", "a9"]);
  });

  it("ảnh xe 136: Bùn trộn 6+2 = KT 8 → 2 dòng Bùn trộn tick; Đất trong PA bùn (KT không báo) → không", () => {
    const ids = groupMatchedIds([
      row("83", ["Bùn trộn", 6], ["Bùn trộn", 8]),
      row("84", ["Đất trong PA bùn", 6], null),
      row("85", ["Bùn trộn", 2], null),
      row("86", ["Đất trong PA bùn", 2], null),
    ]);
    expect([...ids].sort()).toEqual(["83", "85"]);
  });

  it("nút Duyệt: tick đủ Bùn trộn 6 + 2 vs KT 8 → duyệt được; tick thiếu một dòng hoặc thêm dòng lệch → không, có lý do", () => {
    const r83 = row("83", ["Bùn trộn", 6], ["Bùn trộn", 8]);
    const r84 = row("84", ["Đất trong PA bùn", 6], null);
    const r85 = row("85", ["Bùn trộn", 2], null);
    expect(approveProblem([r83, r85])).toBeNull();
    expect(approveProblem([r83])).toContain("Vận tải 6 ≠ Khai thác 8");
    expect(approveProblem([r83, r84, r85])).toContain("Đất trong PA bùn: Vận tải 6 ≠ Khai thác 0");
    expect(approveProblem([])).not.toBeNull();
  });

  it("tổng lệch → không tick", () => {
    expect(groupMatchedIds([row("a", ["Bùn trộn", 2], ["Bùn trộn", 9]), row("b", ["Bùn trộn", 4], null)]).size).toBe(0);
  });
});
