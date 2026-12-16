import type { EntryConfig } from "./entryConfigs";
import { applyFormulas, buildColumns, cleanShift, entryToRow, isBlankRow, newRow, parseNumber, type DeptEntry, type DeptRow } from "./entryLogic";

/** Logic thuần của màn BẢNG CA (Công trường Khoan): danh sách máy, đổ bảng, nhóm, tổng, thứ tự. */

export interface SheetMachine {
  value: string;
  group: string;
}

/** Thứ tự nhóm theo mẫu của chủ dự án: Khoan điện, Cat-MD, DML, Sandvik, còn lại. */
export const groupRank = (group: string) => (/điện/i.test(group) ? 0 : /cat/i.test(group) ? 1 : /dml/i.test(group) ? 2 : /san/i.test(group) ? 3 : 4);

const natural = new Intl.Collator("vi", { numeric: true, sensitivity: "base" });

// 2026-12-16, chủ dự án: lấy "Số máy" trong danh mục (vehicleNumber), không phải số hiệu; danh mục chưa ghi Số máy → mã thiết bị
const drillNo = (d: { code?: string; vehicleNumber?: string | null }) => (d.vehicleNumber ?? "").trim() || (d.code ?? "").trim();
export function drillMachineItems(all: { id?: number; code?: string; vehicleNumber?: string | null; machineTypeName?: string; vehicleRankName?: string }[]) {
  return all
    .filter((d) => drillNo(d) && /^máy khoan/i.test((d.machineTypeName ?? "").trim()))
    .map((d) => ({
      id: d.id,
      code: d.vehicleRankName ? `${drillNo(d)} - Loại ${d.vehicleRankName}` : drillNo(d),
      name: "",
      machineTypeName: (d.machineTypeName ?? "").trim(),
    }))
    .sort((a, b) => groupRank(a.machineTypeName) - groupRank(b.machineTypeName) || natural.compare(a.machineTypeName, b.machineTypeName) || natural.compare(a.code, b.code));
}

export function factorsOf(types: { name?: string; fuelNormFactor?: number | string | null }[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const t of types) {
    const raw = t.fuelNormFactor;
    if (!t.name || raw === null || raw === undefined || raw === "") continue;
    const k = Number(raw);
    if (Number.isFinite(k)) m.set(t.name.trim().toLowerCase(), k);
  }
  return m;
}

const machineCode = (v: string) => v.split(" - Loại ")[0].trim().toLowerCase();

/** Chữ máy đã lưu → máy đang có trong danh mục (đổi hạng máy vẫn khớp theo mã); không còn trong danh mục → null. */
export const matchMachine = (value: string, machines: SheetMachine[]) =>
  machines.find((m) => m.value === value) ?? machines.find((m) => machineCode(m.value) === machineCode(value)) ?? null;

export function machineRow(config: EntryConfig, m: SheetMachine, base: Partial<DeptRow>): DeptRow {
  const s = config.sheet!;
  return newRow(config, { ...base, [s.machineField]: m.value, [s.groupField]: m.group });
}

/**
 * Bảng ca mới: theo đúng máy + thứ tự của bảng ca gần nhất (người dùng thêm / bớt / kéo đổi thì ca sau giữ nguyên);
 * chưa có bảng nào thì đổ đủ máy trong danh mục. Chỉ để sẵn TÊN MÁY — vị trí khoan, độ cứng, định mức người dùng tự nhập.
 */
export function sheetRows(config: EntryConfig, last: DeptEntry[], machines: SheetMachine[], base: Partial<DeptRow>, factors?: Map<string, number>): DeptRow[] {
  const s = config.sheet!;
  const order = (e: DeptEntry) => Number(e.data?.sheetOrder ?? Number.MAX_SAFE_INTEGER);
  const used = new Set<string>();
  const rows: DeptRow[] = [];
  for (const e of [...last].sort((a, b) => order(a) - order(b) || a.id - b.id)) {
    const m = matchMachine(String(e.data?.[s.machineField] ?? ""), machines);
    if (!m || used.has(m.value)) continue;
    used.add(m.value);
    rows.push(applyFormulas(config, machineRow(config, m, base), factors));
  }
  return rows.length ? rows : machines.map((m) => machineRow(config, m, base));
}

/** Bảng ca vừa nhập: ngày mới nhất (đầu danh sách), trong ngày đó lấy ca của bản ghi được tạo sau cùng. */
export function latestSheet(entries: DeptEntry[]): DeptEntry[] {
  const day = entries.filter((e) => e.reportDate === entries[0]?.reportDate);
  if (!day.length) return [];
  const newest = day.reduce((a, b) => (b.id > a.id ? b : a));
  return day.filter((e) => cleanShift(e.shiftName) === cleanShift(newest.shiftName));
}

export function missingMachines(config: EntryConfig, rows: DeptRow[], machines: SheetMachine[]): SheetMachine[] {
  const have = new Set(rows.map((r) => machineCode(r[config.sheet!.machineField] ?? "")));
  return machines.filter((m) => !have.has(machineCode(m.value)));
}

/** Chuyển dòng `fromId` tới vị trí của dòng `toId`. */
export function moveRow(rows: DeptRow[], fromId: string, toId: string): DeptRow[] {
  const from = rows.findIndex((r) => r._id === fromId);
  const to = rows.findIndex((r) => r._id === toId);
  if (from < 0 || to < 0 || from === to) return rows;
  const next = [...rows];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/** Thứ tự lưu theo vị trí trong biểu. Đang Sửa một phần bảng: dùng lại đúng các số thứ tự của những dòng đang sửa. */
export function sheetOrders(rows: DeptRow[], isEdit: boolean): Map<string, number> {
  const old = isEdit ? rows.map((r) => Number(r._order)).filter((n) => Number.isFinite(n)).sort((a, b) => a - b) : [];
  let tail = old.length ? old[old.length - 1] : 0;
  return new Map(rows.map((r, i) => [r._id, !isEdit ? i + 1 : (old[i] ?? ++tail)]));
}

export function totalsOf(rows: DeptRow[], keys: string[]): Record<string, number> {
  return Object.fromEntries(keys.map((k) => [k, Math.round(rows.reduce((n, r) => n + (parseNumber(r[k] ?? "") ?? 0), 0) * 100) / 100]));
}

/** Dòng đã được nhập số / ghi chú (ngoài máy, nhóm, ô lấy lại từ ca trước và ô tự tính). */
export function hasEntered(config: EntryConfig, r: DeptRow): boolean {
  const s = config.sheet!;
  const skip = new Set([s.machineField, s.groupField]);
  return !!r.note?.trim() || config.fields.some((f) => !skip.has(f.key) && !f.formula && !f.carry && !!r[f.key]?.trim());
}

/**
 * "Tất cả (3 ca)" (2026-12-11): mỗi ca đủ danh sách máy của bảng, xếp theo ca. Dòng đang có giữ nguyên (chưa chọn ca → ca đầu);
 * máy ca nào còn thiếu thì thêm (chỉ tên máy, các ô số để trống).
 */
export function allShiftRows(config: EntryConfig, rows: DeptRow[], shifts: string[], factors?: Map<string, number>): DeptRow[] {
  const s = config.sheet!;
  const cur = rows.filter((r) => !isBlankRow(config, r)).map((r) => (r.shift ? r : { ...r, shift: shifts[0] }));
  const roster = new Map<string, DeptRow>();
  for (const r of cur) if (r[s.machineField] && !roster.has(machineCode(r[s.machineField]))) roster.set(machineCode(r[s.machineField]), r);
  const out: DeptRow[] = [];
  for (const shift of shifts) {
    const mine = cur.filter((r) => r.shift === shift);
    for (const [code, src] of roster) {
      const have = mine.filter((r) => machineCode(r[s.machineField] ?? "") === code);
      if (have.length) out.push(...have);
      else {
        const machine = { value: src[s.machineField], group: src[s.groupField] ?? "" };
        out.push(applyFormulas(config, machineRow(config, machine, { year: src.year, month: src.month, day: src.day, shift }), factors));
      }
    }
    out.push(...mine.filter((r) => !r[s.machineField]));
  }
  return [...out, ...cur.filter((r) => !shifts.includes(r.shift))];
}

/**
 * ĐỔ ĐỦ THÁNG (sheet.monthDays — Cơ khí cầu đường, 2026-12-16, chủ dự án: "đổ đủ ngày 30/31 ngày cho từng số máy"): mỗi máy đủ
 * mọi ngày của tháng, mỗi ngày đủ các ca `shifts` (rỗng = một dòng chưa chọn ca), xếp máy → ngày → ca như file Excel. Dòng đang có
 * (cùng máy / ngày / ca) giữ nguyên số; dòng chưa có ca nhận ca đầu. Dòng đã nhập số nhưng nằm ngoài khung (tháng khác, ca khác, máy
 * ngoài danh mục) giữ ở cuối bảng — không mất số.
 */
export function monthRows(config: EntryConfig, rows: DeptRow[], machines: SheetMachine[], year: number, month: number, shifts: string[]): DeptRow[] {
  const s = config.sheet!;
  const days = new Date(year, month, 0).getDate();
  const slots = shifts.length ? shifts : [""];
  const key = (code: string, day: string | number, shift: string) => `${code}|${Number(day) || 0}|${shift}`;
  const have = new Map<string, DeptRow>();
  const extra: DeptRow[] = [];
  const inMonth = (r: DeptRow) => Number(r.year) === year && Number(r.month) === month;
  for (const r0 of rows) {
    if (isBlankRow(config, r0)) continue;
    const r = r0.shift || !shifts.length ? r0 : { ...r0, shift: shifts[0] };
    const code = machineCode(r[s.machineField] ?? "");
    const k = key(code, r.day, r.shift ?? "");
    const fits = inMonth(r) && slots.includes(r.shift ?? "") && Number(r.day) >= 1 && Number(r.day) <= days && !have.has(k);
    if (fits && machines.some((m) => machineCode(m.value) === code)) have.set(k, r);
    else if (r._entryId || hasEntered(config, r)) extra.push(r);
  }
  const out: DeptRow[] = [];
  for (const m of machines)
    for (let day = 1; day <= days; day++)
      for (const shift of slots)
        out.push(have.get(key(machineCode(m.value), day, shift)) ?? machineRow(config, m, { year: String(year), month: String(month), day: String(day), shift }));
  return [...out, ...extra];
}

/**
 * Đang nhiều ca mà chọn lại MỘT ca: bỏ dòng ca khác chưa nhập gì; dòng đã nhập số giữ nguyên ca của nó (không đè, không mất).
 */
export function onlyShiftRows(config: EntryConfig, rows: DeptRow[], shift: string, factors?: Map<string, number>): DeptRow[] {
  const shifts = [...new Set([...rows.map((r) => r.shift).filter(Boolean), shift])].sort();
  return allShiftRows(config, rows, shifts, factors).filter((r) => r.shift === shift || hasEntered(config, r));
}

// ── Ô lấy từ ca trước (EntryField.carry — Cơ khí cầu đường, 2026-12-15) ──────────────────────────────────────

const pad2 = (v: string | undefined) => String(Number(v ?? 0) || 0).padStart(2, "0");
/** Mốc thời gian so sánh được: "yyyy-mm-dd|ca". */
const rowStamp = (r: DeptRow) => (r.year && r.month && r.day && r.shift ? `${r.year}-${pad2(r.month)}-${pad2(r.day)}|${pad2(r.shift)}` : "");
const entryStamp = (e: DeptEntry) => (e.reportDate && cleanShift(e.shiftName) ? `${e.reportDate.slice(0, 10)}|${pad2(cleanShift(e.shiftName))}` : "");
export const carryMark = (key: string) => `_carry_${key}`;
const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

/**
 * Điền các ô `carry` còn trống (hoặc vẫn đang là số tự điền lần trước, người dùng chưa sửa) bằng số của LẦN GẦN NHẤT TRƯỚC ĐÓ của
 * cùng máy: ưu tiên dòng ca trước ngay trong bảng đang nhập (nhập "Tất cả 3 ca": Tồn đầu ca 2 = Tồn cuối ca 1 vừa gõ), không có thì
 * bản ghi đã lưu (`prior`). Trả mảng mới nếu có dòng đổi, ngược lại null.
 */
export function applyCarry(config: EntryConfig, rows: DeptRow[], prior: DeptEntry[]): DeptRow[] | null {
  const s = config.sheet;
  const fields = config.fields.filter((f) => f.carry);
  if (!s || !fields.length) return null;
  const mkey = (v: unknown) => text(v).toLowerCase();
  const saved = new Map<string, { stamp: string; e: DeptEntry }[]>();
  for (const e of prior) {
    const st = entryStamp(e);
    const m = mkey(e.data?.[s.machineField]);
    if (!st || !m) continue;
    (saved.get(m) ?? saved.set(m, []).get(m)!).push({ stamp: st, e });
  }
  for (const list of saved.values()) list.sort((a, b) => (a.stamp < b.stamp ? 1 : a.stamp > b.stamp ? -1 : b.e.id - a.e.id));
  // dòng trong bảng theo máy — bảng đổ đủ tháng có ~3.000 dòng, chỉ dò các dòng cùng máy
  const byMachine = new Map<string, DeptRow[]>();
  for (const o of rows) {
    const m = mkey(o[s.machineField]);
    if (m) (byMachine.get(m) ?? byMachine.set(m, []).get(m)!).push(o);
  }
  let changed = false;
  const out = rows.map((r) => {
    const st = rowStamp(r);
    const m = mkey(r[s.machineField]);
    if (!st || !m) return r;
    let next = r;
    for (const f of fields) {
      const cur = text(r[f.key]);
      const mark = carryMark(f.key);
      const auto = r[mark] !== undefined && r[mark] === cur;
      if (cur && !auto) continue; // người dùng đã gõ → giữ
      let src: string | undefined;
      let best = "";
      for (const o of byMachine.get(m) ?? []) {
        const os = rowStamp(o);
        if (o === r || mkey(o[s.machineField]) !== m || !os || os >= st || os <= best || !text(o[f.carry!])) continue;
        best = os;
        src = text(o[f.carry!]);
      }
      if (src === undefined) {
        const hit = (saved.get(m) ?? []).find((x) => x.stamp < st && text(x.e.data?.[f.carry!]) && x.stamp > best);
        if (hit) src = text(hit.e.data?.[f.carry!]);
      }
      const val = src ?? (auto ? "" : cur);
      if (val === cur && (src === undefined || r[mark] === val)) continue;
      if (next === r) next = { ...r };
      next[f.key] = val;
      if (src === undefined) delete next[mark];
      else next[mark] = val;
      changed = true;
    }
    return next;
  });
  return changed ? out : null;
}

/** "A. Máy khoan điện", "B. …" theo thứ tự nhóm xuất hiện trong bảng. */
export function groupTitles(groups: string[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const g of groups) if (!out.has(g)) out.set(g, `${String.fromCharCode(65 + (out.size % 26))}. ${g || "Chưa chọn máy"}`);
  return out;
}

// ── Dán nguyên bảng ca từ Excel (2026-12-11, chủ dự án: "bạn phải làm sao để tôi copy vào khớp nhất nhé") ──────────

/**
 * Chữ chép từ Excel → bảng ô. Ô có xuống dòng (Alt+Enter) được Excel bọc trong ngoặc kép: giữ trong MỘT ô (đổi xuống dòng thành
 * dấu cách), không tách thành dòng mới.
 */
export function parseClipboardGrid(text: string): string[][] {
  const s = text.replace(/\r\n?/g, "\n").replace(/\n+$/, "");
  const grid: string[][] = [];
  let row: string[] = [];
  let i = 0;
  while (i <= s.length) {
    let cell = "";
    // ô bắt đầu bằng " và có " đóng ngay trước Tab / xuống dòng / hết → ô nhiều dòng của Excel
    let quoted = false;
    if (s[i] === '"') {
      let j = i + 1;
      let buf = "";
      while (j < s.length) {
        if (s[j] === '"') {
          if (s[j + 1] === '"') {
            buf += '"';
            j += 2;
            continue;
          }
          break;
        }
        buf += s[j++];
      }
      if (s[j] === '"' && (j + 1 >= s.length || s[j + 1] === "\t" || s[j + 1] === "\n") && buf.includes("\n")) {
        cell = buf;
        i = j + 1;
        quoted = true;
      }
    }
    if (!quoted) {
      let j = i;
      while (j < s.length && s[j] !== "\t" && s[j] !== "\n") j++;
      cell = s.slice(i, j);
      i = j;
    }
    row.push(cell.replace(/\s+/g, " ").trim());
    if (i >= s.length) break;
    if (s[i] === "\n") {
      grid.push(row);
      row = [];
    }
    i++;
  }
  grid.push(row);
  return grid;
}

/**
 * Khoá so khớp máy, khớp GẦN ĐÚNG giữa tên trong Excel và danh mục: bỏ đuôi hạng ("(Loại C)", "- Loại C"), chữ trong ngoặc một ký
 * tự "(C)", dấu cách / gạch / chấm, số 0 đứng đầu, không phân biệt hoa thường ("DML K04 (Loại C)" = "DML K4").
 */
export const machineKey = (v: string) =>
  v
    .normalize("NFC")
    .replace(/\s*[(\-–—]?\s*loại\s*[a-z0-9]{0,3}\s*\)?\s*$/i, "")
    .replace(/\([a-z]\)/gi, "")
    .toLowerCase()
    .replace(/(^|\D)0+(?=\d)/g, "$1")
    .replace(/[^\p{L}\p{N}]+/gu, "");

/** Ca (và ngày) của một khối trong biểu: đọc từ tiêu đề "Ca 1, Ngày 01 tháng 12 năm 2026". */
export interface SheetWhen {
  shift: string;
  day?: string;
  month?: string;
  year?: string;
}

export interface SheetPaste {
  /** dòng có tên máy khớp danh mục: máy + các ô ĐỨNG SAU cột tên máy + ca của khối chứa dòng */
  lines: { machine: SheetMachine; cells: string[]; when: SheetWhen | null; row: number }[];
  /** tên máy trên dòng có STT mà danh mục không có */
  unknown: string[];
}

const TITLE = /ca\s*(\d)\D{0,6}ngày\s*(\d{1,2})\s*tháng\s*(\d{1,2})\s*năm\s*(\d{4})/i;
const whenKey = (w: SheetWhen | null) => (w ? `${w.shift}|${w.day ?? ""}|${w.month ?? ""}|${w.year ?? ""}` : "");

/** Đọc khối dán có cột Tên thiết bị; không dòng nào khớp máy → null (dán theo vị trí ô như thường). */
/**
 * `sideWidth` (Khoan "năng suất", file mỗi máy MỘT dòng, Ca 1 / Ca 2 / Ca 3 nằm cạnh nhau, mỗi ca `sideWidth` cột): dòng dán dài hơn một ca
 * được tách thành từng ca theo vị trí — đoạn thứ k là Ca k (cột sau ca cuối, như Tổng cộng, bỏ qua).
 */
export function readSheetPaste(all: string[][], machines: SheetMachine[], sideWidth?: number): SheetPaste | null {
  // dưới "TỔNG NGÀY" / ô ký là bảng cộng cả ngày theo máy — không phải số của ca nào
  const end = all.findIndex((l) => l.some((c) => /^(tổng ngày|quản đốc)/i.test(c.normalize("NFC").trim())));
  const grid = end < 0 ? all : all.slice(0, end);
  const byKey = new Map(machines.map((m) => [machineKey(m.value), m]));
  const hits = new Map<number, number>();
  for (const line of grid) {
    const j = line.findIndex((c) => c && byKey.has(machineKey(c)));
    if (j >= 0) hits.set(j, (hits.get(j) ?? 0) + 1);
  }
  if (!hits.size) return null;
  const nameCol = [...hits].sort((a, b) => b[1] - a[1])[0][0];
  const out: SheetPaste = { lines: [], unknown: [] };
  let when: SheetWhen | null = null;
  for (const [i, line] of grid.entries()) {
    for (const c of line) {
      const w = TITLE.exec(c.normalize("NFC"));
      if (w) when = { shift: w[1], day: String(Number(w[2])), month: String(Number(w[3])), year: w[4] };
    }
    const name = line[nameCol] ?? "";
    const machine = name ? byKey.get(machineKey(name)) : undefined;
    if (machine) out.lines.push({ machine, cells: line.slice(nameCol + 1), when, row: i });
    else if (name && (nameCol > 0 ? /^\d+$/.test(line[nameCol - 1] ?? "") : /\d/.test(name))) out.unknown.push(name);
  }
  if (sideWidth && out.lines.some((l) => l.cells.length > sideWidth)) {
    const day = out.lines.find((l) => l.when)?.when ?? null;
    out.lines = out.lines.flatMap((l) =>
      [0, 1, 2]
        .map((k) => ({ ...l, cells: l.cells.slice(k * sideWidth, (k + 1) * sideWidth), when: { ...(day ?? {}), shift: String(k + 1) } }))
        .filter((x, k) => k === 0 || x.cells.some((c) => c.trim() !== "")),
    );
    return out;
  }
  // chép cả ngày mà không kèm tiêu đề: quá nửa số máy lặp lại → lần xuất hiện thứ k là Ca k
  if (!out.lines.some((l) => l.when)) {
    const seen = new Map<string, number>();
    const nth = out.lines.map((l) => {
      const n = (seen.get(l.machine.value) ?? 0) + 1;
      seen.set(l.machine.value, n);
      return n;
    });
    const repeated = [...seen.values()].filter((n) => n > 1).length;
    if (repeated * 2 > seen.size && Math.max(...nth) <= 3) out.lines.forEach((l, i) => (l.when = { shift: String(nth[i]) }));
  }
  return out;
}

/**
 * Đổ khối dán vào bảng THEO TÊN MÁY (không theo vị trí): dòng của máy nào nhận số của máy đó; máy xuất hiện thêm lần nữa (khoan hai
 * vị trí, hoặc ca khác trong cùng ngày) hoặc chưa có trong bảng → thêm dòng. Dòng nhóm / TỔNG / tiêu đề bị bỏ qua; ô trống giữ số
 * cũ. Cột tự tính (so sánh %, NL ĐM, CL) không lấy từ Excel.
 */
export function applySheetPaste(
  config: EntryConfig,
  rows: DeptRow[],
  paste: SheetPaste,
  patch: (key: string, value: string) => Partial<DeptRow>,
  base: Partial<DeptRow>,
): DeptRow[] {
  const s = config.sheet!;
  const keys = buildColumns(config).map((c) => c.key);
  const after = keys.slice(keys.indexOf(s.machineField) + 1);
  const next = rows.filter((r) => !isBlankRow(config, r)).map((r) => ({ ...r }));
  const used = new Set<string>();
  const blocks = [...new Set(paste.lines.map((l) => whenKey(l.when)))];
  const firstWhen = paste.lines.find((l) => l.when)?.when ?? null;
  for (const { machine, cells, when } of paste.lines) {
    const first = whenKey(when) === blocks[0];
    const same = next.filter((r) => !used.has(r._id) && machineKey(r[s.machineField] ?? "") === machineKey(machine.value));
    let row = (when ? same.find((r) => r.shift === when.shift) : undefined) ?? same.find((r) => first || !r.shift);
    if (!row) {
      row = machineRow(config, machine, base);
      let at = next.length;
      // khối đầu: chèn ngay trong nhóm của máy; khối ca sau: nối xuống cuối, giữ đúng thứ tự trong Excel
      if (first)
        for (let i = next.length - 1; i >= 0; i--)
          if ((next[i][s.groupField] ?? "") === machine.group) {
            at = i + 1;
            break;
          }
      next.splice(at, 0, row);
    }
    used.add(row._id);
    cells.slice(0, after.length).forEach((v, j) => {
      if (v !== "") Object.assign(row!, patch(after[j], v));
    });
    if (when) Object.assign(row, when);
  }
  if (!firstWhen) return next;
  // một khối = cả bảng cùng ca/ngày; nhiều khối thì chỉ điền cho dòng còn trống ca
  return next.map((r) => (blocks.length === 1 || (!used.has(r._id) && !r.shift) ? { ...r, ...firstWhen } : r));
}

/**
 * Dán theo vị trí (không có cột tên máy): người dùng tô khối trong Excel (cột Vị trí khoan → Giờ HĐ) rồi chép, khối lẫn các hàng tên
 * chủng loại máy. Hàng đó TRỐNG ở mọi ô nhập — cột tự tính vẫn có thể hiện 0 — nên cắt đi, hàng dưới dồn lên (chủ dự án: "tự động
 * dồn hàng khi loại bỏ những hàng trống dữ liệu, phải cả hàng trống"). Chỉ cắt ở đúng chỗ đổi nhóm của bảng, để dòng máy chưa có số
 * không bị mất làm số nhảy sang máy khác.
 * `groups` = ca + chủng loại của từng dòng bảng tính từ ô đang đứng; `computed[j]` = cột thứ j của khối là cột tự tính.
 */
export function positionalLines(grid: string[][], groups: string[], computed: boolean[] = []): string[][] {
  const blank = (l: string[]) => l.every((c, j) => computed[j] || c === "");
  const walk = (leading: boolean) => {
    const out: string[][] = [];
    let skippedAt = -1;
    let matched = 0;
    grid.forEach((line, i) => {
      const k = out.length;
      const boundary = i === 0 ? leading : k > 0 && k < groups.length && groups[k] !== groups[k - 1];
      if (boundary && skippedAt !== k && blank(line)) {
        skippedAt = k;
        matched++;
      } else out.push(line);
    });
    return { out, matched };
  };
  let out = walk(false).out;
  if (grid.length && blank(grid[0])) {
    // hàng đầu trống: là hàng "A …" hay là máy đầu chưa có số? chọn cách khớp được nhiều chỗ đổi nhóm hơn
    const lead = walk(true);
    const next = groups.findIndex((g) => g !== groups[0]);
    const firstSize = next < 0 ? groups.length : next;
    const wide = Math.max(...grid.map((l) => l.length)) >= 3; // chép 1–2 cột: ô đầu trống nhiều khả năng là số liệu thật
    if (lead.matched > walk(false).matched && (lead.matched > 1 || (wide && grid.length > firstSize))) out = lead.out;
  }
  // vẫn dài hơn bảng → bỏ tiếp các hàng trống còn lại
  let extra = out.length - groups.length;
  return extra > 0 ? out.filter((l) => !(extra > 0 && blank(l) && extra-- > 0)) : out;
}

/**
 * XEM THEO NGÀY (sheet.allShifts — Khoan "Theo dõi", 2026-12-16): bản ghi một ngày → từng ca (Ca 1, 2, 3 …), mỗi ca theo đúng thứ
 * tự đã nhập (sheetOrder, rồi mã bản ghi) như biểu Tạo mới; kèm dòng Cộng của ca.
 */
export function dayBlocks(config: EntryConfig, entries: DeptEntry[]): { shift: string; rows: DeptRow[]; totals: Record<string, number> }[] {
  const s = config.sheet!;
  const rows = entries
    .map((e) => ({ e, r: entryToRow(config, e) }))
    .sort((a, b) => {
      const sa = Number(a.r.shift) || Number.MAX_SAFE_INTEGER;
      const sb = Number(b.r.shift) || Number.MAX_SAFE_INTEGER;
      const oa = Number(a.r._order ?? Number.MAX_SAFE_INTEGER);
      const ob = Number(b.r._order ?? Number.MAX_SAFE_INTEGER);
      return sa - sb || a.r.shift.localeCompare(b.r.shift) || oa - ob || a.e.id - b.e.id;
    })
    .map((x) => x.r);
  const shifts = [...new Set(rows.map((r) => r.shift))];
  return shifts.map((shift) => {
    const mine = rows.filter((r) => r.shift === shift);
    return { shift, rows: mine, totals: totalsOf(mine, s.totals) };
  });
}

// ── Bảng tổng hợp ngày (2026-12-16, chủ dự án gửi mẫu: "thêm cho tôi bảng tổng hợp như thế này vào cuối chỗ nhập liệu sản lượng ctk") ──
// Mỗi máy một dòng = cộng các ca trong ngày; nhóm theo chủng loại (A. Khoan điện, B. …); dòng cuối TỔNG.
// Ô số: cộng các ca. Ô % (formula percent): tính lại trên số đã cộng. Ô chữ (vị trí, độ cứng, ghi chú): các giá trị khác nhau, nối bằng "; ".

export interface DaySummaryLine {
  machine: string;
  /** máy có ít nhất một ca đã nhập */
  entered: boolean;
  values: Record<string, string | number | null>;
}
export interface DaySummary {
  cols: { key: string; label: string; group?: string; short?: string; numeric: boolean }[];
  groups: { title: string; lines: DaySummaryLine[] }[];
  total: Record<string, number | null>;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function daySummary(config: EntryConfig, rows: DeptRow[], isEntered: (r: DeptRow) => boolean): DaySummary {
  const s = config.sheet!;
  const fields = config.fields.filter((f) => f.key !== s.groupField && f.key !== s.machineField);
  const pctFields = fields.filter((f) => f.formula?.op === "percent");
  const pct = new Map(pctFields.map((f) => [f.key, f.formula as { a: string; b: string }]));
  // cộng các ca: cột có ở dòng TỔNG của bảng ca + cột % + 2 vế của cột % (vd SL ĐM); cột số khác (Độ cứng) giữ giá trị như chữ
  const additive = new Set([...s.totals, ...pct.keys(), ...[...pct.values()].flatMap((p) => [p.a, p.b])]);
  const cols = [
    ...fields.map((f) => ({ key: f.key, label: f.label, group: f.group, short: f.short, numeric: f.type === "number" && additive.has(f.key) })),
    { key: "note", label: config.noteLabel ?? "Ghi chú", numeric: false },
  ];
  const sumOf = (list: DeptRow[], key: string) => round2(list.reduce((n, r) => n + (parseNumber(r[key] ?? "") ?? 0), 0));
  const valuesOf = (list: DeptRow[]): Record<string, string | number | null> => {
    const v: Record<string, string | number | null> = {};
    for (const c of cols) {
      if (pct.has(c.key)) continue;
      if (c.numeric) v[c.key] = list.length ? sumOf(list, c.key) : null;
      else v[c.key] = [...new Set(list.map((r) => (r[c.key] ?? "").trim()).filter(Boolean))].join("; ") || null;
    }
    for (const [k, f] of pct) {
      const a = v[f.a], b = v[f.b];
      v[k] = typeof a === "number" && typeof b === "number" && b ? round2((a / b) * 100) : null;
    }
    return v;
  };
  const byGroup = new Map<string, Map<string, DeptRow[]>>();
  for (const r of rows) {
    const m = (r[s.machineField] ?? "").trim();
    if (!m) continue;
    const g = (r[s.groupField] ?? "").trim();
    if (!byGroup.has(g)) byGroup.set(g, new Map());
    const ms = byGroup.get(g)!;
    if (!ms.has(m)) ms.set(m, []);
    ms.get(m)!.push(r);
  }
  const titles = groupTitles([...byGroup.keys()]);
  const groups = [...byGroup].map(([g, ms]) => ({
    title: titles.get(g) ?? g,
    lines: [...ms].map(([machine, list]) => {
      const done = list.filter(isEntered);
      return { machine, entered: done.length > 0, values: valuesOf(done) };
    }),
  }));
  const all = valuesOf(rows.filter((r) => (r[s.machineField] ?? "").trim() && isEntered(r)));
  const total: Record<string, number | null> = {};
  for (const c of cols) if (c.numeric) total[c.key] = typeof all[c.key] === "number" ? (all[c.key] as number) : null;
  return { cols, groups, total };
}
