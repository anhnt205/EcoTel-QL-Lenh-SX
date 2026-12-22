import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { headingYear, placeLine, writeExcelHeading } from "@/lib/paperHeading";
import { shiftFormulaRows, sheetHeadingNeed } from "@/modules/report/sheet/sheetHeading";
import type { SheetModel } from "@/modules/report/sheet/sheetModel";
import pa from "@/modules/report/sheet/models/KSX-P-A.json";
import khaiThac from "@/modules/report/sheet/models/KSX-BC-KHAI-THAC.json";
import sttt from "@/modules/report/sheet/models/NTNL-CTR-STTT.json";

describe("đầu biểu chuẩn (Tập đoàn / Công ty / Quốc hiệu)", () => {
  it("năm ở dòng nơi, ngày lấy theo kỳ báo cáo", () => {
    expect(headingYear("Tháng 12 năm 2026")).toBe(2026);
    expect(headingYear("Từ ngày 01/01/2027 đến ngày 05/01/2027")).toBe(2027);
    expect(headingYear(undefined, new Date(2030, 0, 1))).toBe(2030);
    expect(placeLine(2026)).toBe("Cửa Ông, ngày …… tháng …… năm 2026");
  });

  it("file Excel: 4 dòng hai khối trái / phải, rồi tiêu đề + kỳ ở giữa; trả số dòng đã ghi", () => {
    const ws = new ExcelJS.Workbook().addWorksheet("x");
    const n = writeExcelHeading(ws, 8, { unit: "Phòng ĐKSX", formCode: "Mẫu 01", title: "Báo cáo thử", period: "Tháng 12 năm 2026" });
    expect(ws.getCell("A1").value).toBe("TẬP ĐOÀN CÔNG NGHIỆP");
    expect(ws.getCell("A3").value).toBe("CÔNG TY CỔ PHẦN THAN CAO SƠN - TKV");
    expect(ws.getCell("A4").value).toBe("ĐƠN VỊ: Phòng ĐKSX");
    expect(ws.getCell("E1").value).toBe("CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM");
    expect(ws.getCell("E2").value).toBe("Độc lập - Tự do - Hạnh phúc");
    expect(ws.getCell("E3").value).toBe("Mẫu 01");
    expect(ws.getCell("E4").value).toBe("Cửa Ông, ngày …… tháng …… năm 2026");
    expect(ws.getCell("A6").value).toBe("BÁO CÁO THỬ");
    expect(ws.getCell("A7").value).toBe("Tháng 12 năm 2026");
    expect(n).toBe(ws.rowCount);
    const sz = (a: string) => ws.getCell(a).font.size;
    expect([sz("A1"), sz("A3"), sz("A4"), sz("E1"), sz("E2"), sz("E4"), sz("A6"), sz("A7")]).toEqual([12, 14, 12, 16, 14, 12, 16, 14]); // cỡ chữ chung 2026-12-22
  });
});

describe("báo cáo bảng tính thiếu Quốc hiệu", () => {
  it("nhận đúng tờ cần thêm đầu biểu", () => {
    expect(sheetHeadingNeed(pa as unknown as SheetModel)).toEqual({ needed: true, hasCompany: true }); // mẫu PA 2026-12-22 có dòng CÔNG TY như BC khai thác
    expect(sheetHeadingNeed(khaiThac as unknown as SheetModel)).toEqual({ needed: true, hasCompany: true });
    expect(sheetHeadingNeed(sttt as unknown as SheetModel).needed).toBe(false);
  });
  it("ô người dùng ghi đè có Quốc hiệu thì thôi không thêm", () => {
    expect(sheetHeadingNeed(pa as unknown as SheetModel, { "1,8": "CỘNG HOÀ XÃ HỘI CHỦ NGHĨA VIỆT NAM" }).needed).toBe(false);
  });
  it("dời tham chiếu ô trong công thức, không đụng chuỗi và tên hàm", () => {
    expect(shiftFormulaRows("B9+C9+D9+E9", 4)).toBe("B13+C13+D13+E13");
    expect(shiftFormulaRows("SUM($B$5:C35)*2", 4)).toBe("SUM($B$9:C39)*2");
    expect(shiftFormulaRows('IF(A1="A1",LOG10(B2),0)', 3)).toBe('IF(A4="A1",LOG10(B5),0)');
    expect(shiftFormulaRows("ROUND(H7/1000,2)", 1)).toBe("ROUND(H8/1000,2)");
    expect(shiftFormulaRows("A1", 0)).toBe("A1");
  });
});
