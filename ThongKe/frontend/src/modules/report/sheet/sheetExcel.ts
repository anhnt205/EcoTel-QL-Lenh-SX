/** Tải xuống báo cáo "bảng tính" đúng bố cục sheet mẫu: chữ, công thức, gộp ô, khung, độ rộng cột. */
import type * as ExcelJS from "exceljs";
import { isErr } from "./sheetFormula";
import { evaluator, inBoxCell, prepare, rawOf, strayCols, tableBox, type Overrides, type SheetModel } from "./sheetModel";

const THIN = { style: "thin" as const };

export function fillSheet(wb: ExcelJS.Workbook, model: SheetModel, overrides: Overrides, year: number, month: number, sheetName: string, showHidden = false) {
  const p = prepare(model);
  const get = evaluator(p, overrides, year, month);
  const ws = wb.addWorksheet(sheetName.replace(/[\/?*[\]:]/g, " ").slice(0, 31), {
    pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.7, right: 0.7, top: 0.75, bottom: 0.75, header: 0.3, footer: 0.3 } },
  });
  const stray = new Set(strayCols(model)); // cột tính thừa ngoài khung bảng: ẩn như trên màn hình
  for (let c = 1; c <= model.cols; c++) {
    const col = ws.getColumn(c);
    col.width = model.widths[c - 1] ?? 9;
    if (!showHidden && (model.hiddenCols.includes(c) || stray.has(c))) col.hidden = true;
  }
  for (const [r, h] of Object.entries(model.heights)) ws.getRow(Number(r)).height = h;
  for (const r of model.hiddenRows) ws.getRow(r).hidden = true;
  for (const [r1, c1, r2, c2] of model.merges) ws.mergeCells(r1, c1, r2, c2);

  for (let r = 1; r <= model.rows; r++) {
    for (let c = 1; c <= model.cols; c++) {
      if (p.covered.has(r * 4096 + c)) continue;
      const rec = p.tpl.get(r * 4096 + c);
      const s = rec?.[2] ? model.styles[rec[2] - 1] : undefined;
      const raw = rawOf(p, overrides, r, c, year, month);
      const cell = ws.getCell(r, c);
      const v = get(r, c);
      if (raw.kind === "formula") cell.value = { formula: raw.text, result: isErr(v) ? undefined : (v as number | string | boolean) };
      else if (raw.kind === "num") cell.value = raw.num;
      else if (raw.kind === "text") cell.value = raw.text;
      if (!s) continue;
      cell.font = { name: "Times New Roman", size: s.sz ?? 11, bold: !!s.b, italic: !!s.i, underline: !!s.u, color: s.fc ? { argb: `FF${s.fc.slice(1)}` } : undefined };
      if (s.bg) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: `FF${s.bg.slice(1)}` } };
      cell.alignment = { horizontal: s.h === "fill" ? "left" : s.h, vertical: s.v === "bottom" ? "bottom" : s.v === "top" ? "top" : "middle", wrapText: !!s.w };
      if (s.bd && (!tableBox(model) || inBoxCell(model, r, c))) cell.border = { top: s.bd & 1 ? THIN : undefined, right: s.bd & 2 ? THIN : undefined, bottom: s.bd & 4 ? THIN : undefined, left: s.bd & 8 ? THIN : undefined };
      if (s.nf) cell.numFmt = s.nf;
    }
  }
  // mọi ô trong khung bảng đủ 4 đường kẻ (kể cả ô trống mẫu không có kiểu) — như trên màn hình
  const box = tableBox(model);
  if (box) for (let r = box.top; r <= box.bottom; r++) for (let c = box.left; c <= box.right; c++) ws.getCell(r, c).border = { top: THIN, right: THIN, bottom: THIN, left: THIN };
  // ô gộp: khung của ô gốc phải phủ cả vùng
  for (const [r1, c1, r2, c2] of model.merges) {
    const rec = p.tpl.get(r1 * 4096 + c1);
    const inBox = !!box && r1 >= box.top && r2 <= box.bottom && c1 >= box.left && c2 <= box.right;
    const bd = inBox ? 15 : box || !rec?.[2] ? 0 : (model.styles[rec[2] - 1].bd ?? 0);
    if (!bd) continue;
    for (let r = r1; r <= r2; r++)
      for (let c = c1; c <= c2; c++)
        ws.getCell(r, c).border = { top: r === r1 && bd & 1 ? THIN : undefined, bottom: r === r2 && bd & 4 ? THIN : undefined, left: c === c1 && bd & 8 ? THIN : undefined, right: c === c2 && bd & 2 ? THIN : undefined };
  }
  return ws;
}

export async function exportSheet(model: SheetModel, overrides: Overrides, year: number, month: number, name: string, showHidden = false): Promise<void> {
  const [{ default: Excel }, { saveWorkbook }] = await Promise.all([import("exceljs"), import("@/lib/excelBook")]);
  const wb = new Excel.Workbook();
  fillSheet(wb, model, overrides, year, month, name, showHidden);
  await saveWorkbook(wb, `${name.replace(/[\/:*?"<>|]/g, " ").trim()}_T${String(month).padStart(2, "0")}-${year}.xlsx`);
}
