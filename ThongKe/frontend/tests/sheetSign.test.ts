import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import pa from "../src/modules/report/sheet/models/KSX-BC-KHAI-THAC.json";
import ckcd from "../src/modules/report/sheet/models/NTNL-CKCD.json";
import vt1 from "../src/modules/report/sheet/models/NLTH-QTNL-VT1.json";
import ngthu from "../src/modules/report/sheet/models/NLTH-THNL-NGTHU.json";
import { cleanSign, defaultSign, templateHasSigners } from "../src/modules/report/sheet/sheetSign";
import { defaultHeadTexts, hideOldHead } from "../src/modules/report/sheet/sheetPaperHead";
import { fillSheet } from "../src/modules/report/sheet/sheetExcel";
import type { SheetModel } from "../src/modules/report/sheet/sheetModel";

const M = (m: unknown) => m as SheetModel;

describe("khối Người ký / Ký nháy cho tờ bảng tính chưa có chỗ ký (2026-12-22)", () => {
  it("chỉ thêm cho tờ mà file mẫu chưa có khối ký", () => {
    expect(templateHasSigners(M(pa))).toBe(false);
    expect(templateHasSigners(M(ckcd))).toBe(true); // "Quản đốc / Phòng KT / Phòng CV" — trước đây bị chèn thừa khối KT GIÁM ĐỐC
    expect(templateHasSigners(M(vt1))).toBe(true); // "Người lập biểu"
    expect(templateHasSigners(M(ngthu))).toBe(true); // "KT. GIÁM ĐỐC"
  });

  it("6 biểu NTNL-* đã có khối ký riêng (Quản đốc, Phòng KT…) → không chèn thêm khối KT GIÁM ĐỐC; 3 tờ ĐKSX chưa có thì vẫn thêm", () => {
    const all = import.meta.glob("../src/modules/report/sheet/models/*.json", { eager: true, import: "default" });
    const has = (code: string) => templateHasSigners(M(all[`../src/modules/report/sheet/models/${code}.json`]));
    for (const c of ["NTNL-CTR-KT1", "NTNL-CTR-KT2", "NTNL-CT-KT3", "NTNL-CT-KHOAN", "NTNL-CTR-STTT", "NTNL-CKCD"]) expect(has(c), c).toBe(true);
    for (const c of ["KSX-P-A", "KSX-BC-KHAI-THAC", "KSX-BUN-MOONG-CN"]) expect(has(c), c).toBe(false);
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
