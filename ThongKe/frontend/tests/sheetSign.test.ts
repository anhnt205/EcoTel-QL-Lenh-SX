import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import pa from "../src/modules/report/sheet/models/KSX-BC-KHAI-THAC.json";
import ckcd from "../src/modules/report/sheet/models/NTNL-CKCD.json";
import vt1 from "../src/modules/report/sheet/models/NLTH-QTNL-VT1.json";
import ngthu from "../src/modules/report/sheet/models/NLTH-THNL-NGTHU.json";
import { cleanSign, defaultSign, defaultSignFor, templateHasSigners } from "../src/modules/report/sheet/sheetSign";
import { defaultHeadTexts, hideOldHead } from "../src/modules/report/sheet/sheetPaperHead";
import { fillSheet } from "../src/modules/report/sheet/sheetExcel";
import type { SheetModel } from "../src/modules/report/sheet/sheetModel";

const M = (m: unknown) => m as SheetModel;

describe("khối Người ký / Ký nháy cho tờ bảng tính chưa có chỗ ký (2026-12-22)", () => {
  it("chỉ thêm cho tờ mà file mẫu chưa có khối ký", () => {
    expect(templateHasSigners(M(pa))).toBe(false);
    expect(templateHasSigners(M(ckcd))).toBe(false);
    expect(templateHasSigners(M(vt1))).toBe(true); // "Người lập biểu"
    expect(templateHasSigners(M(ngthu))).toBe(true); // "KT. GIÁM ĐỐC"
  });

  it("mặc định một khối ký Công ty; bản lưu thiếu / sai kiểu được làm sạch", () => {
    const d = defaultSign();
    expect(d.signers).toHaveLength(1);
    expect(d.reviewers).toEqual([]);
    expect(cleanSign(undefined)).toEqual(d);
    expect(cleanSign({ signers: [{ org: "PHÒNG ĐKSX", title: "TRƯỞNG PHÒNG", name: 3 }], reviewers: "x" })).toEqual({
      signers: [{ org: "PHÒNG ĐKSX", title: "TRƯỞNG PHÒNG", name: "", userId: null }],
      reviewers: [],
    });
  });

  it("biểu nghiệm thu nhiên liệu (NTNL-*): đủ thành phần ký của nhóm; bản lưu còn khối mặc định cũ được nâng lên, bản đã chỉnh giữ nguyên (2026-12-23)", () => {
    const d = defaultSignFor("NTNL-CTR-KT1");
    expect(d.signers.map((s) => s.org)).toEqual(["K/T KẾ TOÁN TRƯỞNG", "Phòng CV", "Phòng Vật tư", "K/T GIÁM ĐỐC"]);
    expect(defaultSignFor("KSX-P-A")).toEqual(defaultSign());
    expect(cleanSign({ signers: defaultSign().signers, reviewers: [] }, d).signers).toEqual(d.signers);
    const edited = { signers: [{ org: "CÔNG TY CP THAN CAO SƠN - TKV", title: "KT GIÁM ĐỐC\nPHÓ GIÁM ĐỐC", name: "Trần B" }], reviewers: [] };
    expect(cleanSign(edited, d).signers[0].name).toBe("Trần B");
    expect(cleanSign({ signers: defaultSign().signers, reviewers: [] }).signers).toHaveLength(1); // biểu khác: giữ như cũ
  });

  it("Excel: 4 người ký xếp một hàng ngang", async () => {
    const sign = defaultSignFor("NTNL-CTR-KT1");
    const ws = fillSheet(new ExcelJS.Workbook(), hideOldHead(M(pa)), {}, 2026, 12, "PA", false, defaultHeadTexts("KSX-P-A", 2026, 12), sign);
    const at: Record<string, { r: number; c: number }> = {};
    ws.eachRow((row, r) => row.eachCell((cell, c) => typeof cell.value === "string" && (at[cell.value] = { r, c })));
    const rows = new Set(sign.signers.map((s) => at[s.org].r));
    expect(rows.size).toBe(1);
    const cols = sign.signers.map((s) => at[s.org].c);
    expect([...cols].sort((a, b) => a - b)).toEqual(cols);
    expect(new Set(cols).size).toBe(4);
  });

  it("Excel: khối ký ghi sau dòng cuối của tờ, người ký chia hai nửa, ký nháy ở dưới", () => {
    const head = defaultHeadTexts("KSX-P-A", 2026, 12);
    const sign = {
      signers: [
        { org: "PHÒNG KỸ THUẬT", title: "NGƯỜI LẬP", name: "Nguyễn Văn A" },
        { org: "CÔNG TY", title: "KT GIÁM ĐỐC\nPHÓ GIÁM ĐỐC", name: "Trần B" },
      ],
      reviewers: [{ title: "2. TP TĐ-ĐC", name: "Lê C" }],
    };
    const model = hideOldHead(M(pa));
    const ws = fillSheet(new ExcelJS.Workbook(), model, {}, 2026, 12, "PA", false, head, sign);
    const texts: { r: number; c: number; v: string }[] = [];
    ws.eachRow((row, r) => row.eachCell((cell, c) => typeof cell.value === "string" && texts.push({ r, c, v: cell.value })));
    const at = (v: string) => texts.find((t) => t.v === v);
    const last = Math.max(...texts.filter((t) => t.v === "PHÒNG KỸ THUẬT" || t.v === "CÔNG TY").map((t) => t.r));
    expect(at("PHÒNG KỸ THUẬT")!.r).toBeGreaterThan(model.rows);
    expect(at("PHÒNG KỸ THUẬT")!.r).toBe(at("CÔNG TY")!.r);
    expect(at("CÔNG TY")!.c).toBeGreaterThan(at("PHÒNG KỸ THUẬT")!.c);
    expect(at("PHÓ GIÁM ĐỐC")!.r).toBe(last + 2);
    expect(at("Trần B")!.r).toBeGreaterThan(at("PHÓ GIÁM ĐỐC")!.r + 3);
    expect(at("2. TP TĐ-ĐC:......................Lê C")!.r).toBeGreaterThan(at("Trần B")!.r);
    expect(ws.getCell(at("PHÒNG KỸ THUẬT")!.r, at("PHÒNG KỸ THUẬT")!.c).font?.bold).toBe(true);
  });
});
