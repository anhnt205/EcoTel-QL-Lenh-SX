import { useEffect, useRef, useState } from "react";
import { Plus, Search } from "lucide-react";

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").toLowerCase();

/** Nút "+ Thêm …" mở danh sách có ô tìm kiếm; bấm một mục là thêm ngay. Dùng cho bộ lọc, hàng và cột số của Báo cáo động. */
export default function AddPicker({ label, options, onAdd, searchHint = "Tìm…" }: { label: string; options: { id: string; label: string }[]; onAdd: (id: string) => void; searchHint?: string }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) { setOpen(false); setQ(""); } };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const key = fold(q.trim());
  const shown = key ? options.filter((o) => fold(o.label).includes(key)) : options;
  return (
    <div ref={box} className="relative inline-block">
      <button type="button" disabled={!options.length} onClick={() => setOpen((v) => !v)} className="flex h-8 items-center gap-1.5 rounded-md border border-dashed border-blue-400 bg-white px-2.5 text-sm font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-50">
        <Plus className="h-4 w-4" /> {label}
      </button>
      {open && (
        <div className="absolute left-0 top-full z-30 mt-1 w-72 rounded-lg border border-slate-200 bg-white p-2 shadow-lg">
          <label className="mb-1 flex h-8 items-center gap-2 rounded-md border border-slate-200 px-2 text-sm focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100">
            <Search className="h-4 w-4 shrink-0 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={searchHint} className="w-full bg-transparent outline-none placeholder:text-slate-400" autoFocus />
          </label>
          <div className="max-h-64 overflow-y-auto">
            {shown.length === 0 && <div className="px-2 py-2 text-xs text-slate-400">Không có mục nào khớp.</div>}
            {shown.map((o) => (
              <button key={o.id} type="button" onClick={() => { onAdd(o.id); setOpen(false); setQ(""); }} className="flex w-full items-center rounded px-2 py-1.5 text-left text-sm hover:bg-slate-50">{o.label}</button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
