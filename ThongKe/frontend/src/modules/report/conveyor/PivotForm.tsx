import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search, Trash2 } from "lucide-react";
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

/** Bỏ dấu + chữ thường để tìm trường không cần gõ dấu. */
const fold = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();

const AREA = "space-y-1.5 rounded border p-2";
const AREA_TITLE = "font-semibold";
const CHIP = "flex items-center gap-1 rounded border bg-white px-1 py-0.5";

/**
 * Khung sửa Báo cáo động — giống ngăn "PivotTable Fields" của Excel (2026-12-14): một danh sách TRƯỜNG có ô tick + ô tìm kiếm;
 * tick trường chữ → thành HÀNG (chia dòng), bấm "Lọc" nếu chỉ muốn bớt dữ liệu; tick cột số → được CỘNG. Bên dưới là ba vùng
 * Lọc / Hàng / Giá trị cho thấy đang chọn gì (kéo để đổi thứ tự).
 */
export default function PivotForm({ doc, edit }: { doc: ConveyorDoc; edit: (patch: Partial<ConveyorDoc>) => void; year?: number; month?: number }) {
  const fields = usePivotFields();
  const cfg = cleanPivot(doc.layout);
  const set = (patch: Partial<PivotConfig>) => edit({ layout: { ...cfg, ...patch } });
  const reo = useReorder();
  const [q, setQ] = useState("");
  const dims = fields?.dims ?? [];
  const measures = fields?.measures ?? [];
  const filterIds = Object.keys(cfg.filters);
  const dimLabel = (id: string) => dims.find((d) => d.id === id)?.label ?? id;
  const measureLabel = (id: string) => measures.find((m) => m.id === id)?.label ?? id;
  const match = (label: string) => !q.trim() || fold(label).includes(fold(q.trim()));

  const dropFilter = (id: string) => { const { [id]: _drop, ...rest } = cfg.filters; return rest; };
  const toggleDim = (id: string) => {
    if (cfg.rows.includes(id) || id in cfg.filters) set({ rows: cfg.rows.filter((x) => x !== id), filters: dropFilter(id) });
    else set({ rows: [...cfg.rows, id] });
  };
  const moveDim = (id: string, to: "rows" | "filter") => {
    if (to === "rows") set({ rows: cfg.rows.includes(id) ? cfg.rows : [...cfg.rows, id], filters: dropFilter(id) });
    else set({ rows: cfg.rows.filter((x) => x !== id), filters: { ...cfg.filters, [id]: cfg.filters[id] ?? [] } });
  };
  const toggleMeasure = (id: string) => set({ measures: cfg.measures.includes(id) ? cfg.measures.filter((x) => x !== id) : [...cfg.measures, id] });

  const modeBtn = (on: boolean) => `px-1.5 py-0.5 text-[11px] ${on ? "bg-blue-600 text-white" : "bg-white text-gray-600 hover:bg-blue-50"}`;
  const shownDims = dims.filter((d) => match(d.label));
  const shownMeasures = measures.filter((m) => match(m.label));

  return (
    <div className="space-y-3 text-xs" data-testid="pivot-form">
      <section className={AREA}>
        <div className={AREA_TITLE}>Chọn trường đưa vào báo cáo</div>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-1.5 h-3.5 w-3.5 text-gray-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm trường…" aria-label="Tìm trường" className="h-7 w-full rounded border bg-white pl-7 pr-2 text-xs" />
        </div>
        <div className="max-h-72 overflow-y-auto rounded border bg-white" data-testid="pivot-field-list">
          {shownDims.length > 0 && <div className="sticky top-0 bg-slate-100 px-2 py-1 font-semibold text-slate-700">Trường chữ — chia dòng hoặc lọc</div>}
          {shownDims.map((d) => {
            const inRows = cfg.rows.includes(d.id);
            const inFilter = d.id in cfg.filters;
            return (
              <div key={d.id} className="flex items-center gap-2 border-t px-2 py-1 hover:bg-blue-50/50" data-testid={`pivot-dim-${d.id}`}>
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                  <input type="checkbox" className="h-3.5 w-3.5 accent-blue-600" checked={inRows || inFilter} onChange={() => toggleDim(d.id)} />
                  <span className="truncate">{d.label}</span>
                </label>
                {(inRows || inFilter) && (
                  <span className="inline-flex overflow-hidden rounded border border-blue-300">
                    <button type="button" className={modeBtn(inRows)} onClick={() => moveDim(d.id, "rows")} title="Chia thành từng dòng của bảng">Hàng</button>
                    <button type="button" className={modeBtn(inFilter)} onClick={() => moveDim(d.id, "filter")} title="Chỉ lấy những chuyến có giá trị đã chọn">Lọc</button>
                  </span>
                )}
              </div>
            );
          })}
          {shownMeasures.length > 0 && <div className="sticky top-0 border-t bg-slate-100 px-2 py-1 font-semibold text-slate-700">Cột số — được cộng</div>}
          {shownMeasures.map((m) => (
            <label key={m.id} className="flex cursor-pointer items-center gap-2 border-t px-2 py-1 hover:bg-blue-50/50" data-testid={`pivot-measure-pick-${m.id}`}>
              <input type="checkbox" className="h-3.5 w-3.5 accent-blue-600" checked={cfg.measures.includes(m.id)} onChange={() => toggleMeasure(m.id)} />
              <span className="truncate">{m.label}</span>
            </label>
          ))}
          {!shownDims.length && !shownMeasures.length && <div className="px-2 py-3 text-center text-gray-400">{fields ? "Không có trường nào khớp" : "Đang tải danh sách trường…"}</div>}
        </div>
        <div className="text-[11px] text-gray-500">
          Tick trường chữ → thành <b>Hàng</b> (mỗi giá trị một dòng); bấm <b>Lọc</b> nếu chỉ muốn bớt dữ liệu. Tick cột số → được cộng vào bảng. Giống ngăn PivotTable Fields của Excel.
        </div>
      </section>

      <div className="rounded border border-blue-200 bg-blue-50/60 px-2 py-1.5 text-[11px] text-blue-900">
        {filterIds.length === 0 ? "Chưa có bộ lọc." : `Đang lọc theo: ${filterIds.map(dimLabel).join(", ")}.`} Bộ lọc nằm ở thanh phía trên bảng (cạnh nút Lưu) — bấm vào từng ô để chọn giá trị, hoặc <b>+ Thêm bộ lọc</b>.
      </div>

      <section className={AREA}>
        <div className={AREA_TITLE}>Hàng — chia nhóm thành từng dòng (kéo để đổi thứ tự lồng nhau)</div>
        {cfg.rows.length === 0 && <div className="text-[11px] text-gray-400">Chưa có hàng — bảng chỉ có 1 dòng tổng cộng.</div>}
        {cfg.rows.map((id, i) => (
          <div key={id} {...reo.zone("rows", i, (a, b) => set({ rows: reorder(cfg.rows, a, b) }))} className={`${CHIP} ${reo.mark("rows", i)} ${reo.dragging("rows", i) ? "opacity-40" : ""}`} data-testid={`pivot-row-${id}`}>
            <Grip props={reo.handle("rows", i)} title="Kéo để đổi thứ tự" />
            <span className="w-4 text-gray-400">{i + 1}</span>
            <span className="flex-1 truncate">{dimLabel(id)}</span>
            <button type="button" title="Bỏ trường này" className="rounded p-1 text-red-500 hover:bg-red-50" onClick={() => set({ rows: cfg.rows.filter((_, xi) => xi !== i) })}><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
        ))}
        <div className="text-[11px] text-gray-500">Ví dụ: hàng 1 = <b>Máy xúc</b>, hàng 2 = <b>Chủng loại hàng</b> → mỗi máy xúc một nhóm, bên trong chia tiếp theo loại hàng, cuối nhóm có dòng "Tổng …", cuối bảng có "Tổng cộng".</div>
      </section>

      <section className={AREA}>
        <div className={AREA_TITLE}>Giá trị — cột số liệu (kéo để đổi thứ tự)</div>
        {cfg.measures.length === 0 && <div className="text-[11px] text-gray-400">Chưa chọn cột số nào.</div>}
        {cfg.measures.map((id, i) => (
          <div key={id} {...reo.zone("measures", i, (a, b) => set({ measures: reorder(cfg.measures, a, b) }))} className={`${CHIP} ${reo.mark("measures", i)} ${reo.dragging("measures", i) ? "opacity-40" : ""}`} data-testid={`pivot-measure-${id}`}>
            <Grip props={reo.handle("measures", i)} title="Kéo để đổi thứ tự" />
            <span className="flex-1 truncate">{measureLabel(id)}</span>
            <button type="button" title="Bỏ cột này" className="rounded p-1 text-red-500 hover:bg-red-50" onClick={() => set({ measures: cfg.measures.filter((_, xi) => xi !== i) })}><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
        ))}
      </section>
      <div className="text-[11px] text-gray-500">Tiêu đề, thông tin đầu trang và người ký sửa ở các mục bên dưới.</div>
    </div>
  );
}
export type { PivotFields };
