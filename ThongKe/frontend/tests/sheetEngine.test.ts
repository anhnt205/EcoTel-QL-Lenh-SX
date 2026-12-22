import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { fillSheet } from "@/modules/report/sheet/sheetExcel";
import { compileFormula, isErr } from "@/modules/report/sheet/sheetFormula";
import { evaluator, parseNumber, prepare, retitle, type SheetModel } from "@/modules/report/sheet/sheetModel";
import khaiThac from "@/modules/report/sheet/models/KSX-BC-KHAI-THAC.json";

const calc = (f: string, cells: Record<string, number | string> = {}) =>
  compileFormula(f)((r, c) => {
    const k = `${r},${c}`;
    return k in cells ? cells[k] : null;
  });

describe("công thức bảng tính", () => {
  it("số học, thứ tự phép tính, % và lũy thừa", () => {
    expect(calc("1+2*3")).toBe(7);
    expect(calc("(1+2)*3")).toBe(9);
    expect(calc("-2^2+10%")).toBeCloseTo(4.1);
    expect(calc("+B1-A1", { "1,2": 10, "1,1": 4 })).toBe(6);
  });
  it("chia cho 0 báo #DIV/0!, IFERROR bắt được", () => {
    expect(isErr(calc("1/0"))).toBe(true);
    expect(calc("IFERROR(1/0,0)")).toBe(0);
    expect(calc("IFERROR(5,0)")).toBe(5);
  });
  it("SUM / ROUND / IF / MAX trên vùng ô, bỏ qua chữ", () => {
    const c = { "1,1": 1, "2,1": 2, "3,1": "abc", "4,1": 4 };
    expect(calc("SUM(A1:A4)", c)).toBe(7);
    expect(calc("MAX(A1:A4)", c)).toBe(4);
    expect(calc("ROUND(2.345,2)")).toBe(2.35);
    expect(calc('IF(A1>0,"dương","không")', c)).toBe("dương");
  });
  it("cú pháp sai và tên hàm lạ thành lỗi, không ném ngoại lệ", () => {
    expect(isErr(calc("1+"))).toBe(true);
    expect(isErr(calc("FOO(1)"))).toBe(true);
    expect(isErr(calc("Sheet2!A1"))).toBe(true);
  });
  it("parseNumber hiểu cả 1.234,5 / 1234.5 / 12,5", () => {
    expect(parseNumber("1.234,5")).toBe(1234.5);
    expect(parseNumber("1234.5")).toBe(1234.5);
    expect(parseNumber("12,5")).toBe(12.5);
    expect(parseNumber("1.234")).toBe(1234);
    expect(parseNumber("abc")).toBeNull();
  });
  it("retitle đổi tháng / năm trong tiêu đề mẫu", () => {
    expect(retitle("THÁNG 9 NĂM 2026", 2027, 3)).toBe("THÁNG 3 NĂM 2027");
    expect(retitle("THEO DÕI XÚC ĐẤT PA-TH9 -2026", 2026, 11)).toBe("THEO DÕI XÚC ĐẤT PA-TH11 -2026");
  });
  it("mẫu nghiệm thu nhiên liệu: 'THÁNG 09-2026' đổi theo kỳ; dòng nơi, ngày ký của file gốc để trống ngày / tháng (2026-12-20)", () => {
    expect(retitle("BIÊN BẢN NGHIỆM THU NHIÊN LIỆU KHAI THÁC 1- THÁNG 09-2026", 2026, 12)).toBe("BIÊN BẢN NGHIỆM THU NHIÊN LIỆU KHAI THÁC 1- THÁNG 12-2026");
    expect(retitle("CÔNG TRƯỜNG STTT THÁNG 09 - 2026", 2027, 3)).toBe("CÔNG TRƯỜNG STTT THÁNG 03 - 2027");
    expect(retitle("Cửa Ông , ngày 12 Tháng 10 năm 2026", 2026, 12)).toBe("Cửa Ông , ngày …… Tháng …… năm 2026");
    expect(retitle("Cẩm phả, ngày 11 tháng 07 năm 2024", 2026, 12)).toBe("Cẩm phả, ngày …… tháng …… năm 2026");
    expect(retitle("THÁNG 09 NĂM 2026", 2026, 12)).toBe("THÁNG 12 NĂM 2026");
  });
});

describe("sheet BC KHAI THÁC dựng từ mẫu", () => {
  const model = khaiThac as unknown as SheetModel;
  const p = prepare(model);
  it("số liệu tháng 9 của mẫu được bỏ trống, công thức giữ nguyên", () => {
    const get = evaluator(p, {}, 2026, 12);
    expect(get(9, 2)).toBeNull(); // B9: Đất SX Khai thác 1 — ô nhập
    expect(get(38, 6)).toBe(0); // F38 = SUM(F7:F37)
  });
  it("nhập số vào ô thì cột tổng và dòng TỔNG tự tính (F = B+C+D+E, TỔNG = SUM)", () => {
    const get = evaluator(p, { "9,2": 100, "9,3": 50, "9,4": 25, "10,2": 10 }, 2026, 12);
    expect(get(9, 6)).toBe(175);
    expect(get(10, 6)).toBe(10);
    expect(get(38, 6)).toBe(185);
    expect(get(38, 2)).toBe(110);
    // M = F + K (K = G+H+I+J)
    const g2 = evaluator(p, { "9,2": 100, "9,7": 5 }, 2026, 12);
    expect(g2(9, 13)).toBe(105);
  });
  it("ghi Excel giữ công thức và gộp ô", () => {
    const wb = new ExcelJS.Workbook();
    const ws = fillSheet(wb, model, { "9,2": 100 }, 2026, 12, "T12");
    // 2026-12-20: tờ gốc không có Quốc hiệu → thêm 4 dòng đầu biểu chuẩn, cả tờ (và tham chiếu trong công thức) dời xuống 4 dòng
    expect((ws.getCell("F13").value as { formula: string }).formula).toBe("B13+C13+D13+E13");
    expect(ws.getCell("B13").value).toBe(100);
    expect(ws.getCell("A1").value).toBe("TẬP ĐOÀN CÔNG NGHIỆP");
    expect(String(ws.getCell("A5").value)).toContain("CÔNG TY");
    expect(String(ws.getCell("A8").value)).toContain("THÁNG 12 NĂM 2026"); // 2026-12-22: BC khai thác = bản chép PA, THÁNG x NĂM y ở dòng 4 (A4 + 4)
  });
});
