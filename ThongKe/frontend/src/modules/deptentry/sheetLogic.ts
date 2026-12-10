import type { EntryConfig } from "./entryConfigs";
import { applyFormulas, cleanShift, newRow, parseNumber, type DeptEntry, type DeptRow } from "./entryLogic";

/** Logic thuần của màn BẢNG CA (Công trường Khoan): danh sách máy, đổ bảng, nhóm, tổng, thứ tự. */

export interface SheetMachine {
  value: string;
  group: string;
}

/** Thứ tự nhóm theo mẫu của chủ dự án: Khoan điện, Cat-MD, DML, Sandvik, còn lại. */
export const groupRank = (group: string) => (/điện/i.test(group) ? 0 : /cat/i.test(group) ? 1 : /dml/i.test(group) ? 2 : /san/i.test(group) ? 3 : 4);

const natural = new Intl.Collator("vi", { numeric: true, sensitivity: "base" });

export function drillMachineItems(all: { id?: number; code?: string; machineTypeName?: string; vehicleRankName?: string }[]) {
  return all
    .filter((d) => d.code && /^máy khoan/i.test((d.machineTypeName ?? "").trim()))
    .map((d) => ({
      id: d.id,
      code: d.vehicleRankName ? `${d.code} - Loại ${d.vehicleRankName}` : (d.code as string),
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
 * Bảng ca mới: theo đúng máy + thứ tự của bảng ca gần nhất (người dùng thêm / bớt / kéo đổi thì ca sau giữ nguyên), lấy lại các ô
 * `carry`; chưa có bảng nào thì đổ đủ máy trong danh mục.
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
    const carried = Object.fromEntries(s.carry.map((k) => [k, e.data?.[k] == null ? "" : String(e.data[k])]));
    rows.push(applyFormulas(config, machineRow(config, m, { ...base, ...carried }), factors));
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

/** "A. Máy khoan điện", "B. …" theo thứ tự nhóm xuất hiện trong bảng. */
export function groupTitles(groups: string[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const g of groups) if (!out.has(g)) out.set(g, `${String.fromCharCode(65 + (out.size % 26))}. ${g || "Chưa chọn máy"}`);
  return out;
}
