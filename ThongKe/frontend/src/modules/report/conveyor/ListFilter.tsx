import { Check, Filter, Minus, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { usePopupPos } from "./popupPos";

export interface FilterOption {
  value: string;
  label: string;
}

/** Bỏ dấu + chữ thường để tìm "bang tai" ra "Băng tải". */
const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").toLowerCase();

/**
 * Bộ lọc nhiều lựa chọn: tick/bỏ tick từng giá trị; giá trị bị bỏ tick không vào bảng, tổng và file Excel.
 * "Tất cả" tick / bỏ tick các dòng đang hiện. Bỏ tick HẾT thì hộp vẫn hiện trống để tick lại từng mục (như bộ lọc Excel) — trước
 * 2026-12-16 nơi gọi coi "không chọn gì" = "lấy tất cả" nên hộp tự tick lại hết, không bỏ chọn được. Đóng hộp khi chưa tick mục nào
 * thì nơi gọi quyết định (thường là lấy tất cả).
 */
export default function ListFilter({ title, options, hidden, onChange, hint, compact, alignRight }: { title: string; options: FilterOption[]; hidden: string[]; onChange: (hidden: string[]) => void; hint?: string; /** nút gọn "Tất cả" / "3/28" (dùng trong khung hẹp) */ compact?: boolean; /** hộp chọn mở về bên trái nút */ alignRight?: boolean }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  // vừa bỏ tick hết: hiện tất cả là chưa tick (dù nơi gọi đã đổi về "lấy tất cả")
  const [cleared, setCleared] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const pos = usePopupPos(btn, open, 288, alignRight);
  const close = () => {
    setOpen(false);
    setQ("");
    setCleared(false);
  };
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) close();
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);
  const allValues = options.map((o) => o.value);
  const hid = cleared ? allValues : hidden;
  const emit = (next: string[]) => {
    setCleared(options.length > 0 && options.every((o) => next.includes(o.value)));
    onChange(next);
  };
  const shown = options.filter((o) => !hidden.includes(o.value)).length;
  const filtered = shown < options.length;
  // Ô tìm kiếm thu hẹp danh sách; "Tất cả" tick / bỏ tick đúng các dòng đang hiện (như bộ lọc Excel)
  const key = fold(q.trim());
  const visible = key ? options.filter((o) => fold(o.label).includes(key)) : options;
  const visibleOn = visible.filter((o) => !hid.includes(o.value)).length;
  const allOn = visible.length > 0 && visibleOn === visible.length;
  const someOn = visibleOn > 0 && !allOn;
  const toggleAll = () => {
    const ids = visible.map((o) => o.value);
    emit(allOn ? [...new Set([...hid, ...ids])] : hid.filter((h) => !ids.includes(h)));
  };
  const toggle = (v: string) => emit(hid.includes(v) ? hid.filter((x) => x !== v) : [...hid, v]);
  return (
    <div ref={box} className="relative">
      <button
        ref={btn}
        type="button"
        onClick={() => (open ? close() : setOpen(true))}
        className={`flex items-center gap-1.5 rounded-md border font-medium shadow-sm ${compact ? "h-7 px-2 text-xs" : "h-8 px-2.5 text-sm"} ${filtered ? "border-blue-400 bg-blue-50 text-blue-700" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}
        title={hint ?? `Chọn ${title.toLowerCase()} hiển thị trong bảng`}
      >
        <Filter className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} /> {compact ? (filtered ? `${shown}/${options.length}` : "Tất cả") : `${title} (${shown}/${options.length})`}
      </button>
      {open && (
        <div style={pos} className="z-50 rounded-lg border border-slate-200 bg-white p-2 shadow-lg" data-testid="list-filter-popup">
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
          {cleared && <div className="mb-1 rounded bg-amber-50 px-2 py-1 text-[11px] text-amber-700">Chưa chọn mục nào — tick các mục cần lấy.</div>}
          <div className="max-h-64 overflow-y-auto">
            {options.length === 0 && <div className="px-2 py-2 text-xs text-slate-400">Chưa có số liệu trong tháng.</div>}
            {options.length > 0 && visible.length === 0 && <div className="px-2 py-2 text-xs text-slate-400">Không có giá trị khớp.</div>}
            {visible.map((o) => {
              const on = !hid.includes(o.value);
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
