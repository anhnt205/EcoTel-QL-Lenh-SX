/** Tải xuống Báo cáo động: tiêu đề, các bộ lọc đang bật, bảng tổng hợp (dòng Tổng đậm), người ký. */
import type * as ExcelJS from "exceljs";
import { MODERATE_MARGINS, PT } from "@/lib/paperHeading";
import type { ConveyorDoc } from "./conveyorLogic";
import { cleanPivot, type PivotTable } from "./dynamicLogic";

const FONT = "Times New Roman";
const THIN = { style: "thin" as const };
const BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };
const colName = (n: number) => {
  let s = "";
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
};
const numFmt = (scale: number) => (scale <= 0 ? "#,##0" : `#,##0.${"0".repeat(Math.min(scale, 5))}`);

export function fillDynamicSheet(wb: ExcelJS.Workbook, sheet: PivotTable, doc: ConveyorDoc, month: number) {
  const nRow = sheet.heads.length;
  const last = Math.max(1, nRow + sheet.measures.length);
  const ws = wb.addWorksheet(`T${String(month).padStart(2, "0")}`, { pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: MODERATE_MARGINS } });
  const put = (address: string, value: ExcelJS.CellValue, o: { bold?: boolean; italic?: boolean; size?: number; align?: "left" | "center" | "right" } = {}) => {
    const c = ws.getCell(address);
    c.value = value;
    c.font = { name: FONT, size: o.size ?? PT.body, bold: o.bold, italic: o.italic };
    c.alignment = { horizontal: o.align ?? "left", vertical: "middle", wrapText: true };
    return c;
  };
  ws.columns = Array.from({ length: last }, (_, i) => ({ width: i < nRow ? (sheet.compact ? 16 : 24) : sheet.compact ? 6 : 16 }));
  let r = 1;
  const t = doc.texts;
  ws.mergeCells(`A${r}:${colName(last)}${r}`);
  put(`A${r++}`, t.title, { bold: true, size: PT.title, align: "center" });
  if (t.subtitle) {
    ws.mergeCells(`A${r}:${colName(last)}${r}`);
    put(`A${r++}`, t.subtitle, { bold: true, size: PT.subtitle, align: "center" });
  }
  for (const f of sheet.filterLines) {
    ws.mergeCells(`A${r}:${colName(last)}${r}`);
    put(`A${r++}`, f, { italic: true });
  }
  r++;
  const head = r;
  const grey = { type: "pattern" as const, pattern: "solid" as const, fgColor: { argb: "FFF0F0F0" } };
  if (sheet.groups) {
    // bảng chéo: hàng 1 = nhóm (Ngày) gộp ngang, hàng 2 = cột (Ca); các cột trường hàng gộp dọc 2 hàng
    sheet.heads.forEach((h, i) => {
      ws.mergeCells(`${colName(i + 1)}${r}:${colName(i + 1)}${r + 1}`);
      put(`${colName(i + 1)}${r}`, h, { bold: true, align: "center", size: PT.colHead }).fill = grey;
    });
    let c = nRow + 1;
    for (const g of sheet.groups) {
      if (g.span > 1) ws.mergeCells(`${colName(c)}${r}:${colName(c + g.span - 1)}${r}`);
      put(`${colName(c)}${r}`, g.label, { bold: true, align: "center", size: PT.colHead }).fill = grey;
      c += g.span;
    }
    r++;
    sheet.measures.forEach((m, i) => (put(`${colName(nRow + i + 1)}${r}`, m.id === "total" ? "" : m.label, { bold: true, align: "center", size: PT.colHead }).fill = grey));
  } else [...sheet.heads, ...sheet.measures.map((m) => m.label)].forEach((h, i) => (put(`${colName(i + 1)}${r}`, h, { bold: true, align: "center", size: PT.colHead }).fill = grey));
  r++;
  for (const row of sheet.rows) {
    const bold = row.kind !== "leaf";
    sheet.heads.forEach((_, i) => put(`${colName(i + 1)}${r}`, row.cells[i] ?? "", { bold }));
    sheet.measures.forEach((m, i) => {
      const c = put(`${colName(nRow + i + 1)}${r}`, row.values[i] ?? null, { bold, align: "right" });
      c.numFmt = numFmt(m.scale);
    });
    r++;
  }
  for (let row = head; row < r; row++) for (let c = 1; c <= last; c++) ws.getCell(row, c).border = BORDER;
  ws.views = [{ state: "frozen", ySplit: head + (sheet.groups ? 1 : 0), xSplit: sheet.groups ? nRow : 0 }];

  let s = r + 2;
  for (let i = 0; i < doc.signers.length; i += 2) {
    doc.signers.slice(i, i + 2).forEach((p, side) => {
      const [a, b] = side === 0 ? ["A", colName(Math.min(2, last))] : [colName(Math.max(1, last - 1)), colName(last)];
      for (const [k, text] of [[0, p.org], [1, p.title], [6, p.name]] as [number, string][]) {
        if (a !== b) ws.mergeCells(`${a}${s + k}:${b}${s + k}`);
        put(`${a}${s + k}`, text, { bold: true, size: PT.other, align: "center" });
      }
    });
    s += 8;
  }
  const rec = cleanPivot(doc.layout).recipients;
  if (rec && cleanPivot(doc.layout).view !== "xtab") {
    const lines = rec.split("\n");
    put(`A${s}`, "Nơi nhận:", { bold: true, italic: true });
    lines.forEach((l, i) => put(`A${s + 1 + i}`, l));
    s += lines.length + 2;
  }
  doc.reviewers.forEach((p) => put(`A${s++}`, `${p.title}:......................${p.name}`));
  return ws;
}

export async function exportDynamic(sheet: PivotTable, doc: ConveyorDoc, year: number, month: number): Promise<void> {
  const [{ default: Excel }, { saveWorkbook }] = await Promise.all([import("exceljs"), import("@/lib/excelBook")]);
  const wb = new Excel.Workbook();
  fillDynamicSheet(wb, sheet, doc, month);
  await saveWorkbook(wb, `Bao-cao-dong_T${String(month).padStart(2, "0")}-${year}.xlsx`);
}
