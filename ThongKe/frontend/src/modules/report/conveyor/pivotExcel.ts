/** Tải xuống "Sản lượng" đúng bố cục sheet mẫu: đầu trang, bảng PXVT × chỉ tiêu, dòng Grand Total cộng bằng công thức (CĐBQ = Tổng Tkm ÷ Tổng KLVC), khối ký. */
import type * as ExcelJS from "exceljs";
import { PT } from "@/lib/paperHeading";
import type { ConveyorDoc } from "./conveyorLogic";
import { PIVOT_COLUMNS, type PivotSheet } from "./pivotLogic";

const FONT = "Times New Roman";
const THIN = { style: "thin" as const };
const BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };
const BLUE = "FF0000CC";
const HEAD = 8;

type Style = { bold?: boolean; italic?: boolean; size?: number; color?: string; align?: "left" | "center" | "right"; underline?: boolean };

const colName = (n: number) => {
  let s = "";
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
};
const numFmt = (scale: number) => (scale > 0 ? `#,##0.${"0".repeat(scale)}` : "#,##0");

export function fillPivotSheet(wb: ExcelJS.Workbook, sheet: PivotSheet, doc: ConveyorDoc, year: number, month: number) {
  const lastCol = 1 + PIVOT_COLUMNS.length;
  const ws = wb.addWorksheet(`T${String(month).padStart(2, "0")}-${year}`, {
    pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: `${HEAD}:${HEAD}`, margins: { left: 0.7, right: 0.7, top: 0.75, bottom: 0.75, header: 0.3, footer: 0.3 } /* lề Normal (2026-12-23) */ },
  });
  ws.getColumn(1).width = 14;
  for (let c = 2; c <= lastCol; c++) ws.getColumn(c).width = 15;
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
  block(`A1:${colName(Math.min(4, rightFrom - 1))}1`, t.leftTop, { size: PT.company });
  block(`${colName(rightFrom)}1:${colName(lastCol)}1`, t.rightTop, { size: PT.nation, bold: true });
  block(`A3:${colName(Math.min(4, rightFrom - 1))}3`, t.leftOrg, { size: PT.unit, bold: true, underline: true });
  block(`${colName(rightFrom)}2:${colName(lastCol)}2`, t.motto, { size: PT.motto, bold: true, underline: true });
  block(`${colName(rightFrom)}3:${colName(lastCol)}3`, t.placeDate, { size: PT.other, italic: true });
  block(`A5:${colName(lastCol)}5`, t.title, { size: PT.title, bold: true });
  if (t.attach) block(`A6:${colName(lastCol)}6`, t.attach, { size: PT.attach, italic: true, color: BLUE });

  put(`A${HEAD}`, "PXVT", { bold: true, align: "center", size: PT.colHead });
  PIVOT_COLUMNS.forEach((c, i) => put(`${colName(2 + i)}${HEAD}`, c.label, { bold: true, align: "center", size: PT.colHead }));
  ws.getRow(HEAD).height = 60; // tiêu đề cột cỡ 14

  const colOf = (key: string) => colName(2 + PIVOT_COLUMNS.findIndex((c) => c.key === key));
  let r = HEAD + 1;
  const first = r;
  const rowOf = (values: Record<string, number>, r: number, total: boolean) =>
    PIVOT_COLUMNS.forEach((c, i) => {
      const address = `${colName(2 + i)}${r}`;
      if (c.key === "bsnlSpntCn") return void put(address, "", { align: "right" });
      const v = values[c.key] ?? 0;
      const cell =
        c.key === "cdbq"
          ? put(address, { formula: `IF(${colOf("totalTon")}${r}=0,0,${colOf("totalTkm")}${r}/${colOf("totalTon")}${r})`, result: v }, { bold: total, align: "right" })
          : total
            ? put(address, { formula: `SUM(${colName(2 + i)}${first}:${colName(2 + i)}${r - 1})`, result: v }, { bold: true, align: "right" })
            : put(address, v, { align: "right" });
      cell.numFmt = numFmt(c.scale);
    });
  for (const l of sheet.lines) {
    put(`A${r}`, l.unit || "(chưa có PXVT)", { bold: true });
    rowOf(l.values, r, false);
    r++;
  }
  put(`A${r}`, "Grand Total", { bold: true });
  rowOf(sheet.total.values, r, true);
  for (let row = HEAD; row <= r; row++) for (let c = 1; c <= lastCol; c++) ws.getCell(row, c).border = BORDER;

  let s = r + 3;
  for (let i = 0; i < doc.signers.length; i += 2) {
    doc.signers.slice(i, i + 2).forEach((p, side) => {
      const [a, b] = side === 0 ? ["A", colName(Math.min(5, rightFrom - 1))] : [colName(Math.max(rightFrom, lastCol - 4)), colName(lastCol)];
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

export async function exportPivot(sheet: PivotSheet, doc: ConveyorDoc, year: number, month: number): Promise<void> {
  const [{ default: Excel }, { saveWorkbook }] = await Promise.all([import("exceljs"), import("@/lib/excelBook")]);
  const wb = new Excel.Workbook();
  fillPivotSheet(wb, sheet, doc, year, month);
  await saveWorkbook(wb, `San-luong_T${String(month).padStart(2, "0")}-${year}.xlsx`);
}
