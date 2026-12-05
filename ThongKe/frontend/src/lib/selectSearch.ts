/**
 * Thêm Ô TÌM KIẾM cho MỌI ô chọn (`<select>`) của các màn danh mục (trong `.tkc` / `.tkc-modal-overlay`) — cài MỘT LẦN ở `main.tsx`,
 * không phải sửa từng ô.
 *
 *  - Bấm vào ô chọn (hoặc Space / Alt+↓ / gõ một chữ khi đang đứng ở ô) → mở danh sách có ô "Tìm…" ở đầu: gõ để lọc
 *    (không phân biệt hoa thường và dấu tiếng Việt), ↑↓ di chuyển, Enter chọn, Esc đóng, bấm ra ngoài đóng.
 *  - Chọn xong ghi giá trị vào `<select>` thật rồi phát sự kiện `change` — React nhận như người dùng chọn bằng chuột, nên mọi nơi
 *    đang dùng ô chọn (kể cả dán Excel / mũi tên của `gridKeyboard`) vẫn chạy như cũ.
 *  - Mũi tên ↑↓ khi đang ĐỨNG ở ô chọn (chưa mở danh sách) vẫn đổi giá trị như `<select>` gốc.
 *  - Không áp cho ô có `data-no-search`, ô "Số dòng" của phân trang, ô chọn nhiều (`multiple`).
 */

const SCOPE = ".tkc, .tkc-modal-overlay";
const EXCLUDE = "[data-no-search], .rpf-select, .pagination-info select";

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/**
 * Chữ của lựa chọn trong DANH SÁCH xổ xuống (2026-12-05, chủ dự án: "tất cả các ô combo box hiện theo dạng mã-tên để user chọn,
 * còn sau khi chọn thì hiện mã trong ô cho gọn"): `<option data-label="mã - tên">mã</option>` → ô đóng hiện MÃ (chữ của option),
 * danh sách hiện "mã - tên". Option không có `data-label` thì như cũ.
 */
export const optionListLabel = (o: HTMLOptionElement): string => (o.dataset.label || o.text).trim();

function eligible(el: EventTarget | null): el is HTMLSelectElement {
  if (!(el instanceof HTMLSelectElement)) return false;
  if (el.disabled || el.multiple) return false;
  if (!el.closest(SCOPE)) return false;
  return !el.matches(EXCLUDE) && !el.closest("[data-no-search]");
}

interface Opt {
  value: string;
  label: string;
  disabled: boolean;
}

interface Open {
  select: HTMLSelectElement;
  root: HTMLDivElement;
  input: HTMLInputElement;
  list: HTMLDivElement;
  all: Opt[];
  shown: Opt[];
  active: number;
  off: () => void;
}

let cur: Open | null = null;
let styled = false;

function ensureStyle() {
  if (styled) return;
  styled = true;
  const s = document.createElement("style");
  s.textContent = `
.tk-ss { position: fixed; z-index: 2147483000; display: flex; flex-direction: column; background: #fff; border: 1px solid #c6d6e9; border-radius: 10px;
  box-shadow: 0 10px 28px rgba(8,40,100,.22); padding: 6px; font-family: Arial, Helvetica, sans-serif; font-size: 13px; color: #263e61; box-sizing: border-box; }
.tk-ss-in { height: 34px; border: 1px solid #cfdbec; border-radius: 8px; padding: 0 10px; outline: none; color: #263e61; background: #fff; font: inherit; margin-bottom: 6px; width: 100%; box-sizing: border-box; }
.tk-ss-in:focus { border-color: #3886f8; box-shadow: 0 0 0 3px #dcecff; }
.tk-ss-list { overflow-y: auto; overscroll-behavior: contain; }
.tk-ss-it { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 7px 10px; border-radius: 7px; cursor: pointer; line-height: 1.3; }
.tk-ss-it.hl { background: #e8f1ff; color: #0e2c5d; }
.tk-ss-it.sel { font-weight: 700; color: #0e2c5d; }
.tk-ss-it.dis { opacity: .45; cursor: not-allowed; }
.tk-ss-it.ph { color: #8a9bb5; font-style: italic; }
.tk-ss-empty { padding: 10px; text-align: center; color: #8a9bb5; font-style: italic; }
.tk-ss-ck { color: #1263e7; flex: none; }
`;
  document.head.appendChild(s);
}

function setNativeValue(el: HTMLSelectElement, v: string) {
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set?.call(el, v);
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

function close(refocus = false) {
  if (!cur) return;
  const c = cur;
  cur = null;
  c.off();
  c.root.remove();
  c.select.removeAttribute("data-ss-open");
  if (refocus) c.select.focus();
}

function place(c: Open) {
  const r = c.select.getBoundingClientRect();
  const width = Math.max(r.width, 240);
  const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
  const below = window.innerHeight - r.bottom;
  const listMax = 240;
  const needed = Math.min(listMax, c.shown.length * 32 + 8) + 50;
  const up = below < needed && r.top > below;
  c.root.style.width = `${width}px`;
  c.root.style.left = `${left}px`;
  c.list.style.maxHeight = `${Math.max(120, Math.min(listMax, (up ? r.top : below) - 70))}px`;
  if (up) {
    c.root.style.top = "";
    c.root.style.bottom = `${window.innerHeight - r.top + 4}px`;
  } else {
    c.root.style.bottom = "";
    c.root.style.top = `${r.bottom + 4}px`;
  }
}

function render(c: Open) {
  const q = norm(c.input.value);
  c.shown = q ? c.all.filter((o) => (o.value === "" ? false : norm(o.label).includes(q))) : c.all;
  if (c.active >= c.shown.length || c.active < 0) c.active = c.shown.findIndex((o) => !o.disabled);
  c.list.textContent = "";
  if (c.shown.length === 0) {
    const e = document.createElement("div");
    e.className = "tk-ss-empty";
    e.textContent = "Không tìm thấy";
    c.list.appendChild(e);
  }
  c.shown.forEach((o, i) => {
    const it = document.createElement("div");
    const isPh = o.value === "";
    it.className = `tk-ss-it${i === c.active ? " hl" : ""}${o.value === c.select.value ? " sel" : ""}${o.disabled ? " dis" : ""}${isPh ? " ph" : ""}`;
    it.dataset.i = String(i);
    const t = document.createElement("span");
    t.textContent = isPh ? o.label || "(Bỏ chọn)" : o.label;
    it.appendChild(t);
    if (o.value === c.select.value && !isPh) {
      const ck = document.createElement("span");
      ck.className = "tk-ss-ck";
      ck.textContent = "✓";
      it.appendChild(ck);
    }
    it.addEventListener("mousedown", (e) => e.preventDefault());
    it.addEventListener("click", () => choose(c, o));
    it.addEventListener("mouseenter", () => {
      if (c.active === i) return;
      c.list.querySelector(".tk-ss-it.hl")?.classList.remove("hl");
      c.active = i;
      it.classList.add("hl");
    });
    c.list.appendChild(it);
  });
  c.list.querySelector(".tk-ss-it.hl")?.scrollIntoView({ block: "nearest" });
  place(c);
}

function choose(c: Open, o: Opt | undefined) {
  if (!o || o.disabled) return;
  const sel = c.select;
  close(true);
  if (sel.value !== o.value) setNativeValue(sel, o.value);
}

function open(select: HTMLSelectElement, initial = "") {
  close();
  ensureStyle();
  const root = document.createElement("div");
  root.className = "tk-ss";
  const input = document.createElement("input");
  input.className = "tk-ss-in";
  input.type = "text";
  input.placeholder = "Tìm…";
  input.autocomplete = "off";
  input.value = initial;
  const list = document.createElement("div");
  list.className = "tk-ss-list";
  root.append(input, list);
  document.body.appendChild(root);

  const all: Opt[] = Array.from(select.options)
    .filter((o) => !o.hidden)
    .map((o) => ({ value: o.value, label: optionListLabel(o), disabled: o.disabled }));
  const onDown = (e: MouseEvent) => {
    const t = e.target as Node | null;
    if (t && (root.contains(t) || t === select)) return;
    close();
  };
  const onMove = () => cur && place(cur);
  const onKey = (e: KeyboardEvent) => {
    const c = cur;
    if (!c) return;
    const stop = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    if (e.key === "Escape") {
      stop();
      close(true);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      stop();
      const n = c.shown.length;
      if (!n) return;
      let i = c.active;
      for (let k = 0; k < n; k++) {
        i = (i + (e.key === "ArrowDown" ? 1 : -1) + n) % n;
        if (!c.shown[i].disabled) break;
      }
      c.active = i;
      c.list.querySelector(".tk-ss-it.hl")?.classList.remove("hl");
      const el = c.list.querySelectorAll(".tk-ss-it")[i];
      el?.classList.add("hl");
      el?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") {
      stop();
      choose(c, c.shown[c.active]);
    } else if (e.key === "Tab") {
      close();
    }
  };
  // Giá trị đổi từ NGOÀI danh sách (dán Ctrl+V khi danh sách đang mở — lib/gridKeyboard) → đóng danh sách, trả con trỏ về ô
  const onExternalChange = () => {
    if (cur && cur.select === select) close(true);
  };
  document.addEventListener("mousedown", onDown, true);
  window.addEventListener("scroll", onMove, true);
  window.addEventListener("resize", onMove);
  root.addEventListener("keydown", onKey, true);
  select.addEventListener("change", onExternalChange);
  select.setAttribute("data-ss-open", "");
  input.addEventListener("input", () => cur && render(cur));

  const c: Open = {
    select,
    root,
    input,
    list,
    all,
    shown: all,
    active: Math.max(0, all.findIndex((o) => o.value === select.value && o.value !== "")),
    off: () => {
      select.removeEventListener("change", onExternalChange);
      document.removeEventListener("mousedown", onDown, true);
      window.removeEventListener("scroll", onMove, true);
      window.removeEventListener("resize", onMove);
    },
  };
  cur = c;
  render(c);
  input.focus();
  input.setSelectionRange(input.value.length, input.value.length);
}

function onMouseDown(e: MouseEvent) {
  if (e.button !== 0 || !eligible(e.target)) return;
  const sel = e.target;
  e.preventDefault(); // chặn danh sách gốc của trình duyệt
  if (cur && cur.select === sel) {
    close(true);
    return;
  }
  sel.focus();
  open(sel);
}

function onKeyDown(e: KeyboardEvent) {
  if (cur || e.defaultPrevented || e.isComposing || !eligible(e.target)) return;
  const printable = e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey;
  if (e.key === " " || (e.altKey && e.key === "ArrowDown") || printable) {
    e.preventDefault();
    e.stopPropagation();
    open(e.target, printable ? e.key : "");
  }
}

let installed = false;

/** Gọi một lần khi khởi động ứng dụng. */
export function installSelectSearch() {
  if (installed || typeof document === "undefined") return;
  installed = true;
  document.addEventListener("mousedown", onMouseDown, true);
  document.addEventListener("keydown", onKeyDown, true);
}
