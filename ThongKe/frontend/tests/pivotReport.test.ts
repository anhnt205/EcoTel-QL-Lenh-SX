import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { fillPivotSheet } from "@/modules/report/conveyor/pivotExcel";
import { buildPivotSheet, defaultPivotDoc, PIVOT_COLUMNS, type PivotRow } from "@/modules/report/conveyor/pivotLogic";

const row = (unit: string | null, o: Partial<PivotRow> = {}): PivotRow => ({
  unit, loadingPointId: 1, loadingPoint: "10.ĐCS.PA", acceptanceProduct: "Dat_SX", classification: "Đất", excavator: "P10.", vehicleKey: "HM400_C",
  trips: 0, totalM3: 0, totalTon: 0, totalTkm: 0, surveyM3: 0, surveyTon: 0, surveyTkm: 0, fuelCurrentNorm: 0, fuelCurrentNormAccepted: 0, fuelBase: 0,
  bsnlSupplementary: 0, bsnlRainyDay: 0, bsnlMud: 0, bsnlSpnt: 0, bsnlRoda: 0, fuelNormSeasonal: 0, bsnlOther: 0, bsnlMaintenance: 0, ...o,
});
// số liệu dòng VT1 / VT3 của sheet "Sản lượng" file mẫu
const rows: PivotRow[] = [
  row("VT1", { trips: 700, totalM3: 24000, totalTon: 60000, totalTkm: 480000 }),
  row("VT1", { trips: 53, totalM3: 1820.1, totalTon: 8008.1721, totalTkm: 67245.7237, classification: "Than", excavator: "P24." }),
  row("VT3", { trips: 607, totalM3: 20579.4, totalTon: 54220.8929, totalTkm: 453194.7826, vehicleKey: "HM400_B" }),
];

describe("báo cáo Sản lượng (PivotTable theo PXVT)", () => {
  it("cộng theo PXVT, có Grand Total, CĐBQ = Tổng Tkm ÷ Tổng KLVC", () => {
    const s = buildPivotSheet(rows);
    expect(s.lines.map((l) => l.unit)).toEqual(["VT1", "VT3"]);
    expect(s.lines[0].values.trips).toBe(753);
    expect(s.lines[0].values.totalM3).toBeCloseTo(25820.1, 5);
    expect(s.lines[0].values.cdbq).toBeCloseTo(547245.7237 / 68008.1721, 4);
    expect(s.total.values.trips).toBe(1360);
    expect(s.total.values.totalTkm).toBeCloseTo(480000 + 67245.7237 + 453194.7826, 4);
    expect(s.total.values.cdbq).toBeCloseTo(s.total.values.totalTkm / s.total.values.totalTon, 6);
  });

  it("chia cho 0 thì CĐBQ = 0; thiếu số thì coi như 0", () => {
    const s = buildPivotSheet([row("VT9", { totalTon: null, totalTkm: null, trips: 2 })]);
    expect(s.lines[0].values.cdbq).toBe(0);
    expect(s.lines[0].values.trips).toBe(2);
  });

  it("lọc nơi nhận tải / phân loại / máy xúc / chủng loại xe thì bảng và Grand Total chỉ tính phần còn hiện, bộ lọc vẫn liệt kê đủ", () => {
    const none = { areas: [], floors: [], excavators: [] };
    expect(buildPivotSheet(rows, { ...none, floors: ["Than"] }).lines[0].values.trips).toBe(700);
    expect(buildPivotSheet(rows, { ...none, excavators: ["P10."] }).total.values.trips).toBe(53);
    expect(buildPivotSheet(rows, { ...none, cargos: ["HM400_B"] }).lines.map((l) => l.unit)).toEqual(["VT1"]);
    const noPlace = buildPivotSheet(rows, { ...none, areas: ["10.ĐCS.PA"] });
    expect(noPlace.lines).toEqual([]);
    expect(noPlace.options.loadings).toEqual(["10.ĐCS.PA"]);
    expect(noPlace.options.vehicles).toEqual(["HM400_B", "HM400_C"]);
  });

  it("Excel: tiêu đề cột đúng thứ tự, Grand Total và CĐBQ là công thức", () => {
    const wb = new ExcelJS.Workbook();
    const s = buildPivotSheet(rows);
    const ws = fillPivotSheet(wb, s, defaultPivotDoc(2026, 9), 2026, 9);
    expect(ws.getCell("A8").value).toBe("PXVT");
    expect(ws.getCell("B8").value).toBe("Số chuyến");
    expect(ws.getCell(8, 1 + PIVOT_COLUMNS.length).value).toBe("BSNL SC, BD");
    expect(ws.getCell("A9").value).toBe("VT1");
    expect(ws.getCell("B9").value).toBe(753);
    expect(ws.getCell("A11").value).toBe("Grand Total");
    expect((ws.getCell("B11").value as { formula: string }).formula).toBe("SUM(B9:B10)");
    const cd = PIVOT_COLUMNS.findIndex((c) => c.key === "cdbq") + 2;
    expect((ws.getCell(11, cd).value as { formula: string }).formula).toMatch(/^IF\(D11=0,0,E11\/D11\)$/);
  });
});
