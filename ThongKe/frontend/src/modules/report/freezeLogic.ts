/**
 * Cố định hàng tiêu đề + cột đầu cho MỌI tờ báo cáo (2026-12-24, chủ dự án: "Tất cả báo cáo cho thêm lựa chọn chọn cố định cột và hàng tiêu đề").
 *
 * Các tờ báo cáo (Băng tải, Động, Ma trận, Pivot, Chỉ tiêu, biểu Excel, biểu thống kê HĐ 9197…) đều vẽ bằng một bảng HTML trong khung cuộn
 * ngang của riêng nó — nên làm một chỗ, chạy trên DOM: tìm bảng chính (nhiều ô nhất), cho khung chứa nó cuộn được cả dọc (cao tối đa
 * {@link fitHeightFor}), rồi gắn {@code position: sticky} cho các ô của N hàng đầu (top) và M cột đầu (left). Không đổi markup của từng tờ.
 */
import { fitHeightFor } from "@/hooks/useFitViewport";

/** Lựa chọn hàng: "head" = mọi hàng trong {@code <thead>} của bảng; số = N hàng đầu bảng; 0 = không cố định. */
export type FreezeRows = "head" | number;
export interface FreezeSetting {
  rows: FreezeRows;
  cols: number;
}

export const FREEZE_OFF: FreezeSetting = { rows: 0, cols: 0 };
export const FREEZE_KEY = "tk.report.freeze.v1";
/** Chiều cao tối thiểu của khung cuộn khi đang cố định (px); chiều cao thật theo cỡ màn hình — xem {@link fitHeightFor}. */
export const FRAME_MIN_H = 320;

export const isFreezeOn = (s: FreezeSetting) => s.rows !== 0 || s.cols > 0;

export function parseFreeze(raw: string | null | undefined): FreezeSetting {
  try {
    const v = raw ? JSON.parse(raw) : null;
    const rows = v?.rows === "head" ? "head" : Number.isInteger(v?.rows) && v.rows >= 0 ? v.rows : 0;
    const cols = Number.isInteger(v?.cols) && v.cols >= 0 ? v.cols : 0;
    return { rows, cols };
  } catch {
    return FREEZE_OFF;
  }
}

/** Một ô trong lưới: hàng, cột bắt đầu (đã tính rowSpan/colSpan của các ô phía trên), số cột chiếm. */
export interface CellPos {
  row: number;
  col: number;
  colSpan: number;
}

/**
 * Cột bắt đầu của từng ô như trình duyệt xếp bảng: ô có rowSpan chiếm chỗ ở các hàng dưới nên ô kế tiếp của hàng đó dịch sang phải.
 * {@code rows[r][i]} = {colSpan, rowSpan} của ô thứ i trong hàng r.
 */
export function gridPositions(rows: { colSpan: number; rowSpan: number }[][]): CellPos[][] {
  const taken: boolean[][] = [];
  const out: CellPos[][] = [];
  rows.forEach((cells, r) => {
    const line: CellPos[] = [];
    let c = 0;
    for (const cell of cells) {
      while (taken[r]?.[c]) c++;
      const cs = Math.max(1, cell.colSpan || 1);
      const rs = Math.max(1, cell.rowSpan || 1);
      for (let dr = 0; dr < rs; dr++) {
        const row = (taken[r + dr] ??= []);
        for (let dc = 0; dc < cs; dc++) row[c + dc] = true;
      }
      line.push({ row: r, col: c, colSpan: cs });
      c += cs;
    }
    out.push(line);
  });
  return out;
}

/** Ô thuộc vùng cố định nào: hàng (top), cột (left) — ô gộp vượt ra ngoài số cột cố định thì không cố định theo cột. */
export function freezeRole(p: CellPos, rowCount: number, colCount: number): { top: boolean; left: boolean } {
  return { top: p.row < rowCount, left: colCount > 0 && p.col + p.colSpan <= colCount };
}

/** Số hàng cố định thực tế của một bảng. */
export function frozenRowCount(rows: FreezeRows, headRows: number, totalRows: number): number {
  return Math.min(totalRows, rows === "head" ? headRows : rows);
}

/**
 * Giá trị top / left cho ô dính. {@code offset} = vị trí ô so với mép bảng; trình duyệt tính top / left từ mép trong phần đệm (padding) của
 * khung cuộn nên phải trừ phần đệm — không trừ thì còn một dải hở phía trên tiêu đề, số cuộn qua lộ ra (2026-12-28, biểu 4a).
 */
export function stickyInset(offset: number, framePadding: number): number {
  return offset - framePadding;
}

// ── phần chạy trên DOM ────────────────────────────────────────────────────────────────────────────────────────────

const PROPS = ["position", "top", "left", "zIndex", "backgroundColor"] as const;
const MARK = "data-tk-freeze";

/** Bảng chính trong vùng: bảng có nhiều ô nhất (tờ báo cáo có thể kèm bảng nhỏ khác, vd khung ký). */
export function mainTable(root: HTMLElement): HTMLTableElement | null {
  let best: HTMLTableElement | null = null;
  let most = 0;
  root.querySelectorAll("table").forEach((t) => {
    const n = t.querySelectorAll("td,th").length;
    if (n > most) {
      most = n;
      best = t;
    }
  });
  return best;
}

/** Khung cuộn gần nhất của bảng (overflow khác visible) — sticky bám theo khung này; không có thì lấy thẳng phần tử cha. */
function scrollFrameOf(table: HTMLElement, root: HTMLElement): HTMLElement {
  for (let el = table.parentElement; el && el !== root.parentElement; el = el.parentElement) {
    const cs = getComputedStyle(el);
    if (cs.overflowX !== "visible" || cs.overflowY !== "visible") return el;
  }
  return table.parentElement ?? root;
}

/** Gỡ hết sticky đã gắn trong vùng (về đúng như tờ báo cáo vẽ). */
export function clearFreeze(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>(`[${MARK}]`).forEach((el) => {
    const saved = JSON.parse(el.getAttribute(MARK) || "{}") as Record<string, string>;
    if (el.tagName === "TABLE" || el.tagName === "TD" || el.tagName === "TH") {
      for (const k of PROPS) el.style[k] = saved[k] ?? "";
    } else {
      el.style.overflow = saved.overflow ?? "";
      el.style.maxHeight = saved.maxHeight ?? "";
    }
    el.removeAttribute(MARK);
  });
}

function remember(el: HTMLElement, keys: readonly string[]) {
  if (el.hasAttribute(MARK)) return;
  const saved: Record<string, string> = {};
  for (const k of keys) saved[k] = (el.style as unknown as Record<string, string>)[k] ?? "";
  el.setAttribute(MARK, JSON.stringify(saved));
}

/** Nền đặc cho ô cố định (ô trong suốt thì nội dung cuộn bên dưới lộ ra): nền của ô → của hàng → trắng. */
function solidBackground(cell: HTMLElement): string | null {
  const own = getComputedStyle(cell).backgroundColor;
  if (own && own !== "transparent" && own !== "rgba(0, 0, 0, 0)") return null;
  for (let el = cell.parentElement; el && el.tagName !== "TABLE"; el = el.parentElement) {
    const bg = getComputedStyle(el).backgroundColor;
    if (bg && bg !== "transparent" && bg !== "rgba(0, 0, 0, 0)") return bg;
  }
  return "#ffffff";
}

/** Gắn cố định cho bảng chính trong {@code root} theo {@code s}; gọi lại sau mỗi lần nội dung đổi (gỡ cũ → đo → gắn mới). */
export function applyFreeze(root: HTMLElement, s: FreezeSetting) {
  clearFreeze(root);
  if (!isFreezeOn(s)) return;
  const table = mainTable(root);
  if (!table) return;
  const trs = Array.from(table.rows);
  if (trs.length === 0) return;
  const headRows = table.tHead ? table.tHead.rows.length : 0;
  const rowCount = frozenRowCount(s.rows, headRows, trs.length);
  const cells = trs.map((tr) => Array.from(tr.cells));
  const pos = gridPositions(cells.map((line) => line.map((c) => ({ colSpan: c.colSpan, rowSpan: c.rowSpan }))));

  const frame = scrollFrameOf(table, root);
  remember(frame, ["overflow", "maxHeight"]);
  frame.style.overflow = "auto";
  frame.style.maxHeight = `${fitHeightFor(frame, 12, FRAME_MIN_H)}px`;

  // Đo theo đơn vị CSS của chính bảng: tờ báo cáo có thể thu phóng (zoom) nên đổi toạ độ màn hình về px của bảng.
  const tRect = table.getBoundingClientRect();
  const cssW = parseFloat(getComputedStyle(table).width) || tRect.width || 1;
  const z = tRect.width / cssW || 1;
  const fs = getComputedStyle(frame);
  const fz = frame.getBoundingClientRect().width / frame.offsetWidth || 1;
  const padTop = ((parseFloat(fs.paddingTop) || 0) * fz) / z;
  const padLeft = ((parseFloat(fs.paddingLeft) || 0) * fz) / z;
  const plan: { el: HTMLElement; top?: number; left?: number }[] = [];
  cells.forEach((line, r) =>
    line.forEach((el, i) => {
      const role = freezeRole(pos[r][i], rowCount, s.cols);
      if (!role.top && !role.left) return;
      const rect = el.getBoundingClientRect();
      plan.push({
        el,
        top: role.top ? stickyInset((rect.top - tRect.top) / z, padTop) : undefined,
        left: role.left ? stickyInset((rect.left - tRect.left) / z, padLeft) : undefined,
      });
    }),
  );
  for (const p of plan) {
    remember(p.el, PROPS);
    const bg = solidBackground(p.el);
    p.el.style.position = "sticky";
    if (p.top !== undefined) p.el.style.top = `${p.top}px`;
    if (p.left !== undefined) p.el.style.left = `${p.left}px`;
    p.el.style.zIndex = p.top !== undefined && p.left !== undefined ? "4" : p.top !== undefined ? "3" : "2";
    if (bg) p.el.style.backgroundColor = bg;
  }
}
