/**
 * Bàn phím kiểu bảng tính cho MỌI `<table>` trong phần mềm — cài MỘT LẦN ở `main.tsx`, không phải gắn vào từng bảng.
 *
 *  1. Phím mũi tên ↑ ↓ ← → di chuyển giữa các ô (ô đang nhập thì nhảy sang ô nhập kế bên; bảng chỉ đọc thì có "ô đang chọn").
 *  2. Dán (Ctrl+V) dữ liệu copy từ Excel (nhiều ô, cách nhau Tab / xuống dòng) vào ô đang đứng: điền sang phải và xuống dưới;
 *     thiếu dòng thì tự bấm nút "Thêm dòng" của bảng.
 *  3. Ctrl+C khi đang chọn một ô (bảng chỉ đọc): chép nội dung ô đó.
 *  4. Enter trong ô nhập của bảng có nút "Thêm dòng": xuống ô dưới cùng cột; đang ở dòng cuối thì tự thêm dòng mới và nhảy vào đó.
 *
 * Quy ước để không phá hành vi cũ:
 *  - ô chữ: ← → chỉ nhảy ô khi con trỏ đã ở đầu/cuối chữ (hoặc đang bôi đen hết chữ — như vừa nhảy tới); ↑ ↓ luôn nhảy dòng;
 *  - ô số: ↑ ↓ nhảy dòng (không tăng/giảm số nữa); ô ngày/giờ, danh sách chọn gốc (<select>): giữ phím mũi tên như cũ;
 *  - danh sách xổ ra đang mở (aria-expanded) thì mũi tên thuộc về danh sách; muốn mở danh sách bằng bàn phím: Alt+↓ hoặc gõ chữ;
 *  - Ctrl+mũi tên: LUÔN nhảy ô (kể cả ô ngày/chọn).
 */

import { toast } from "sonner";
import { optionListLabel } from "./selectSearch";

const CURSOR_ATTR = "data-grid-cursor";

/** Kiểu <input> KHÔNG phải ô nhập liệu (không điền/không dán vào). */
const NON_TEXT_INPUT = new Set(["checkbox", "radio", "button", "submit", "reset", "file", "range", "color", "image", "hidden"]);
/** Kiểu <input> mà phím mũi tên có ý nghĩa riêng (đổi phần ngày/giờ) → mặc định không cướp. */
const ARROW_OWN_INPUT = new Set(["date", "time", "datetime-local", "month", "week"]);

const isInput = (el: Element | null): el is HTMLInputElement => !!el && el.tagName === "INPUT";
const isTextarea = (el: Element | null): el is HTMLTextAreaElement => !!el && el.tagName === "TEXTAREA";
const isSelect = (el: Element | null): el is HTMLSelectElement => !!el && el.tagName === "SELECT";

const visible = (el: HTMLElement) => el.offsetWidth > 0 || el.offsetHeight > 0 || el.getClientRects().length > 0;

/** Điều khiển có thể đặt con trỏ vào (để nhảy tới). */
function isFocusableControl(el: HTMLElement): boolean {
  if ((el as HTMLInputElement).disabled) return false;
  if (el.getAttribute("tabindex") === "-1" && el.tagName !== "INPUT") return false;
  if (isInput(el)) return !NON_TEXT_INPUT.has(el.type) || el.type === "checkbox";
  if (isTextarea(el) || isSelect(el)) return true;
  if (el.isContentEditable) return true;
  return el.tagName === "BUTTON" && (el.getAttribute("role") === "combobox" || el.hasAttribute("data-grid-fill"));
}

/** Ô chọn tự vẽ (không phải <select>/<input>) — đánh dấu `data-grid-fill`, nhận giá trị dán qua sự kiện `grid-fill`. */
const FILL_HOST = "[data-grid-fill]";
const CONTROLS = `input, textarea, select, button[role='combobox'], button${FILL_HOST}, [contenteditable='true']`;

/** Điều khiển ĐẦU TIÊN trong ô có thể nhảy tới (bỏ ô ẩn/đóng băng). */
function firstControl(cell: Element): HTMLElement | null {
  const list = cell.querySelectorAll<HTMLElement>(CONTROLS);
  for (const el of Array.from(list)) {
    if (!isFocusableControl(el) || !visible(el)) continue;
    if (isInput(el) && el.readOnly) continue;
    return el;
  }
  return null;
}

/** Ô có chứa ô nhập (kể cả loại chưa hỗ trợ dán) → chiếm một vị trí cột khi dán. */
function isSlotCell(cell: Element): boolean {
  const list = cell.querySelectorAll<HTMLElement>(`${CONTROLS}, ${FILL_HOST}`);
  for (const el of Array.from(list)) {
    if (isInput(el) && (NON_TEXT_INPUT.has(el.type) || el.readOnly)) continue;
    if ((el as HTMLInputElement).disabled || el.getAttribute("aria-disabled") === "true") continue;
    if (el.tagName === "BUTTON" && el.getAttribute("role") !== "combobox" && !el.hasAttribute("data-grid-fill")) continue;
    return true;
  }
  return false;
}

// ─── Hình học bảng ───────────────────────────────────────────────────────────

const rowCells = (tr: HTMLTableRowElement) => Array.from(tr.cells);

/** Chỉ số cột LOGIC của ô (tính cả colspan của các ô đứng trước). */
function colStart(cell: HTMLTableCellElement): number {
  let n = 0;
  const tr = cell.parentElement as HTMLTableRowElement;
  for (const c of rowCells(tr)) {
    if (c === cell) return n;
    n += c.colSpan || 1;
  }
  return n;
}

/** Ô của dòng `tr` phủ cột logic `col`. */
function cellAtCol(tr: HTMLTableRowElement, col: number): HTMLTableCellElement | null {
  let n = 0;
  for (const c of rowCells(tr)) {
    const span = c.colSpan || 1;
    if (col >= n && col < n + span) return c;
    n += span;
  }
  return null;
}

/** Bảng của ô — chỉ tính bảng gần nhất (bảng lồng nhau không lẫn). */
const tableOf = (cell: Element) => cell.closest("table");

// ─── Nhảy ô bằng mũi tên ─────────────────────────────────────────────────────

type Dir = "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight";
const isArrow = (k: string): k is Dir => k === "ArrowUp" || k === "ArrowDown" || k === "ArrowLeft" || k === "ArrowRight";

function focusControl(el: HTMLElement) {
  el.focus();
  if (isInput(el) || isTextarea(el)) {
    try {
      el.select();
    } catch {
      /* một số kiểu input (number/date) không cho select() — bỏ qua */
    }
  }
  el.scrollIntoView({ block: "nearest", inline: "nearest" });
}

/** Tìm ô kế theo hướng. `needControl` = chỉ nhận ô có ô nhập (đi từ ô nhập); không = nhận mọi ô dữ liệu. */
function neighbour(cell: HTMLTableCellElement, dir: Dir, needControl: boolean): HTMLTableCellElement | null {
  const table = tableOf(cell);
  const tr = cell.parentElement as HTMLTableRowElement | null;
  if (!table || !tr) return null;
  const ok = (c: HTMLTableCellElement | null) => !!c && (needControl ? !!firstControl(c) : c.tagName === "TD");
  if (dir === "ArrowLeft" || dir === "ArrowRight") {
    const cells = rowCells(tr);
    let i = cells.indexOf(cell) + (dir === "ArrowRight" ? 1 : -1);
    for (; i >= 0 && i < cells.length; i += dir === "ArrowRight" ? 1 : -1) if (ok(cells[i])) return cells[i];
    return null;
  }
  const col = colStart(cell);
  const rows = Array.from(table.rows);
  let i = rows.indexOf(tr) + (dir === "ArrowDown" ? 1 : -1);
  for (; i >= 0 && i < rows.length; i += dir === "ArrowDown" ? 1 : -1) {
    const c = cellAtCol(rows[i], col);
    if (c && ok(c)) return c;
  }
  return null;
}

/** Ô nhập có đang nhường mũi tên cho chính nó không (danh sách mở, ô ngày, con trỏ giữa chữ…)? */
function arrowBelongsToControl(el: HTMLElement, dir: Dir, e: KeyboardEvent): boolean {
  if (e.ctrlKey) return false; // Ctrl+mũi tên: luôn nhảy ô
  if (el.closest("[aria-expanded='true']")) return true; // danh sách đang mở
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
  return false; // button[role=combobox], contenteditable…
}

const wholeSelected = (el: HTMLInputElement | HTMLTextAreaElement) =>
  el.value.length > 0 && el.selectionStart === 0 && el.selectionEnd === el.value.length;

/** ← → : con trỏ còn nằm GIỮA chữ thì thuộc về ô (di con trỏ); ở mép hoặc đang bôi đen hết thì nhảy ô. */
function caretInside(el: HTMLInputElement | HTMLTextAreaElement, dir: Dir): boolean {
  let s: number | null = null;
  let t: number | null = null;
  try {
    s = el.selectionStart;
    t = el.selectionEnd;
  } catch {
    return false; // number/email… không có selection → luôn nhảy
  }
  if (s === null || t === null) return false;
  if (wholeSelected(el) || el.value.length === 0) return false;
  if (s !== t) return true; // đang bôi một đoạn: để ô xử lý
  return dir === "ArrowLeft" ? s > 0 : s < el.value.length;
}

// ─── "Ô đang chọn" cho bảng chỉ đọc ──────────────────────────────────────────

let cursorCell: HTMLTableCellElement | null = null;

function setCursor(cell: HTMLTableCellElement | null) {
  if (cursorCell && cursorCell !== cell) cursorCell.removeAttribute(CURSOR_ATTR);
  cursorCell = cell;
  if (cell) {
    cell.setAttribute(CURSOR_ATTR, "true");
    cell.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
}

const INTERACTIVE = "a, button, input, textarea, select, label, summary, [role='button'], [role='combobox'], [role='menuitem'], [contenteditable='true']";

function onClick(e: MouseEvent) {
  const t = e.target as HTMLElement | null;
  const cell = t?.closest("td") as HTMLTableCellElement | null;
  if (!cell || !tableOf(cell)) return setCursor(null);
  // bấm vào nút/ô nhập: để chính nó nhận, không đánh dấu ô
  if (t!.closest(INTERACTIVE)) return setCursor(null);
  setCursor(cell);
}

// ─── Phím ────────────────────────────────────────────────────────────────────

function onKeyDown(e: KeyboardEvent) {
  if (e.defaultPrevented || e.isComposing) return;

  if (e.key === "Escape") {
    if (cursorCell) setCursor(null);
    return;
  }
  if (!isArrow(e.key) || e.shiftKey || e.metaKey || (e.altKey && !e.ctrlKey)) return;
  const dir = e.key;
  const target = e.target as HTMLElement | null;
  if (!target) return;

  // 1) Đang đứng trong một ô nhập của bảng → nhảy sang ô nhập kế bên
  const cell = target.closest("td, th") as HTMLTableCellElement | null;
  const editable = target !== document.body && (isFocusableControl(target) || target.isContentEditable);
  if (cell && tableOf(cell) && editable) {
    if (arrowBelongsToControl(target, dir, e)) return;
    const next = neighbour(cell, dir, true);
    const ctl = next ? firstControl(next) : null;
    if (ctl) {
      e.preventDefault();
      e.stopPropagation();
      setCursor(null);
      focusControl(ctl);
    }
    return;
  }

  // 2) Không ở trong ô nhập, nhưng có "ô đang chọn" → di chuyển ô đó
  if (!cursorCell || !cursorCell.isConnected) return;
  if (target !== document.body && (isFocusableControl(target) || target.isContentEditable)) return;
  // một cửa sổ khác đang mở phía trên bảng (vd bấm dòng mở chi tiết) → mũi tên không thuộc bảng nền
  const covered = Array.from(document.querySelectorAll("[role='dialog'], .tkc-modal-overlay")).some((d) => !d.contains(cursorCell));
  if (covered) return;
  const next = neighbour(cursorCell, dir, false);
  if (!next) {
    e.preventDefault(); // đứng ở mép bảng: không cho cả trang cuộn theo
    return;
  }
  e.preventDefault();
  const ctl = firstControl(next);
  if (ctl) {
    setCursor(null);
    focusControl(ctl);
  } else {
    setCursor(next);
  }
}

function onCopy(e: ClipboardEvent) {
  if (!cursorCell || !cursorCell.isConnected) return;
  const sel = window.getSelection();
  if (sel && !sel.isCollapsed) return; // đang bôi đen chữ → để trình duyệt chép như thường
  const active = document.activeElement as HTMLElement | null;
  if (active && active !== document.body && (isFocusableControl(active) || active.isContentEditable)) return;
  e.preventDefault();
  e.clipboardData?.setData("text/plain", (cursorCell.innerText ?? cursorCell.textContent ?? "").trim());
}

// ─── Dán nhiều ô ─────────────────────────────────────────────────────────────

/** Chuyển một ô chữ từ Excel sang giá trị hợp với ô nhập đích. */
function coerce(el: HTMLElement, raw: string): string {
  const v = raw.replace(/\r/g, "");
  if (isInput(el)) {
    if (el.type === "number") {
      const s = v.trim().replace(/\s/g, "");
      if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) return s.replace(/\./g, "").replace(",", "."); // 1.234,5
      if (/^-?\d+,\d+$/.test(s)) return s.replace(",", "."); // 1,5
      return s.replace(/,/g, ""); // 1,234 → 1234
    }
    if (el.type === "date") {
      const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(v.trim());
      return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : v.trim();
    }
    return v;
  }
  return v;
}

/** Điền giá trị vào ô nhập sao cho React (ô điều khiển) nhận được onChange. Trả về false nếu loại ô chưa hỗ trợ. */
function fillControl(el: HTMLElement, raw: string): boolean {
  // Ô chọn tuỳ biến (RefSelect…) tự nhận giá trị dán qua sự kiện `grid-fill` và tự khớp theo mã/tên
  if (el.hasAttribute("data-grid-fill")) {
    if ((el as HTMLButtonElement).disabled || el.getAttribute("aria-disabled") === "true") return false;
    // ô chọn gọi preventDefault() khi chữ dán không khớp lựa chọn nào → dispatchEvent trả false
    return el.dispatchEvent(new CustomEvent("grid-fill", { detail: raw, cancelable: true }));
  }
  if (isInput(el)) {
    if (NON_TEXT_INPUT.has(el.type) || el.readOnly || el.disabled) return false;
    if (el.closest("[data-slot^='combobox']")) return false; // ô chọn nhiều (chip) — chưa hỗ trợ dán
    const v = coerce(el, raw);
    if (el.value === v) return true;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  }
  if (isTextarea(el)) {
    if (el.readOnly || el.disabled) return false;
    const v = raw.replace(/\r/g, "");
    if (el.value === v) return true;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  }
  if (isSelect(el)) {
    if (el.disabled) return false;
    const key = raw.trim().toLowerCase();
    // khớp theo giá trị, nhãn, hoặc MÃ đứng đầu nhãn dạng "mã - tên" (ô chọn danh mục hiện "mã - tên")
    // nhãn đầy đủ "mã - tên" (option có `data-label` thì chữ hiện trong ô chỉ là mã — xem selectSearch.optionListLabel)
    const opts = Array.from(el.options).map((o) => ({ value: o.value, text: optionListLabel(o) }));
    // …hoặc PHẦN TÊN sau "mã - " (copy từ Excel thường là tên), bỏ dấu chấm cuối; phần so lỏng phải khớp DUY NHẤT
    const n = (s: string) => s.trim().toLowerCase().replace(/[.\s]+$/, "");
    const loose = opts.filter((o) => o.value !== "" && (n(o.text.split(" - ")[0]) === n(key) || (o.text.includes(" - ") && n(o.text.split(" - ").slice(1).join(" - ")) === n(key))));
    const opt =
      opts.find((o) => o.value.toLowerCase() === key || o.text.trim().toLowerCase() === key) ??
      opts.find((o) => o.text.trim().toLowerCase().startsWith(`${key} - `)) ??
      (loose.length === 1 ? loose[0] : undefined);
    if (!opt) return key === "" ? ((el.value = ""), el.dispatchEvent(new Event("change", { bubbles: true })), true) : false;
    if (el.value === opt.value) return true;
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set?.call(el, opt.value);
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }
  return false; // nút chọn kiểu popup, ô ngày tuỳ biến…
}

/** Mọi ô điều khiển có thể điền trong ô bảng (thường chỉ một). */
function fillableIn(cell: Element): HTMLElement | null {
  const list = cell.querySelectorAll<HTMLElement>(`input, textarea, select, ${FILL_HOST}`);
  for (const el of Array.from(list)) {
    if (isInput(el) && (NON_TEXT_INPUT.has(el.type) || el.readOnly)) continue;
    if ((el as HTMLInputElement).disabled) continue;
    // ô nhập NẰM TRONG một ô chọn tự vẽ (vd ô gõ tìm của ô chọn nhiều) → điền qua chính ô chọn đó
    return (el.parentElement?.closest(FILL_HOST) as HTMLElement | null) ?? el;
  }
  return null;
}

/** Dòng (cùng nhóm thead/tbody) kể từ `startIndex` mà có ít nhất một ô-nhập từ cột `col` trở đi. */
function slotRows(section: HTMLTableSectionElement, startIndex: number, col: number): { tr: HTMLTableRowElement; slots: HTMLTableCellElement[] }[] {
  const out: { tr: HTMLTableRowElement; slots: HTMLTableCellElement[] }[] = [];
  const rows = Array.from(section.rows);
  for (let i = startIndex; i < rows.length; i++) {
    const slots = rowCells(rows[i]).filter((c) => colStart(c) >= col && isSlotCell(c));
    if (slots.length) out.push({ tr: rows[i], slots });
  }
  return out;
}

/** Nút "Thêm dòng" gần bảng nhất (tìm dần ra các khối cha, dừng ở cửa sổ/trang). */
function findAddRowButton(table: HTMLElement): HTMLButtonElement | null {
  let scope: HTMLElement | null = table;
  for (let depth = 0; scope && depth < 8; depth++, scope = scope.parentElement) {
    const btns = scope.querySelectorAll<HTMLButtonElement>("button");
    for (const b of Array.from(btns)) {
      if (b.disabled || !visible(b)) continue;
      const label = (b.getAttribute("data-grid-add-row") !== null ? "Thêm dòng" : b.textContent ?? "").replace(/\s+/g, " ").trim();
      if (/^\+?\s*Thêm dòng( mới)?$/i.test(label)) return b;
    }
    if (scope.matches("[role='dialog'], .modal, main")) break;
  }
  return null;
}

const tick = (ms = 0) => new Promise<void>((r) => setTimeout(r, ms));

let pasting = false;

async function pasteIntoGrid(startInput: HTMLElement, matrix: string[][]) {
  const startCell = startInput.closest("td") as HTMLTableCellElement | null;
  const table = startCell ? tableOf(startCell) : null;
  const section = startCell?.parentElement?.parentElement as HTMLTableSectionElement | null;
  if (!startCell || !table || !section) return;

  const col = colStart(startCell);
  const startRowIndex = Array.from(section.rows).indexOf(startCell.parentElement as HTMLTableRowElement);
  const wantRows = matrix.length;

  // Thiếu dòng → bấm "Thêm dòng" cho đủ (tối đa 1000 dòng một lần dán)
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
    const rows = slotRows(section, startRowIndex, col);
    const target = rows[i];
    if (!target) break;
    matrix[i].forEach((raw, j) => {
      const cell = target.slots[j];
      if (!cell) return;
      const el = fillableIn(cell);
      if (el && fillControl(el, raw)) filled++;
      else skipped++;
    });
    await tick(0); // cho React vẽ lại dòng trước khi sang dòng sau
  }

  // trả con trỏ về ô đã dán (như Excel), đóng các danh sách xổ vừa bật
  const back = Array.from(section.rows)[startRowIndex];
  const again = back ? firstControl(cellAtCol(back, col) ?? back) : null;
  if (again) again.focus();

  const cols = Math.max(...matrix.map((r) => r.length));
  let msg = `Đã dán ${wantRows} dòng × ${cols} cột (${filled} ô)`;
  if (added) msg += `, tự thêm ${added} dòng`;
  toast.success(msg);
  if (missing > 0) toast.warning(`Bảng không có nút "Thêm dòng" nên ${missing} dòng cuối chưa có chỗ để dán.`);
  if (skipped > 0) toast.info(`${skipped} ô chưa điền được (không khớp lựa chọn nào trong danh sách, hoặc là ô ngày) — kiểm tra/nhập tay các ô này.`);
}

/**
 * Ô đích của lần dán: ô đang đứng (sự kiện dán của ô CHỌN — <select>, nút chọn tự vẽ — có khi bắn vào `body`, nên lấy cả
 * `document.activeElement`). Ô nằm trong một ô chọn tự vẽ (`data-grid-fill`) → trả về chính ô chọn đó.
 */
function pasteTarget(e: ClipboardEvent): HTMLElement | null {
  const t = e.target as HTMLElement | null;
  // dán qua menu chuột phải của ô chọn → ô gõ tạm đứng thay chỗ ô chọn (xem "Chuột phải → Dán" bên dưới)
  if (proxy && t === proxy.el) return (proxy.target.closest(FILL_HOST) as HTMLElement | null) ?? proxy.target;
  // ô tạm đã bị gỡ nhưng lệnh Dán của menu chuột phải vẫn tới (rơi vào body) ngay sau đó → đổ vào ô chọn vừa chuột phải
  if ((!t || t === document.body) && (document.activeElement === document.body || !document.activeElement) && lastProxyTarget && Date.now() - lastProxyTarget.at < 15_000 && lastProxyTarget.target.isConnected) {
    const lt = lastProxyTarget.target;
    lastProxyTarget = null;
    return (lt.closest(FILL_HOST) as HTMLElement | null) ?? lt;
  }
  const act = document.activeElement as HTMLElement | null;
  const el = t && t !== document.body && t.closest?.("td") ? t : act && act !== document.body ? act : null;
  // 2026-12-03 (chủ dự án: "như ui xe, ô đơn vị có dán được đâu"): bấm vào ô chọn là DANH SÁCH bật ra và con trỏ nhảy vào ô
  // "Tìm…" của danh sách (nằm ngoài bảng) → Ctrl+V lúc đó phải đổ vào chính ô chọn đang mở danh sách, không phải ô tìm.
  if (!el || !el.closest("td")) return openFillHost();
  return (el.closest(FILL_HOST) as HTMLElement | null) ?? el;
}

/** Ô chọn TRONG BẢNG đang mở danh sách/lịch: nút chọn tự vẽ (aria-expanded) hoặc <select> đang mở ô tìm (lib/selectSearch). */
function openFillHost(): HTMLElement | null {
  return document.querySelector<HTMLElement>("td [data-grid-fill][aria-expanded='true'], td select[data-ss-open]");
}

// ─── Chuột phải → Dán trên Ô CHỌN ────────────────────────────────────────────
// 2026-12-03 (chủ dự án: "ô Đơn vị hoặc Chủng loại xe tôi không dán được, tôi ấn vào ô ... chỉ hiện ra drop down"): người
// dùng dán bằng MENU CHUỘT PHẢI ("Dán" / "Dán dạng văn bản thuần"), nhưng trình duyệt chỉ có mục Dán khi chuột phải vào ô GÕ
// CHỮ — ô chọn (<select>, nút chọn tự vẽ, ô ngày/tháng) không có. Cách làm (giống bảng tính trên web): nhấn chuột phải vào ô
// chọn trong bảng → đặt tạm MỘT ô gõ trong suốt đúng chỗ ô chọn và đưa con trỏ vào đó, nên menu chuột phải hiện mục Dán;
// chữ dán vào ô tạm được đổ sang ô chọn (onPaste). Ô tạm tự gỡ khi rời đi / bấm chuột trái (chuột trái mở ô chọn như cũ).

const PROXY_ATTR = "data-paste-proxy";
let proxy: { el: HTMLInputElement; target: HTMLElement } | null = null;

function removeProxy(refocus = false) {
  if (!proxy) return;
  const p = proxy;
  proxy = null;
  p.el.remove();
  if (refocus && p.target.isConnected) p.target.focus();
}

/** Ô chọn (không gõ chữ được) mà chuột phải đang trỏ vào, trong một ô bảng; null nếu là ô gõ chữ hay không ở trong bảng. */
function pasteOnlyControl(t: HTMLElement): HTMLElement | null {
  if (isInput(t) || isTextarea(t) || t.isContentEditable) return null; // ô gõ chữ: menu chuột phải đã có Dán
  const td = t.closest("td");
  if (!td) return null;
  const ctl = t.closest<HTMLElement>(`select, ${FILL_HOST}, button[role='combobox']`);
  if (!ctl || !td.contains(ctl)) return null;
  if ((ctl as HTMLSelectElement).disabled || ctl.getAttribute("aria-disabled") === "true") return null;
  return ctl;
}

/** Gốc toạ độ của phần tử `position: fixed` đặt trong `el` (tổ tiên có transform/filter… — khung hộp thoại). */
function fixedOrigin(el: HTMLElement): { left: number; top: number } {
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const s = getComputedStyle(p);
    if ((s.transform && s.transform !== "none") || (s.filter && s.filter !== "none") || (s.perspective && s.perspective !== "none") || /paint|layout|strict|content/.test(s.contain || "")) {
      const r = p.getBoundingClientRect();
      return { left: r.left, top: r.top };
    }
  }
  return { left: 0, top: 0 };
}

/** Ô chọn vừa được chuột phải (dự phòng: lệnh Dán tới khi ô tạm đã bị gỡ — sự kiện rơi vào body). */
let lastProxyTarget: { target: HTMLElement; at: number } | null = null;

function onContextMouseDown(e: MouseEvent) {
  const t = e.target as HTMLElement | null;
  if (t && proxy && t === proxy.el) return; // bấm lên chính ô tạm (chuột trái xử lý ở ô tạm)
  if (e.button !== 2) {
    removeProxy(); // bấm chuột chỗ khác → bỏ ô tạm
    lastProxyTarget = null;
    return;
  }
  removeProxy();
  const ctl = t ? pasteOnlyControl(t) : null;
  if (!ctl) return;
  const td = ctl.closest("td")!;
  const r = ctl.getBoundingClientRect();
  const o = fixedOrigin(td);
  const el = document.createElement("input");
  el.type = "text";
  el.setAttribute(PROXY_ATTR, "");
  el.setAttribute("aria-hidden", "true");
  el.tabIndex = -1;
  el.autocomplete = "off";
  Object.assign(el.style, {
    position: "fixed",
    left: `${r.left - o.left}px`,
    top: `${r.top - o.top}px`,
    width: `${Math.max(r.width, 8)}px`,
    height: `${Math.max(r.height, 8)}px`,
    margin: "0",
    padding: "0",
    border: "0",
    outline: "none",
    opacity: "0",
    background: "transparent",
    color: "transparent",
    caretColor: "transparent",
    zIndex: "2147483000",
    cursor: "default",
  } as Partial<CSSStyleDeclaration>);
  // Ở TRONG ô bảng (không gắn vào body) để không bị "khoá tiêu điểm" của hộp thoại kéo con trỏ ra
  td.appendChild(el);
  proxy = { el, target: ctl };
  lastProxyTarget = { target: ctl, at: Date.now() };
  // CHẶN hành vi mặc định của nhấn chuột (đưa con trỏ về ô chọn bị bấm): không chặn thì ngay sau sự kiện này trình duyệt kéo
  // con trỏ khỏi ô tạm → ô tạm bị gỡ trước khi menu chuột phải hiện → menu không có "Dán" (lỗi bản 0a91b95)
  e.preventDefault();
  el.focus({ preventScroll: true });
  // Chỉ gỡ khi con trỏ thật sự sang chỗ khác TRONG trang; menu chuột phải (cửa sổ riêng của trình duyệt) có thể làm trang
  // tạm mất tiêu điểm — lúc đó giữ ô tạm để lệnh Dán còn rơi vào nó.
  el.addEventListener("blur", () =>
    setTimeout(() => {
      if (proxy?.el !== el || !document.hasFocus() || document.activeElement === el) return;
      removeProxy();
    }, 0),
  );
  el.addEventListener("keydown", (k) => {
    if (k.key === "Escape" || k.key === "Tab") removeProxy(true);
  });
  // chuột trái lên ô tạm (menu chuột phải đã đóng mà không dán) → gỡ ô tạm, mở ô chọn như bấm thường
  el.addEventListener("mousedown", (m) => {
    if (m.button !== 0) return;
    m.preventDefault();
    m.stopPropagation();
    const target = ctl;
    removeProxy();
    if (isSelect(target)) {
      target.focus();
      target.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0, clientX: m.clientX, clientY: m.clientY }));
      // ô chọn gốc không có ô tìm (ngoài màn Danh mục) → mở danh sách gốc của trình duyệt
      if (!target.hasAttribute("data-ss-open")) {
        try {
          (target as HTMLSelectElement & { showPicker?: () => void }).showPicker?.();
        } catch {
          /* trình duyệt cũ: chỉ đứng ở ô */
        }
      }
    } else {
      target.focus();
      target.click();
    }
  });
}

function onPaste(e: ClipboardEvent) {
  if (e.defaultPrevented || pasting) return;
  const fromProxy = !!proxy && e.target === proxy.el;
  const t = pasteTarget(e);
  if (fromProxy) removeProxy(true); // gỡ ô tạm, con trỏ về lại ô chọn — rồi đổ chữ dán vào ô chọn như bình thường
  if (!t) return;
  if (fromProxy && t.closest("[data-grid-paste='off']")) {
    // bảng tự xử lý dán (form Vận tải/Khai thác): chuyển sự kiện cho bảng đó với ô đích là ô chọn
    const dt = new DataTransfer();
    dt.setData("text/plain", e.clipboardData?.getData("text/plain") ?? "");
    e.preventDefault();
    e.stopImmediatePropagation();
    t.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    return;
  }
  if (t.closest("[data-grid-paste='off']")) return;
  const fillHost = t.hasAttribute("data-grid-fill");
  if (isTextarea(t)) return; // ô nhiều dòng: dán nguyên văn
  if (isInput(t) && (NON_TEXT_INPUT.has(t.type) || t.readOnly || t.disabled)) return;
  if (!isInput(t) && !isSelect(t) && !fillHost) return; // nút/ô khác: không phải ô nhập liệu

  const text = e.clipboardData?.getData("text/plain") ?? "";
  if (!text || Array.from(e.clipboardData?.files ?? []).length > 0) return; // ảnh → để cửa sổ "Nhập liệu thông minh" lo
  const body = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(/\n$/, "");
  if (!body.includes("\t") && !body.includes("\n")) {
    // một giá trị đơn: ô gõ chữ tự dán như thường; ô CHỌN (trình duyệt không dán vào <select>/nút) → chọn mục khớp giá trị dán
    if (isInput(t)) return;
    const viaOpenList = !(e.target as HTMLElement | null)?.closest?.("td");
    if (fillControl(t, body)) {
      e.preventDefault();
      e.stopPropagation();
    } else if (!viaOpenList) {
      e.preventDefault();
      toast.info(`Không có lựa chọn nào khớp "${body.trim()}" trong ô này.`);
    } // đang mở danh sách mà không khớp: để chữ dán vào ô "Tìm…" như cũ để lọc
    return;
  }

  e.preventDefault();
  e.stopPropagation();
  const matrix = body.split("\n").map((line) => line.split("\t"));
  pasting = true;
  void pasteIntoGrid(t, matrix)
    .catch(() => toast.error("Dán dữ liệu vào bảng thất bại."))
    .finally(() => {
      pasting = false;
    });
}

// ─── Enter = xuống dòng dưới, hết dòng thì tự thêm dòng ──────────────────────

let entering = false;

/**
 * Enter trong một ô nhập của bảng CÓ nút "Thêm dòng": nhảy xuống ô cùng cột ở dòng dưới; đang ở dòng cuối thì bấm "Thêm dòng"
 * rồi nhảy vào đúng cột đó ở dòng mới. Chạy ở pha nổi bọt (sau các xử lý riêng của từng ô) và nhường khi ô đã tự xử lý Enter
 * (`defaultPrevented`) — vd danh sách chọn đang mở chọn giá trị, hay màn Báo chuyến đã có Enter riêng (`useFormTabNavigation`).
 */
async function onEnterKey(e: KeyboardEvent) {
  if (e.key !== "Enter" || e.defaultPrevented || e.isComposing || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || entering) return;
  const el = e.target as HTMLElement | null;
  if (!el || !isInput(el) || NON_TEXT_INPUT.has(el.type) || el.readOnly || el.disabled) return; // textarea: Enter = xuống dòng chữ
  if (el.closest("[aria-expanded='true']") || el.closest("[data-grid-enter='off']")) return;
  const cell = el.closest("td") as HTMLTableCellElement | null;
  const table = cell ? tableOf(cell) : null;
  if (!cell || !table) return;

  const next = neighbour(cell, "ArrowDown", true);
  const nextCtl = next ? firstControl(next) : null;
  if (nextCtl) {
    e.preventDefault();
    focusControl(nextCtl);
    return;
  }

  const btn = findAddRowButton(table);
  if (!btn) return; // bảng không cho thêm dòng: để Enter làm việc mặc định của nó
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

// ─── Cài đặt ─────────────────────────────────────────────────────────────────

let installed = false;

/** Gọi một lần khi khởi động ứng dụng. */
export function installGridKeyboard() {
  if (installed || typeof document === "undefined") return;
  installed = true;
  document.addEventListener("keydown", onKeyDown, true);
  document.addEventListener("keydown", (e) => void onEnterKey(e), false);
  // window (pha capture) — chạy TRƯỚC trình bắt dán riêng của từng bảng (form Vận tải/Khai thác gắn ở window sau khi mở), để
  // kịp gỡ ô tạm "chuột phải → Dán" và chuyển chữ dán sang đúng ô chọn
  window.addEventListener("paste", onPaste, true);
  document.addEventListener("mousedown", onContextMouseDown, true);
  document.addEventListener("copy", onCopy, true);
  document.addEventListener("click", onClick, false);
}
