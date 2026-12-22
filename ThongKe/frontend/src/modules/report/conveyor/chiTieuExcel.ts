/** Tải xuống "Các chỉ tiêu khối lượng thực hiện" đúng bố cục sheet mẫu: TT, NỘI DUNG, ĐVT, Tổng cộng, Bốc xúc (…), Vận chuyển (…), Ghi chú; cộng bằng công thức. */
import type * as ExcelJS from "exceljs";
import { PT } from "@/lib/paperHeading";
import type { ConveyorDoc } from "./conveyorLogic";
import { findEntry, type ChiTieuSheet } from "./chiTieuLogic";
import { FormulaError, parseFormula, toExcel } from "./chiTieuFormula";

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
  // vị trí cột Excel: mỗi cột của tờ chiếm span cột (nhóm số liệu nhiều cột)
  const topCol = new Map<string, number>();
  const dataCol = new Map<string, number>(); // khóa cột số liệu → số cột
  let n = 1;
  for (const t of sheet.tops) {
    topCol.set(t.id, n);
    if (t.kind === "group") for (const c of sheet.columns.filter((x) => x.group === t.group)) dataCol.set(c.key, n++);
    else n++;
  }
  const lastCol = n - 1;
  const first = Math.min(...[...dataCol.values(), lastCol + 1]);
  const ws = wb.addWorksheet(`T${String(month).padStart(2, "0")}`, {
    pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "3:4", margins: { left: 0.7, right: 0.7, top: 0.75, bottom: 0.75, header: 0.3, footer: 0.3 } /* lề Normal (2026-12-23) */ },
  });
  const WIDTH: Record<string, number> = { tt: 5, label: 28, unit: 9, total: 13, note: 48, text: 22 };
  for (const t of sheet.tops) if (t.kind !== "group") ws.getColumn(topCol.get(t.id)!).width = WIDTH[t.kind];
  for (const c of dataCol.values()) ws.getColumn(c).width = 11;
  const put = (address: string, value: ExcelJS.CellValue, s: Style = {}) => {
    const c = ws.getCell(address);
    c.value = value;
    c.font = { name: FONT, size: s.size ?? PT.body, bold: s.bold, italic: s.italic };
    c.alignment = { horizontal: s.align ?? "left", vertical: "middle", wrapText: s.wrap ?? true };
    return c;
  };
  const t = doc.texts;
  ws.mergeCells(`A1:${colName(lastCol)}1`);
  put("A1", t.title, { bold: true, size: PT.title, align: "center" });
  if (t.subtitle) {
    ws.mergeCells(`A2:${colName(lastCol)}2`);
    put("A2", t.subtitle, { bold: true, size: PT.subtitle, align: "center" });
  }
  const H = 3;
  for (const top of sheet.tops) {
    const x = topCol.get(top.id)!;
    if (top.kind === "group") {
      const a = colName(x), b = colName(x + top.span - 1);
      if (a !== b) ws.mergeCells(`${a}${H}:${b}${H}`);
      put(`${a}${H}`, top.label, { bold: true, align: "center", size: PT.colHead });
    } else {
      ws.mergeCells(`${colName(x)}${H}:${colName(x)}${H + 1}`);
      put(`${colName(x)}${H}`, top.label, { bold: true, align: "center", size: PT.colHead });
    }
  }
  for (const c of sheet.columns) if (dataCol.has(c.key)) put(`${colName(dataCol.get(c.key)!)}${H + 1}`, c.label, { bold: true, align: "center", size: PT.colHead });

  const rowOf = new Map<string, number>();
  let r = H + 2;
  for (const l of sheet.lines) rowOf.set(l.id, r++);
  const colsOf = (g: string) => sheet.columns.filter((c) => c.group === g && dataCol.has(c.key));
  const calcTops = sheet.tops.filter((x) => x.kind === "total" || x.kind === "formula");
  const colOfEntry = (id: string, kind: "data" | "top") => (kind === "data" ? dataCol.get(id) : topCol.get(id));
  for (const l of sheet.lines) {
    const row = rowOf.get(l.id)!;
    const bold = l.kind === "section" || l.level === 0;
    for (const top of sheet.tops) {
      const addr = `${colName(topCol.get(top.id)!)}${row}`;
      if (top.kind === "tt") put(addr, l.tt, { bold, align: "center" });
      else if (top.kind === "label") put(addr, `${"  ".repeat(l.level)}${l.label}`, { bold });
      else if (top.kind === "unit") put(addr, l.unit, { align: "center" });
      else if (top.kind === "note") put(addr, l.note, { size: PT.body });
      else if (top.kind === "text") put(addr, l.texts[top.id] ?? "", { size: PT.body });
    }
    if (l.kind === "section") continue;
    const mine = colsOf(l.group);
    for (const c of mine) {
      const x = colName(dataCol.get(c.key)!);
      const v = l.values[c.key] ?? 0;
      const cell = l.kind === "sum" ? put(`${x}${row}`, { formula: sumFormula(l.of, x), result: v }, { bold, align: "right" }) : put(`${x}${row}`, v || null, { bold, align: "right" });
      cell.numFmt = numFmt(l.unit);
    }
  }
  // cột Tổng cộng / Công thức: công thức của cột (hoặc công thức riêng của dòng) dịch sang công thức Excel thật; không có thì cộng các cột số liệu của dòng
  for (const l of sheet.lines) {
    if (l.kind === "section") continue;
    const row = rowOf.get(l.id)!;
    const mine = colsOf(l.group);
    for (const top of calcTops) {
      const addr = `${colName(topCol.get(top.id)!)}${row}`;
      const v = l.calc[top.id];
      const result = typeof v === "number" ? v : 0;
      const src = l.src[top.id] ?? "";
      let formula = "";
      if (src) {
        const p = parseFormula(src);
        if ("ast" in p) {
          const at = (name: string) => {
            const e = findEntry(sheet.entries, name);
            const c = e && colOfEntry(e.id, e.kind);
            if (!e || !c) throw new FormulaError(name);
            return c;
          };
          try {
            formula = toExcel(p.ast, {
              cell: (n) => `${colName(at(n))}${row}`,
              span: (a, b) => `${colName(Math.min(at(a), at(b)))}${row}:${colName(Math.max(at(a), at(b)))}${row}`,
              group: (n) => {
                const cs = sheet.entries.filter((e) => e.kind === "data" && e.groupLabel.toLowerCase() === n.toLowerCase()).map((e) => dataCol.get(e.id)!).filter(Boolean);
                if (!cs.length) throw new FormulaError(n);
                return `${colName(Math.min(...cs))}${row}:${colName(Math.max(...cs))}${row}`;
              },
            });
          } catch {
            formula = "";
          }
        }
      } else if (top.kind === "total" && mine.length && l.kind !== "ratio") {
        const cells = mine.map((c) => `${colName(dataCol.get(c.key)!)}${row}`);
        const contiguous = mine.every((c, i) => i === 0 || dataCol.get(c.key)! === dataCol.get(mine[i - 1].key)! + 1);
        formula = contiguous ? `SUM(${cells[0]}:${cells[cells.length - 1]})` : cells.join("+");
      }
      const cell = formula ? put(addr, { formula, result }, { bold: top.kind === "total", align: "right" }) : put(addr, v === "ERR" ? "#LỖI" : (v ?? null) || null, { bold: top.kind === "total", align: "right" });
      cell.numFmt = numFmt(l.unit);
    }
  }
  function sumFormula(of: string[], col: string) {
    return of.map((x) => `${col}${rowOf.get(x)}`).join("+") || "0";
  }
  for (let row = H; row < r; row++) for (let c = 1; c <= lastCol; c++) ws.getCell(row, c).border = BORDER;

  let s = r + 2;
  for (let i = 0; i < doc.signers.length; i += 2) {
    doc.signers.slice(i, i + 2).forEach((p, side) => {
      const [a, b] = side === 0 ? ["A", colName(Math.min(4, lastCol))] : [colName(Math.max(first, lastCol - 3)), colName(lastCol)];
      for (const [k, text] of [[0, p.org], [1, p.title], [6, p.name]] as [number, string][]) {
        ws.mergeCells(`${a}${s + k}:${b}${s + k}`);
        put(`${a}${s + k}`, text, { bold: true, size: PT.other, align: "center" });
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
