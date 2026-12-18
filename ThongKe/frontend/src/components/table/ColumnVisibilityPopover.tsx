import { useCallback, useEffect, useRef, useState } from "react";
import { Columns3 } from "lucide-react";
import type { Table, VisibilityState } from "@tanstack/react-table";

/**
 * Nút + hộp "Hiển thị cột" CÙNG GIAO DIỆN với các Danh mục (tiêu đề "Hiển thị cột (n/N)", danh sách tick, chân hộp
 * "Hiện tất cả" / "Xong") — 2026-12-01, chủ dự án: "nút ẩn hiện cột ở nhập liệu vận tải/khai thác như thế này nhé".
 *
 * Tự chứa (Tailwind), không phụ thuộc CSS `.tkc` của màn Danh mục nên dùng được cả trong hộp thoại (form Tạo mới) lẫn
 * trang thường. Hộp đặt `absolute` ngay dưới nút (không dùng `fixed`/portal: trong hộp thoại Radix, phần tử `fixed`
 * bị lệch vì khung hộp thoại có transform, còn portal ra ngoài thì bị khoá chuột).
 */
export type VisibilityColumn = {
  key: string;
  label: string;
  /** cột luôn hiện (vd cột bắt buộc nhập) — ô tick bị khoá */
  locked?: boolean;
};

type Props = {
  columns: VisibilityColumn[];
  isVisible: (key: string) => boolean;
  onToggle: (key: string, visible: boolean) => void;
  onShowAll: () => void;
  /** lớp CSS cho nút (để khớp cỡ nút của từng trang) */
  buttonClassName?: string;
  /** hộp thả TRÔI (position: fixed) — dùng trong hộp thoại bị cắt (overflow) ở mép dưới: không còn bị cắt, danh sách cuộn trong chiều cao còn lại của màn hình */
  floating?: boolean;
};

export function ColumnVisibilityPopover({ columns, isVisible, onToggle, onShowAll, buttonClassName, floating }: Props) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation(); // Esc chỉ đóng hộp này, không đóng cả hộp thoại nhập liệu
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  const shown = columns.filter((c) => c.locked || isVisible(c.key)).length;
  const toggleable = columns.filter((c) => !c.locked);
  const allShown = shown === columns.length;

  return (
    <div ref={wrapRef} className="relative inline-flex">
      <button
        type="button"
        title={`Hiển thị cột (${shown}/${columns.length})`}
        aria-label="Hiển thị cột"
        aria-expanded={open}
        onClick={(e) => {
          if (floating) {
            const r = e.currentTarget.getBoundingClientRect();
            setPos({ top: r.bottom + 6, right: Math.max(8, window.innerWidth - r.right) });
          }
          setOpen((o) => !o);
        }}
        className={
          buttonClassName ??
          `inline-flex h-8 w-8 items-center justify-center rounded-md border bg-white dark:bg-gray-900 ${
            open ? "border-blue-500 text-blue-700 ring-2 ring-blue-100" : "border-blue-200 text-blue-700 hover:bg-blue-50"
          }`
        }
      >
        <Columns3 className="w-4 h-4" />
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Hiển thị cột"
          style={floating && pos ? { position: "fixed", top: pos.top, right: pos.right, maxHeight: window.innerHeight - pos.top - 12 } : undefined}
          className={`${floating ? "fixed flex flex-col" : "absolute right-0 top-full mt-1.5"} z-[200] w-[300px] rounded-xl border border-[#bfd1e8] bg-white p-3.5 text-[13px] text-[#223b60] shadow-[0_12px_32px_rgba(8,40,100,.24)] dark:bg-gray-900 dark:text-gray-100 dark:border-gray-700`}
        >
          <div className="mb-2.5 text-[15px] font-bold text-[#0e2c5d] dark:text-gray-100">
            Hiển thị cột <span className="text-xs font-normal text-[#70819d]">({shown}/{columns.length})</span>
          </div>
          <div className={`grid gap-1 overflow-y-auto pr-1 ${floating ? "min-h-0 flex-1" : "max-h-[min(55vh,480px)]"}`}>
            {columns.map((c) => {
              const checked = c.locked || isVisible(c.key);
              // luôn giữ ít nhất 1 cột có thể tắt được (khi không có cột khoá nào)
              const lastOne = !c.locked && checked && shown <= 1;
              return (
                <label
                  key={c.key}
                  title={c.locked ? "Cột bắt buộc — luôn hiện" : undefined}
                  className={`flex items-center gap-2.5 rounded px-0.5 py-[3px] ${c.locked || lastOne ? "cursor-not-allowed opacity-70" : "cursor-pointer hover:bg-blue-50/60 dark:hover:bg-blue-950/30"}`}
                >
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-[#1368e8]"
                    checked={checked}
                    disabled={c.locked || lastOne}
                    onChange={(e) => onToggle(c.key, e.target.checked)}
                  />
                  <span>
                    {c.label}
                    {c.locked && <span className="text-red-500"> *</span>}
                  </span>
                </label>
              );
            })}
          </div>
          <div className="mt-3.5 flex justify-end gap-2 border-t border-[#e4eaf4] pt-3 dark:border-gray-700">
            <button
              type="button"
              disabled={allShown || toggleable.length === 0}
              onClick={onShowAll}
              className="h-[30px] rounded-[7px] border border-[#c2d3ea] bg-white px-3 font-semibold text-[#234a86] hover:bg-[#eef5ff] disabled:opacity-50 dark:bg-gray-900 dark:text-blue-300"
            >
              Hiện tất cả
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="h-[30px] rounded-[7px] border border-[#1263e7] bg-[#1263e7] px-3 font-semibold text-white hover:bg-[#0f57cc]"
            >
              Xong
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Trạng thái ẩn/hiện cột của bảng TanStack, nhớ theo máy (localStorage `key`); lỗi đọc/ghi thì vẫn chạy, chỉ không nhớ. */
/** {@code defaults}: cột ẩn/hiện sẵn khi máy này chưa từng chỉnh (vd { averageLift: false }) — 2026-12-03. */
export function usePersistentColumnVisibility(key: string, defaults: VisibilityState = {}) {
  const [state, setState] = useState<VisibilityState>(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) return defaults;
      const v = JSON.parse(raw);
      return v && typeof v === "object" && !Array.isArray(v) ? (v as VisibilityState) : defaults;
    } catch {
      return defaults;
    }
  });
  const set = useCallback(
    (updater: VisibilityState | ((old: VisibilityState) => VisibilityState)) => {
      setState((old) => {
        const next = typeof updater === "function" ? updater(old) : updater;
        try {
          localStorage.setItem(key, JSON.stringify(next));
        } catch {
          /* không lưu được thì thôi */
        }
        return next;
      });
    },
    [key],
  );
  return [state, set] as const;
}

/** Nút "Hiển thị cột" cho bảng TanStack — tên cột lấy `meta.headerTitle`, rồi tiêu đề dạng chữ, cuối cùng là id. */
export function TanstackColumnToggle<T>({ table, buttonClassName }: { table: Table<T>; buttonClassName?: string }) {
  const cols = table.getAllLeafColumns().filter((c) => c.getCanHide());
  const labelOf = (c: (typeof cols)[number]) => {
    const meta = c.columnDef.meta as { headerTitle?: string } | undefined;
    if (meta?.headerTitle) return meta.headerTitle;
    return typeof c.columnDef.header === "string" ? c.columnDef.header : c.id;
  };
  return (
    <ColumnVisibilityPopover
      buttonClassName={buttonClassName}
      columns={cols.map((c) => ({ key: c.id, label: labelOf(c) }))}
      isVisible={(k) => table.getColumn(k)?.getIsVisible() ?? true}
      onToggle={(k, on) => table.getColumn(k)?.toggleVisibility(on)}
      onShowAll={() => cols.forEach((c) => c.toggleVisibility(true))}
    />
  );
}
