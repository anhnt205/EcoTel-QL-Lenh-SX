/** Tải xuống "Băng tải – Bản kê" đúng bố cục file mẫu: tiêu ngữ, bảng 10 cột, cộng bằng công thức, khối ký. */
import type * as ExcelJS from "exceljs";
import { PT } from "@/lib/paperHeading";
import { parseQuantity, type ConveyorDoc, type ConveyorSheet } from "./conveyorLogic";

const FONT = "Times New Roman";
const THIN = { style: "thin" as const };
const BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };
const RED = "FFFF0000";
const BLUE = "FF0000CC";
const WIDTHS = [6.13, 11.73, 9.73, 11.4, 17.86, 12.6, 19.13, 11.27, 17.27, 18];
const FIRST = 14;

type Style = { bold?: boolean; italic?: boolean; size?: number; color?: string; align?: "left" | "center" | "right"; underline?: boolean };

export function fillConveyorSheet(wb: ExcelJS.Workbook, sheet: ConveyorSheet, doc: ConveyorDoc, year: number, month: number) {
  const ws = wb.addWorksheet(`T${String(month).padStart(2, "0")} ${year}`, {
    pageSetup: { paperSize: 9, orientation: "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "11:13", margins: { left: 0.7, right: 0.7, top: 0.75, bottom: 0.75, header: 0.3, footer: 0.3 } /* lề Normal (2026-12-23) */ },
  });
  ws.columns = WIDTHS.map((width) => ({ width }));
  const put = (address: string, value: ExcelJS.CellValue, s: Style = {}) => {
    const c = ws.getCell(address);
    c.value = value;
    c.font = { name: FONT, size: s.size ?? PT.body, bold: s.bold, italic: s.italic, underline: s.underline, color: s.color ? { argb: s.color } : undefined };
    c.alignment = { horizontal: s.align ?? "left", vertical: "middle", wrapText: true };
    return c;
  };
  /** Một đoạn chữ ngoài bảng: gộp ô, cao theo số dòng. */
  const block = (range: string, text: string, s: Style = {}) => {
    ws.mergeCells(range);
    const [a] = range.split(":");
    put(a, text, { align: "center", ...s });
    const row = ws.getRow(Number(/\d+/.exec(a)![0]));
    const lines = text.split("\n").length;
    row.height = Math.max(row.height ?? 15, lines * (s.size ?? PT.body) * 1.35);
  };
  const t = doc.texts;
  block("A2:D2", t.leftTop, { size: PT.company });
  block("F2:J2", t.rightTop, { size: PT.nation, bold: true });
  block("A3:D3", t.leftOrg, { size: PT.unit, bold: true, underline: true });
  block("F3:J3", t.motto, { size: PT.motto, bold: true, underline: true });
  block("F4:J4", t.placeDate, { size: PT.other, italic: true });
  block("A6:J6", t.title, { size: PT.title, bold: true });
  block("A7:J7", t.subtitle, { size: PT.subtitle, bold: true });
  block("A8:J8", t.attach, { size: PT.attach, italic: true, color: BLUE });
  if ((ws.getRow(7).height ?? 0) < 34) ws.getRow(7).height = 34;

  const head: [string, string][] = [
    ["A11", "TT"], ["B11", "Khu vực"], ["C11", "Tầng xúc"], ["D11", "Máy xúc"], ["E11", "V đất đá đổ vào bunke băng tải"],
    ["F11", "Thể trọng"], ["G11", "Khối lượng đất đá đổ vào bunke băng tải"],
    ["H11", "Khối lượng đá đã xúc ra khỏi bunke được xe Cao Sơn vận chuyển ra bãi thải"], ["J11", "Khối lượng nghiệm thu"],
  ];
  ["A11:A12", "B11:B12", "C11:C12", "D11:D12", "H11:I11"].forEach((m) => ws.mergeCells(m));
  head.forEach(([a, v]) => put(a, v, { bold: true, align: "center", size: PT.colHead }));
  ["V(m3)", "(Tấn/m3)", "(Tấn)", "(m3)", "(Tấn)", "(Tấn)"].forEach((v, i) => put(`${"EFGHIJ"[i]}12`, v, { align: "center", size: PT.colHead }));
  ["1", "2", "3", "4", "5", "6", "7=5*6", "8", "9", "10=7-9"].forEach((v, i) => put(`${"ABCDEFGHIJ"[i]}13`, v, { italic: true, align: "center" }));
  ws.getRow(11).height = 96; // chữ tiêu đề cột cỡ 14, cột hẹp xuống nhiều dòng
  ws.getRow(12).height = 20;

  const money = (c: ExcelJS.Cell, fmt: string) => (c.numFmt = fmt);
  let r = FIRST;
  let floorStart = r;
  let floorRefs: number[] = [];
  const seamRefs: number[] = [];
  const subtotal = (row: number, refs: string, s: Style, e: number, g: number) => {
    money(put(`E${row}`, { formula: refs.replace(/#/g, "E"), result: e }, { ...s, align: "right" }), "#,##0");
    money(put(`G${row}`, { formula: refs.replace(/#/g, "G"), result: g }, { ...s, align: "right" }), "#,##0");
    money(put(`F${row}`, { formula: `IF(E${row}=0,"",ROUND(G${row}/E${row},3))`, result: e ? Math.round((g / e) * 1000) / 1000 : "" }, { ...s, align: "right" }), "0.000");
  };
  for (const line of sheet.lines) {
    if (line.kind === "item") {
      if (line.area) put(`B${r}`, line.area, { bold: true, align: "center" });
      if (line.floor) put(`C${r}`, Number(line.floor), { align: "right" });
      put(`D${r}`, line.excavator);
      money(put(`E${r}`, line.m3, { align: "right" }), "#,##0");
      money(put(`F${r}`, line.density ?? "", { align: "right" }), "0.000");
      money(put(`G${r}`, line.ton, { align: "right" }), "#,##0");
    } else if (line.kind === "floor") {
      const red = { bold: true, color: RED };
      put(`C${r}`, line.floor, red);
      subtotal(r, `SUM(#${floorStart}:#${r - 1})`, red, line.m3, line.ton);
      floorRefs.push(r);
      floorStart = r + 1;
    } else {
      ws.mergeCells(`A${r}:D${r}`);
      put(`A${r}`, line.label, { bold: true, align: "center" });
      subtotal(r, floorRefs.map((x) => `#${x}`).join("+"), { bold: true }, line.m3, line.ton);
      seamRefs.push(r);
      floorRefs = [];
      floorStart = r + 1;
    }
    r++;
  }
  const totalRow = r;
  ws.mergeCells(`A${totalRow}:D${totalRow}`);
  put(`A${totalRow}`, "TỔNG SỐ", { bold: true, align: "center" });
  subtotal(totalRow, seamRefs.length ? seamRefs.map((x) => `#${x}`).join("+") : "0", { bold: true }, sheet.total.m3, sheet.total.ton);
  const outM3 = parseQuantity(doc.outM3);
  const outTon = parseQuantity(doc.outTon);
  money(put(`H${totalRow}`, outM3 ?? "", { bold: true, align: "right" }), "#,##0");
  money(put(`I${totalRow}`, outTon ?? "", { bold: true, align: "right" }), "#,##0");
  money(put(`J${totalRow}`, { formula: `G${totalRow}-N(I${totalRow})`, result: sheet.total.ton - (outTon ?? 0) }, { bold: true, align: "right" }), "#,##0");
  for (let row = 11; row <= totalRow; row++) for (let col = 1; col <= 10; col++) ws.getCell(row, col).border = BORDER;

  // khối ký: bên trái A:E, bên phải G:J (người thứ 3 trở đi xuống hàng tiếp theo)
  let s = totalRow + 2;
  for (let i = 0; i < doc.signers.length; i += 2) {
    const pair = doc.signers.slice(i, i + 2);
    pair.forEach((p, side) => {
      const [a, b] = side === 0 ? ["A", "E"] : ["G", "J"];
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

export async function exportConveyor(sheet: ConveyorSheet, doc: ConveyorDoc, year: number, month: number): Promise<void> {
  const [{ default: Excel }, { saveWorkbook }] = await Promise.all([import("exceljs"), import("@/lib/excelBook")]);
  const wb = new Excel.Workbook();
  fillConveyorSheet(wb, sheet, doc, year, month);
  await saveWorkbook(wb, `Bang-tai-ban-ke_T${String(month).padStart(2, "0")}-${year}.xlsx`);
}
