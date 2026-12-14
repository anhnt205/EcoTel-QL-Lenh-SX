import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import AddPicker from "./AddPicker";
import ListFilter from "./ListFilter";
import { conveyorService } from "./conveyorService";
import type { ConveyorDoc } from "./conveyorLogic";
import { cleanPivot, type PivotConfig } from "./dynamicLogic";
import { usePivotFields } from "./PivotForm";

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
      <AddPicker label="Thêm bộ lọc" searchHint="Tìm trường…" options={dims.filter((d) => !ids.includes(d.id))} onAdd={(id) => set({ ...cfg.filters, [id]: [] })} />
    </>
  );
}
