import { cleanShift, parseNumber, type DeptEntry } from "./entryLogic";

/**
 * Công trường Khoan — "CHI TIẾT BÁO CÁO NĂNG SUẤT SỬ DỤNG KHOAN" (2026-12-16, chủ dự án gửi file "báo cáo năng suất ngày T12", mỗi ngày
 * một sheet): mỗi máy một dòng, 3 ca nằm cạnh nhau, mỗi ca 8 cột:
 *   Thời gian bắt đầu hoạt động | Sửa chữa | Giờ sản phẩm | Di chuyển | Mất điện, chờ đấu điện | Chờ điện |
 *   Nguyên nhân khác (chờ nước, gạt nền, ăn cơm) = 8 − 5 cột giờ trước (file: I = 8−D−E−F−G−H) | Sản lượng ca (mks)
 * rồi TỔNG CỘNG (SL ngày) = SL ca 1 + ca 2 + ca 3 (AA) và cột cuối không tiêu đề = giờ hoạt động = Σ (Giờ SP + Di chuyển) 3 ca (AB).
 * Dòng "Tổng" cộng từng cột. Lưu: MỘT BẢN GHI / máy / ngày / ca (dept_entries KHOAN, `data.entryType` = tên loại nhập).
 */

/** Giờ mỗi ca (file: 8 − …). */
export const SHIFT_HOURS = 8;
export const DAY_SHIFTS = ["1", "2", "3"] as const;
export type DayShift = (typeof DAY_SHIFTS)[number];

/** Ô gõ theo ca, đúng thứ tự cột của file (trừ Nguyên nhân khác — tự tính). */
export const START_KEY = "startTime";
export const HOUR_KEYS = ["repairHours", "productHours", "moveHours", "powerOutHours", "powerWaitHours"] as const;
export const OTHER_KEY = "otherHours";
export const OUTPUT_KEY = "meters";
export const WORK_KEY = "workHours";
/** Gợi ý giờ bắt đầu theo ca (như file) — chỉ hiện chữ mờ, không tự lưu. */
export const START_HINT: Record<DayShift, string> = { "1": "8h00", "2": "16h00", "3": "0h00" };

/**
 * MẪU CỘT của mỗi ca (2026-12-17, chủ dự án: tiêu đề cột "để dạng text nhập, có thể thêm xoá được", "3 nhóm phải giống nhau"): một mẫu
 * dùng chung cho cả 3 ca và cho mọi người (lưu máy chủ, `layout.khoan.nang-suat-cols`). Loại cột:
 *  - text   : ô chữ (Thời gian bắt đầu hoạt động);
 *  - num    : ô số — cột số nằm TRƯỚC "Nguyên nhân khác" là giờ bị trừ khỏi 8 (đúng công thức file: I = 8 − D…H);
 *  - other  : Nguyên nhân khác (tự tính, đúng một cột);
 *  - output : Sản lượng ca (đúng một cột; nhãn có "{ca}" thay bằng số ca).
 */
export type ColKind = "text" | "num" | "other" | "output";
export interface ColSpec {
  key: string;
  label: string;
  kind: ColKind;
}
export const DEFAULT_COLS: ColSpec[] = [
  { key: START_KEY, label: "Thời gian bắt đầu hoạt động", kind: "text" },
  { key: "repairHours", label: "Sửa chữa (giờ)", kind: "num" },
  { key: "productHours", label: "Giờ sản phẩm", kind: "num" },
  { key: "moveHours", label: "Di chuyển (giờ)", kind: "num" },
  { key: "powerOutHours", label: "Mất điện, chờ đấu điện (giờ)", kind: "num" },
  { key: "powerWaitHours", label: "Chờ điện (giờ)", kind: "num" },
  { key: OTHER_KEY, label: "Nguyên nhân khác (chờ nước, gạt nền, ăn cơm) (giờ)", kind: "other" },
  { key: OUTPUT_KEY, label: "Sản lượng Ca {ca} (MKS)", kind: "output" },
];
/** khoá dữ liệu không phải cột nhập (không đọc thành ô, không cho đặt làm khoá cột) */
export const RESERVED = new Set(["entryType", "drillName", "machineType", WORK_KEY, "rowNo", "groupTitle"]);

/** Đọc mẫu cột đã lưu; sai / thiếu cột bắt buộc → mẫu mặc định. */
export function parseCols(raw: string | null | undefined): ColSpec[] {
  try {
    const list = JSON.parse(raw ?? "") as ColSpec[];
    if (!Array.isArray(list)) return DEFAULT_COLS;
    const ok = list.filter((c) => c && typeof c.key === "string" && c.key && !RESERVED.has(c.key) && ["text", "num", "other", "output"].includes(c.kind));
    const keys = new Set(ok.map((c) => c.key));
    if (keys.size !== ok.length || ok.filter((c) => c.kind === "other").length !== 1 || ok.filter((c) => c.kind === "output").length !== 1) return DEFAULT_COLS;
    return ok.map((c) => ({ key: c.key, label: String(c.label ?? ""), kind: c.kind }));
  } catch {
    return DEFAULT_COLS;
  }
}
/** khoá cho cột mới thêm */
export const newColKey = (spec: ColSpec[]) => {
  let i = 1;
  while (spec.some((c) => c.key === `x${i}`)) i++;
  return `x${i}`;
};

/** Ô của bảng ngày: `${máy}|${ca}|${khoá}` → chữ đang gõ. */
export type DayCells = Record<string, string>;
export const cellKey = (machine: string, shift: string, key: string) => `${machine}|${shift}|${key}`;

const r2 = (n: number) => Math.round(n * 100) / 100;
const num = (cells: DayCells, k: string) => parseNumber(cells[k] ?? "");

export interface ShiftCalc {
  start: string;
  /** ô chữ theo khoá cột (gồm Thời gian bắt đầu) */
  texts: Record<string, string>;
  /** ô số theo khoá cột (mọi cột "num") */
  hours: Record<string, number | null>;
  /** Nguyên nhân khác = 8 − (sửa chữa + SP + di chuyển + mất điện + chờ điện) — ca chưa nhập gì vẫn = 8 như file */
  other: number;
  output: number | null;
  /** Giờ SP + di chuyển */
  work: number | null;
  /** có gõ gì ở ca này (giờ bắt đầu / giờ / sản lượng) → lưu thành bản ghi */
  has: boolean;
}

/**
 * `dayActive` = ngày đã có số liệu (gõ / dán bất kỳ ô nào): mọi máy, mọi ca đều tính theo công thức như file — máy nghỉ cả ca thì
 * Nguyên nhân khác = 8 và vẫn lưu (2026-12-16, chủ dự án: "thì theo công thức là 8 chứ"). Ngày chưa nhập gì → để trống
 * (lượt trước: "đã nhập gì đâu sao đã có số rồi").
 */
export function calcShift(cells: DayCells, machine: string, s: string, dayActive = false, spec: ColSpec[] = DEFAULT_COLS): ShiftCalc {
  const texts = Object.fromEntries(spec.filter((c) => c.kind === "text").map((c) => [c.key, (cells[cellKey(machine, s, c.key)] ?? "").trim()]));
  const start = texts[START_KEY] ?? "";
  const nums = spec.filter((c) => c.kind === "num");
  const hours = Object.fromEntries(nums.map((c) => [c.key, num(cells, cellKey(machine, s, c.key))])) as ShiftCalc["hours"];
  const outKey = spec.find((c) => c.kind === "output")?.key ?? OUTPUT_KEY;
  const otherKey = spec.find((c) => c.kind === "other")?.key ?? OTHER_KEY;
  const output = num(cells, cellKey(machine, s, outKey));
  // giờ bị trừ = các cột số nằm trước cột Nguyên nhân khác (như file)
  const otherAt = spec.findIndex((c) => c.kind === "other");
  const used = spec.reduce((a, c, i) => (c.kind === "num" && (otherAt < 0 || i < otherAt) ? a + (hours[c.key] ?? 0) : a), 0);
  const pd = hours.productHours ?? null;
  const mv = hours.moveHours ?? null;
  const work = pd === null && mv === null ? null : r2((pd ?? 0) + (mv ?? 0));
  // ca "đã báo" còn khi chỉ có ô Nguyên nhân khác (dán từ file: máy nghỉ cả ca = 8,0; hoặc đọc lại bản ghi đã lưu) — 2026-12-16,
  // chủ dự án dán file thấy ca nghỉ trống: "Dữ liệu tôi cop có sao vào bảng không có". Giá trị vẫn tính lại = 8 − các cột giờ.
  const marked = (cells[cellKey(machine, s, otherKey)] ?? "").trim() !== "";
  const has = dayActive || marked || Object.values(texts).some(Boolean) || output !== null || nums.some((c) => hours[c.key] !== null);
  return { start, texts, hours, other: r2(SHIFT_HOURS - used), output, work, has };
}

export interface MachineCalc {
  shifts: Record<DayShift, ShiftCalc>;
  /** TỔNG CỘNG (SL ngày) */
  output: number | null;
  /** giờ hoạt động cả ngày (cột cuối của file) */
  work: number | null;
}

const addN = (a: number | null, b: number | null) => (a === null && b === null ? null : r2((a ?? 0) + (b ?? 0)));

/** ngày đã có số liệu (ô bất kỳ không trống) */
export const dayActive = (cells: DayCells) => Object.values(cells).some((v) => (v ?? "").trim() !== "");

export function calcMachine(cells: DayCells, machine: string, active = false, spec: ColSpec[] = DEFAULT_COLS): MachineCalc {
  const shifts = Object.fromEntries(DAY_SHIFTS.map((s) => [s, calcShift(cells, machine, s, active && !!machine, spec)])) as Record<DayShift, ShiftCalc>;
  return {
    shifts,
    output: DAY_SHIFTS.reduce<number | null>((a, s) => addN(a, shifts[s].output), null),
    work: DAY_SHIFTS.reduce<number | null>((a, s) => addN(a, shifts[s].work), null),
  };
}

/** Dữ liệu lưu của một máy / ca (null = ca không có gì → không lưu / xoá bản ghi cũ). */
export function shiftData(
  entryType: string,
  machine: string,
  machineType: string,
  c: ShiftCalc,
  /** vị trí dòng máy + tiêu đề nhóm phía trên (bảng do người nhập tự sắp, 2026-12-16) — để mở lại đúng bố cục */
  place?: { rowNo: number; groupTitle: string },
  spec: ColSpec[] = DEFAULT_COLS,
): Record<string, unknown> | null {
  if (!c.has) return null;
  const data: Record<string, unknown> = {
    entryType,
    drillName: machine,
    machineType,
    ...c.texts,
    ...c.hours,
    [spec.find((x) => x.kind === "other")?.key ?? OTHER_KEY]: c.other,
    [spec.find((x) => x.kind === "output")?.key ?? OUTPUT_KEY]: c.output,
    [WORK_KEY]: c.work,
    [ROW_NO_KEY]: place?.rowNo ?? null,
    [GROUP_TITLE_KEY]: place?.groupTitle?.trim() || null,
  };
  for (const k of Object.keys(data)) if (data[k] === null || data[k] === undefined || data[k] === "") delete data[k];
  return data;
}

export interface LoadedDay {
  cells: DayCells;
  /** bản ghi đang có theo `${máy}|${ca}` (mới nhất nếu trùng) */
  entries: Map<string, DeptEntry>;
  /** máy có số liệu (kể cả máy không còn trong danh mục) */
  machines: string[];
  /** vị trí đã lưu của từng máy (bản ghi lưu từ 2026-12-16 trở đi) */
  places: Map<string, { rowNo: number | null; groupTitle: string }>;
}

export const ROW_NO_KEY = "rowNo";
export const GROUP_TITLE_KEY = "groupTitle";

/** Một dòng của bảng ngày: dòng tiêu đề nhóm (gõ chữ) hoặc dòng máy (chọn số máy; "" = dòng mới chưa chọn). */
export type LayoutRow = { k: "title"; id: string; text: string } | { k: "m"; id: string; machine: string };

let seq = 0;
export const layoutId = () => `L${++seq}`;

/**
 * Bố cục đã lưu của một ngày (thứ tự máy theo `rowNo`, chèn dòng tiêu đề khi `groupTitle` đổi). null = ngày chưa có bản ghi nào
 * mang vị trí (số liệu cũ / ngày mới) → dùng bố cục mặc định theo danh mục.
 */
export function layoutFromDay(day: LoadedDay): LayoutRow[] | null {
  const ms = day.machines.filter((m) => day.places.get(m)?.rowNo != null);
  if (!ms.length) return null;
  const rest = day.machines.filter((m) => !ms.includes(m));
  ms.sort((a, b) => day.places.get(a)!.rowNo! - day.places.get(b)!.rowNo!);
  const out: LayoutRow[] = [];
  let title: string | null = null;
  for (const m of [...ms, ...rest]) {
    const t = day.places.get(m)?.groupTitle ?? "";
    if (t && t !== title) out.push({ k: "title", id: layoutId(), text: t });
    if (t) title = t;
    out.push({ k: "m", id: layoutId(), machine: m });
  }
  return out;
}

/** Vị trí lưu của mỗi máy theo bố cục: số thứ tự dòng máy (1, 2, …) + tiêu đề nhóm gần nhất phía trên. */
export function layoutPlaces(layout: LayoutRow[]): Map<string, { rowNo: number; groupTitle: string }> {
  const out = new Map<string, { rowNo: number; groupTitle: string }>();
  let title = "";
  let no = 0;
  for (const r of layout) {
    if (r.k === "title") title = r.text;
    else if (r.machine) out.set(r.machine, { rowNo: ++no, groupTitle: title });
  }
  return out;
}

/** Đổi máy của một dòng: chuyển các ô đã gõ của máy cũ sang máy mới (mọi ngày). */
export function renameCells(cells: Record<string, DayCells>, from: string, to: string): Record<string, DayCells> {
  const out: Record<string, DayCells> = {};
  for (const [d, dc] of Object.entries(cells)) {
    const n: DayCells = {};
    for (const [k, v] of Object.entries(dc)) {
      if (from && k.startsWith(`${from}|`)) n[`${to}|${k.slice(from.length + 1)}`] = v;
      else n[k] = v;
    }
    out[d] = n;
  }
  return out;
}

/** Bỏ các ô của một máy (xoá dòng máy). */
export const dropCells = (cells: Record<string, DayCells>, machine: string): Record<string, DayCells> =>
  Object.fromEntries(Object.entries(cells).map(([d, dc]) => [d, Object.fromEntries(Object.entries(dc).filter(([k]) => !k.startsWith(`${machine}|`)))]));

/** Dựng ô của bảng ngày từ bản ghi của ngày đó (chỉ bản ghi đúng loại nhập). */
export function loadDay(list: DeptEntry[], entryType: string): LoadedDay {
  const cells: DayCells = {};
  const entries = new Map<string, DeptEntry>();
  const machines: string[] = [];
  const places: LoadedDay["places"] = new Map();
  for (const e of [...list].sort((a, b) => a.id - b.id)) {
    const d = e.data ?? {};
    if (d.entryType !== entryType) continue;
    const machine = String(d.drillName ?? "").trim();
    const s = cleanShift(e.shiftName);
    if (!machine || !(DAY_SHIFTS as readonly string[]).includes(s)) continue;
    entries.set(`${machine}|${s}`, e);
    if (!machines.includes(machine)) machines.push(machine);
    const rn = Number(d[ROW_NO_KEY]);
    if (Number.isFinite(rn) && rn > 0) places.set(machine, { rowNo: rn, groupTitle: String(d[GROUP_TITLE_KEY] ?? "").trim() });
    // mọi khoá dữ liệu (trừ khoá hệ thống) thành ô — cột thêm sau theo mẫu cột (ColSpec) cũng đọc lại được
    for (const [k, v] of Object.entries(d)) {
      if (RESERVED.has(k)) continue;
      if (v !== null && v !== undefined && typeof v !== "object" && String(v).trim() !== "") cells[cellKey(machine, s, k)] = String(v).trim();
    }
  }
  return { cells, entries, machines, places };
}

/** Tối đa số ngày mỗi lần nhập trên bảng ngày (chọn Thời gian từ – đến, 2026-12-16) */
export const MAX_DAYS = 31;
/** Các ngày "yyyy-mm-dd" từ `from` tới `to` (gồm cả hai đầu; to < from → chỉ from). Tính theo UTC để không lệch giờ địa phương. */
export function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  const t = Date.parse(`${to}T00:00:00Z`);
  let d = Date.parse(`${from}T00:00:00Z`);
  if (!Number.isFinite(d)) return [];
  do {
    out.push(new Date(d).toISOString().slice(0, 10));
    d += 86_400_000;
  } while (Number.isFinite(t) && d <= t && out.length < 400);
  return out;
}

/**
 * Khối dán từ file năng suất (2026-12-16, chủ dự án: "tôi sẽ copy như thế này nên bạn xem làm sao để ăn đúng số nhé" — chọn từ
 * "Thời gian bắt đầu" ca 1 tới "Sản lượng ca3", các dòng máy xen dòng tiêu đề nhóm trống "Khoan thủy lực CAT MD"…):
 *  - lỡ chép kèm cột TT / Tên thiết bị (cột chữ ở 1–2 cột đầu) → bỏ các cột đó;
 *  - dòng không có số nào (dòng tiêu đề nhóm, dòng trống) → bỏ. Dòng máy trong file luôn có số (Nguyên nhân khác = 8,0) nên không bị bỏ.
 * Trả các dòng còn lại theo thứ tự — mỗi dòng ứng với một máy, cột bắt đầu từ ô đang dán.
 */
export function dayPasteLines(grid: string[][]): { lines: string[][]; droppedCols: number; skipped: number } {
  const filled = grid.filter((l) => l.some((c) => c.trim()));
  const isName = (c: string | undefined) => /\p{L}{3,}/u.test(c ?? "");
  let droppedCols = 0;
  for (const idx of [1, 0]) {
    const named = filled.filter((l) => isName(l[idx])).length;
    if (filled.length && named * 2 >= filled.length) {
      droppedCols = idx + 1;
      break;
    }
  }
  const lines: string[][] = [];
  let skipped = 0;
  for (const l of grid) {
    const rest = l.slice(droppedCols);
    if (rest.some((c) => c.trim())) lines.push(rest);
    else skipped++;
  }
  return { lines, droppedCols, skipped };
}
