/** Tải xuống "Các chỉ tiêu khối lượng thực hiện" đúng bố cục sheet mẫu: TT, NỘI DUNG, ĐVT, Tổng cộng, Bốc xúc (…), Vận chuyển (…), Ghi chú; cộng bằng công thức. */
import type * as ExcelJS from "exceljs";
import type { ConveyorDoc } from "./conveyorLogic";
import type { ChiTieuSheet } from "./chiTieuLogic";

const FONT = "Times New Roman";
const THIN = { style: "thin" as const };
const BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };
type Style = { bold?: boolean; italic?: boolean; size?: number; align?: "left" | "center" | "right"; wrap?: boolean };
const colName = (n: number) => {
  let s = "";
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
};
const numFmt = (unit: string) => (unit === "Km" ? "#,##0.00" : unit === "Tkm" || unit === "TKm" ? "#,##0" : "#,##0.0");

export function fillChiTieuSheet(wb: ExcelJS.Workbook, sheet: ChiTieuSheet, doc: ConveyorDoc, _year: number, month: number) {
  const cols = sheet.columns;
  const first = 5; // cột E = cột đơn vị đầu tiên
  const lastCol = first + cols.length; // cột Ghi chú
  const ws = wb.addWorksheet(`T${String(month).padStart(2, "0")}`, {
    pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "3:4", margins: { left: 0.3, right: 0.3, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 } },
  });
  [4, 26, 9, 13].forEach((w, i) => (ws.getColumn(i + 1).width = w));
  cols.forEach((_, i) => (ws.getColumn(first + i).width = 11));
  ws.getColumn(lastCol).width = 48;
  const put = (address: string, value: ExcelJS.CellValue, s: Style = {}) => {
    const c = ws.getCell(address);
    c.value = value;
    c.font = { name: FONT, size: s.size ?? 11, bold: s.bold, italic: s.italic };
    c.alignment = { horizontal: s.align ?? "left", vertical: "middle", wrapText: s.wrap ?? true };
    return c;
  };
  const t = doc.texts;
  ws.mergeCells(`A1:${colName(lastCol)}1`);
  put("A1", t.title, { bold: true, size: 14, align: "center" });
  if (t.subtitle) {
    ws.mergeCells(`A2:${colName(lastCol)}2`);
    put("A2", t.subtitle, { bold: true, align: "center" });
  }
  const H = 3;
  for (const [i, h] of ["TT", "NỘI DUNG", "ĐVT", "Tổng cộng"].entries()) {
    ws.mergeCells(`${colName(i + 1)}${H}:${colName(i + 1)}${H + 1}`);
    put(`${colName(i + 1)}${H}`, h, { bold: true, align: "center" });
  }
  ws.mergeCells(`${colName(lastCol)}${H}:${colName(lastCol)}${H + 1}`);
  put(`${colName(lastCol)}${H}`, "Ghi chú", { bold: true, align: "center" });
  const groups: [string, "exc" | "veh"][] = [["Bốc xúc", "exc"], ["Vận chuyển", "veh"]];
  for (const [label, g] of groups) {
    const idx = cols.map((c, i) => (c.group === g ? i : -1)).filter((i) => i >= 0);
    if (!idx.length) continue;
    const a = colName(first + idx[0]), b = colName(first + idx[idx.length - 1]);
    if (a !== b) ws.mergeCells(`${a}${H}:${b}${H}`);
    put(`${a}${H}`, label, { bold: true, align: "center" });
  }
  cols.forEach((c, i) => put(`${colName(first + i)}${H + 1}`, c.label, { bold: true, align: "center" }));

  const rowOf = new Map<string, number>();
  let r = H + 2;
  for (const l of sheet.lines) rowOf.set(l.id, r++);
  const colsOf = (g: "exc" | "veh") => cols.map((c, i) => ({ c, i })).filter((x) => x.c.group === g);
  for (const l of sheet.lines) {
    const row = rowOf.get(l.id)!;
    const bold = l.kind === "section" || l.level === 0;
    put(`A${row}`, l.tt, { bold, align: "center" });
    put(`B${row}`, `${"  ".repeat(l.level)}${l.label}`, { bold });
    put(`C${row}`, l.unit, { align: "center" });
    put(`${colName(lastCol)}${row}`, l.note, { size: 10 });
    if (l.kind === "section") continue;
    const mine = colsOf(l.group);
    mine.forEach(({ c, i }) => {
      const addr = `${colName(first + i)}${row}`;
      const v = l.values[c.key] ?? 0;
      const cell = l.kind === "sum" ? put(addr, { formula: sumFormula(l.id, colName(first + i)), result: v }, { bold, align: "right" }) : put(addr, v || null, { bold, align: "right" });
      cell.numFmt = numFmt(l.unit);
    });
    const range = `${colName(first + mine[0].i)}${row}:${colName(first + mine[mine.length - 1].i)}${row}`;
    const total = l.kind === "ratio" ? put(`D${row}`, l.total || null, { bold: true, align: "right" }) : put(`D${row}`, { formula: `SUM(${range})`, result: l.total ?? 0 }, { bold: true, align: "right" });
    total.numFmt = numFmt(l.unit);
  }
  function sumFormula(id: string, col: string) {
    const children: Record<string, string[]> = { dat: ["datsx", "datpa", "datcn"], B: ["vc1-tkm", "vc2"], vc2: ["vc21-tkm", "vc22-tkm", "vc23-tkm"] };
    return `${(children[id] ?? []).map((x) => `${col}${rowOf.get(x)}`).join("+")}`;
  }
  for (let row = H; row < r; row++) for (let c = 1; c <= lastCol; c++) ws.getCell(row, c).border = BORDER;

  let s = r + 2;
  for (let i = 0; i < doc.signers.length; i += 2) {
    doc.signers.slice(i, i + 2).forEach((p, side) => {
      const [a, b] = side === 0 ? ["A", "D"] : [colName(Math.max(first, lastCol - 3)), colName(lastCol)];
      for (const [k, text] of [[0, p.org], [1, p.title], [6, p.name]] as [number, string][]) {
        ws.mergeCells(`${a}${s + k}:${b}${s + k}`);
        put(`${a}${s + k}`, text, { bold: true, size: 12, align: "center" });
      }
    });
    s += 8;
  }
  doc.reviewers.forEach((p) => {
    put(`A${s}`, `${p.title}:......................${p.name}`).alignment = { horizontal: "left" };
    s++;
  });
  return ws;
}

export async function exportChiTieu(sheet: ChiTieuSheet, doc: ConveyorDoc, year: number, month: number): Promise<void> {
  const [{ default: Excel }, { saveWorkbook }] = await Promise.all([import("exceljs"), import("@/lib/excelBook")]);
  const wb = new Excel.Workbook();
  fillChiTieuSheet(wb, sheet, doc, year, month);
  await saveWorkbook(wb, `Chi-tieu-khoi-luong_T${String(month).padStart(2, "0")}-${year}.xlsx`);
}
