/**
 * Bàn phím kiểu bảng tính cho bảng nhập nhiều dòng `<table class="entry-table">` (cửa sổ Thêm mới của các danh mục) —
 * cùng hành vi với Thống kê (`ThongKe/frontend/src/lib/gridKeyboard.ts`), nhưng CHỈ áp cho bảng `.entry-table`
 * để không đổi cách các bảng/biểu mẫu khác của Điều phối hoạt động. Cài một lần ở `index.tsx`.
 *
 *  1. ↑ ↓ ← → nhảy giữa các ô nhập (← → chỉ nhảy khi con trỏ ở mép chữ; ô <select> giữ phím mũi tên như cũ; Ctrl+mũi tên luôn nhảy).
 *  2. Dán (Ctrl+V) dữ liệu copy từ Excel (nhiều ô, cách nhau Tab / xuống dòng) vào ô đang đứng: điền sang phải và xuống dưới,
 *     thiếu dòng thì tự bấm nút "Thêm dòng".
 *  3. Enter trong ô nhập: xuống ô dưới cùng cột; đang ở dòng cuối thì tự thêm dòng mới và nhảy vào đó.
 */

import Swal from "sweetalert2";

const SCOPE = "table.entry-table";

const toast = (icon: "success" | "warning" | "info" | "error", title: string) =>
  void Swal.fire({ toast: true, position: "top-end", icon, title, showConfirmButton: false, timer: 3500, timerProgressBar: true });

const NON_TEXT_INPUT = new Set(["checkbox", "radio", "button", "submit", "reset", "file", "range", "color", "image", "hidden"]);
const ARROW_OWN_INPUT = new Set(["date", "time", "datetime-local", "month", "week"]);

const isInput = (el: Element | null): el is HTMLInputElement => !!el && el.tagName === "INPUT";
const isTextarea = (el: Element | null): el is HTMLTextAreaElement => !!el && el.tagName === "TEXTAREA";
const isSelect = (el: Element | null): el is HTMLSelectElement => !!el && el.tagName === "SELECT";

const visible = (el: HTMLElement) => el.offsetWidth > 0 || el.offsetHeight > 0 || el.getClientRects().length > 0;
const scopedTable = (el: Element | null) => (el ? (el.closest(SCOPE) as HTMLTableElement | null) : null);

function isFocusableControl(el: HTMLElement): boolean {
  if ((el as HTMLInputElement).disabled) return false;
  if (isInput(el)) return !NON_TEXT_INPUT.has(el.type) || el.type === "checkbox";
  return isTextarea(el) || isSelect(el);
}

const CONTROLS = "input, textarea, select";

function firstControl(cell: Element): HTMLElement | null {
  for (const el of Array.from(cell.querySelectorAll<HTMLElement>(CONTROLS))) {
    if (!isFocusableControl(el) || !visible(el)) continue;
    if (isInput(el) && el.readOnly) continue;
    return el;
  }
  return null;
}

/** Ô có chứa ô nhập (kể cả loại chưa hỗ trợ dán) → chiếm một vị trí cột khi dán. */
function isSlotCell(cell: Element): boolean {
  for (const el of Array.from(cell.querySelectorAll<HTMLElement>(CONTROLS))) {
    if (isInput(el) && (NON_TEXT_INPUT.has(el.type) || el.readOnly)) continue;
    if ((el as HTMLInputElement).disabled) continue;
    return true;
  }
  return false;
}

const rowCells = (tr: HTMLTableRowElement) => Array.from(tr.cells);

function colStart(cell: HTMLTableCellElement): number {
  let n = 0;
  for (const c of rowCells(cell.parentElement as HTMLTableRowElement)) {
    if (c === cell) return n;
    n += c.colSpan || 1;
  }
  return n;
}

function cellAtCol(tr: HTMLTableRowElement, col: number): HTMLTableCellElement | null {
  let n = 0;
  for (const c of rowCells(tr)) {
    const span = c.colSpan || 1;
    if (col >= n && col < n + span) return c;
    n += span;
  }
  return null;
}

type Dir = "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight";
const isArrow = (k: string): k is Dir => k === "ArrowUp" || k === "ArrowDown" || k === "ArrowLeft" || k === "ArrowRight";

function focusControl(el: HTMLElement) {
  el.focus();
  if (isInput(el) || isTextarea(el)) {
    try {
      el.select();
    } catch {
      /* một số kiểu input không cho select() */
    }
  }
  el.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function neighbour(cell: HTMLTableCellElement, dir: Dir): HTMLTableCellElement | null {
  const table = scopedTable(cell);
  const tr = cell.parentElement as HTMLTableRowElement | null;
  if (!table || !tr) return null;
  const ok = (c: HTMLTableCellElement | null) => !!c && !!firstControl(c);
  if (dir === "ArrowLeft" || dir === "ArrowRight") {
    const cells = rowCells(tr);
    const step = dir === "ArrowRight" ? 1 : -1;
    for (let i = cells.indexOf(cell) + step; i >= 0 && i < cells.length; i += step) if (ok(cells[i])) return cells[i];
    return null;
  }
  const col = colStart(cell);
  const rows = Array.from(table.rows);
  const step = dir === "ArrowDown" ? 1 : -1;
  for (let i = rows.indexOf(tr) + step; i >= 0 && i < rows.length; i += step) {
    const c = cellAtCol(rows[i], col);
    if (c && ok(c)) return c;
  }
  return null;
}

const wholeSelected = (el: HTMLInputElement | HTMLTextAreaElement) =>
  el.value.length > 0 && el.selectionStart === 0 && el.selectionEnd === el.value.length;

function caretInside(el: HTMLInputElement | HTMLTextAreaElement, dir: Dir): boolean {
  let s: number | null = null;
  let t: number | null = null;
  try {
    s = el.selectionStart;
    t = el.selectionEnd;
  } catch {
    return false;
  }
  if (s === null || t === null) return false;
  if (wholeSelected(el) || el.value.length === 0) return false;
  if (s !== t) return true;
  return dir === "ArrowLeft" ? s > 0 : s < el.value.length;
}

function arrowBelongsToControl(el: HTMLElement, dir: Dir, e: KeyboardEvent): boolean {
  if (e.ctrlKey) return false;
  // danh sách xổ ra đang mở (ô chọn có tìm kiếm): mũi tên thuộc về danh sách; mở danh sách bằng bàn phím: Alt+↓ hoặc gõ chữ
  if (el.getAttribute("aria-expanded") === "true" || el.closest("[aria-expanded='true']")) return true;
  if (isSelect(el)) return true;
  if (isInput(el)) {
    if (ARROW_OWN_INPUT.has(el.type)) return true;
    if (el.type === "checkbox" || el.type === "radio") return false;
    if (dir === "ArrowUp" || dir === "ArrowDown") return false;
    return caretInside(el, dir);
  }
  if (isTextarea(el)) {
    if (dir === "ArrowUp") return !(el.selectionStart === 0 && el.selectionEnd === 0) && !wholeSelected(el);
    if (dir === "ArrowDown") return !(el.selectionStart === el.value.length && el.selectionEnd === el.value.length) && !wholeSelected(el);
    return caretInside(el, dir);
  }
  return false;
}

function onKeyDown(e: KeyboardEvent) {
  if (e.defaultPrevented || e.isComposing) return;
  if (!isArrow(e.key) || e.shiftKey || e.metaKey || (e.altKey && !e.ctrlKey)) return;
  const target = e.target as HTMLElement | null;
  if (!target) return;
  const cell = target.closest("td, th") as HTMLTableCellElement | null;
  if (!cell || !scopedTable(cell) || !isFocusableControl(target)) return;
  if (arrowBelongsToControl(target, e.key, e)) return;
  const next = neighbour(cell, e.key);
  const ctl = next ? firstControl(next) : null;
  if (ctl) {
    e.preventDefault();
    e.stopPropagation();
    focusControl(ctl);
  }
}

// ─── Dán nhiều ô ─────────────────────────────────────────────────────────────

function coerce(raw: string): string {
  return raw.replace(/\r/g, "");
}

function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, v: string, evt: string) {
  const proto = isInput(el) ? HTMLInputElement.prototype : isTextarea(el) ? HTMLTextAreaElement.prototype : HTMLSelectElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, v);
  el.dispatchEvent(new Event(evt, { bubbles: true }));
}

function fillControl(el: HTMLElement, raw: string): boolean {
  // Ô chọn có tìm kiếm (SearchPick) tự nhận giá trị dán qua sự kiện `grid-fill` và tự khớp theo giá trị/nhãn
  if (el.hasAttribute("data-grid-fill")) {
    if ((el as HTMLInputElement).disabled) return false;
    el.dispatchEvent(new CustomEvent("grid-fill", { detail: raw }));
    return true;
  }
  if (isInput(el)) {
    if (NON_TEXT_INPUT.has(el.type) || el.readOnly || el.disabled) return false;
    const v = coerce(raw);
    if (el.value !== v) setNativeValue(el, v, "input");
    return true;
  }
  if (isTextarea(el)) {
    if (el.readOnly || el.disabled) return false;
    const v = coerce(raw);
    if (el.value !== v) setNativeValue(el, v, "input");
    return true;
  }
  if (isSelect(el)) {
    if (el.disabled) return false;
    const key = raw.trim().toLowerCase();
    const opts = Array.from(el.options);
    const opt =
      opts.find((o) => o.value.toLowerCase() === key || o.text.trim().toLowerCase() === key) ??
      opts.find((o) => o.text.trim().toLowerCase().startsWith(`${key} - `));
    if (!opt) {
      if (key !== "") return false;
      setNativeValue(el, "", "change");
      return true;
    }
    if (el.value !== opt.value) setNativeValue(el, opt.value, "change");
    return true;
  }
  return false;
}

function fillableIn(cell: Element): HTMLElement | null {
  for (const el of Array.from(cell.querySelectorAll<HTMLElement>(CONTROLS))) {
    if (isInput(el) && (NON_TEXT_INPUT.has(el.type) || el.readOnly)) continue;
    if ((el as HTMLInputElement).disabled) continue;
    return el;
  }
  return null;
}

function slotRows(section: HTMLTableSectionElement, startIndex: number, col: number) {
  const out: { tr: HTMLTableRowElement; slots: HTMLTableCellElement[] }[] = [];
  const rows = Array.from(section.rows);
  for (let i = startIndex; i < rows.length; i++) {
    const slots = rowCells(rows[i]).filter((c) => colStart(c) >= col && isSlotCell(c));
    if (slots.length) out.push({ tr: rows[i], slots });
  }
  return out;
}

/** Nút "Thêm dòng" gần bảng nhất (trong cùng cửa sổ). */
function findAddRowButton(table: HTMLElement): HTMLButtonElement | null {
  const scope = (table.closest("[role='dialog'], .modal") as HTMLElement | null) ?? document.body;
  for (const b of Array.from(scope.querySelectorAll<HTMLButtonElement>("button"))) {
    if (b.disabled || !visible(b)) continue;
    const label = (b.getAttribute("data-grid-add-row") !== null ? "Thêm dòng" : b.textContent ?? "").replace(/\s+/g, " ").trim();
    if (/^\+?\s*Thêm dòng( mới)?$/i.test(label)) return b;
  }
  return null;
}

const tick = (ms = 0) => new Promise<void>((r) => setTimeout(r, ms));
let pasting = false;

async function pasteIntoGrid(startInput: HTMLElement, matrix: string[][]) {
  const startCell = startInput.closest("td") as HTMLTableCellElement | null;
  const table = startCell ? scopedTable(startCell) : null;
  const section = startCell?.parentElement?.parentElement as HTMLTableSectionElement | null;
  if (!startCell || !table || !section) return;

  const col = colStart(startCell);
  const startRowIndex = Array.from(section.rows).indexOf(startCell.parentElement as HTMLTableRowElement);
  const wantRows = matrix.length;

  let added = 0;
  let missing = 0;
  for (let guard = 0; guard < Math.min(wantRows, 1000); guard++) {
    const have = slotRows(section, startRowIndex, col).length;
    if (have >= wantRows) break;
    const btn = findAddRowButton(table);
    if (!btn) {
      missing = wantRows - have;
      break;
    }
    btn.click();
    added++;
    await tick(30);
  }

  let filled = 0;
  let skipped = 0;
  for (let i = 0; i < wantRows; i++) {
    const target = slotRows(section, startRowIndex, col)[i];
    if (!target) break;
    matrix[i].forEach((raw, j) => {
      const cell = target.slots[j];
      if (!cell) return;
      const el = fillableIn(cell);
      if (el && fillControl(el, raw)) filled++;
      else skipped++;
    });
    await tick(0);
  }

  const back = Array.from(section.rows)[startRowIndex];
  const again = back ? firstControl(cellAtCol(back, col) ?? back) : null;
  if (again) again.focus();

  const cols = Math.max(...matrix.map((r) => r.length));
  let msg = `Đã dán ${wantRows} dòng × ${cols} cột (${filled} ô)`;
  if (added) msg += `, tự thêm ${added} dòng`;
  toast("success", msg);
  if (missing > 0) toast("warning", `Bảng không có nút "Thêm dòng" nên ${missing} dòng cuối chưa có chỗ để dán.`);
  if (skipped > 0) toast("info", `${skipped} ô thuộc loại chọn từ danh sách nên chưa tự điền — chọn tay các ô này.`);
}

function onPaste(e: ClipboardEvent) {
  if (e.defaultPrevented || pasting) return;
  const t = e.target as HTMLElement | null;
  if (!t || !isInput(t) || NON_TEXT_INPUT.has(t.type) || t.readOnly || t.disabled) return;
  if (!t.closest("td") || !scopedTable(t)) return;
  if (t.type === "password") return; // không dán nhiều ô vào ô mật khẩu

  const text = e.clipboardData?.getData("text/plain") ?? "";
  if (!text) return;
  const body = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(/\n$/, "");
  if (!body.includes("\t") && !body.includes("\n")) return; // một giá trị đơn → dán thường

  e.preventDefault();
  e.stopPropagation();
  const matrix = body.split("\n").map((line) => line.split("\t"));
  pasting = true;
  void pasteIntoGrid(t, matrix)
    .catch(() => toast("error", "Dán dữ liệu vào bảng thất bại."))
    .finally(() => {
      pasting = false;
    });
}

// ─── Enter = xuống dòng dưới, hết dòng thì tự thêm dòng ──────────────────────

let entering = false;

async function onEnterKey(e: KeyboardEvent) {
  if (e.key !== "Enter" || e.defaultPrevented || e.isComposing || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || entering) return;
  const el = e.target as HTMLElement | null;
  if (!el || !isInput(el) || NON_TEXT_INPUT.has(el.type) || el.readOnly || el.disabled) return;
  if (el.getAttribute("aria-expanded") === "true" || el.closest("[aria-expanded='true']")) return; // danh sách đang mở: Enter chọn giá trị
  const cell = el.closest("td") as HTMLTableCellElement | null;
  const table = cell ? scopedTable(cell) : null;
  if (!cell || !table) return;

  const next = neighbour(cell, "ArrowDown");
  const nextCtl = next ? firstControl(next) : null;
  if (nextCtl) {
    e.preventDefault();
    focusControl(nextCtl);
    return;
  }

  const btn = findAddRowButton(table);
  if (!btn) return;
  e.preventDefault();
  const section = cell.parentElement?.parentElement as HTMLTableSectionElement | null;
  const col = colStart(cell);
  const before = section ? section.rows.length : 0;
  entering = true;
  try {
    btn.click();
    for (let i = 0; i < 8 && section; i++) {
      await tick(40);
      if (section.rows.length <= before) continue;
      const last = section.rows[section.rows.length - 1];
      const c = cellAtCol(last, col);
      const ctl = c ? firstControl(c) : null;
      if (ctl) {
        focusControl(ctl);
        return;
      }
    }
  } finally {
    entering = false;
  }
}

let installed = false;

/** Gọi một lần khi khởi động ứng dụng. */
export function installGridKeyboard() {
  if (installed || typeof document === "undefined") return;
  installed = true;
  document.addEventListener("keydown", onKeyDown, true);
  document.addEventListener("keydown", (e) => void onEnterKey(e), false);
  document.addEventListener("paste", onPaste, true);
}
