/** Tải xuống "Tổng hợp số liệu thống kê băng tải" đúng bố cục sheet mẫu: đầu trang, bảng máy xúc × chủng loại × ngày, cộng bằng công thức, khối ký. */
import type * as ExcelJS from "exceljs";
import { PT } from "@/lib/paperHeading";
import type { ConveyorDoc } from "./conveyorLogic";
import type { MatrixSheet } from "./matrixLogic";

const FONT = "Times New Roman";
const THIN = { style: "thin" as const };
const BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };
const BLUE = "FF0000CC";
const HEAD = 8;

type Style = { bold?: boolean; italic?: boolean; size?: number; color?: string; align?: "left" | "center" | "right"; underline?: boolean };

export function fillMatrixSheet(wb: ExcelJS.Workbook, sheet: MatrixSheet, doc: ConveyorDoc, year: number, month: number) {
  const days = sheet.days;
  const lastCol = 2 + Math.max(1, days.length) + 1;
  const col = (n: number) => {
    let s = "";
    for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
    return s;
  };
  const ws = wb.addWorksheet(`T${String(month).padStart(2, "0")}-${year}`, {
    pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: `${HEAD}:${HEAD + 1}`, margins: { left: 0.7, right: 0.7, top: 0.75, bottom: 0.75, header: 0.3, footer: 0.3 } /* lề Normal (2026-12-23) */ },
  });
  ws.getColumn(1).width = 11.6;
  ws.getColumn(2).width = 13.5;
  for (let c = 3; c <= lastCol; c++) ws.getColumn(c).width = c === lastCol ? 12.7 : 9.3;
  const put = (address: string, value: ExcelJS.CellValue, s: Style = {}) => {
    const c = ws.getCell(address);
    c.value = value;
    c.font = { name: FONT, size: s.size ?? PT.body, bold: s.bold, italic: s.italic, underline: s.underline, color: s.color ? { argb: s.color } : undefined };
    c.alignment = { horizontal: s.align ?? "left", vertical: "middle", wrapText: true };
    return c;
  };
  const block = (range: string, text: string, s: Style = {}) => {
    ws.mergeCells(range);
    const [a] = range.split(":");
    put(a, text, { align: "center", ...s });
    const row = ws.getRow(Number(/\d+/.exec(a)![0]));
    row.height = Math.max(row.height ?? 15, text.split("\n").length * (s.size ?? PT.body) * 1.4);
  };
  const rightFrom = Math.max(5, Math.floor(lastCol / 2) + 1);
  const t = doc.texts;
  block(`A1:${col(Math.min(4, rightFrom - 1))}1`, t.leftTop, { size: PT.company });
  block(`${col(rightFrom)}1:${col(lastCol)}1`, t.rightTop, { size: PT.nation, bold: true });
  block(`A3:${col(Math.min(4, rightFrom - 1))}3`, t.leftOrg, { size: PT.unit, bold: true, underline: true });
  block(`${col(rightFrom)}2:${col(lastCol)}2`, t.motto, { size: PT.motto, bold: true, underline: true });
  block(`${col(rightFrom)}3:${col(lastCol)}3`, t.placeDate, { size: PT.other, italic: true });
  block(`A5:${col(lastCol)}5`, t.title, { size: PT.title, bold: true });
  block(`A6:${col(lastCol)}6`, t.attach, { size: PT.attach, italic: true, color: BLUE });
  put(`${col(lastCol)}7`, "ĐVT: m3", { italic: true, align: "right" });

  const first = 3;
  const lastDay = lastCol - 1;
  ws.mergeCells(`A${HEAD}:A${HEAD + 1}`);
  ws.mergeCells(`B${HEAD}:B${HEAD + 1}`);
  ws.mergeCells(`${col(first)}${HEAD}:${col(lastDay)}${HEAD}`);
  ws.mergeCells(`${col(lastCol)}${HEAD}:${col(lastCol)}${HEAD + 1}`);
  put(`A${HEAD}`, "Máy xúc", { bold: true, align: "center", size: PT.colHead });
  put(`B${HEAD}`, "Chủng loại hàng", { bold: true, align: "center", size: PT.colHead });
  put(`${col(first)}${HEAD}`, "Ngày", { bold: true, align: "center", size: PT.colHead });
  put(`${col(lastCol)}${HEAD}`, "Cộng (m3)", { bold: true, align: "center", size: PT.colHead });
  days.forEach((d, i) => put(`${col(first + i)}${HEAD + 1}`, d, { bold: true, align: "center", size: PT.colHead }));

  let r = HEAD + 2;
  const startData = r;
  for (const g of sheet.groups) {
    const top = r;
    for (const l of g.lines) {
      put(`B${r}`, l.cargo);
      days.forEach((d, i) => {
        if (l.cells[d]) put(`${col(first + i)}${r}`, l.cells[d], { align: "right" }).numFmt = "#,##0.0";
      });
      put(`${col(lastCol)}${r}`, { formula: `SUM(${col(first)}${r}:${col(lastDay)}${r})`, result: l.total }, { bold: true, align: "right" }).numFmt = "#,##0.0";
      r++;
    }
    if (g.lines.length > 1) ws.mergeCells(`A${top}:A${r - 1}`);
    put(`A${top}`, g.excavator, { bold: true, align: "center" });
  }
  const total = r;
  ws.mergeCells(`A${total}:B${total}`);
  put(`A${total}`, "Tổng Cộng", { bold: true, align: "center" });
  days.forEach((d, i) => {
    const c = col(first + i);
    put(`${c}${total}`, { formula: `SUM(${c}${startData}:${c}${total - 1})`, result: sheet.dayTotals[d] ?? 0 }, { bold: true, align: "right" }).numFmt = "#,##0.0";
  });
  put(`${col(lastCol)}${total}`, { formula: `SUM(${col(lastCol)}${startData}:${col(lastCol)}${total - 1})`, result: sheet.grandTotal }, { bold: true, align: "right" }).numFmt = "#,##0.0";
  for (let row = HEAD; row <= total; row++) for (let c = 1; c <= lastCol; c++) ws.getCell(row, c).border = BORDER;

  let s = total + 3;
  for (let i = 0; i < doc.signers.length; i += 2) {
    doc.signers.slice(i, i + 2).forEach((p, side) => {
      const [a, b] = side === 0 ? ["A", col(Math.min(5, rightFrom - 1))] : [col(Math.max(rightFrom, lastCol - 4)), col(lastCol)];
      block(`${a}${s}:${b}${s}`, p.org, { bold: true, size: PT.other });
      block(`${a}${s + 1}:${b}${s + 1}`, p.title, { bold: true, size: PT.other });
      block(`${a}${s + 6}:${b}${s + 6}`, p.name, { bold: true, size: PT.other });
    });
    s += 8;
  }
  doc.reviewers.forEach((p) => {
    put(`A${s}`, `${p.title}:......................${p.name}`).alignment = { horizontal: "left" };
    s++;
  });
  return ws;
}

export async function exportMatrix(sheet: MatrixSheet, doc: ConveyorDoc, year: number, month: number): Promise<void> {
  const [{ default: Excel }, { saveWorkbook }] = await Promise.all([import("exceljs"), import("@/lib/excelBook")]);
  const wb = new Excel.Workbook();
  fillMatrixSheet(wb, sheet, doc, year, month);
  await saveWorkbook(wb, `Tong-hop-so-lieu-thong-ke-san-luong-dat-da-do-vao-bunke-bang-tai_T${String(month).padStart(2, "0")}-${year}.xlsx`);
}
