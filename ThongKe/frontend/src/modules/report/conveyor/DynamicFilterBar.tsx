import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import AddPicker from "./AddPicker";
import ListFilter from "./ListFilter";
import { conveyorService } from "./conveyorService";
import type { ConveyorDoc } from "./conveyorLogic";
import { cleanPivot, DYNAMIC_HIDDEN_DIMS, type PivotConfig } from "./dynamicLogic";
import { usePivotFields } from "./pivotFields";

/**
 * Bộ chọn giá trị của MỘT trường: "Tất cả" hoặc tick từng giá trị (vd Máy xúc → P19, P20…). Danh sách giá trị thu hẹp theo các bộ lọc KHÁC
 * và theo các tháng đang chọn. `compact` = nút gọn dùng ngay trong khung thiết kế bên trái; không compact = ô lọc trên thanh phía trên bảng.
 */
export function ValueFilter({ id, label, cfg, year, month, set, compact, onRemove, keepEmpty }: { id: string; label: string; cfg: PivotConfig; year: number; month: number; set: (f: Record<string, string[]>) => void; compact?: boolean; onRemove?: () => void; /** giữ khoá khi chọn "Tất cả" (ô lọc riêng phải còn trên thanh) */ keepEmpty?: boolean }) {
  const others = Object.fromEntries(Object.entries(cfg.filters).filter(([k]) => k !== id));
  const selected = cfg.filters[id] ?? [];
  const q = useQuery({
    queryKey: ["report-documents", "pivot-values", year, month, JSON.stringify(cfg.months ?? []), id, JSON.stringify(others)],
    queryFn: () => conveyorService.dynamicValues(year, month, id, others, cfg.months),
    staleTime: 60_000,
    placeholderData: (prev) => prev,
  });
  const values = [...new Set([...(q.data ?? []), ...selected])];
  const options = values.map((v) => ({ value: v, label: v || "(trống)" }));
  // lưu "các giá trị được lấy"; chọn hết hoặc bỏ hết = không lọc (lấy tất cả)
  const hidden = selected.length ? values.filter((v) => !selected.includes(v)) : [];
  const onChange = (hid: string[]) => {
    const sel = values.filter((v) => !hid.includes(v));
    const next = { ...cfg.filters };
    if (sel.length === values.length || sel.length === 0) { if (keepEmpty) next[id] = []; else delete next[id]; }
    else next[id] = sel;
    set(next);
  };
  return (
    <div className="inline-flex items-center gap-0.5" data-testid={`pivot-filter-${id}`}>
      <ListFilter title={label} options={options} hidden={hidden} onChange={onChange} compact={compact} alignRight={compact} hint={`Chọn ${label.toLowerCase()} lấy vào báo cáo (Tất cả = không lọc)`} />
      {onRemove && <button type="button" title="Bỏ bộ lọc này" aria-label={`Bỏ bộ lọc ${label}`} onClick={onRemove} className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"><X className="h-3.5 w-3.5" /></button>}
    </div>
  );
}

/** Chọn nhiều tháng của năm đang xem (không chọn = chỉ tháng đang xem). */
export function MonthFilter({ cfg, month, edit }: { cfg: PivotConfig; month: number; edit: (months: number[]) => void }) {
  const selected = cfg.months && cfg.months.length ? cfg.months : [month];
  const all = Array.from({ length: 12 }, (_, i) => i + 1);
  const options = all.map((m) => ({ value: String(m), label: `Tháng ${m}` }));
  const hidden = all.filter((m) => !selected.includes(m)).map(String);
  return (
    <ListFilter
      title="Tháng"
      options={options}
      hidden={hidden}
      hint="Chọn các tháng của năm đang xem để gộp vào báo cáo"
      onChange={(hid) => {
        const sel = all.filter((m) => !hid.includes(String(m)));
        edit(sel.length === 0 || (sel.length === 1 && sel[0] === month) ? [] : sel);
      }}
    />
  );
}

/** Thanh lọc phía trên bảng: Tháng (chọn nhiều) + các trường lọc không nằm trong "Dữ liệu" + nút thêm. Giá trị của trường "Dữ liệu" chọn ngay ở khung bên trái. */
export default function DynamicFilterBar({ doc, edit, year, month }: { doc: ConveyorDoc; edit: (patch: Partial<ConveyorDoc>) => void; year: number; month: number }) {
  const fields = usePivotFields();
  const cfg = cleanPivot(doc.layout);
  const dims = fields?.dims ?? [];
  const set = (filters: Record<string, string[]>) => edit({ layout: { ...cfg, filters } });
  const viewRainy = (id: string) => cfg.view === "rain" && id === "rainy"; // biểu theo đơn vị: Ngày mưa chọn ở khung bên trái
  const extraIds = Object.keys(cfg.filters).filter((id) => !cfg.rows.includes(id) && !viewRainy(id));
  const addable = dims.filter((d) => !cfg.rows.includes(d.id) && !extraIds.includes(d.id) && !viewRainy(d.id) && !DYNAMIC_HIDDEN_DIMS.includes(d.id));
  const inForm = !!cfg.view && cfg.view !== "table"; // biểu theo đơn vị / bảng chéo: các ô lọc nằm ở khung bên trái (UnitForm), thanh này chỉ chọn tháng
  return (
    <>
      <MonthFilter cfg={cfg} month={month} edit={(months) => { const { months: _old, ...rest } = cfg; edit({ layout: months.length ? { ...rest, months } : rest }); }} />
      {!inForm && extraIds.map((id) => (
        <ValueFilter key={id} id={id} label={dims.find((d) => d.id === id)?.label ?? id} cfg={cfg} year={year} month={month} set={set} keepEmpty onRemove={() => { const { [id]: _drop, ...rest } = cfg.filters; set(rest); }} />
      ))}
      {!inForm && <AddPicker label="Lọc thêm theo trường khác" searchHint="Tìm trường…" options={addable} onAdd={(ids) => set({ ...cfg.filters, ...Object.fromEntries(ids.map((id) => [id, [] as string[]])) })} />}
    </>
  );
}
