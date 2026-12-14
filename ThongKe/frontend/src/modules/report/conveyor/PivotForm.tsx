import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import AddPicker from "./AddPicker";
import { Grip, reorder, useReorder } from "./chiTieuControls";
import { conveyorService } from "./conveyorService";
import type { ConveyorDoc } from "./conveyorLogic";
import { cleanPivot, fieldsCache, type PivotConfig, type PivotFields } from "./dynamicLogic";

/** Nạp danh sách trường / cột số một lần cho cả trang; bảng dựng nhãn từ cache này. */
export function usePivotFields() {
  const q = useQuery({ queryKey: ["report-documents", "pivot-fields"], queryFn: conveyorService.dynamicFields, staleTime: Infinity });
  useEffect(() => { if (q.data) fieldsCache.value = q.data; }, [q.data]);
  return q.data ?? null;
}

const BLOCK = "space-y-1.5 rounded border p-2";
const CHIP = "flex items-center gap-1 rounded border bg-white px-1 py-0.5";

/**
 * Khung thiết kế Báo cáo động — chỉ 2 việc (2026-12-14, "tôi cần dễ sử dụng"): chọn trường chia DÒNG và chọn CỘT SỐ.
 * Bộ lọc nằm ở thanh phía trên bảng. Mỗi khối là danh sách ngắn các mục đã chọn + một nút "+ Thêm"; kéo để đổi thứ tự.
 */
export default function PivotForm({ doc, edit }: { doc: ConveyorDoc; edit: (patch: Partial<ConveyorDoc>) => void; year?: number; month?: number }) {
  const fields = usePivotFields();
  const cfg = cleanPivot(doc.layout);
  const set = (patch: Partial<PivotConfig>) => edit({ layout: { ...cfg, ...patch } });
  const reo = useReorder();
  const dims = fields?.dims ?? [];
  const measures = fields?.measures ?? [];
  const dimLabel = (id: string) => dims.find((d) => d.id === id)?.label ?? id;
  const measureLabel = (id: string) => measures.find((m) => m.id === id)?.label ?? id;

  return (
    <div className="space-y-3 text-xs" data-testid="pivot-form">
      <section className={BLOCK}>
        <div className="font-semibold">Chia dòng theo</div>
        <div className="text-[11px] text-gray-500">Mỗi giá trị một dòng; trường trên cùng là nhóm ngoài. Kéo để đổi thứ tự.</div>
        {cfg.rows.map((id, i) => (
          <div key={id} {...reo.zone("rows", i, (a, b) => set({ rows: reorder(cfg.rows, a, b) }))} className={`${CHIP} ${reo.mark("rows", i)} ${reo.dragging("rows", i) ? "opacity-40" : ""}`} data-testid={`pivot-row-${id}`}>
            <Grip props={reo.handle("rows", i)} title="Kéo để đổi thứ tự" />
            <span className="w-4 text-gray-400">{i + 1}</span>
            <span className="flex-1 truncate">{dimLabel(id)}</span>
            <button type="button" title="Bỏ" className="rounded p-1 text-red-500 hover:bg-red-50" onClick={() => set({ rows: cfg.rows.filter((_, xi) => xi !== i) })}><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
        ))}
        <AddPicker label="Thêm trường chia dòng" searchHint="Tìm trường…" options={dims.filter((d) => !cfg.rows.includes(d.id))} onAdd={(id) => set({ rows: [...cfg.rows, id] })} />
      </section>

      <section className={BLOCK}>
        <div className="font-semibold">Cột số liệu</div>
        <div className="text-[11px] text-gray-500">Được cộng theo từng dòng. Kéo để đổi thứ tự.</div>
        {cfg.measures.map((id, i) => (
          <div key={id} {...reo.zone("measures", i, (a, b) => set({ measures: reorder(cfg.measures, a, b) }))} className={`${CHIP} ${reo.mark("measures", i)} ${reo.dragging("measures", i) ? "opacity-40" : ""}`} data-testid={`pivot-measure-${id}`}>
            <Grip props={reo.handle("measures", i)} title="Kéo để đổi thứ tự" />
            <span className="flex-1 truncate">{measureLabel(id)}</span>
            <button type="button" title="Bỏ" className="rounded p-1 text-red-500 hover:bg-red-50" onClick={() => set({ measures: cfg.measures.filter((_, xi) => xi !== i) })}><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
        ))}
        <AddPicker label="Thêm cột số" searchHint="Tìm cột số…" options={measures.filter((m) => !cfg.measures.includes(m.id))} onAdd={(id) => set({ measures: [...cfg.measures, id] })} />
      </section>
      <div className="text-[11px] text-gray-500">Muốn lọc dữ liệu: dùng <b>+ Thêm bộ lọc</b> ở thanh phía trên bảng.</div>
    </div>
  );
}
export type { PivotFields };
