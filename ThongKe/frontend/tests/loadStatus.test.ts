import { describe, it, expect } from "vitest";
import { loadStatusToLevel, rodaLabel, isRodaStatus, LOAD_STATUS_OPTIONS, LOAD_COLUMN_LABEL } from "../src/modules/dataentry/shared/constants";

// 2026-12-03 — mức tải: Đủ tải (mặc định) / Roda(2/3T) / Khác; Roda và 2/3T gộp một lựa chọn RODA_2_3.
describe("Mức tải Roda(2/3T)", () => {
  it("danh sách lựa chọn + tiêu đề cột", () => {
    expect(LOAD_STATUS_OPTIONS.map((o) => o.value)).toEqual(["Đủ tải", "Roda(2/3T)", "Khác"]);
    expect(LOAD_COLUMN_LABEL).toBe("Roda(2/3T); Khác");
  });
  it("lựa chọn → gửi máy chủ", () => {
    expect(loadStatusToLevel("Đủ tải")).toEqual({ loadLevelType: "FULL_LOAD", loadLevelCustomValue: null });
    for (const s of ["Roda(2/3T)", "Roda", "Roda (2/3)", "2/3T", "roda (2/3t)"]) {
      expect(loadStatusToLevel(s)).toEqual({ loadLevelType: "RODA_2_3", loadLevelCustomValue: null });
    }
    expect(loadStatusToLevel("Khác", " 1 / 2 ")).toEqual({ loadLevelType: "OTHER", loadLevelCustomValue: "1/2" });
  });
  it("máy chủ → nhãn", () => {
    expect(rodaLabel(null)).toBe("Roda(2/3T)");
    expect(rodaLabel("2/3T")).toBe("Roda(2/3T)");
    expect(isRodaStatus("Roda(2/3T)")).toBe(true);
    expect(isRodaStatus("2/3")).toBe(false);
    expect(isRodaStatus("Khác")).toBe(false);
  });
});

// 2026-12-03 — cột "Người nhập chuyến" dạng "thẻ lương - Tên"
import { enteredByLabel } from "../src/modules/dataentry/shared/constants";
describe("Người nhập chuyến", () => {
  it("thẻ lương - Tên; chuyến cũ trống", () => {
    expect(enteredByLabel("5769", "Lê Văn Thắng")).toBe("5769 - Lê Văn Thắng");
    expect(enteredByLabel(null, "Lê Văn Thắng")).toBe("Lê Văn Thắng");
    expect(enteredByLabel(null, null)).toBe("");
  });
});
