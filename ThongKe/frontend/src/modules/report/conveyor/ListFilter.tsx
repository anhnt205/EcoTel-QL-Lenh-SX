import { Check, Filter } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export interface FilterOption {
  value: string;
  label: string;
}

/** Bộ lọc nhiều lựa chọn: tick/bỏ tick từng giá trị; giá trị bị bỏ tick không vào bảng, tổng và file Excel. */
export default function ListFilter({ title, options, hidden, onChange, hint }: { title: string; options: FilterOption[]; hidden: string[]; onChange: (hidden: string[]) => void; hint?: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const shown = options.filter((o) => !hidden.includes(o.value)).length;
  const filtered = shown < options.length;
  const toggle = (v: string) => onChange(hidden.includes(v) ? hidden.filter((x) => x !== v) : [...hidden, v]);
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-sm font-medium shadow-sm ${filtered ? "border-blue-400 bg-blue-50 text-blue-700" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}
        title={hint ?? `Chọn ${title.toLowerCase()} hiển thị trong bảng`}
      >
        <Filter className="h-4 w-4" /> {title} ({shown}/{options.length})
      </button>
      {open && (
        <div className="absolute left-0 top-full z-30 mt-1 w-64 rounded-lg border border-slate-200 bg-white p-2 shadow-lg">
          <div className="mb-1 flex gap-3 border-b pb-1.5 text-xs">
            <button type="button" className="font-semibold text-blue-700 hover:underline" onClick={() => onChange(hidden.filter((h) => !options.some((o) => o.value === h)))}>Hiện tất cả</button>
            <button type="button" className="font-semibold text-slate-500 hover:underline" onClick={() => onChange([...new Set([...hidden, ...options.map((o) => o.value)])])}>Ẩn tất cả</button>
          </div>
          <div className="max-h-64 overflow-y-auto">
            {options.length === 0 && <div className="px-2 py-2 text-xs text-slate-400">Chưa có số liệu trong tháng.</div>}
            {options.map((o) => {
              const on = !hidden.includes(o.value);
              return (
                <button key={o.value} type="button" onClick={() => toggle(o.value)} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-slate-50">
                  <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${on ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 bg-white"}`}>{on && <Check className="h-3 w-3" />}</span>
                  {o.label}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
