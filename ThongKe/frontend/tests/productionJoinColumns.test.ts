import { describe, expect, it } from "vitest";
import { ALL_REPORT_COLUMNS, cellValue } from "../src/modules/production/productionReportColumns";
import type { ProductionReportRow } from "../src/modules/production/productionService";

const row = { seamGroupName: "V7", benchGroup: "+10", excavatorCode: "HT6", loadingPointName: "Vỉa 7", unloadingPointName: "Bãi A", excavatorTypeName: "EX1200", excavatorRankName: "C" } as unknown as ProductionReportRow;
const col = (label: string) => ALL_REPORT_COLUMNS.find((c) => c.label === label)!;

describe("Báo cáo thống kê — cột ghép nối như tiêu đề", () => {
  it("nối các cột thành phần theo đúng thứ tự trên tiêu đề, cách nhau bằng _", () => {
    expect(cellValue(row, col("Nhóm tầng + Máy xúc"))).toBe("+10_HT6");
    expect(cellValue(row, col("Nhóm vỉa + Nhóm tầng"))).toBe("V7_+10");
    expect(cellValue(row, col("Nhóm vỉa + Nhóm tầng + Nơi dở tải"))).toBe("V7_+10_Bãi A");
    expect(cellValue(row, col("Nơi nhận tải + Nơi dỡ tải"))).toBe("Vỉa 7_Bãi A");
    expect(cellValue(row, col("Nơi nhận tải + Nhóm tầng"))).toBe("Vỉa 7_+10");
    expect(cellValue(row, col("Nơi nhận tải + Nhóm tầng + Nơi dỡ thải"))).toBe("Vỉa 7_+10_Bãi A");
    expect(cellValue(row, col("Chủng loại máy + Hạng máy"))).toBe("EX1200_C");
  });
  it("thành phần trống thì bỏ qua", () => {
    expect(cellValue({ ...row, benchGroup: null } as ProductionReportRow, col("Nhóm vỉa + Nhóm tầng"))).toBe("V7");
    expect(cellValue({ ...row, seamGroupName: null, benchGroup: "" } as ProductionReportRow, col("Nhóm vỉa + Nhóm tầng"))).toBe("");
  });
});
