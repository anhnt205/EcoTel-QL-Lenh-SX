/** Tải xuống báo cáo "bảng tính" đúng bố cục sheet mẫu: chữ, công thức, gộp ô, khung, độ rộng cột. */
import type * as ExcelJS from "exceljs";
import { isErr } from "./sheetFormula";
import { cellFormat, evaluator, inBoxCell, noFrame, prepare, rawOf, strayCols, tableBox, type Overrides, type SheetModel } from "./sheetModel";
import { HEADING_ROWS, sheetHeadingNeed, shiftFormulaRows } from "./sheetHeading";
import { MODERATE_MARGINS, NATION_LINES, ORG_LINES, placeLine, PT } from "@/lib/paperHeading";
import { headRowCount, writeHeadExcel, type HeadTexts } from "./sheetPaperHead";
import { writeSignExcel, type SheetSign } from "./sheetSign";

const THIN = { style: "thin" as const };

export function fillSheet(wb: ExcelJS.Workbook, model: SheetModel, overrides: Overrides, year: number, month: number, sheetName: string, showHidden = false, head?: HeadTexts, sign?: SheetSign) {
  const p = prepare(model);
  const get = evaluator(p, overrides, year, month);
  const ws = wb.addWorksheet(sheetName.replace(/[\/?*[\]:]/g, " ").slice(0, 31), {
    pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: MODERATE_MARGINS },
  });
  // tờ gốc không có Quốc hiệu: dời cả tờ xuống K dòng, ghi đầu biểu chuẩn vào K dòng trên cùng (sheetHeading.ts)
  const need = sheetHeadingNeed(model, overrides);
  const K = head ? headRowCount(head) : need.needed ? HEADING_ROWS : 0;
  const stray = new Set(strayCols(model)); // cột tính thừa ngoài khung bảng: ẩn như trên màn hình
  for (let c = 1; c <= model.cols; c++) {
    const col = ws.getColumn(c);
    col.width = model.widths[c - 1] ?? 9;
    if (!showHidden && (model.hiddenCols.includes(c) || stray.has(c))) col.hidden = true;
  }
  for (const [r, h] of Object.entries(model.heights)) ws.getRow(Number(r) + K).height = h;
  for (const r of model.hiddenRows) ws.getRow(r + K).hidden = true;
  for (const [r1, c1, r2, c2] of model.merges) ws.mergeCells(r1 + K, c1, r2 + K, c2);

  for (let r = 1; r <= model.rows; r++) {
    for (let c = 1; c <= model.cols; c++) {
      if (p.covered.has(r * 4096 + c)) continue;
      const rec = p.tpl.get(r * 4096 + c);
      const s = rec?.[2] ? model.styles[rec[2] - 1] : undefined;
      const raw = rawOf(p, overrides, r, c, year, month);
      const cell = ws.getCell(r + K, c);
      const v = get(r, c);
      if (raw.kind === "formula") cell.value = { formula: shiftFormulaRows(raw.text, K), result: isErr(v) ? undefined : (v as number | string | boolean) };
      else if (raw.kind === "num") cell.value = raw.num;
      else if (raw.kind === "text") cell.value = raw.text;
      if (!s) continue;
      cell.font = { name: "Times New Roman", size: s.sz ?? 11, bold: !!s.b, italic: !!s.i, underline: !!s.u, color: s.fc ? { argb: `FF${s.fc.slice(1)}` } : undefined };
      if (s.bg) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: `FF${s.bg.slice(1)}` } };
      cell.alignment = { horizontal: s.h === "fill" ? "left" : s.h, vertical: s.v === "bottom" ? "bottom" : s.v === "top" ? "top" : "middle", wrapText: !!s.w };
      if (s.bd && (!tableBox(model) || inBoxCell(model, r, c))) cell.border = { top: s.bd & 1 ? THIN : undefined, right: s.bd & 2 ? THIN : undefined, bottom: s.bd & 4 ? THIN : undefined, left: s.bd & 8 ? THIN : undefined };
      const nf = typeof v === "number" || raw.kind === "num" ? cellFormat(model, r, c, s.nf) : s.nf;
      if (nf) cell.numFmt = nf;
    }
  }
  // mọi ô trong khung bảng đủ 4 đường kẻ (kể cả ô trống mẫu không có kiểu) — như trên màn hình
  const box = tableBox(model);
  if (box)
    for (let r = box.top; r <= box.bottom; r++)
      for (let c = box.left; c <= box.right; c++) if (!noFrame(model, p.tpl.get(r * 4096 + c)?.[2])) ws.getCell(r + K, c).border = { top: THIN, right: THIN, bottom: THIN, left: THIN };
  // ô gộp: khung của ô gốc phải phủ cả vùng
  for (const [r1, c1, r2, c2] of model.merges) {
    const rec = p.tpl.get(r1 * 4096 + c1);
    const inBox = !!box && r1 >= box.top && r2 <= box.bottom && c1 >= box.left && c2 <= box.right && !noFrame(model, rec?.[2]);
    const bd = inBox ? 15 : box || !rec?.[2] ? 0 : (model.styles[rec[2] - 1].bd ?? 0);
    if (!bd) continue;
    for (let r = r1; r <= r2; r++)
      for (let c = c1; c <= c2; c++)
        ws.getCell(r + K, c).border = { top: r === r1 && bd & 1 ? THIN : undefined, bottom: r === r2 && bd & 4 ? THIN : undefined, left: c === c1 && bd & 8 ? THIN : undefined, right: c === c2 && bd & 2 ? THIN : undefined };
  }
  const shown = (c: number) => showHidden || (!model.hiddenCols.includes(c) && !stray.has(c));
  const visible: number[] = [];
  for (let c = box?.left ?? 1; c <= (box?.right ?? model.cols); c++) if (shown(c)) visible.push(c);
  if (head) writeHeadExcel(ws, head, visible);
  else if (K) writeSheetHeading(ws, model, need.hasCompany, year, box?.right ?? model.cols);
  // khối ký (tờ mẫu chưa có chỗ ký): cách dòng cuối của tờ 2 dòng
  if (sign && (sign.signers.length || sign.reviewers.length)) writeSignExcel(ws, sign, model.rows + K + 3, visible);
  return ws;
}

/** K dòng đầu: Tập đoàn / (Công ty) bên trái, Quốc hiệu / Tiêu ngữ / "Cửa Ông, ngày …" bên phải. */
function writeSheetHeading(ws: ExcelJS.Worksheet, model: SheetModel, hasCompany: boolean, year: number, right: number) {
  const hidden = new Set(model.hiddenCols);
  const visible: number[] = [];
  for (let c = 1; c <= Math.max(right, 2); c++) if (!hidden.has(c)) visible.push(c);
  const half = Math.max(1, Math.min(6, Math.floor(visible.length / 2)));
  const L = [visible[0] ?? 1, visible[half - 1] ?? 1];
  const R = [visible[Math.max(half, visible.length - half)] ?? 2, visible[visible.length - 1] ?? 2];
  const left = [ORG_LINES[0], ORG_LINES[1], hasCompany ? "" : ORG_LINES[2]];
  const rightT = [NATION_LINES[0], NATION_LINES[1], placeLine(year)];
  for (let i = 0; i < 3; i++) {
    const r = i + 1;
    if (L[1] > L[0]) ws.mergeCells(r, L[0], r, L[1]);
    if (R[1] > R[0]) ws.mergeCells(r, R[0], r, R[1]);
    const a = ws.getCell(r, L[0]);
    a.value = left[i] || null;
    a.font = { name: "Times New Roman", size: i === 2 ? PT.company : PT.other, bold: i === 2, underline: i === 2 };
    a.alignment = { horizontal: "center" };
    const b = ws.getCell(r, R[0]);
    b.value = rightT[i];
    b.font = { name: "Times New Roman", size: [PT.nation, PT.motto, PT.other][i], bold: i < 2, underline: i === 1, italic: i === 2 };
    b.alignment = { horizontal: "center" };
    ws.getRow(r).height = Math.max(ws.getRow(r).height ?? 15, (i === 0 ? PT.nation : PT.motto) * 1.4);
  }
}

export async function exportSheet(model: SheetModel, overrides: Overrides, year: number, month: number, name: string, showHidden = false, head?: HeadTexts, sign?: SheetSign): Promise<void> {
  const [{ default: Excel }, { saveWorkbook }] = await Promise.all([import("exceljs"), import("@/lib/excelBook")]);
  const wb = new Excel.Workbook();
  fillSheet(wb, model, overrides, year, month, name, showHidden, head, sign);
  await saveWorkbook(wb, `${name.replace(/[\/:*?"<>|]/g, " ").trim()}_T${String(month).padStart(2, "0")}-${year}.xlsx`);
}
