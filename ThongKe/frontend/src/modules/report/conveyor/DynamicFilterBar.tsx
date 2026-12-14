import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, Search, X } from "lucide-react";
import ListFilter from "./ListFilter";
import { conveyorService } from "./conveyorService";
import type { ConveyorDoc } from "./conveyorLogic";
import { cleanPivot, type PivotConfig } from "./dynamicLogic";
import { usePivotFields } from "./PivotForm";

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").toLowerCase();

/** Một ô lọc trên thanh phía trên bảng — cùng kiểu "Chủng loại hàng (2/141)" của báo cáo Băng tải; danh sách giá trị thu hẹp theo các bộ lọc KHÁC. */
function FilterChip({ id, label, cfg, year, month, set }: { id: string; label: string; cfg: PivotConfig; year: number; month: number; set: (f: Record<string, string[]>) => void }) {
  const others = Object.fromEntries(Object.entries(cfg.filters).filter(([k]) => k !== id));
  const selected = cfg.filters[id] ?? [];
  const q = useQuery({ queryKey: ["report-documents", "pivot-values", year, month, id, JSON.stringify(others)], queryFn: () => conveyorService.dynamicValues(year, month, id, others), staleTime: 60_000, placeholderData: (prev) => prev });
  const values = [...new Set([...(q.data ?? []), ...selected])];
  const options = values.map((v) => ({ value: v, label: v || "(trống)" }));
  // lưu "các giá trị được lấy"; chọn hết hoặc bỏ hết = không lọc (lấy tất cả)
  const hidden = selected.length ? values.filter((v) => !selected.includes(v)) : [];
  const onChange = (hid: string[]) => {
    const sel = values.filter((v) => !hid.includes(v));
    set({ ...cfg.filters, [id]: sel.length === values.length || sel.length === 0 ? [] : sel });
  };
  const remove = () => { const { [id]: _drop, ...rest } = cfg.filters; set(rest); };
  return (
    <div className="inline-flex items-center gap-0.5" data-testid={`pivot-filter-${id}`}>
      <ListFilter title={label} options={options} hidden={hidden} onChange={onChange} hint={`Chọn ${label.toLowerCase()} lấy vào báo cáo (không chọn = lấy tất cả)`} />
      <button type="button" title="Bỏ bộ lọc này" aria-label={`Bỏ bộ lọc ${label}`} onClick={remove} className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"><X className="h-3.5 w-3.5" /></button>
    </div>
  );
}

/** Nút "+ Thêm bộ lọc": chọn thêm một trường để lọc. */
function AddFilter({ options, onAdd }: { options: { id: string; label: string }[]; onAdd: (id: string) => void }) {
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
    <div ref={box} className="relative">
      <button type="button" disabled={!options.length} onClick={() => setOpen((v) => !v)} className="flex h-8 items-center gap-1.5 rounded-md border border-dashed border-blue-400 bg-white px-2.5 text-sm font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-50">
        <Plus className="h-4 w-4" /> Thêm bộ lọc
      </button>
      {open && (
        <div className="absolute left-0 top-full z-30 mt-1 w-72 rounded-lg border border-slate-200 bg-white p-2 shadow-lg">
          <label className="mb-1 flex h-8 items-center gap-2 rounded-md border border-slate-200 px-2 text-sm focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100">
            <Search className="h-4 w-4 shrink-0 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm trường…" className="w-full bg-transparent outline-none placeholder:text-slate-400" autoFocus />
          </label>
          <div className="max-h-64 overflow-y-auto">
            {shown.length === 0 && <div className="px-2 py-2 text-xs text-slate-400">Không có trường nào khớp.</div>}
            {shown.map((o) => (
              <button key={o.id} type="button" onClick={() => { onAdd(o.id); setOpen(false); setQ(""); }} className="flex w-full items-center rounded px-2 py-1.5 text-left text-sm hover:bg-slate-50">{o.label}</button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** Thanh lọc của Báo cáo động — đặt cạnh các nút trên đầu trang, giống báo cáo Băng tải (2026-12-14). */
export default function DynamicFilterBar({ doc, edit, year, month }: { doc: ConveyorDoc; edit: (patch: Partial<ConveyorDoc>) => void; year: number; month: number }) {
  const fields = usePivotFields();
  const cfg = cleanPivot(doc.layout);
  const dims = fields?.dims ?? [];
  const set = (filters: Record<string, string[]>) => edit({ layout: { ...cfg, filters } });
  const ids = Object.keys(cfg.filters);
  return (
    <>
      {ids.map((id) => <FilterChip key={id} id={id} label={dims.find((d) => d.id === id)?.label ?? id} cfg={cfg} year={year} month={month} set={set} />)}
      <AddFilter options={dims.filter((d) => !ids.includes(d.id))} onAdd={(id) => set({ ...cfg.filters, [id]: [] })} />
    </>
  );
}
