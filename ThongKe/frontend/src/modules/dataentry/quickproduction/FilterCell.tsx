import { useMemo, useRef, useState } from "react";
import { Filter, ChevronDown } from "lucide-react";
import ExcelFilterPopup from "@/components/table/ExcelFilterPopup";
import { cn } from "@/lib/utils";

/** Chữ hiện trong ô lọc, như PivotTable: (Tất cả) / giá trị duy nhất / (Nhiều mục). */
export const filterText = (sel: string[] | undefined) => (!sel ? "(Tất cả)" : sel.length === 1 ? sel[0] : `(Nhiều mục: ${sel.length})`);

/** Một ô lọc kiểu PivotTable: nhãn + nút "(Tất cả) ▾" mở hộp tick giá trị. */
export function FilterCell({
  label,
  selected,
  values,
  onApply,
  asColumn,
  onToggleColumn,
}: {
  label: string;
  selected: string[] | undefined;
  values: () => string[];
  onApply: (v: string[] | null) => void;
  /** trường này đang là một cột của bảng; tick/bỏ tick để thêm/bớt cột */
  asColumn?: boolean;
  /** không truyền = bảng có bố cục cố định, không có ô tick "hiện cột" */
  onToggleColumn?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const list = useMemo(() => (open ? values() : []), [open, values]);
  const active = !!selected;
  return (
    <div className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)] items-center gap-2 text-xs">
      <label className="flex min-w-0 cursor-pointer items-center gap-1.5 font-medium text-gray-600 dark:text-gray-400" title={onToggleColumn ? `Tick để hiện "${label}" thành một cột trong bảng` : undefined}>
        {onToggleColumn && (
          <input type="checkbox" checked={asColumn} onChange={onToggleColumn} aria-label={`Hiện cột ${label}`} className="h-3.5 w-3.5 shrink-0 accent-blue-600" />
        )}
        <span className="truncate">{label}</span>
      </label>
      <button
        ref={ref}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={`Lọc theo ${label}`}
        className={cn(
          "h-8 inline-flex items-center justify-between gap-2 rounded-md border px-2 text-left min-w-0",
          active
            ? "border-blue-400 bg-blue-50 text-blue-800 dark:border-blue-700 dark:bg-blue-950/40 dark:text-blue-200"
            : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300",
        )}
      >
        <span className="truncate">{filterText(selected)}</span>
        {active ? <Filter className="h-3.5 w-3.5 shrink-0" /> : <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" />}
      </button>
      {open && ref.current && (
        <ExcelFilterPopup
          anchor={ref.current}
          title={label}
          values={list}
          selected={selected ?? null}
          onApply={(next) => {
            onApply(next);
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}

