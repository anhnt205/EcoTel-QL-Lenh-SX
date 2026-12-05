import { describe, it, expect } from "vitest";
import {
  applyFilters,
  dimValue,
  distinctValues,
  formatMeasure,
  pivot,
  rowsOfGroup,
  SIDE_CONFIG,
  type QuickProductionRow,
} from "../src/modules/dataentry/quickproduction/quickProduction";

// 2026-12-06 — tab "Sản lượng" (sản lượng nhanh) theo 2 PivotTable chủ dự án gửi
const rows: QuickProductionRow[] = [
  { date: "2026-12-07", shift: "1", pxvt: "PXVT1", excavator: "P26.", kind: "DAT", cargoType: "NKSXLĐ", vehicleCode: "468", trips: 2, shiftVehicles: 1, m3: 65, ton: 77.48, tkm: 306, fuel: 46 },
  { date: "2026-12-08", shift: "2", pxvt: "PXVT1", excavator: "P23.", kind: "DAT", cargoType: "NKSXLĐ", vehicleCode: "469", trips: 1, m3: 32.5, ton: 38.74, tkm: 161, fuel: 31 },
  { date: "2026-12-10", shift: "1", pxvt: "PXVT2", excavator: "P26.", kind: "THAN", cargoType: "Than", vehicleCode: "468", trips: 1, m3: 32.5, ton: 38.74, tkm: 95, fuel: 15 },
  { date: "2026-11-30", shift: "3", pxvt: null, excavator: "HT4.", kind: "DAT", trips: 4, m3: 10 },
];

describe("Sản lượng nhanh — lọc / gom như PivotTable", () => {
  it("Tháng, Ngày suy từ ngày; trường trống = (Trống)", () => {
    // 2026-12-06: ô lọc tách Năm / Tháng như PivotTable mẫu
    expect(dimValue(rows[0], "month")).toBe("12");
    expect(dimValue(rows[0], "year")).toBe("2026");
    expect(dimValue(rows[0], "day")).toBe("7");
    expect(dimValue(rows[3], "pxvt")).toBe("(Trống)");
  });

  it("gom theo Ngày (Vận tải) + Tổng cộng; ngày xếp tự nhiên", () => {
    const { lines, total } = pivot(rows.slice(0, 3), SIDE_CONFIG.transport.groupBy);
    expect(lines.map((l) => l.key)).toEqual(["7", "8", "10"]);
    expect(total.values.trips).toBe(4);
    expect(total.values.m3).toBe(130);
    expect(total.values.fuel).toBe(92);
  });

  it("gom theo Máy xúc (Khai thác); lọc Phân loại = DAT", () => {
    const dat = applyFilters(rows, { kind: ["DAT"] });
    const { lines, total } = pivot(dat, SIDE_CONFIG.mining.groupBy);
    expect(lines.map((l) => [l.key, l.values.m3])).toEqual([["HT4.", 10], ["P23.", 32.5], ["P26.", 65]]);
    expect(total.values.m3).toBe(107.5);
  });

  it("giá trị của ô lọc thu hẹp theo các ô lọc khác (trừ chính nó)", () => {
    const f = { pxvt: ["PXVT1"], vehicleCode: ["468"] };
    expect(distinctValues(applyFilters(rows, f, "vehicleCode"), "vehicleCode")).toEqual(["468", "469"]);
    expect(distinctValues(rows, "pxvt")).toEqual(["PXVT1", "PXVT2", "(Trống)"]);
    expect(applyFilters(rows, f)).toHaveLength(1);
  });

  it("bấm một số → các chuyến cấu thành ô đó (null = Tổng cộng)", () => {
    expect(rowsOfGroup(rows, "excavator", "P26.").map((r) => r.date)).toEqual(["2026-12-07", "2026-12-10"]);
    expect(rowsOfGroup(rows, "day", "8")).toHaveLength(1);
    expect(rowsOfGroup(rows, "day", null)).toHaveLength(rows.length);
  });

  it("hiển thị số: 0 → '-', tách nghìn kiểu Việt", () => {
    expect(formatMeasure(0, 0)).toBe("-");
    expect(formatMeasure(1084.72, 2)).toBe("1.084,72");
    expect(formatMeasure(4703, 0)).toBe("4.703");
  });
});
