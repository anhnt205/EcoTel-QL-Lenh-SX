import { Trash2 } from "lucide-react";
import AddPicker from "./AddPicker";
import { ValueFilter } from "./DynamicFilterBar";
import { Grip, reorder, useReorder } from "./chiTieuControls";
import type { ConveyorDoc } from "./conveyorLogic";
import { cleanPivot, DYNAMIC_HIDDEN_DIMS, type PivotConfig, type PivotFields } from "./dynamicLogic";
import { usePivotFields } from "./pivotFields";

export { usePivotFields };

const BLOCK = "space-y-1.5 rounded border p-2";
const CHIP = "flex items-center gap-1 rounded border bg-white px-1 py-0.5";

/**
 * Khung thiết kế Báo cáo động — chỉ 2 việc (2026-12-14, "tôi cần dễ sử dụng"): chọn DỮ LIỆU (trường chia dòng, kèm chọn giá trị
 * "Tất cả" hoặc từng giá trị) và SỐ LIỆU (cột số, đúng các cột của bảng Thống kê sản lượng). Tháng và bộ lọc thêm nằm ở thanh phía
 * trên bảng. Mỗi khối là danh sách mục đã chọn + nút "+ Thêm"; kéo để đổi thứ tự.
 */
export default function PivotForm({ doc, edit, year, month }: { doc: ConveyorDoc; edit: (patch: Partial<ConveyorDoc>) => void; year: number; month: number }) {
  const fields = usePivotFields();
  const cfg = cleanPivot(doc.layout);
  const set = (patch: Partial<PivotConfig>) => edit({ layout: { ...cfg, ...patch } });
  const reo = useReorder();
  const allDims = fields?.dims ?? [];
  const dims = allDims.filter((d) => !DYNAMIC_HIDDEN_DIMS.includes(d.id)); // chủng loại hàng đổ theo mã (2026-12-23)
  const measures = fields?.measures ?? [];
  const dimLabel = (id: string) => allDims.find((d) => d.id === id)?.label ?? id;
  const measureLabel = (id: string) => measures.find((m) => m.id === id)?.label ?? id;
  const dropFilter = (id: string) => { const { [id]: _drop, ...rest } = cfg.filters; return rest; };

  return (
    <div className="space-y-3 text-xs" data-testid="pivot-form">
      <section className={BLOCK}>
        <div className="font-semibold">Dữ liệu <span className="font-normal text-gray-500">(báo cáo lọc theo dữ liệu)</span></div>
        <div className="text-[11px] text-gray-500">Mỗi giá trị một dòng; trường trên cùng là nhóm ngoài. Bên phải mỗi trường: chọn <b>Tất cả</b> hoặc từng giá trị (vd Máy xúc P19, P20…).</div>
        {cfg.rows.map((id, i) => (
          <div key={id} {...reo.zone("rows", i, (a, b) => set({ rows: reorder(cfg.rows, a, b) }))} className={`${CHIP} ${reo.mark("rows", i)} ${reo.dragging("rows", i) ? "opacity-40" : ""}`} data-testid={`pivot-row-${id}`}>
            <Grip props={reo.handle("rows", i)} title="Kéo để đổi thứ tự" />
            <span className="w-4 text-gray-400">{i + 1}</span>
            <span className="flex-1 truncate">{dimLabel(id)}</span>
            <ValueFilter id={id} label={dimLabel(id)} cfg={cfg} year={year} month={month} set={(filters) => set({ filters })} compact />
            <button type="button" title="Bỏ" className="rounded p-1 text-red-500 hover:bg-red-50" onClick={() => set({ rows: cfg.rows.filter((_, xi) => xi !== i), filters: dropFilter(id) })}><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
        ))}
        <AddPicker label="Thêm dữ liệu" searchHint="Tìm trường…" options={dims.filter((d) => !cfg.rows.includes(d.id))} onAdd={(ids) => set({ rows: [...cfg.rows, ...ids] })} />
      </section>

      <section className={BLOCK}>
        <div className="font-semibold">Số liệu <span className="font-normal text-gray-500">(báo cáo lọc theo số liệu)</span></div>
        <div className="text-[11px] text-gray-500">Các cột số của bảng Thống kê sản lượng; được cộng theo từng dòng. Kéo để đổi thứ tự.</div>
        {cfg.measures.map((id, i) => (
          <div key={id} {...reo.zone("measures", i, (a, b) => set({ measures: reorder(cfg.measures, a, b) }))} className={`${CHIP} ${reo.mark("measures", i)} ${reo.dragging("measures", i) ? "opacity-40" : ""}`} data-testid={`pivot-measure-${id}`}>
            <Grip props={reo.handle("measures", i)} title="Kéo để đổi thứ tự" />
            <span className="flex-1 truncate">{measureLabel(id)}</span>
            <button type="button" title="Bỏ" className="rounded p-1 text-red-500 hover:bg-red-50" onClick={() => set({ measures: cfg.measures.filter((_, xi) => xi !== i) })}><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
        ))}
        <AddPicker label="Thêm số liệu" searchHint="Tìm cột số…" options={measures.filter((m) => !cfg.measures.includes(m.id))} onAdd={(ids) => set({ measures: [...cfg.measures, ...ids] })} />
      </section>
      <div className="text-[11px] text-gray-500">Chọn nhiều tháng, hoặc lọc theo trường khác: dùng thanh phía trên bảng.</div>
    </div>
  );
}
export type { PivotFields };
