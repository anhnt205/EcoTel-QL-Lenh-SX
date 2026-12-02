import { describe, it, expect } from "vitest";
import { loadStatusToLevel, rodaLabel, isRodaStatus, LOAD_STATUS_OPTIONS } from "../src/modules/dataentry/shared/constants";

// 2026-12-01 — Tải trọng: Đủ tải / Roda / 2/3T / Khác; Roda và 2/3T cùng RODA_2_3, chỉ khác nhãn.
describe("Tải trọng Roda / 2/3T", () => {
  it("danh sách lựa chọn", () => {
    expect(LOAD_STATUS_OPTIONS.map((o) => o.value)).toEqual(["Đủ tải", "Roda", "2/3T", "Khác"]);
  });
  it("lựa chọn → gửi máy chủ", () => {
    expect(loadStatusToLevel("Đủ tải")).toEqual({ loadLevelType: "FULL_LOAD", loadLevelCustomValue: null });
    expect(loadStatusToLevel("Roda")).toEqual({ loadLevelType: "RODA_2_3", loadLevelCustomValue: null });
    expect(loadStatusToLevel("Roda (2/3)")).toEqual({ loadLevelType: "RODA_2_3", loadLevelCustomValue: null });
    expect(loadStatusToLevel("2/3T")).toEqual({ loadLevelType: "RODA_2_3", loadLevelCustomValue: "2/3T" });
    expect(loadStatusToLevel("Khác", " 1 / 2 ")).toEqual({ loadLevelType: "OTHER", loadLevelCustomValue: "1/2" });
  });
  it("máy chủ → nhãn", () => {
    expect(rodaLabel(null)).toBe("Roda");
    expect(rodaLabel("2/3T")).toBe("2/3T");
    expect(isRodaStatus("2/3T")).toBe(true);
    expect(isRodaStatus("Khác")).toBe(false);
  });
});
