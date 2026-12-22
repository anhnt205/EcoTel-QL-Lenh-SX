/** Tải xuống "Đá xúc ra khỏi bunke băng tải" đúng bố cục file mẫu: đầu trang, bảng 8 cột, cộng bằng công thức, khối ký. */
import type * as ExcelJS from "exceljs";
import { PT } from "@/lib/paperHeading";
import type { ConveyorDoc } from "./conveyorLogic";
import { parseDensity, type OutSheet } from "./outLogic";

const FONT = "Times New Roman";
const THIN = { style: "thin" as const };
const BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };
const BLUE = "FF0000CC";
const WIDTHS = [10, 13.86, 14.13, 20.27, 15.73, 12.6, 22.4, 21.4];
const HEAD = 10;

type Style = { bold?: boolean; italic?: boolean; size?: number; color?: string; align?: "left" | "center" | "right"; underline?: boolean };

export function fillOutSheet(wb: ExcelJS.Workbook, sheet: OutSheet, doc: ConveyorDoc, year: number, month: number) {
  const ws = wb.addWorksheet(`T${String(month).padStart(2, "0")}.${year}`, {
    pageSetup: { paperSize: 9, orientation: "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: `${HEAD}:${HEAD}`, margins: { left: 0.7, right: 0.7, top: 0.75, bottom: 0.75, header: 0.3, footer: 0.3 } /* lề Normal (2026-12-23) */ },
  });
  ws.columns = WIDTHS.map((width) => ({ width }));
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
  const density = parseDensity(doc.density);
  const t = doc.texts;
  block("A2:D2", t.leftTop, { size: PT.company });
  block("E2:H2", t.rightTop, { size: PT.nation, bold: true });
  block("A3:D3", t.leftOrg, { size: PT.unit, bold: true, underline: true });
  block("E3:H3", t.motto, { size: PT.motto, bold: true, underline: true });
  block("E4:H4", t.placeDate, { size: PT.other, italic: true });
  block("A6:H6", t.title, { size: PT.title, bold: true });
  block("A7:H7", t.subtitle, { size: PT.subtitle, bold: true });
  block("A8:H8", t.attach, { size: PT.attach, italic: true, color: BLUE });

  ["NGÀY", "MÁY XÚC", "PXVT", "SỐ XE", "SỐ CHUYẾN", "M3", "THỂ TRỌNG (tấn/m3)", "KHỐI LƯỢNG\n(tấn)"].forEach((v, i) => put(`${"ABCDEFGH"[i]}${HEAD}`, v, { bold: true, align: "center", size: PT.colHead }));
  ws.getRow(HEAD).height = 42; // tiêu đề cột cỡ 14, 2 dòng

  // ô thể trọng bình quân (D1) mà mọi dòng tham chiếu; H1 = tổng khối lượng các ngày
  put("A1", "Thể trọng bình quân đá đổ băng tải", { bold: true });
  put("D1", density ?? "", { bold: true, align: "center" }).numFmt = "0.000";
  put("E1", "tấn/m3");
  put("F1", "địa chất cấp");

  let r = HEAD + 1;
  const dayRows: number[] = [];
  const itemCells = (row: number, bold: boolean, s: Style = {}) => {
    const g = put(`G${row}`, { formula: "$D$1", result: density ?? 0 }, { bold, align: "right", ...s });
    g.numFmt = "0.000";
    put(`H${row}`, { formula: `ROUND(G${row}*F${row},0)`, result: 0 }, { bold, align: "right", ...s }).numFmt = "#,##0";
  };
  let dayStart = r;
  for (const line of sheet.lines) {
    if (line.kind === "item") {
      if (line.day) put(`A${r}`, Number(line.day), { align: "center" });
      put(`B${r}`, line.excavator);
      put(`C${r}`, line.unit, { align: "center" });
      put(`D${r}`, line.vehicle, { align: "center" });
      put(`E${r}`, line.trips, { align: "right" }).numFmt = "#,##0";
      put(`F${r}`, line.m3, { align: "right" }).numFmt = "#,##0.##";
      itemCells(r, false);
      ws.getCell(`H${r}`).value = { formula: `ROUND(G${r}*F${r},0)`, result: line.ton };
    } else {
      ws.mergeCells(`A${r}:C${r}`);
      put(`A${r}`, line.day, { bold: true });
      put(`E${r}`, { formula: `SUM(E${dayStart}:E${r - 1})`, result: line.trips }, { bold: true, align: "right" }).numFmt = "#,##0";
      put(`F${r}`, { formula: `SUM(F${dayStart}:F${r - 1})`, result: line.m3 }, { bold: true, align: "right" }).numFmt = "#,##0.##";
      itemCells(r, true);
      ws.getCell(`H${r}`).value = { formula: `ROUND(G${r}*F${r},0)`, result: line.ton };
      dayRows.push(r);
      dayStart = r + 1;
    }
    r++;
  }
  const total = r;
  ws.mergeCells(`A${total}:D${total}`);
  put(`A${total}`, "Tổng cộng", { bold: true, align: "center" });
  const sumDays = (col: string) => (dayRows.length ? dayRows.map((x) => `${col}${x}`).join("+") : "0");
  put(`E${total}`, { formula: sumDays("E"), result: sheet.total.trips }, { bold: true, align: "right" }).numFmt = "#,##0";
  put(`F${total}`, { formula: sumDays("F"), result: sheet.total.m3 }, { bold: true, align: "right" }).numFmt = "#,##0.##";
  itemCells(total, true);
  ws.getCell(`H${total}`).value = { formula: `ROUND(G${total}*F${total},0)`, result: sheet.total.ton };
  put("H1", { formula: dayRows.length ? dayRows.map((x) => `H${x}`).join("+") : "0", result: sheet.lines.filter((l) => l.kind === "day").reduce((s, l) => s + l.ton, 0) }, { bold: true, align: "right" }).numFmt = "#,##0";
  for (let row = HEAD; row <= total; row++) for (let col = 1; col <= 8; col++) ws.getCell(row, col).border = BORDER;
  for (let row = HEAD + 1; row <= total; row++) ws.getRow(row).height = 20.25;

  let s = total + 2;
  for (let i = 0; i < doc.signers.length; i += 2) {
    doc.signers.slice(i, i + 2).forEach((p, side) => {
      const [a, b] = side === 0 ? ["A", "D"] : ["F", "H"];
      block(`${a}${s}:${b}${s}`, p.org, { bold: true, size: PT.other });
      block(`${a}${s + 1}:${b}${s + 1}`, p.title, { bold: true, size: PT.other });
      block(`${a}${s + 7}:${b}${s + 7}`, p.name, { bold: true, size: PT.other });
    });
    s += 8;
  }
  doc.reviewers.forEach((p) => {
    put(`A${s}`, `${p.title}:......................${p.name}`).alignment = { horizontal: "left" };
    s++;
  });
  return ws;
}

export async function exportOutBunker(sheet: OutSheet, doc: ConveyorDoc, year: number, month: number): Promise<void> {
  const [{ default: Excel }, { saveWorkbook }] = await Promise.all([import("exceljs"), import("@/lib/excelBook")]);
  const wb = new Excel.Workbook();
  fillOutSheet(wb, sheet, doc, year, month);
  await saveWorkbook(wb, `Tong-hop-san-luong-da-xuc-khoi-bunke-bang-tai_T${String(month).padStart(2, "0")}-${year}.xlsx`);
}
