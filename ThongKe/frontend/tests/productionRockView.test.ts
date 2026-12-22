import { describe, expect, it } from "vitest";
import { rowsForRockView } from "../src/modules/production/rockView";
import type { ProductionReportRow } from "../src/modules/production/productionService";

const row = (p: Partial<ProductionReportRow>) => ({ id: 1, totalTon: 100, totalTkm: 500, wasteRockTon: 20, wasteRockM3: 8, ...p }) as ProductionReportRow;

describe("Sản lượng thống kê — tab Trước / Sau trừ đá (2026-12-22)", () => {
  const rows = [
    row({ id: 1, totalTonBeforeRock: 120, totalTkmBeforeRock: 600 }), // NKSXLĐ đã trừ đá 20 t
    row({ id: 2, daXitRow: true, totalTon: 20, totalTkm: 100, wasteRockTon: null, wasteRockM3: null }), // dòng DaXit.NK
  ];

  it("Sau trừ đá: giữ nguyên bảng như trước nay", () => {
    expect(rowsForRockView(rows, "after")).toBe(rows);
  });

  it("Trước trừ đá: than vẫn gồm đá (số chưa trừ), cột Đá thải trống, bỏ dòng DaXit.NK", () => {
    const out = rowsForRockView(rows, "before");
    expect(out.map((r) => r.id)).toEqual([1]);
    expect(out[0]).toMatchObject({ totalTon: 120, totalTkm: 600, wasteRockTon: null, wasteRockM3: null });
  });

  it("dòng máy chủ chưa có số trước trừ đá (bản cũ) → giữ số đang có", () => {
    expect(rowsForRockView([row({ id: 3 })], "before")[0]).toMatchObject({ totalTon: 100, totalTkm: 500 });
  });
});
