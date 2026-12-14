import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { Pick } from "../sheet/SheetSourcesPanel";
import { Grip, reorder, select, smallBtn, useReorder } from "./chiTieuControls";
import { conveyorService } from "./conveyorService";
import type { ConveyorDoc } from "./conveyorLogic";
import { cleanPivot, fieldsCache, type PivotConfig, type PivotFields } from "./dynamicLogic";

/** Nạp danh sách trường / cột số một lần cho cả trang; bảng dựng nhãn từ cache này. */
export function usePivotFields() {
  const q = useQuery({ queryKey: ["report-documents", "pivot-fields"], queryFn: conveyorService.dynamicFields, staleTime: Infinity });
  useEffect(() => { if (q.data) fieldsCache.value = q.data; }, [q.data]);
  return q.data ?? null;
}

/** Ô chọn giá trị của một trường lọc — danh sách giá trị lấy từ máy chủ theo tháng đang xem. */
function ValuePick({ dim, label, year, month, selected, others, onChange }: { dim: string; label: string; year: number; month: number; selected: string[]; others: Record<string, string[]>; onChange: (v: string[]) => void }) {
  const q = useQuery({ queryKey: ["report-documents", "pivot-values", year, month, dim, JSON.stringify(others)], queryFn: () => conveyorService.dynamicValues(year, month, dim, others), staleTime: 60_000, placeholderData: (prev) => prev });
  const values = [...new Set([...(q.data ?? []), ...selected])];
  return <Pick title={label} options={values.map((v) => ({ value: v, label: v || "(trống)" }))} selected={selected} onChange={onChange} />;
}

/**
 * Khung sửa Báo cáo động kiểu PivotTable (2026-12-13): 1) Bộ lọc — chọn trường (combo box) rồi chọn giá trị lấy;
 * 2) Hàng — các trường gom, kéo thả đổi thứ tự lồng nhau; 3) Cột số liệu — chọn cột số của bảng Thống kê sản lượng để cộng.
 */
export default function PivotForm({ doc, edit, year, month }: { doc: ConveyorDoc; edit: (patch: Partial<ConveyorDoc>) => void; year: number; month: number }) {
  const fields = usePivotFields();
  const cfg = cleanPivot(doc.layout);
  const set = (patch: Partial<PivotConfig>) => edit({ layout: { ...cfg, ...patch } });
  const reo = useReorder();
  const dims = fields?.dims ?? [];
  const measures = fields?.measures ?? [];
  const filterIds = Object.keys(cfg.filters);
  const freeDims = (taken: string[]) => dims.filter((d) => !taken.includes(d.id));
  const setFilterField = (old: string, next: string) => {
    const f: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(cfg.filters)) f[k === old ? next : k] = k === old ? [] : v;
    set({ filters: f });
  };

  return (
    <div className="space-y-3 text-xs" data-testid="pivot-form">
      <section className="space-y-1.5 rounded border p-2">
        <div className="font-semibold">1. Lọc dữ liệu — chỉ lấy những chuyến thoả</div>
        {filterIds.map((id) => (
          <div key={id} className="flex flex-wrap items-center gap-1" data-testid={`pivot-filter-${id}`}>
            <select className={select} aria-label="Trường lọc" value={id} onChange={(e) => setFilterField(id, e.target.value)}>
              {[dims.find((d) => d.id === id) ?? { id, label: id }, ...freeDims(filterIds)].map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
            </select>
            <ValuePick dim={id} label="Giá trị lấy" year={year} month={month} selected={cfg.filters[id]} others={Object.fromEntries(Object.entries(cfg.filters).filter(([k]) => k !== id))} onChange={(v) => set({ filters: { ...cfg.filters, [id]: v } })} />
            <button type="button" title="Bỏ bộ lọc này" className="rounded p-1 text-red-500 hover:bg-red-50" onClick={() => { const { [id]: _drop, ...rest } = cfg.filters; set({ filters: rest }); }}><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
        ))}
        <button type="button" className={smallBtn} disabled={!freeDims(filterIds).length} onClick={() => set({ filters: { ...cfg.filters, [freeDims(filterIds)[0].id]: [] } })}>
          <Plus className="h-3.5 w-3.5" /> Thêm bộ lọc
        </button>
        <div className="text-[11px] text-gray-500">Lọc chỉ để CẮT bớt dữ liệu, không thành cột hay dòng của bảng; mỗi bộ lọc được ghi ở đầu báo cáo. Có thể thêm nhiều bộ lọc cùng lúc — danh sách giá trị của bộ lọc sau chỉ còn những giá trị còn lại sau khi lọc bởi các bộ lọc khác. Không chọn giá trị = lấy tất cả.</div>
      </section>

      <section className="space-y-1.5 rounded border p-2">
        <div className="font-semibold">2. Hàng của bảng — chia nhóm thành từng dòng (kéo để đổi thứ tự lồng nhau)</div>
        {cfg.rows.map((id, i) => (
          <div key={id} {...reo.zone("rows", i, (a, b) => set({ rows: reorder(cfg.rows, a, b) }))} className={`flex items-center gap-1 rounded bg-white py-0.5 ${reo.mark("rows", i)} ${reo.dragging("rows", i) ? "opacity-40" : ""}`} data-testid={`pivot-row-${id}`}>
            <Grip props={reo.handle("rows", i)} title="Kéo để đổi thứ tự" />
            <span className="w-4 text-gray-400">{i + 1}</span>
            <select className={`${select} flex-1`} aria-label="Trường hàng" value={id} onChange={(e) => set({ rows: cfg.rows.map((x, xi) => (xi === i ? e.target.value : x)) })}>
              {[dims.find((d) => d.id === id) ?? { id, label: id }, ...freeDims(cfg.rows)].map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
            </select>
            <button type="button" title="Bỏ trường này" className="rounded p-1 text-red-500 hover:bg-red-50" onClick={() => set({ rows: cfg.rows.filter((_, xi) => xi !== i) })}><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
        ))}
        <button type="button" className={smallBtn} disabled={!freeDims(cfg.rows).length} onClick={() => set({ rows: [...cfg.rows, freeDims(cfg.rows)[0].id] })}>
          <Plus className="h-3.5 w-3.5" /> Thêm trường hàng
        </button>
        <div className="space-y-1 text-[11px] text-gray-500">
          <div>Mỗi giá trị của trường hàng thành MỘT DÒNG trong bảng; số liệu (mục 3) được cộng dồn vào đúng dòng đó. Không chọn trường hàng thì bảng chỉ có 1 dòng tổng.</div>
          <div>Ví dụ: hàng 1 = <b>Máy xúc</b>, hàng 2 = <b>Chủng loại hàng</b> → mỗi máy xúc là một nhóm, bên trong chia tiếp theo loại hàng, cuối nhóm có dòng "Tổng …"; cuối bảng có "Tổng cộng". Muốn xếp theo loại hàng trước, kéo hàng 2 lên trên.</div>
          <div>Khác mục 1: mục 1 chỉ bớt chuyến (không đổi hình dạng bảng); mục 2 quyết định bảng chia dòng thế nào.</div>
        </div>
      </section>

      <section className="space-y-1.5 rounded border p-2">
        <div className="font-semibold">3. Cột số liệu (lấy từ bảng Thống kê sản lượng)</div>
        {cfg.measures.map((id, i) => (
          <div key={id} {...reo.zone("measures", i, (a, b) => set({ measures: reorder(cfg.measures, a, b) }))} className={`flex items-center gap-1 rounded bg-white py-0.5 ${reo.mark("measures", i)} ${reo.dragging("measures", i) ? "opacity-40" : ""}`} data-testid={`pivot-measure-${id}`}>
            <Grip props={reo.handle("measures", i)} title="Kéo để đổi thứ tự" />
            <select className={`${select} flex-1`} aria-label="Cột số" value={id} onChange={(e) => set({ measures: cfg.measures.map((x, xi) => (xi === i ? e.target.value : x)) })}>
              {[measures.find((m) => m.id === id) ?? { id, label: id }, ...measures.filter((m) => !cfg.measures.includes(m.id))].map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </select>
            <button type="button" title="Bỏ cột này" className="rounded p-1 text-red-500 hover:bg-red-50" onClick={() => set({ measures: cfg.measures.filter((_, xi) => xi !== i) })}><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
        ))}
        <button type="button" className={smallBtn} disabled={!measures.some((m) => !cfg.measures.includes(m.id))} onClick={() => set({ measures: [...cfg.measures, measures.find((m) => !cfg.measures.includes(m.id))!.id] })}>
          <Plus className="h-3.5 w-3.5" /> Thêm cột số
        </button>
      </section>
      <div className="text-[11px] text-gray-500">Tiêu đề, thông tin đầu trang và người ký sửa ở các mục bên dưới.{!fields && " (đang tải danh sách trường…)"}</div>
    </div>
  );
}
export type { PivotFields };
