import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import pa from "../src/modules/report/sheet/models/KSX-P-A.json";
import bun from "../src/modules/report/sheet/models/KSX-BUN-MOONG-CN.json";
import kt from "../src/modules/report/sheet/models/KSX-BC-KHAI-THAC.json";
import { cleanHeadTexts, defaultHeadTexts, headRowCount, hideOldHead, usesPaperHead, writeHeadExcel } from "../src/modules/report/sheet/sheetPaperHead";
import { fillSheet } from "../src/modules/report/sheet/sheetExcel";
import { tableBox, type SheetModel } from "../src/modules/report/sheet/sheetModel";

const PA = pa as unknown as SheetModel;
const KT = kt as unknown as SheetModel; // mẫu ĐẤT ĐÁ BỐC XÚC TOÀN CÔNG TY NỘI BỘ (PA cũ, nay là BC khai thác)

describe("đầu trang chuẩn báo cáo động cho 4 tờ ĐKSX (2026-12-22)", () => {
  it("4 tờ ĐKSX dùng đầu trang chuẩn, mặc định tiêu đề + THÁNG x NĂM y", () => {
    for (const c of ["KSX-P-A", "KSX-BC-KHAI-THAC", "KSX-VAN-CHUYEN-NOI-BO", "KSX-BUN-MOONG-CN"]) expect(usesPaperHead(c)).toBe(true);
    expect(usesPaperHead("KT-3.1")).toBe(false);
    const d = defaultHeadTexts("KSX-BC-KHAI-THAC", 2026, 12);
    expect(defaultHeadTexts("KSX-P-A", 2026, 12).title).toBe("THEO DÕI XÚC ĐẤT PA"); // PA quay về mẫu THEO DÕI XÚC ĐẤT PA (2026-12-22)
    expect([d.title, d.subtitle, d.leftTop, d.leftOrg]).toEqual(["ĐẤT ĐÁ BỐC XÚC TOÀN CÔNG TY NỘI BỘ", "THÁNG 12 NĂM 2026", "CÔNG TY CỔ PHẦN THAN CAO SƠN - TKV", "PHÒNG ĐKSX"]);
    expect(cleanHeadTexts({ title: "X", attach: 5 }, d)).toEqual({ ...d, title: "X" });
  });

  it("ẩn các dòng đầu trang cũ phía trên khung bảng (không xoá dòng)", () => {
    expect(hideOldHead(PA).hiddenRows).toEqual([1]); // PA: chỉ dòng tiêu đề cũ "THEO DÕI XÚC ĐẤT PA- TH9"
    expect(hideOldHead(bun as unknown as SheetModel).hiddenRows).toEqual([1]);
    expect(hideOldHead(kt as unknown as SheetModel).hiddenRows).toEqual([1, 2, 3, 4]); // BC khai thác = bản chép PA (2026-12-22)
    expect(hideOldHead(PA).rows).toBe(PA.rows);
  });

  it("Excel: đầu trang chuẩn ở trên, cỡ chữ chung, bảng dời xuống đúng số dòng", () => {
    const head = { ...defaultHeadTexts("KSX-P-A", 2026, 12), attach: "(Kèm biên bản 13)" };
    const ws = fillSheet(new ExcelJS.Workbook(), hideOldHead(KT), {}, 2026, 12, "PA", false, head);
    const K = headRowCount(head);
    expect(K).toBe(3 + 1 + 3 + 1);
    const at = (t: string) => {
      let hit: ExcelJS.Cell | undefined;
      ws.eachRow((row) => row.eachCell((c) => { if (c.value === t) hit = c; }));
      return hit!;
    };
    expect(at("CÔNG TY CỔ PHẦN THAN CAO SƠN - TKV").font.size).toBe(16);
    expect(at("PHÒNG ĐKSX").font.size).toBe(14);
    expect(at("CỘNG HOÀ XÃ HỘI CHỦ NGHĨA VIỆT NAM").font.size).toBe(16);
    expect(at("Độc lập - Tự do - Hạnh phúc").font.size).toBe(14);
    expect(at("ĐẤT ĐÁ BỐC XÚC TOÀN CÔNG TY NỘI BỘ").font.size).toBe(16);
    expect(at("THÁNG 12 NĂM 2026").font.size).toBe(14);
    expect(at("(Kèm biên bản 13)").font.size).toBe(12);
    expect(ws.getCell(5 + K, 1).value).toBe("Ngày"); // hàng tiêu đề cột của bảng
    expect(ws.getRow(1 + K).hidden).toBe(true); // dòng đầu trang cũ của mẫu ẩn
    const box = tableBox(KT)!;
    expect(ws.getCell(box.top + K, 2).border?.top).toBeTruthy(); // đường kẻ trên cùng của bảng
  });

  it("writeHeadExcel chia nửa trái / phải theo các cột đang hiện", () => {
    const ws = new ExcelJS.Workbook().addWorksheet("x");
    writeHeadExcel(ws, defaultHeadTexts("KSX-BUN-MOONG-CN", 2026, 1), [1, 2, 3, 4, 5, 6]);
    expect(ws.getCell(1, 1).value).toBe("CÔNG TY CỔ PHẦN THAN CAO SƠN - TKV");
    expect(ws.getCell(1, 4).value).toBe("CỘNG HOÀ XÃ HỘI CHỦ NGHĨA VIỆT NAM");
    expect(ws.getCell(5, 1).value).toBe("THEO DÕI XÚC BÙN MOONG - CN");
  });

  it("BC khai thác: đã bỏ 2 cột đá sàng / đá to bunke (2026-12-22)", () => {
    const K = kt as unknown as SheetModel;
    expect(K.cols).toBe(29);
    expect(K.cells.some((c) => typeof c[4] === "string" && /đá sàng|đá to/i.test(c[4]))).toBe(false);
    expect(tableBox(K)?.right).toBe(29);
  });
});
