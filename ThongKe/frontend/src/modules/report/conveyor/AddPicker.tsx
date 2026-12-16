import { useEffect, useRef, useState } from "react";
import { Check, Minus, Plus, Search } from "lucide-react";
import { usePopupPos } from "./popupPos";

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").toLowerCase();

/**
 * Nút "+ Thêm …" mở danh sách có ô tìm kiếm. Tick NHIỀU mục (hoặc "Tất cả" các mục đang hiện) rồi bấm "Thêm" — thêm một lần theo
 * thứ tự trong danh sách (2026-12-16, chủ dự án: "không chọn nhiều được"). Dùng cho bộ lọc, hàng và cột số của Báo cáo động.
 */
export default function AddPicker({ label, options, onAdd, searchHint = "Tìm…" }: { label: string; options: { id: string; label: string }[]; onAdd: (ids: string[]) => void; searchHint?: string }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const box = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const pos = usePopupPos(btn, open, 288);
  const close = () => {
    setOpen(false);
    setQ("");
    setPicked([]);
  };
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) close();
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);
  const key = fold(q.trim());
  const shown = key ? options.filter((o) => fold(o.label).includes(key)) : options;
  const shownOn = shown.filter((o) => picked.includes(o.id)).length;
  const allOn = shown.length > 0 && shownOn === shown.length;
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const toggleAll = () => {
    const ids = shown.map((o) => o.id);
    setPicked((p) => (allOn ? p.filter((x) => !ids.includes(x)) : [...new Set([...p, ...ids])]));
  };
  const add = () => {
    const ids = options.map((o) => o.id).filter((id) => picked.includes(id));
    if (ids.length) onAdd(ids);
    close();
  };
  return (
    <div ref={box} className="relative inline-block">
      <button ref={btn} type="button" disabled={!options.length} onClick={() => (open ? close() : setOpen(true))} className="flex h-8 items-center gap-1.5 rounded-md border border-dashed border-blue-400 bg-white px-2.5 text-sm font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-50">
        <Plus className="h-4 w-4" /> {label}
      </button>
      {open && (
        <div style={pos} className="z-50 rounded-lg border border-slate-200 bg-white p-2 shadow-lg" data-testid="add-picker-popup">
          <label className="mb-1 flex h-8 items-center gap-2 rounded-md border border-slate-200 px-2 text-sm focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100">
            <Search className="h-4 w-4 shrink-0 text-slate-400" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && picked.length) {
                  e.preventDefault();
                  add();
                }
              }}
              placeholder={searchHint}
              className="w-full bg-transparent outline-none placeholder:text-slate-400"
              autoFocus
            />
          </label>
          <button type="button" onClick={toggleAll} disabled={shown.length === 0} className="mb-1 flex w-full items-center gap-2 rounded border-b border-slate-100 px-2 py-1.5 text-left text-sm font-semibold hover:bg-slate-50 disabled:opacity-40">
            <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${shownOn ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 bg-white"}`}>
              {allOn ? <Check className="h-3 w-3" /> : shownOn ? <Minus className="h-3 w-3" /> : null}
            </span>
            Tất cả{key ? " (đang hiện)" : ""}
          </button>
          <div className="max-h-64 overflow-y-auto">
            {shown.length === 0 && <div className="px-2 py-2 text-xs text-slate-400">Không có mục nào khớp.</div>}
            {shown.map((o) => {
              const on = picked.includes(o.id);
              return (
                <button key={o.id} type="button" onClick={() => toggle(o.id)} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-slate-50">
                  <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${on ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 bg-white"}`}>{on && <Check className="h-3 w-3" />}</span>
                  {o.label}
                </button>
              );
            })}
          </div>
          <div className="mt-1 flex items-center justify-end gap-2 border-t border-slate-100 pt-2">
            <button type="button" onClick={close} className="h-7 rounded-md px-2.5 text-xs text-slate-600 hover:bg-slate-100">Đóng</button>
            <button type="button" onClick={add} disabled={!picked.length} className="h-7 rounded-md bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-40">
              Thêm{picked.length ? ` ${picked.length} mục` : ""}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
