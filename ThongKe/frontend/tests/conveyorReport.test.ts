import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { fillConveyorSheet } from "@/modules/report/conveyor/conveyorExcel";
import { areaLabel, blankDoc, buildConveyorSheet, fillText, normalizeDoc, parseQuantity, type ConveyorRow } from "@/modules/report/conveyor/conveyorLogic";

const row = (seamGroup: string, floor: number, excavator: string, density: number, m3: number, extra: Partial<ConveyorRow> = {}): ConveyorRow => ({
  seamGroup, floor, excavator, density, m3, ton: m3 * density, m3Td: m3 * 2, tonTd: m3 * density * 2, pending: 0, ...extra,
});
const rows = [row("11.", -15, "P15.", 2.638, 100), row("10.", -105, "HT7.", 2.635, 20), row("10.", -90, "E12.", 2.635, 10), row("10.", -105, "E12.", 2.635, 30)];

describe("báo cáo Băng tải – Bản kê", () => {
  it("nhóm vỉa → tầng cao trước → máy xúc; cộng tầng, cộng vỉa, tổng", () => {
    const sheet = buildConveyorSheet([...rows, row("10.", -90, "X", 2.6, 0, { m3: null, ton: null, pending: 3 })], false);
    expect(sheet.lines.map((l) => [l.kind, l.area, l.floor, l.excavator || l.label, l.m3])).toEqual([
      ["item", "VỈA 10", "-90", "E12.", 10],
      ["floor", "", "-90 Cộng:", "", 10],
      ["item", "", "-105", "E12.", 30],
      ["item", "", "", "HT7.", 20],
      ["floor", "", "-105 Cộng:", "", 50],
      ["seam", "", "", "Σ VỈA 10", 60],
      ["item", "VỈA 11", "-15", "P15.", 100],
      ["floor", "", "-15 Cộng:", "", 100],
      ["seam", "", "", "Σ VỈA 11", 100],
    ]);
    expect(sheet.total.m3).toBe(160);
    expect(sheet.total.density).toBe(2.637);
    expect(sheet.pending).toBe(3);
    expect(buildConveyorSheet(rows, true).total.m3).toBe(320); // áp hệ số trắc địa
  });

  it("chữ theo tháng, số gõ tay, và mang chữ sang tháng mới thì bỏ số nhập tay", () => {
    expect(fillText("tháng {thang}-{nam}", 2026, 1)).toBe("tháng 01-2026");
    expect([parseQuantity("8.472"), parseQuantity("3213,5"), parseQuantity("3213"), parseQuantity("")]).toEqual([8472, 3213.5, 3213, null]);
    const saved = { texts: { title: "KHÁC" } as never, outM3: "5", signers: [] };
    expect([normalizeDoc(saved, false).outM3, normalizeDoc(saved, true).outM3]).toEqual(["5", ""]);
    expect(normalizeDoc(saved, true).texts.title).toBe("KHÁC");
    expect(normalizeDoc(saved, true).texts.motto).toBe("Độc lập - Tự do - Hạnh phúc");
    expect(normalizeDoc(null, false, blankDoc("Báo cáo than")).texts.title).toBe("BÁO CÁO THAN");
    expect([areaLabel("10."), areaLabel("Ngoài Ktr"), areaLabel(null)]).toEqual(["VỈA 10", "Ngoài Ktr", "CHƯA CÓ NHÓM VỈA"]);
  });

  it("file Excel: công thức cộng đúng ô, J = G − I, người ký ở dưới bảng", () => {
    const doc = normalizeDoc({ outTon: "100", signers: [{ org: "A", title: "GĐ", name: "Ông A" }, { org: "B", title: "PGĐ", name: "Bà B" }], reviewers: [{ title: "2. TP", name: "C" }] }, false);
    const ws = fillConveyorSheet(new ExcelJS.Workbook(), buildConveyorSheet(rows, false), doc, 2026, 1);
    expect(ws.name).toBe("T01 2026");
    const formula = (a: string) => (ws.getCell(a).value as { formula: string }).formula;
    expect([ws.getCell("B14").value, ws.getCell("C14").value, ws.getCell("D14").value, ws.getCell("E14").value]).toEqual(["VỈA 10", -90, "E12.", 10]);
    expect(formula("E15")).toBe("SUM(E14:E14)");
    expect(formula("E18")).toBe("SUM(E16:E17)");
    expect(formula("E19")).toBe("E15+E18"); // Σ vỉa 10
    expect(formula("E21")).toBe("SUM(E20:E20)");
    expect(formula("G22")).toBe("G21"); // Σ vỉa 11
    expect(ws.getCell("A23").value).toBe("TỔNG SỐ");
    expect([formula("E23"), formula("J23"), ws.getCell("I23").value]).toEqual(["E19+E22", "G23-N(I23)", 100]);
    expect([ws.getCell("A25").value, ws.getCell("G25").value, ws.getCell("A32").value, ws.getCell("G32").value]).toEqual(["A", "B", "Ông A", "Bà B"]);
    expect(ws.getCell("A33").value).toBe("2. TP:......................C");
    expect(ws.getCell("A7").value).toContain("tháng 01-2026");
  });
});
