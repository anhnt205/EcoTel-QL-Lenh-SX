import { describe, expect, it, vi } from "vitest";
import ExcelJS from "exceljs";
import { downloadWorkbook, type XlsxColumn } from "@/lib/excelBook";

/** File Tải xuống kiểu báo cáo (như Khai thác): tiêu đề xanh, sheet danh mục riêng, cột mã ẩn ở cuối, cột tự tính xám. */
describe("downloadWorkbook — kiểu report", () => {
  it("dựng đúng sheet danh mục, màu tiêu đề, cột mã ẩn", async () => {
    let blob: Blob | undefined;
    vi.stubGlobal("document", { createElement: () => ({ click() {}, remove() {} }), body: { appendChild() {} } });
    URL.createObjectURL = vi.fn((b: Blob) => { blob = b; return "blob:x"; });
    URL.revokeObjectURL = vi.fn();
    const columns: XlsxColumn[] = [
      { header: "Máy xúc", kind: "text", required: true, list: ["M1 - Máy một"], strict: false, catalog: [{ code: "M1", name: "Máy một" }, { code: "M2", name: "Máy hai" }] },
      { header: "Tổng tấn", kind: "number", info: true, locked: true },
      { header: "Mã chuyến", kind: "number", hidden: true, info: true, locked: true },
    ];
    await downloadWorkbook("t.xlsx", [{ name: "DuLieu", columns, rows: [["M1", 5, 7]], spareRows: 3, report: true }], [["HD"]]);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await blob!.arrayBuffer());
    expect(wb.worksheets.map((w) => w.name)).toEqual(["DuLieu", "Máy xúc", "HuongDan"]);
    const ws = wb.getWorksheet("DuLieu")!;
    expect((ws.getCell("A1").fill as any).fgColor.argb).toBe("FF2F75B5"); // cột bắt buộc cũng xanh, không cam
    expect((ws.getCell("B1").fill as any).fgColor.argb).toBe("FF7F7F7F"); // cột tự tính xám
    expect(ws.getCell("A1").font.name).toBe("Times New Roman");
    expect(ws.getColumn(3).hidden).toBe(true);
    expect(ws.getCell("C2").value).toBe(7);
    const cat = wb.getWorksheet("Máy xúc")!;
    expect(cat.getCell("A1").value).toBe("Mã");
    expect(cat.getCell("A3").value).toBe("M2");
    expect(cat.getCell("B3").value).toBe("Máy hai");
    expect((ws.getCell("A2").dataValidation as any).formulae[0]).toBe("'Máy xúc'!$A$2:$A$3");
  });
});
