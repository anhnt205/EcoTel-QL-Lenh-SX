import type { Cell, Workbook, Worksheet } from "exceljs";
import type { EntryConfig } from "./entryConfigs";
import {
  applyFormulas,
  buildColumns,
  cleanShift,
  entryToRow,
  newRow,
  parseNumber,
  rowProblems,
  rowToPayload,
  type DeptEntry,
  type DeptPayload,
  type DeptRow,
  type RowCtx,
} from "./entryLogic";
import { groupRank, machineKey, matchMachine, readSheetPaste, type SheetMachine } from "./sheetLogic";

/**
 * File Excel Công trường Khoan theo đúng mẫu của chủ dự án (2026-12-11: "khi tải xuống, bạn cho tải xuống giống thế này nhé, để sẵn
 * mỗi ngày 1 sheet, khi tải xuống thì hỏi tải tháng nào, rồi nhập như đang nhập vào từng sheet"):
 * - mỗi ngày một sheet `dd-mm`: ba bảng ca xếp dọc, TỔNG NGÀY, ô ký, bảng cộng cả ngày theo máy;
 * - sheet `TỔNG HỢP T{m}` (cộng cả tháng) và `TH` (sản lượng từng ngày), đều là công thức nên gõ thêm vào sheet ngày là tự nhảy;
 * - tải lại lên được: đọc từng bảng ca theo dòng tiêu đề "Ca n, Ngày dd tháng mm năm yyyy".
 */

// ═════════════════════════════ dựng file ═════════════════════════════

export interface KhoanBookInput {
  year: number;
  month: number;
  /** tên ca theo danh mục: "1", "2", "3" */
  shifts: string[];
  machines: SheetMachine[];
  /** bảng ca gần nhất — giữ đúng thứ tự máy người dùng đã kéo */
  latest: DeptEntry[];
  /** mọi bản ghi của tháng */
  entries: DeptEntry[];
  factors: Map<string, number>;
}

export interface RosterMachine {
  value: string;
  group: string;
  /** số dòng của máy trong một bảng ca (khoan hai vị trí → 2) */
  count: number;
}

/** Dấu nhận file do phần mềm tải xuống (ô N1, cột ẩn). */
export const BOOK_MARK = "TK-KHOAN";
const ID_COL = 14; // N

const pad = (n: number) => String(n).padStart(2, "0");
export const daysInMonth = (year: number, month: number) => new Date(year, month, 0).getDate();
export const daySheetName = (day: number, month: number) => `${pad(day)}-${pad(month)}`;
const dayOfEntry = (e: DeptEntry) => Number((e.reportDate ?? "").slice(8, 10));
const orderOf = (e: DeptEntry) => Number(e.data?.sheetOrder ?? Number.MAX_SAFE_INTEGER);
const bySheet = (a: DeptEntry, b: DeptEntry) => orderOf(a) - orderOf(b) || a.id - b.id;

const machineOfEntry = (config: EntryConfig, e: DeptEntry, machines: SheetMachine[]): SheetMachine => {
  const s = config.sheet!;
  const raw = String(e.data?.[s.machineField] ?? "").trim();
  return matchMachine(raw, machines) ?? { value: raw, group: String(e.data?.[s.groupField] ?? "") };
};

/** Danh sách máy của mọi bảng ca trong file: đủ máy trong danh mục (và máy có trong số liệu), theo nhóm. */
export function monthRoster(config: EntryConfig, input: Pick<KhoanBookInput, "machines" | "latest" | "entries">): RosterMachine[] {
  const all = new Map<string, { value: string; group: string; at: number; count: number }>();
  const add = (m: SheetMachine, at: number) => {
    if (m.value && !all.has(machineKey(m.value))) all.set(machineKey(m.value), { value: m.value, group: m.group, at, count: 1 });
  };
  [...input.latest].sort(bySheet).forEach((e, i) => add(machineOfEntry(config, e, input.machines), i));
  input.machines.forEach((m, i) => add(m, 10_000 + i));
  const seen = new Map<string, number>();
  for (const e of input.entries) {
    const m = machineOfEntry(config, e, input.machines);
    add(m, 20_000);
    const k = `${e.reportDate}|${cleanShift(e.shiftName)}|${machineKey(m.value)}`;
    const n = (seen.get(k) ?? 0) + 1;
    seen.set(k, n);
    const r = all.get(machineKey(m.value));
    if (r) r.count = Math.max(r.count, n);
  }
  return [...all.values()]
    .sort((a, b) => groupRank(a.group) - groupRank(b.group) || a.group.localeCompare(b.group, "vi") || a.at - b.at)
    .map(({ value, group, count }) => ({ value, group, count }));
}

const groupLabel = (group: string) => (group ? `Khoan ${group.replace(/^máy\s+khoan\s*/i, "")}`.trim() : "Máy khác");

interface Grouped {
  group: string;
  letter: string;
  machines: RosterMachine[];
}
const groupsOf = (roster: RosterMachine[]): Grouped[] => {
  const out: Grouped[] = [];
  for (const m of roster) {
    let g = out.find((x) => x.group === m.group);
    if (!g) out.push((g = { group: m.group, letter: String.fromCharCode(65 + (out.length % 26)), machines: [] }));
    g.machines.push(m);
  }
  return out;
};

// ── kiểu chữ / khung theo mẫu ──
type Style = { bold?: boolean; italic?: boolean; size?: number; align?: "left" | "center" | "right"; wrap?: boolean; red?: boolean; box?: "all" | "row" | "none"; fmt?: string };
function put(ws: Worksheet, row: number, col: number, value: Cell["value"], st: Style = {}): Cell {
  const c = ws.getCell(row, col);
  if (value !== undefined) c.value = value;
  c.font = { name: "Times New Roman", size: st.size ?? 13, bold: st.bold, italic: st.italic, ...(st.red ? { color: { argb: "FFFF0000" } } : {}) };
  c.alignment = { horizontal: st.align, vertical: "middle", wrapText: st.wrap };
  if (st.box === "all") c.border = { top: { style: "thin" }, bottom: { style: "thin" }, left: { style: "thin" }, right: { style: "thin" } };
  else if (st.box === "row") c.border = { top: { style: "hair" }, bottom: { style: "hair" }, left: { style: "thin" }, right: { style: "thin" } };
  if (st.fmt) c.numFmt = st.fmt;
  return c;
}
const merge = (ws: Worksheet, top: number, left: number, bottom: number, right: number) => ws.mergeCells(top, left, bottom, right);
const NUM = "#,##0";
const NUM1 = "#,##0.0";
const f = (formula: string) => ({ formula }) as Cell["value"];

function titles(ws: Worksheet, row: number, sub: string, when: string, lastCol: number) {
  put(ws, row, 1, "CÔNG TRƯỜNG KHOAN", { align: "center" });
  merge(ws, row, 1, row, 3);
  put(ws, row + 1, 1, sub, { size: 14, bold: true, align: "center" });
  merge(ws, row + 1, 1, row + 1, lastCol);
  put(ws, row + 2, 1, when, { size: 14, italic: true, align: "center" });
  merge(ws, row + 2, 1, row + 2, lastCol);
}

/** Hai hàng tiêu đề của bảng ca (cột A–M). */
function sheetHeader(ws: Worksheet, row: number) {
  const st: Style = { align: "center", wrap: true, box: "all" };
  const tall: [number, string][] = [[1, "STT"], [2, "Tên TB"], [3, "Vị trí Khoan"], [4, "Độ cứng (f)"], [12, "Giờ HĐ"], [13, "Nguyên nhân không đạt ĐM (Ghi rõ cụ thể)"]];
  for (let r = row; r <= row + 1; r++) for (let c = 1; c <= 13; c++) put(ws, r, c, undefined as never, st);
  for (const [c, text] of tall) {
    ws.getCell(row, c).value = text;
    merge(ws, row, c, row + 1, c);
  }
  ws.getCell(row, 5).value = "Sản lượng";
  merge(ws, row, 5, row, 7);
  ws.getCell(row, 8).value = "Nhiên liệu";
  merge(ws, row, 8, row, 11);
  ["ĐM", "TH", "so sánh(%)", "ĐM", "DI CHUYỂN", "TH", "CL (TH-ĐM)"].forEach((t, i) => (ws.getCell(row + 1, 5 + i).value = t));
  ws.getRow(row + 1).height = 38;
}

const FORMATS: Record<number, string> = { 4: NUM1, 5: NUM, 6: NUM, 7: NUM, 8: NUM, 9: NUM, 10: NUM, 11: NUM, 12: NUM1 };
const ALIGN = (c: number): Style["align"] => (c === 2 || c === 13 ? "left" : c === 3 ? "right" : "center");

function emptyRow(ws: Worksheet, r: number, red = false) {
  for (let c = 1; c <= 13; c++) put(ws, r, c, undefined as never, { box: "row", align: ALIGN(c), fmt: FORMATS[c], red });
}
function groupRow(ws: Worksheet, r: number, g: Grouped, red = false) {
  emptyRow(ws, r, red);
  put(ws, r, 1, g.letter, { box: "row", align: "center", bold: true, red });
  put(ws, r, 2, groupLabel(g.group), { box: "row", align: "left", bold: true, red });
  merge(ws, r, 2, r, 3);
}
function totalRow(ws: Worksheet, r: number, label: string, formula: (col: string) => string, red = false) {
  for (let c = 1; c <= 13; c++) put(ws, r, c, undefined as never, { box: "all", bold: true, align: "center", fmt: FORMATS[c], red });
  put(ws, r, 2, label, { box: "all", bold: true, red });
  for (const [col, letter] of [[6, "F"], [8, "H"], [9, "I"], [10, "J"], [11, "K"], [12, "L"]] as const) ws.getCell(r, col).value = f(formula(letter));
}
function signatures(ws: Worksheet, row: number, spans: [number, number][]) {
  ["QUẢN ĐỐC CT KHOAN", "PHÒNG CV", "PHÒNG ĐKSX", "PHÒNG KỸ THUẬT"].forEach((text, i) => {
    const [a, b] = spans[i];
    put(ws, row, a, text, { bold: true, align: "center" });
    if (b > a) merge(ws, row, a, row, b);
  });
}

const numberOr = (v: unknown): string | number => {
  const text = v === null || v === undefined ? "" : String(v);
  return text === "" ? "" : (parseNumber(text) ?? text);
};

interface DayLayout {
  /** dòng của từng máy trong bảng cộng cả ngày (giống nhau ở mọi sheet ngày) */
  summary: Map<string, number>;
}

/** Một sheet ngày. `rowsOf(ca)` = bản ghi của ca đó trong ngày. */
function daySheet(wb: Workbook, input: KhoanBookInput, config: EntryConfig, groups: Grouped[], day: number, rowsOf: (shift: string) => DeptEntry[], shifts: string[]): DayLayout {
  const { year, month, factors, machines } = input;
  const ws = wb.addWorksheet(daySheetName(day, month), {
    views: [{ state: "frozen", xSplit: 2, ySplit: 5 }],
    pageSetup: { orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.31, right: 0.31, top: 0.55, bottom: 0.35, header: 0.31, footer: 0.31 } },
  });
  [7.3, 23.7, 26.3, 8.1, 9.4, 9.3, 9.7, 13.6, 9.1, 10.1, 10.3, 9.3, 45.6].forEach((w, i) => (ws.getColumn(i + 1).width = w));
  const idCol = ws.getColumn(ID_COL);
  idCol.width = 10;
  idCol.hidden = true;
  ws.getCell(1, ID_COL).value = BOOK_MARK;

  let r = 1;
  const totals: number[] = [];
  shifts.forEach((shift, index) => {
    titles(ws, r, "THEO DÕI SẢN LƯỢNG MÁY KHOAN", `Ca ${shift}, Ngày ${pad(day)} tháng ${pad(month)} năm ${year}`, 13);
    sheetHeader(ws, r + 3);
    r += 5;
    const first = r;
    const pool = [...rowsOf(shift)].sort(bySheet);
    for (const g of groups) {
      groupRow(ws, r++, g);
      let stt = 0;
      for (const m of g.machines) {
        const mine = pool.filter((e) => machineKey(machineOfEntry(config, e, machines).value) === machineKey(m.value));
        for (let k = 0; k < m.count; k++) {
          const e = mine[k];
          const d = (e?.data ?? {}) as Record<string, unknown>;
          emptyRow(ws, r);
          ws.getCell(r, 1).value = ++stt;
          ws.getCell(r, 2).value = m.value;
          if (e) {
            ws.getCell(r, 3).value = String(d.drillingPoint ?? "");
            for (const [col, key] of [[4, "hardness"], [5, "planMeters"], [6, "meters"], [9, "fuelMove"], [10, "fuelActual"], [12, "hours"]] as const)
              ws.getCell(r, col).value = numberOr(d[key]);
            ws.getCell(r, 13).value = e.note ?? "";
            ws.getCell(r, ID_COL).value = e.id;
          }
          ws.getCell(r, 7).value = f(`IF(OR(F${r}="",N(E${r})=0),"",ROUND(F${r}/E${r}*100,0))`);
          const k0 = factors.get(m.group.trim().toLowerCase());
          if (k0 !== undefined) ws.getCell(r, 8).value = f(`IF(AND(F${r}="",I${r}=""),"",ROUND(N(F${r})*${k0}+N(I${r}),2))`);
          ws.getCell(r, 11).value = f(`IF(OR(J${r}="",H${r}=""),"",ROUND(J${r}-H${r},2))`);
          r++;
        }
      }
    }
    totalRow(ws, r, "TỔNG", (c) => `SUM(${c}${first}:${c}${r - 1})`);
    totals.push(r);
    ws.getRow(r).addPageBreak();
    // khoảng trống giữa hai ca như mẫu: 3 dòng sau Ca 1, 2 dòng sau các ca sau
    r += index === shifts.length - 1 ? 1 : index === 0 ? 4 : 3;
  });

  const dayTotal = r;
  totalRow(ws, dayTotal, "TỔNG NGÀY", (c) => totals.map((t) => `${c}${t}`).join("+"));
  signatures(ws, dayTotal + 2, [[2, 3], [4, 6], [7, 10], [11, 13]]);

  // bảng cộng cả ngày theo máy (chữ đỏ như mẫu)
  r = dayTotal + 7;
  sheetHeader(ws, r);
  r += 2;
  const first = r;
  const summary = new Map<string, number>();
  for (const g of groups) {
    groupRow(ws, r++, g, true);
    g.machines.forEach((m, i) => {
      emptyRow(ws, r, true);
      ws.getCell(r, 1).value = i + 1;
      ws.getCell(r, 2).value = m.value;
      for (const [col, letter] of [[6, "F"], [8, "H"], [9, "I"], [10, "J"], [11, "K"], [12, "L"]] as const)
        ws.getCell(r, col).value = f(`SUMIF($B$1:$B$${dayTotal - 1},$B${r},${letter}$1:${letter}$${dayTotal - 1})`);
      summary.set(machineKey(m.value), r);
      r++;
    });
  }
  totalRow(ws, r, "TỔNG", (c) => `SUM(${c}${first}:${c}${r - 1})`, true);
  return { summary };
}

/** Sheet cộng cả tháng theo máy. */
function monthSheet(wb: Workbook, input: KhoanBookInput, groups: Grouped[], layout: DayLayout, days: number) {
  const { year, month } = input;
  const ws = wb.addWorksheet(`TỔNG HỢP T${month}`, { views: [{ state: "frozen", xSplit: 2, ySplit: 5 }], pageSetup: { orientation: "portrait", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  [7.3, 24, 12.6, 12.6, 8, 10.9, 9, 11.3, 9.1, 10.6].forEach((w, i) => (ws.getColumn(i + 1).width = w));
  titles(ws, 1, "THEO DÕI SẢN LƯỢNG MÁY KHOAN", `Tháng ${month} năm ${year}`, 10);
  const head: Style = { align: "center", wrap: true, box: "all" };
  for (let r = 4; r <= 5; r++) for (let c = 1; c <= 10; c++) put(ws, r, c, undefined as never, head);
  for (const [c, t] of [[1, "STT"], [2, "Tên TB"], [10, "Giờ HĐ"]] as const) {
    ws.getCell(4, c).value = t;
    merge(ws, 4, c, 5, c);
  }
  ws.getCell(4, 3).value = "Sản lượng";
  merge(ws, 4, 3, 4, 5);
  ws.getCell(4, 6).value = "Nhiên liệu";
  merge(ws, 4, 6, 4, 9);
  ["ĐM", "TH", "so sánh(%)", "ĐM", "DI CHUYỂN", "TH", "CL (TH-ĐM)"].forEach((t, i) => (ws.getCell(5, 3 + i).value = t));
  ws.getRow(5).height = 40;

  const sumDays = (col: string, row: number) => f(Array.from({ length: days }, (_, d) => `'${daySheetName(d + 1, month)}'!${col}${row}`).join("+"));
  const cell = (r: number, c: number, st: Style = {}) => put(ws, r, c, undefined as never, { box: "row", align: c === 2 ? "left" : "center", fmt: c === 10 ? NUM1 : NUM, ...st });
  let r = 6;
  for (const g of groups) {
    for (let c = 1; c <= 10; c++) cell(r, c, { bold: true });
    ws.getCell(r, 1).value = g.letter;
    ws.getCell(r, 2).value = groupLabel(g.group);
    r++;
    g.machines.forEach((m, i) => {
      for (let c = 1; c <= 10; c++) cell(r, c);
      const at = layout.summary.get(machineKey(m.value))!;
      ws.getCell(r, 1).value = i + 1;
      ws.getCell(r, 2).value = m.value;
      ws.getCell(r, 4).value = sumDays("F", at);
      ws.getCell(r, 6).value = sumDays("H", at);
      ws.getCell(r, 7).value = sumDays("I", at);
      ws.getCell(r, 8).value = sumDays("J", at);
      ws.getCell(r, 9).value = sumDays("K", at);
      ws.getCell(r, 10).value = sumDays("L", at);
      r++;
    });
  }
  for (let c = 1; c <= 10; c++) put(ws, r, c, undefined as never, { box: "all", bold: true, size: 14, align: "center", fmt: NUM });
  ws.getCell(r, 2).value = "TỔNG";
  for (const [c, l] of [[4, "D"], [6, "F"], [7, "G"], [8, "H"], [9, "I"], [10, "J"]] as const) ws.getCell(r, c).value = f(`SUM(${l}6:${l}${r - 1})`);
  signatures(ws, r + 2, [[1, 2], [3, 4], [5, 7], [8, 10]]);
}

/** Sheet `TH`: sản lượng thực hiện từng máy từng ngày + lũy kế so với KH giao (ô KH để người dùng gõ). */
function matrixSheet(wb: Workbook, input: KhoanBookInput, groups: Grouped[], layout: DayLayout, days: number) {
  const { year, month } = input;
  const ws = wb.addWorksheet("TH", { views: [{ state: "frozen", xSplit: 2, ySplit: 5 }], pageSetup: { orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  const dayCol = (d: number) => 5 + d; // F = ngày 1
  const noteCol = dayCol(days) + 1;
  [7.3, 23.7, 15.1, 12.7, 12.7].forEach((w, i) => (ws.getColumn(i + 1).width = w));
  for (let d = 1; d <= days; d++) ws.getColumn(dayCol(d)).width = 7.9;
  ws.getColumn(noteCol).width = 25;
  titles(ws, 1, "TỔNG HỢP SẢN LƯỢNG MÁY KHOAN", `THÁNG ${month} NĂM ${year}`, noteCol);
  const head: Style = { align: "center", wrap: true, box: "all", bold: true };
  for (let r = 4; r <= 5; r++) for (let c = 1; c <= noteCol; c++) put(ws, r, c, undefined as never, head);
  for (const [c, t] of [[1, "STT"], [2, "Tên TB"], [noteCol, "Ghi chú"]] as const) {
    ws.getCell(4, c).value = t;
    merge(ws, 4, c, 5, c);
  }
  ws.getCell(4, 3).value = "Sản lượng";
  merge(ws, 4, 3, 4, 5);
  ws.getCell(4, 6).value = "Ngày";
  merge(ws, 4, 6, 4, dayCol(days));
  ws.getCell(5, 3).value = "KH giao";
  ws.getCell(5, 4).value = "TH (Lũy kế)";
  ws.getCell(5, 5).value = "% SL TH/KH";
  for (let d = 1; d <= days; d++) put(ws, 5, dayCol(d), `Ngày ${d}`, { size: 10, align: "center", wrap: true, box: "all" });
  ws.getRow(5).height = 33;

  const letter = (c: number) => ws.getColumn(c).letter;
  const percent = (r: number) => f(`IF(N(C${r})>0,ROUND(D${r}/C${r}*100,0),"")`);
  const style = (r: number, bold: boolean) => {
    for (let c = 1; c <= noteCol; c++) put(ws, r, c, undefined as never, { box: "row", bold, align: c === 1 ? "center" : c === 2 || c === noteCol ? "left" : "right", fmt: NUM });
  };
  const totalAt = 6;
  const groupRows: number[] = [];
  let r = totalAt + 1;
  for (const g of groups) {
    const at = r++;
    groupRows.push(at);
    const first = r;
    g.machines.forEach((m, i) => {
      style(r, false);
      const from = layout.summary.get(machineKey(m.value))!;
      ws.getCell(r, 1).value = i + 1;
      ws.getCell(r, 2).value = m.value;
      ws.getCell(r, 4).value = f(`SUM(F${r}:${letter(dayCol(days))}${r})`);
      ws.getCell(r, 5).value = percent(r);
      for (let d = 1; d <= days; d++) ws.getCell(r, dayCol(d)).value = f(`'${daySheetName(d, month)}'!F${from}`);
      r++;
    });
    style(at, true);
    ws.getCell(at, 1).value = g.letter;
    ws.getCell(at, 2).value = groupLabel(g.group);
    for (const c of [3, 4, ...Array.from({ length: days }, (_, d) => dayCol(d + 1))]) ws.getCell(at, c).value = f(`SUM(${letter(c)}${first}:${letter(c)}${r - 1})`);
    ws.getCell(at, 5).value = percent(at);
  }
  style(totalAt, true);
  ws.getCell(totalAt, 2).value = "Tổng Cộng";
  for (const c of [3, 4, ...Array.from({ length: days }, (_, d) => dayCol(d + 1))]) ws.getCell(totalAt, c).value = f(groupRows.map((g) => `${letter(c)}${g}`).join("+") || "0");
  ws.getCell(totalAt, 5).value = percent(totalAt);
  signatures(ws, r + 1, [[2, 2], [4, 7], [8, 10], [11, 15]]);
}

/** Đổ cả file vào `wb` (ExcelJS do người gọi tạo — trình duyệt nạp động). */
export function fillKhoanWorkbook(wb: Workbook, config: EntryConfig, input: KhoanBookInput): void {
  const groups = groupsOf(monthRoster(config, input));
  const days = daysInMonth(input.year, input.month);
  const shifts = [...new Set([...input.shifts, ...input.entries.map((e) => cleanShift(e.shiftName)).filter(Boolean)])].sort((a, b) => a.localeCompare(b, "vi", { numeric: true }));
  wb.calcProperties.fullCalcOnLoad = true;
  const byDayShift = new Map<string, DeptEntry[]>();
  for (const e of input.entries) {
    const k = `${dayOfEntry(e)}|${cleanShift(e.shiftName)}`;
    (byDayShift.get(k) ?? byDayShift.set(k, []).get(k)!).push(e);
  }
  let layout: DayLayout = { summary: new Map() };
  for (let d = 1; d <= days; d++) layout = daySheet(wb, input, config, groups, d, (s) => byDayShift.get(`${d}|${s}`) ?? [], shifts);
  monthSheet(wb, input, groups, layout, days);
  matrixSheet(wb, input, groups, layout, days);
}

// ═════════════════════════════ đọc file tải lên ═════════════════════════════

export interface BookLine {
  sheet: string;
  /** số dòng trong sheet (như Excel hiển thị) */
  row: number;
  date: string;
  shift: string;
  machine: SheetMachine;
  /** chữ của các ô nhập, theo khoá trường (+ note) */
  values: Record<string, string>;
  id?: number;
  /** thứ tự dòng trong bảng ca */
  slot: number;
  /** file do phần mềm tải xuống */
  ours: boolean;
}

export interface BookRead {
  /** có ít nhất một bảng ca (dòng "Ca n, Ngày …") */
  found: boolean;
  lines: BookLine[];
  unknown: string[];
}

const TITLE = /ca\s*(\d)\D{0,6}ngày\s*(\d{1,2})\s*tháng\s*(\d{1,2})\s*năm\s*(\d{4})/i;

/** `sheets[].grid` = mọi ô của sheet dưới dạng chữ, dòng 1 của Excel ở vị trí 0. Sheet tổng hợp không có dòng "Ca n, Ngày" nên bỏ qua. */
export function readKhoanSheets(config: EntryConfig, sheets: { name: string; grid: string[][] }[], machines: SheetMachine[]): BookRead {
  const s = config.sheet!;
  const keys = buildColumns(config).map((c) => c.key);
  const after = keys.slice(keys.indexOf(s.machineField) + 1);
  const derived = new Set(buildColumns(config).filter((c) => c.derived).map((c) => c.key));
  const numeric = new Set(config.fields.filter((x) => x.type === "number").map((x) => x.key));
  const out: BookRead = { found: false, lines: [], unknown: [] };
  for (const { name, grid } of sheets) {
    if (!grid.some((l) => l.some((c) => TITLE.test(c.normalize("NFC"))))) continue;
    out.found = true;
    const read = readSheetPaste(grid, machines);
    if (!read) continue;
    out.unknown.push(...read.unknown.map((u) => `${u} (sheet ${name})`));
    const ours = (grid[0]?.[ID_COL - 1] ?? "") === BOOK_MARK;
    const slots = new Map<string, number>();
    for (const line of read.lines) {
      const w = line.when;
      if (!w?.day || !w.month || !w.year) continue;
      const date = `${w.year}-${pad(Number(w.month))}-${pad(Number(w.day))}`;
      const key = `${date}|${w.shift}`;
      const slot = (slots.get(key) ?? 0) + 1;
      slots.set(key, slot);
      const values: Record<string, string> = {};
      after.forEach((k, j) => {
        let v = (line.cells[j] ?? "").trim();
        if (derived.has(k)) return;
        if (numeric.has(k) && v === "-") v = "0";
        values[k] = v;
      });
      const id = ours ? Number(line.cells[after.length]) : NaN;
      out.lines.push({ sheet: name, row: line.row + 1, date, shift: w.shift, machine: line.machine, values, slot, ours, ...(Number.isInteger(id) && id > 0 ? { id } : {}) });
    }
  }
  return out;
}

/** Dòng có số liệu thật: file mẫu tự làm hay để sẵn vị trí / độ cứng / ĐM nên chỉ tính khi có TH, nhiên liệu, giờ hoặc nguyên nhân. */
const MEASURED = ["meters", "fuelMove", "fuelActual", "hours", "note"];
export const hasData = (line: BookLine): boolean => (line.ours ? Object.keys(line.values) : MEASURED).some((k) => !!line.values[k]);

export interface BookPlan {
  creates: DeptPayload[];
  updates: { id: number; payload: DeptPayload; label: string }[];
  unchanged: number;
  errors: string[];
}

/**
 * So file với số liệu đang có: dòng khớp theo mã ẩn (nếu đúng ngày / ca / máy) rồi theo máy trong ngày + ca.
 * - Khớp theo mã: ô xoá trong file là xoá thật. Khớp theo máy (không có mã): ô trống GIỮ số đang có, không bao giờ xoá.
 * - Dòng mới chỉ thêm khi có số liệu; không thay đổi gì thì không gửi.
 */
export function planKhoanImport(config: EntryConfig, lines: BookLine[], existing: DeptEntry[], ctx: RowCtx, shiftIdOfName: (name: string) => number | undefined): BookPlan {
  const s = config.sheet!;
  const plan: BookPlan = { creates: [], updates: [], unchanged: 0, errors: [] };
  const where = (l: BookLine) => `Sheet ${l.sheet} dòng ${l.row}`;
  const keyOf = (date: string, shift: string) => `${date}|${cleanShift(shift)}`;

  // cùng một ngày + ca có số ở hai sheet (sao chép sheet mà quên sửa tiêu đề) → không đoán
  const owner = new Map<string, string>();
  for (const l of lines) {
    if (!hasData(l)) continue;
    const k = keyOf(l.date, l.shift);
    const other = owner.get(k);
    if (other && other !== l.sheet) {
      const msg = `Sheet ${other} và ${l.sheet} cùng ghi Ca ${l.shift} ngày ${l.date.split("-").reverse().join("/")} — sửa dòng tiêu đề của một sheet`;
      if (!plan.errors.includes(msg)) plan.errors.push(msg);
    } else owner.set(k, l.sheet);
  }
  if (plan.errors.length) return plan;

  const pool = new Map<string, DeptEntry[]>();
  for (const e of [...existing].sort(bySheet)) {
    const k = keyOf((e.reportDate ?? "").slice(0, 10), String(e.shiftName ?? ""));
    (pool.get(k) ?? pool.set(k, []).get(k)!).push(e);
  }
  const sameMachine = (e: DeptEntry, l: BookLine) => machineKey(String(e.data?.[s.machineField] ?? "")) === machineKey(l.machine.value);
  const taken = new Set<number>();
  const match = new Map<BookLine, { e: DeptEntry; byId: boolean }>();
  for (const l of lines) {
    const e = l.id ? pool.get(keyOf(l.date, l.shift))?.find((x) => x.id === l.id && sameMachine(x, l)) : undefined;
    if (e && !taken.has(e.id)) {
      taken.add(e.id);
      match.set(l, { e, byId: true });
    }
  }
  for (const l of lines) {
    if (match.has(l) || !hasData(l)) continue;
    const e = pool.get(keyOf(l.date, l.shift))?.find((x) => !taken.has(x.id) && sameMachine(x, l));
    if (e) {
      taken.add(e.id);
      match.set(l, { e, byId: false });
    }
  }

  const inputs = buildColumns(config).filter((c) => !c.derived).map((c) => c.key);
  const comparable = (r: DeptRow) => {
    const p = rowToPayload(config, r, ctx, undefined, true);
    return JSON.stringify([...config.fields.filter((x) => !x.formula && !x.deriveFrom).map((x) => p.data[x.key] ?? null), p.note ?? ""]);
  };
  for (const l of lines) {
    const hit = match.get(l);
    if (!hit && !hasData(l)) continue;
    const [y, m, d] = l.date.split("-").map(Number);
    const before = hit ? entryToRow(config, hit.e) : newRow(config, { year: String(y), month: String(m), day: String(d), shift: l.shift });
    let row: DeptRow = { ...before, [s.machineField]: l.machine.value, [s.groupField]: l.machine.group };
    for (const [k, v] of Object.entries(l.values)) if (inputs.includes(k) && (v !== "" || hit?.byId)) row[k] = v;
    row = applyFormulas(config, row, ctx.factors);
    const problems = rowProblems(config, row, ctx);
    if (problems.length) {
      plan.errors.push(`${where(l)} (${l.machine.value}): ${problems.map((p) => p.msg).join("; ")}`);
      continue;
    }
    const shiftId = shiftIdOfName(l.shift);
    if (hit) {
      // so sau khi chuẩn hoá cả hai phía, để "12,0" = 12 và tên máy đổi hạng không bị coi là sửa
      const old = { ...before, [s.machineField]: l.machine.value };
      if (comparable(old) === comparable(row)) {
        plan.unchanged++;
        continue;
      }
      const payload = rowToPayload(config, row, ctx, shiftId, true);
      if (hit.e.data?.sheetOrder !== undefined && hit.e.data?.sheetOrder !== null) payload.data.sheetOrder = Number(hit.e.data.sheetOrder);
      plan.updates.push({ id: hit.e.id, payload, label: where(l) });
    } else {
      const payload = rowToPayload(config, row, ctx, shiftId);
      payload.data.sheetOrder = l.slot;
      plan.creates.push(payload);
    }
  }
  return plan;
}
