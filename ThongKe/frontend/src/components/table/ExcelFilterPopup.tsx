import { compareViNumeric } from "@/lib/collator";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

/** Giá trị rỗng hiển thị là "(Trống)" trong danh sách. */
export const BLANK_LABEL = "(Trống)";

const normText = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase();

export interface ExcelFilterPopupProps {
  /** Nút ⋮ vừa bấm — hộp bám theo nút này. */
  anchor: HTMLElement;
  title: string;
  /** Các giá trị khác nhau của cột (đã loại trùng). */
  values: string[];
  /** Giá trị đang được tích; null = chưa lọc (tích hết). */
  selected: string[] | null;
  /** Trả về danh sách giá trị được tích, hoặc null nếu tích hết/Xóa lọc. */
  onApply: (next: string[] | null) => void;
  onClose: () => void;
  /** Có quá nhiều giá trị nên chỉ hiện một phần. */
  truncated?: boolean;
  /**
   * Gắn hộp vào phần tử này thay vì <body> — dùng khi bảng nằm TRONG hộp thoại Radix (gắn ra <body> thì bị khoá chuột/focus,
   * bấm vào hộp còn đóng luôn hộp thoại). Khi có `container`, Esc chỉ đóng hộp lọc, không đóng hộp thoại. (2026-12-04)
   */
  container?: HTMLElement | null;
  /** Tiêu đề hộp (mặc định "Lọc: <title>") — vd hộp chọn cột "Gom theo". */
  heading?: string;
  /** Chữ sau "x/y" ở dòng đếm (mặc định "giá trị được chọn"). */
  countLabel?: string;
  /** Bấm "Xóa lọc" (mặc định gọi onApply(null)) — khi "tích hết" và "xoá" phải phân biệt được. */
  onClear?: () => void;
}

/** Gốc toạ độ của phần tử `fixed` đặt trong `el`: tổ tiên gần nhất (kể cả chính nó) có transform/filter/perspective/contain. */
function fixedOrigin(el: HTMLElement | null | undefined): { left: number; top: number } {
  for (let p = el ?? null; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
    const s = getComputedStyle(p);
    if (
      (s.transform && s.transform !== "none") ||
      (s.filter && s.filter !== "none") ||
      (s.perspective && s.perspective !== "none") ||
      /paint|layout|strict|content/.test(s.contain || "") ||
      /transform|filter|perspective/.test(s.willChange || "")
    ) {
      const r = p.getBoundingClientRect();
      return { left: r.left, top: r.top };
    }
  }
  return { left: 0, top: 0 };
}

/**
 * Hộp lọc cột KIỂU EXCEL dùng chung (cùng mẫu với cột của Lệnh sản xuất): ô tìm kiếm + danh sách giá trị có tick
 * + "(Chọn tất cả)" + Xóa lọc / Hủy / Áp dụng. Hộp gắn vào <body> nên dùng được ở mọi trang (CSS toàn cục: styles/excel-filter.css).
 */
export default function ExcelFilterPopup({ anchor, title, values, selected, onApply, onClose, truncated, container, heading, countLabel, onClear }: ExcelFilterPopupProps) {
  const [search, setSearch] = useState("");
  const [sel, setSel] = useState<Set<string>>(() => new Set(selected ?? values));
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const place = () => {
      if (!anchor.isConnected) return onClose();
      const r = anchor.getBoundingClientRect();
      const o = container ? fixedOrigin(container) : { left: 0, top: 0 };
      setPos({ top: r.bottom + 6 - o.top, left: Math.max(8, Math.min(r.right - 280, window.innerWidth - 288)) - o.left });
    };
    place();
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (popRef.current?.contains(t) || anchor.contains(t)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (container) e.stopPropagation(); // trong hộp thoại: Esc chỉ đóng hộp lọc
      onClose();
    };
    // trong hộp thoại: bắt Esc ở window pha capture để chạy TRƯỚC trình nghe Esc của hộp thoại Radix
    const keyTarget: Window | Document = container ? window : document;
    document.addEventListener("mousedown", onDown);
    keyTarget.addEventListener("keydown", onKey as EventListener, !!container);
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("mousedown", onDown);
      keyTarget.removeEventListener("keydown", onKey as EventListener, !!container);
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchor]);

  const q = normText(search.trim());
  const shown = useMemo(() => values.filter((v) => !q || normText(v || BLANK_LABEL).includes(q)), [values, q]);
  const allShownChecked = shown.length > 0 && shown.every((v) => sel.has(v));
  const checkedCount = values.filter((v) => sel.has(v)).length;

  const toggle = (v: string) =>
    setSel((p) => {
      const n = new Set(p);
      if (n.has(v)) n.delete(v);
      else n.add(v);
      return n;
    });
  const toggleAllShown = () =>
    setSel((p) => {
      const n = new Set(p);
      if (allShownChecked) shown.forEach((v) => n.delete(v));
      else shown.forEach((v) => n.add(v));
      return n;
    });
  const apply = () => {
    if (!values.length) return onClose();
    const picked = values.filter((v) => sel.has(v));
    onApply(picked.length === values.length ? null : picked);
  };

  return createPortal(
    <div ref={popRef} className="xlp" style={{ top: pos.top, left: pos.left }} role="dialog" aria-label={`Lọc ${title}`}>
      <div className="xlp-title">{heading ?? `Lọc: ${title}`}</div>
      <input
        autoFocus
        className="xlp-search"
        placeholder="Tìm kiếm…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && apply()}
      />
      <div className="xlp-list">
        <label className="xlp-item xlp-all">
          <input type="checkbox" checked={allShownChecked} onChange={toggleAllShown} disabled={!shown.length} />
          <span>{q ? "(Chọn tất cả kết quả tìm kiếm)" : "(Chọn tất cả)"}</span>
        </label>
        {!shown.length && <div className="xlp-empty">Không có giá trị nào</div>}
        {shown.map((v) => (
          <label key={v || "__blank"} className="xlp-item" title={v || BLANK_LABEL}>
            <input type="checkbox" checked={sel.has(v)} onChange={() => toggle(v)} />
            <span>{v || BLANK_LABEL}</span>
          </label>
        ))}
      </div>
      {truncated && <div className="xlp-note">Chỉ hiện {values.length} giá trị đầu — gõ tìm kiếm để thu hẹp.</div>}
      <div className="xlp-count">
        {checkedCount}/{values.length} {countLabel ?? "giá trị được chọn"}
      </div>
      <div className="xlp-actions">
        <button type="button" onClick={() => (onClear ? onClear() : onApply(null))}>
          Xóa lọc
        </button>
        <button type="button" onClick={onClose}>
          Hủy
        </button>
        <button type="button" className="primary" onClick={apply} disabled={values.length > 0 && checkedCount === 0}>
          Áp dụng
        </button>
      </div>
    </div>,
    container ?? document.body,
  );
}

/** Giá trị khác nhau (đã sắp xếp theo tiếng Việt) của một danh sách chuỗi. */
export function distinctSorted(list: string[]): string[] {
  return Array.from(new Set(list)).sort(compareViNumeric);
}
