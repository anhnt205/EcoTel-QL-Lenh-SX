import { Check, Filter, Minus, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export interface FilterOption {
  value: string;
  label: string;
}

/** Bỏ dấu + chữ thường để tìm "bang tai" ra "Băng tải". */
const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").toLowerCase();

/** Bộ lọc nhiều lựa chọn: tick/bỏ tick từng giá trị; giá trị bị bỏ tick không vào bảng, tổng và file Excel. */
export default function ListFilter({ title, options, hidden, onChange, hint, compact, alignRight }: { title: string; options: FilterOption[]; hidden: string[]; onChange: (hidden: string[]) => void; hint?: string; /** nút gọn "Tất cả" / "3/28" (dùng trong khung hẹp) */ compact?: boolean; /** hộp chọn mở về bên trái nút */ alignRight?: boolean }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) {
        setOpen(false);
        setQ("");
      }
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const shown = options.filter((o) => !hidden.includes(o.value)).length;
  const filtered = shown < options.length;
  // Ô tìm kiếm thu hẹp danh sách; "Tất cả" tick / bỏ tick đúng các dòng đang hiện (như bộ lọc Excel)
  const key = fold(q.trim());
  const visible = key ? options.filter((o) => fold(o.label).includes(key)) : options;
  const visibleOn = visible.filter((o) => !hidden.includes(o.value)).length;
  const allOn = visible.length > 0 && visibleOn === visible.length;
  const someOn = visibleOn > 0 && !allOn;
  const toggleAll = () => {
    const ids = visible.map((o) => o.value);
    onChange(allOn ? [...new Set([...hidden, ...ids])] : hidden.filter((h) => !ids.includes(h)));
  };
  const toggle = (v: string) => onChange(hidden.includes(v) ? hidden.filter((x) => x !== v) : [...hidden, v]);
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`flex items-center gap-1.5 rounded-md border font-medium shadow-sm ${compact ? "h-7 px-2 text-xs" : "h-8 px-2.5 text-sm"} ${filtered ? "border-blue-400 bg-blue-50 text-blue-700" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}
        title={hint ?? `Chọn ${title.toLowerCase()} hiển thị trong bảng`}
      >
        <Filter className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} /> {compact ? (filtered ? `${shown}/${options.length}` : "Tất cả") : `${title} (${shown}/${options.length})`}
      </button>
      {open && (
        <div className={`absolute top-full z-30 mt-1 w-72 rounded-lg border border-slate-200 bg-white p-2 shadow-lg ${alignRight ? "right-0" : "left-0"}`}>
          <label className="mb-1 flex h-8 items-center gap-2 rounded-md border border-slate-200 px-2 text-sm focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100">
            <Search className="h-4 w-4 shrink-0 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm kiếm…" className="w-full bg-transparent outline-none placeholder:text-slate-400" autoFocus />
          </label>
          <button type="button" onClick={toggleAll} disabled={visible.length === 0} className="mb-1 flex w-full items-center gap-2 rounded border-b border-slate-100 px-2 py-1.5 text-left text-sm font-semibold hover:bg-slate-50 disabled:opacity-40">
            <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${allOn || someOn ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 bg-white"}`}>
              {allOn ? <Check className="h-3 w-3" /> : someOn ? <Minus className="h-3 w-3" /> : null}
            </span>
            Tất cả{key ? " (đang hiện)" : ""}
          </button>
          <div className="max-h-64 overflow-y-auto">
            {options.length === 0 && <div className="px-2 py-2 text-xs text-slate-400">Chưa có số liệu trong tháng.</div>}
            {options.length > 0 && visible.length === 0 && <div className="px-2 py-2 text-xs text-slate-400">Không có giá trị khớp.</div>}
            {visible.map((o) => {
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
