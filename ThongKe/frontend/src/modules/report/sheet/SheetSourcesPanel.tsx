import { ChevronDown, ChevronRight, Copy, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import ListFilter from "../conveyor/ListFilter";
import { optionLabel } from "../conveyor/reportState";
import type { SourceOptions } from "../conveyor/conveyorService";
import { colLetter, type SheetModel } from "./sheetModel";
import { headerLabel, MEASURES, newSourceId, NO_FILTERS, type Measure, type SheetSource, type SourceFilters, type SourcesConfig } from "./sheetSources";

export interface DimensionOptions {
  units: string[];
  products: string[];
  excavators: string[];
  excavatorUnits?: string[];
}

/** Ô lọc "chọn những giá trị lấy vào": danh sách đã chọn rỗng = lấy tất cả. Dùng lại ListFilter (nó lưu phần BỎ CHỌN). */
export function Pick<T extends string | number>({ title, options, selected, onChange }: { title: string; options: { value: T; label: string }[]; selected: T[]; onChange: (v: T[]) => void }) {
  const all = options.map((o) => String(o.value));
  const hidden = selected.length ? all.filter((v) => !selected.map(String).includes(v)) : [];
  return (
    <ListFilter
      title={title}
      options={options.map((o) => ({ value: String(o.value), label: o.label }))}
      hidden={hidden}
      onChange={(hid) => {
        const keep = options.filter((o) => !hid.includes(String(o.value))).map((o) => o.value);
        onChange(keep.length === 0 || keep.length === options.length ? [] : keep);
      }}
    />
  );
}

/**
 * Khung khai nguồn số liệu tự động của báo cáo bảng tính: mỗi nguồn = cột nhận số + chỉ tiêu + bộ lọc; "Nhân bản" để khai nhanh cột kế bên.
 */
export default function SheetSourcesPanel({
  model,
  config,
  onChange,
  options,
  ids,
  loading,
}: {
  model: SheetModel;
  config: SourcesConfig;
  onChange: (next: SourcesConfig) => void;
  options: DimensionOptions;
  ids?: SourceOptions;
  loading?: boolean;
}) {
  const [open, setOpen] = useState(config.items.length > 0);
  const columns = useMemo(() => Array.from({ length: model.cols }, (_, i) => i + 1).map((c) => ({ c, label: `${colLetter(c)} — ${headerLabel(model, c) || "(không có tiêu đề)"}` })), [model]);
  const set = (id: string, patch: Partial<SheetSource>) => onChange({ ...config, items: config.items.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
  const setFilter = (id: string, patch: Partial<SourceFilters>) => onChange({ ...config, items: config.items.map((s) => (s.id === id ? { ...s, filters: { ...s.filters, ...patch } } : s)) });
  const add = () => {
    const last = config.items[config.items.length - 1];
    onChange({ ...config, items: [...config.items, { id: newSourceId(), col: last ? Math.min(model.cols, last.col + 1) : 2, measure: last?.measure ?? "totalM3", filters: last ? { ...last.filters } : { ...NO_FILTERS } }] });
    setOpen(true);
  };
  const copy = (s: SheetSource) => onChange({ ...config, items: [...config.items, { ...s, id: newSourceId(), col: Math.min(model.cols, s.col + 1), filters: { ...s.filters } }] });
  const remove = (id: string) => onChange({ ...config, items: config.items.filter((s) => s.id !== id) });
  const strOpts = (v: string[], empty: string) => v.map((x) => ({ value: x, label: x || empty }));
  const idOpts = (list?: { id: number; code?: string | null; name?: string | null }[]) => (list ?? []).map((o) => ({ value: o.id, label: optionLabel(o as never) }));
  const select = "h-8 rounded border bg-white px-2 text-sm";

  return (
    <div className="text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="flex items-center gap-1 font-semibold text-slate-700" onClick={() => setOpen(!open)}>
          {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />} Số liệu tự động ({config.items.length} cột)
        </button>
        <span className="w-full text-xs text-gray-500">Chọn cột của bảng, chỉ tiêu và bộ lọc — bảng tự điền theo ngày từ kết quả tính sản lượng. Số tự động vẫn gõ đè tay được (bấm vào ô).</span>
        {loading && <span className="text-xs text-blue-700">Đang lấy số liệu…</span>}
        <button type="button" className="flex h-8 items-center gap-1 rounded border border-blue-600 px-2 text-blue-700 hover:bg-blue-50" onClick={add}>
          <Plus className="h-4 w-4" /> Thêm cột số liệu
        </button>
      </div>
      {open && (
        <div className="mt-2 space-y-2">
          <label className="flex items-center gap-1 text-xs text-slate-600">
            Cột chứa số ngày
            <select className={select} value={config.dayCol} onChange={(e) => onChange({ ...config, dayCol: Number(e.target.value) })}>
              {columns.map((x) => (
                <option key={x.c} value={x.c}>{x.label}</option>
              ))}
            </select>
          </label>
          {config.items.length === 0 && <div className="text-xs text-gray-500">Chưa khai cột nào. Bấm "Thêm cột số liệu".</div>}
          {config.items.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center gap-2 rounded border border-slate-200 bg-slate-50 p-2" data-testid="source-item">
              <select className={`${select} max-w-[280px]`} value={s.col} title="Cột nhận số" onChange={(e) => set(s.id, { col: Number(e.target.value) })}>
                {columns.map((x) => (
                  <option key={x.c} value={x.c}>{x.label}</option>
                ))}
              </select>
              <select className={select} value={s.measure} title="Chỉ tiêu" onChange={(e) => set(s.id, { measure: e.target.value as Measure })}>
                {MEASURES.map((m) => (
                  <option key={m.key} value={m.key}>{m.label}</option>
                ))}
              </select>
              <Pick title="PXVT" options={strOpts(options.units, "(chưa có PXVT)")} selected={s.filters.units} onChange={(v) => setFilter(s.id, { units: v })} />
              <Pick title="Đất / Than" options={[{ value: "Đất", label: "Đất" }, { value: "Than", label: "Than" }]} selected={s.filters.classes} onChange={(v) => setFilter(s.id, { classes: v })} />
              <Pick title="Đơn vị (máy xúc)" options={strOpts(options.excavatorUnits ?? [], "(chưa có)")} selected={s.filters.excavatorUnits} onChange={(v) => setFilter(s.id, { excavatorUnits: v })} />
              <Pick title="SPNT" options={strOpts(options.products, "(chưa có)")} selected={s.filters.products} onChange={(v) => setFilter(s.id, { products: v })} />
              <Pick title="Nơi nhận tải" options={idOpts(ids?.loadingPoints)} selected={s.filters.loadingIds} onChange={(v) => setFilter(s.id, { loadingIds: v })} />
              <Pick title="Nơi dỡ tải" options={idOpts(ids?.unloadingPoints)} selected={s.filters.unloadingIds} onChange={(v) => setFilter(s.id, { unloadingIds: v })} />
              <Pick title="Khu vực xúc" options={idOpts(ids?.excavationAreas)} selected={s.filters.areaIds} onChange={(v) => setFilter(s.id, { areaIds: v })} />
              <Pick title="Chủng loại hàng" options={idOpts(ids?.cargoTypes)} selected={s.filters.cargoIds} onChange={(v) => setFilter(s.id, { cargoIds: v })} />
              <label className="flex items-center gap-1 text-xs text-slate-600" title="Chỉ lấy chủng loại hàng có MÃ kết thúc bằng chữ này (vd CN: Nomin.CN, NKSXLĐ_CN…)">
                Mã hàng có đuôi
                <input className="h-8 w-16 rounded border bg-white px-2 text-sm" value={s.filters.cargoSuffix} placeholder="CN" onChange={(e) => setFilter(s.id, { cargoSuffix: e.target.value })} />
              </label>
              <label className="flex items-center gap-1 text-xs text-slate-600" title="Vỉa = nơi nhận tải; chỉ lấy vỉa có MÃ chứa chữ này (vd .PA)">
                Vỉa chứa
                <input className="h-8 w-16 rounded border bg-white px-2 text-sm" value={s.filters.loadingContains} placeholder=".PA" onChange={(e) => setFilter(s.id, { loadingContains: e.target.value })} />
              </label>
              <Pick title="Máy xúc" options={strOpts(options.excavators, "(chưa có)")} selected={s.filters.excavators} onChange={(v) => setFilter(s.id, { excavators: v })} />
              <button type="button" title="Nhân bản sang cột kế bên" className="ml-auto flex h-8 items-center gap-1 rounded border px-2 text-slate-700 hover:bg-white" onClick={() => copy(s)}>
                <Copy className="h-4 w-4" /> Nhân bản
              </button>
              <button type="button" title="Bỏ nguồn này" className="flex h-8 items-center rounded border border-red-300 px-2 text-red-600 hover:bg-red-50" onClick={() => remove(s.id)}>
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
