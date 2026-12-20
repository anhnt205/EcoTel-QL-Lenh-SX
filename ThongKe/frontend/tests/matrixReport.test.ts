import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { fillMatrixSheet } from "@/modules/report/conveyor/matrixExcel";
import { buildMatrixSheet, defaultMatrixDoc, type MatrixRow } from "@/modules/report/conveyor/matrixLogic";
import { cleanHidden } from "@/modules/report/conveyor/reportState";

const r = (day: number, excavator: string, cargo: string, m3: number, unloadingFloor: string | null = "T1"): MatrixRow => ({
  date: `2026-09-${String(day).padStart(2, "0")}`, excavator, cargoCode: cargo, cargoName: cargo, seamGroup: "10.", floor: -90, unloadingFloor, m3, pending: 0,
});
// số liệu lấy từ sheet T09-2026 của file mẫu
const rows: MatrixRow[] = [
  r(3, "P24.", "Nomin.", 4090), r(4, "P24.", "Nomin.", 2714), r(3, "P10.", "Nomin.", 2017.8), r(4, "P10.", "Nomin.", 458), r(12, "P10.", "D.UOT", 100),
  r(3, "P10.", "B.chan", 50, "T2"), r(3, "P10.", "B.chan", 20, "T2"),
];

describe("báo cáo Tổng hợp số liệu thống kê băng tải", () => {
  it("dòng = máy xúc × chủng loại, cột = ngày có số liệu, cộng dòng / cột / tổng", () => {
    const s = buildMatrixSheet(rows);
    expect(s.days).toEqual([3, 4, 12]);
    expect(s.groups.map((g) => g.excavator)).toEqual(["P10.", "P24."]);
    expect(s.groups[0].lines.map((l) => l.cargo)).toEqual(["Nomin.", "D.UOT", "B.chan"]);
    expect(s.groups[0].lines[2].cells[3]).toBe(70);
    expect(s.groups[1].lines[0].total).toBe(6804);
    expect(s.dayTotals[3]).toBe(4090 + 2017.8 + 70);
    expect(s.grandTotal).toBeCloseTo(4090 + 2714 + 2017.8 + 458 + 100 + 70, 5);
  });

  it("lọc máy xúc / chủng loại / tầng dỡ tải thì bảng, ngày và tổng chỉ tính phần còn hiện", () => {
    expect(buildMatrixSheet(rows, { areas: [], floors: [], excavators: ["P24."] }).groups.map((g) => g.excavator)).toEqual(["P10."]);
    // ô «Chủng loại (trong bảng)» đã bỏ: `cargos` trong bản lưu cũ không còn ẩn dòng nào
    const oldCargo = buildMatrixSheet(rows, { areas: [], floors: [], excavators: [], cargos: ["D.UOT"] });
    expect(oldCargo.grandTotal).toBeCloseTo(buildMatrixSheet(rows).grandTotal, 5);
    const noSeam = buildMatrixSheet(rows, { areas: [], floors: [], excavators: [], unloadFloors: ["T2"] });
    expect(noSeam.groups[0].lines.map((l) => l.cargo)).toEqual(["Nomin.", "D.UOT"]);
    expect(buildMatrixSheet(rows).options.unloadFloors).toEqual(["T1", "T2"]);
    // bản lưu cũ còn lọc Nhóm vỉa / Tầng xúc: ô lọc đã bỏ nên KHÔNG được ẩn số liệu âm thầm
    expect(buildMatrixSheet(rows, { areas: ["10."], floors: ["-90"], excavators: [] }).grandTotal).toBeCloseTo(buildMatrixSheet(rows).grandTotal, 5);
  });

  it("cleanHidden chỉ thêm cargos khi có (bản lưu của báo cáo khác không đổi)", () => {
    expect(cleanHidden({ areas: [], floors: [], excavators: [] })).toEqual({ areas: [], floors: [], excavators: [] });
    expect(Object.keys(cleanHidden({ areas: [], floors: [], excavators: [] }))).not.toContain("cargos");
    expect(cleanHidden({ areas: [], floors: [], excavators: [], cargos: ["a"] }).cargos).toEqual(["a"]);
  });

  it("Excel: công thức cộng dòng, cột và tổng khớp số trên màn hình", () => {
    const s = buildMatrixSheet(rows);
    const wb = new ExcelJS.Workbook();
    const ws = fillMatrixSheet(wb, s, defaultMatrixDoc(2026, 9), 2026, 9);
    expect(ws.getCell("A8").value).toBe("Máy xúc");
    expect(ws.getCell("C9").value).toBe(3);
    expect(ws.getCell("A10").value).toBe("P10.");
    const lastCol = 6; // A B + 3 ngày + cộng = F
    expect((ws.getCell(10, lastCol).value as { formula: string }).formula).toBe("SUM(C10:E10)");
    const total = 10 + 4;
    expect(ws.getCell(`A${total}`).value).toBe("Tổng Cộng");
    expect((ws.getCell(total, lastCol).value as { result: number }).result).toBeCloseTo(s.grandTotal, 5);
  });
});
