import { useEffect, useState } from "react";
import { GripVertical, Plus, Trash2 } from "lucide-react";
import { Pick } from "../sheet/SheetSourcesPanel";
import { conveyorService } from "./conveyorService";
import { BY_LABEL, isTripBy, TRIP_BY_LABEL, type By, type ChiTieuSheet, type Cond, type Measure } from "./chiTieuLogic";

/** Các món dùng chung của khung sửa báo cáo Chỉ tiêu / Báo cáo động. */
export const select = "h-7 rounded border bg-white px-1 text-xs";
export const input = "h-7 rounded border bg-white px-1.5 text-xs";
export const smallBtn = "inline-flex items-center gap-1 rounded border border-dashed px-2 py-1 text-xs font-semibold border-blue-400 text-blue-700 hover:bg-blue-50";
export const MEASURE_LABEL: Record<Measure, string> = { m3: "Khối lượng m³", ton: "Khối lượng tấn", tkm: "Tkm", trips: "Số chuyến", km: "Cung độ TB (Tkm ÷ tấn)" };
let seq = 0;
export const newId = (p: string) => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`;

/** Danh sách đơn vị (phòng ban) — tải một lần cho cả trang. */
let unitsCache: { code: string; name: string }[] | null = null;
export function useUnits() {
  const [units, setUnits] = useState(unitsCache ?? []);
  useEffect(() => {
    if (unitsCache) return;
    let live = true;
    conveyorService.targetUnits().then((u) => { unitsCache = u; if (live) setUnits(u); }).catch(() => undefined);
    return () => { live = false; };
  }, []);
  return units;
}

/** Giá trị chọn được của một danh mục / trường lọc. */
export function optionsForBy(by: By, units: { code: string; name: string }[], sheet: ChiTieuSheet): { value: string; label: string }[] {
  const raw = (list: string[]) => list.map((v) => ({ value: v, label: v || "(trống)" }));
  if (by === "exc" || by === "veh") return units.map((u) => ({ value: u.code, label: `${u.code} — ${u.name}` }));
  if (by === "area") return raw(sheet.options.areas);
  if (by === "cargo") return raw(sheet.options.cargos);
  if (by === "loading") return raw(sheet.options.loadings);
  if (by === "unloading") return raw(sheet.options.unloadings);
  if (isTripBy(by)) return raw(sheet.options.trip[by] ?? []);
  return raw(sheet.options.products);
}

/** Kéo thả đổi thứ tự trong danh sách: tay nắm (GripVertical) để kéo, cả khối là vùng thả. */
export function useReorder() {
  const [drag, setDrag] = useState<{ list: string; from: number } | null>(null);
  const [over, setOver] = useState<{ list: string; index: number } | null>(null);
  const end = () => { setDrag(null); setOver(null); };
  const handle = (list: string, index: number) => ({
    draggable: true,
    onDragStart: (e: React.DragEvent<HTMLElement>) => {
      setDrag({ list, from: index });
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", `${list}:${index}`);
      const box = e.currentTarget.closest("[data-reorder]");
      if (box) e.dataTransfer.setDragImage(box, 12, 12);
    },
    onDragEnd: end,
  });
  const zone = (list: string, index: number, onMove: (from: number, to: number) => void) => ({
    "data-reorder": "",
    onDragOver: (e: React.DragEvent<HTMLElement>) => {
      if (drag?.list !== list) return;
      e.preventDefault();
      if (over?.list !== list || over.index !== index) setOver({ list, index });
    },
    onDrop: (e: React.DragEvent<HTMLElement>) => {
      if (drag?.list !== list) return;
      e.preventDefault();
      if (drag.from !== index) onMove(drag.from, index);
      end();
    },
  });
  /** gạch xanh ở vị trí sẽ thả: trên khối đích khi kéo lên, dưới khối đích khi kéo xuống */
  const mark = (list: string, index: number) =>
    drag && over?.list === list && over.index === index && drag.from !== index ? (drag.from > index ? "shadow-[0_-2px_0_0_#2563eb]" : "shadow-[0_2px_0_0_#2563eb]") : "";
  return { handle, zone, mark, dragging: (list: string, index: number) => drag?.list === list && drag.from === index };
}
export const Grip = ({ props, title }: { props: object; title: string }) => (
  <span {...props} title={title} aria-label={title} role="button" className="cursor-grab touch-none rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 active:cursor-grabbing">
    <GripVertical className="h-4 w-4" />
  </span>
);
export const reorder = <T,>(list: T[], from: number, to: number): T[] => {
  const next = [...list];
  const [it] = next.splice(from, 1);
  next.splice(to, 0, it);
  return next;
};

/** Danh sách bộ lọc: mỗi hàng chọn danh mục / trường lọc của bảng Báo chuyến bằng combo rồi chọn giá trị. */
export function CondList({ conds, onChange, optionsFor, testId }: { conds: Cond[]; onChange: (next: Cond[]) => void; optionsFor: (by: By) => { value: string; label: string }[]; testId: string }) {
  return (
    <div className="w-full space-y-1" data-testid={testId}>
      {conds.map((c, ci) => {
        const setCond = (patch: Partial<Cond>) => onChange(conds.map((x, xi) => (xi === ci ? { ...x, ...patch } : x)));
        return (
          <div key={ci} className="flex flex-wrap items-center gap-1">
            <select className={select} aria-label="Lọc theo" value={c.by} onChange={(e) => setCond({ by: e.target.value as By, values: [] })}>
              <optgroup label="Danh mục">
                {(Object.keys(BY_LABEL) as By[]).filter((b) => !isTripBy(b)).map((b) => <option key={b} value={b}>{BY_LABEL[b]}</option>)}
              </optgroup>
              <optgroup label="Trường lọc của bảng Báo chuyến">
                {(Object.keys(TRIP_BY_LABEL) as By[]).map((b) => <option key={b} value={b}>{BY_LABEL[b]}</option>)}
              </optgroup>
            </select>
            <Pick title="Giá trị" options={optionsFor(c.by)} selected={c.values} onChange={(v) => setCond({ values: v })} />
            <button type="button" title="Bỏ bộ lọc này" className="rounded p-1 text-red-500 hover:bg-red-50" onClick={() => onChange(conds.filter((_, xi) => xi !== ci))}><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
        );
      })}
      <button type="button" className={smallBtn} onClick={() => onChange([...conds, { by: conds.some((x) => x.by === "exc") ? "cargo" : "exc", values: [] }])}>
        <Plus className="h-3.5 w-3.5" /> Thêm bộ lọc
      </button>
    </div>
  );
}

/** Tóm tắt bộ lọc cho dòng chữ gọn. */
export const condSummary = (conds: Cond[]): string => {
  const parts = conds.filter((c) => c.values.length).map((c) => `${BY_LABEL[c.by]}: ${c.values.join(", ")}`);
  return parts.length ? parts.join(" · ") : "Không lọc (lấy tất cả)";
};
