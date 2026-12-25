import { describe, expect, it } from "vitest";
import { loadKind, mismatchedCols, normalizeFloor } from "../src/modules/reconciliation/columns/reconCellDiff";
import type { ReconciliationItem } from "../src/modules/dataentry/types/thong-ke";

// 2026-12-19 (chủ dự án: "tô vàng đúng ô lệch dữ liệu thôi, không tô cả dòng") — luật so cùng ReconciliationService.fieldsMatch.
const key = { year: 2026, month: 12, day: 1, shift: "Ca 1", vehicleNo: "62" };
const t = (o: Record<string, unknown> = {}) => ({ tripCount: 10, cargoType: "Nomin", loadStatus: "Đủ tải", receivingPointName: "P10", receivingFloor: 55, ...o });
const m = (o: Record<string, unknown> = {}) => ({ tripCount: 10, material: "Nomin", loadStatus: "Đủ tải", receivingPointName: "P10", receivingFloor: "+55", ...o });
const item = (tr: unknown, mi: unknown) =>
  ({ id: "1", commonKey: key, reconciliationStatus: "PENDING", backendRow: {}, transportRecord: tr, miningRecord: mi }) as unknown as ReconciliationItem;

describe("mismatchedCols — chỉ ô lệch", () => {
  it("hai bên giống hệt (tầng +55 = 55) → không ô nào lệch", () => {
    expect(mismatchedCols(item(t(), m())).size).toBe(0);
  });
  it("lệch số chuyến → chỉ hai ô Số chuyến", () => {
    expect([...mismatchedCols(item(t({ tripCount: 9 }), m()))].sort()).toEqual(["miningTrips", "transTrips"]);
  });
  it("lệch loại hàng + tầng → đúng 4 ô", () => {
    const cols = mismatchedCols(item(t({ cargoType: "Đất" }), m({ receivingFloor: "+60" })));
    expect([...cols].sort()).toEqual(["miningCargo", "miningReceivingFloor", "transCargo", "transReceivingFloor"]);
  });
  it("Roda ↔ 2/3T là một loại (không lệch); Đủ tải ↔ Roda là lệch", () => {
    expect(mismatchedCols(item(t({ loadStatus: "Roda" }), m({ loadStatus: "2/3T" }))).size).toBe(0);
    expect([...mismatchedCols(item(t({ loadStatus: "Đủ tải" }), m({ loadStatus: "Roda" })))].sort()).toEqual(["miningLoadStatus", "transLoadStatus"]);
  });
  it("thiếu một bên → không tô (thiếu, không phải lệch)", () => {
    expect(mismatchedCols(item(t(), undefined)).size).toBe(0);
    expect(mismatchedCols(item(undefined, m())).size).toBe(0);
  });
  it("Nơi nhận tải THIẾU (trống) → tô vàng đúng ô trống, kể cả dòng chỉ có một bên (2026-12-26)", () => {
    expect([...mismatchedCols(item(t({ receivingPointName: "" }), m()))].sort()).toEqual(["miningReceivingPoint", "transReceivingPoint"]);
    expect([...mismatchedCols(item(t(), m({ receivingPointName: "" })))].sort()).toEqual(["miningReceivingPoint", "transReceivingPoint"]);
    expect([...mismatchedCols(item(t({ receivingPointName: "" }), undefined))]).toEqual(["transReceivingPoint"]);
  });
});

describe("chuẩn hoá", () => {
  it("tầng lấy SỐ đầu tiên", () => {
    expect(normalizeFloor("+310")).toBe("310");
    expect(normalizeFloor("-150 m")).toBe("-150");
    expect(normalizeFloor(55)).toBe("55");
    expect(normalizeFloor("")).toBe("");
  });
  it("loại Roda", () => {
    expect(loadKind(undefined, undefined)).toBe("full");
    expect(loadKind("Khác", "3/4")).toBe("khac:3/4");
    expect(loadKind("2/3T", "")).toBe("roda");
  });
});
