import { ChevronDown, ChevronRight, Copy, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import AddPicker from "../conveyor/AddPicker";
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
export function Pick<T extends string | number>({ title, options, selected, onChange, compact }: { title: string; options: { value: T; label: string }[]; selected: T[]; onChange: (v: T[]) => void; compact?: boolean }) {
  const all = options.map((o) => String(o.value));
  const hidden = selected.length ? all.filter((v) => !selected.map(String).includes(v)) : [];
  return (
    <ListFilter
      title={title}
      compact={compact}
      options={options.map((o) => ({ value: String(o.value), label: o.label }))}
      hidden={hidden}
      onChange={(hid) => {
        const keep = options.filter((o) => !hid.includes(String(o.value))).map((o) => o.value);
        onChange(keep.length === 0 || keep.length === options.length ? [] : keep);
      }}
    />
  );
}

/** Một bộ lọc của nguồn số liệu: danh sách chọn giá trị, hoặc ô gõ chữ (mã chứa / kết thúc bằng…). */
type FilterDef =
  | { id: string; label: string; kind: "list"; options: { value: string | number; label: string }[]; get: (f: SourceFilters) => (string | number)[]; set: (v: never[]) => Partial<SourceFilters> }
  | { id: string; label: string; kind: "text"; hint: string; placeholder: string; get: (f: SourceFilters) => string; set: (v: string) => Partial<SourceFilters> };

/**
 * Khung số liệu tự động của báo cáo bảng tính — trình bày như Báo cáo động (2026-12-17, "bạn để phần lọc dễ hiểu như này"): mỗi CỘNG của bảng là một
 * thẻ: cột nhận số + chỉ tiêu, rồi danh sách "Dữ liệu (lọc)" — mỗi dòng một trường kèm nút Tất cả / n/m; "+ Thêm dữ liệu" để thêm trường lọc. Chỉ hiện
 * các trường đang lọc, không dàn hết 10 ô lọc ra như trước.
 */
export default function SheetSourcesPanel({
  model,
  config,
  onChange,
  options,
  ids,
  loading,
  fixed,
  onReset,
  readOnly,
}: {
  model: SheetModel;
  config: SourcesConfig;
  onChange: (next: SourcesConfig) => void;
  options: DimensionOptions;
  ids?: SourceOptions;
  loading?: boolean;
  /** tờ có nguồn khai sẵn: CHỈ HIỂN THỊ cấu thành dữ liệu của từng cột (chủ dự án 2026-12-22: "hiển thị ra để user biết cấu thành dữ liệu là được") — không thêm / bỏ / đổi gì */
  fixed?: boolean;
  /** tờ theo mẫu: trả bộ lọc các cột về mặc định của mẫu */
  onReset?: () => void;
  /** chỉ xem (PA: cột tự sinh, lọc bằng ô Đơn vị / Máy xúc phía trên) */
  readOnly?: boolean;
}) {
  const [open, setOpen] = useState(config.items.some((s) => s.row == null));
  // trường lọc người dùng vừa thêm nhưng chưa chọn giá trị (vẫn hiện dòng để chọn)
  const [added, setAdded] = useState<Record<string, string[]>>({});
  const columns = useMemo(() => Array.from({ length: model.cols }, (_, i) => i + 1).map((c) => ({ c, label: `${colLetter(c)} — ${headerLabel(model, c) || "(không có tiêu đề)"}` })), [model]);
  const set = (id: string, patch: Partial<SheetSource>) => onChange({ ...config, items: config.items.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
  const setFilter = (id: string, patch: Partial<SourceFilters>) => onChange({ ...config, items: config.items.map((s) => (s.id === id ? { ...s, filters: { ...s.filters, ...patch } } : s)) });
  const add = () => {
    const last = config.items[config.items.length - 1];
    onChange({ ...config, items: [...config.items, { id: newSourceId(), col: last ? Math.min(model.cols, last.col + 1) : 2, measure: last?.measure ?? "surveyM3", filters: last ? { ...last.filters } : { ...NO_FILTERS } }] });
    setOpen(true);
  };
  const copy = (s: SheetSource) => onChange({ ...config, items: [...config.items, { ...s, id: newSourceId(), col: Math.min(model.cols, s.col + 1), filters: { ...s.filters } }] });
  const remove = (id: string) => onChange({ ...config, items: config.items.filter((s) => s.id !== id) });
  const strOpts = (v: string[], empty: string) => v.map((x) => ({ value: x, label: x || empty }));
  const idOpts = (list?: { id: number; code?: string | null; name?: string | null }[]) => (list ?? []).map((o) => ({ value: o.id, label: optionLabel(o as never) }));
  const select = "h-8 rounded border bg-white px-2 text-sm";

  const defs: FilterDef[] = [
    { id: "products", label: "SPNT", kind: "list", options: strOpts(options.products, "(chưa có)"), get: (f) => f.products, set: (v) => ({ products: v as string[] }) },
    { id: "classes", label: "Phân loại (Đất / Than)", kind: "list", options: [{ value: "Đất", label: "Đất" }, { value: "Than", label: "Than" }], get: (f) => f.classes, set: (v) => ({ classes: v as string[] }) },
    { id: "excavatorUnits", label: "Đơn vị", kind: "list", options: strOpts(options.excavatorUnits ?? [], "(chưa có)"), get: (f) => f.excavatorUnits, set: (v) => ({ excavatorUnits: v as string[] }) },
    { id: "excavators", label: "Máy xúc", kind: "list", options: strOpts(options.excavators, "(chưa có)"), get: (f) => f.excavators, set: (v) => ({ excavators: v as string[] }) },
    { id: "units", label: "Đơn vị vận tải", kind: "list", options: strOpts(options.units, "(chưa có PXVT)"), get: (f) => f.units, set: (v) => ({ units: v as string[] }) },
    { id: "loadingIds", label: "Nhóm vỉa", kind: "list", options: idOpts(ids?.loadingPoints), get: (f) => f.loadingIds, set: (v) => ({ loadingIds: v as number[] }) },
    { id: "loadingSuffix", label: "Nhóm vỉa có đuôi", kind: "text", hint: "Chỉ lấy vỉa (nơi nhận tải) có MÃ kết thúc bằng chữ này: .PA lấy 10.ĐCS.PA, không lấy 10.ĐCS.PA.BUN", placeholder: ".PA", get: (f) => f.loadingSuffix ?? "", set: (v) => ({ loadingSuffix: v }) },
    { id: "loadingContains", label: "Vỉa/kho có chữ", kind: "text", hint: "Chỉ lấy nơi nhận tải có MÃ chứa chữ này (vd .PA hoặc .PA.BUN)", placeholder: ".PA", get: (f) => f.loadingContains, set: (v) => ({ loadingContains: v }) },
    // mã nơi dỡ tải / loại hàng cố định của tờ theo mẫu (Vận chuyển nội bộ 2026-12-23: Băng tải. / BangNau., Khe Chàm. / ĐĐLT.VIA)
    { id: "unloadingCodes", label: "Nơi dỡ tải", kind: "list", options: [], get: (f) => f.unloadingCodes ?? [], set: (v) => ({ unloadingCodes: v as string[] }) },
    { id: "cargoCodes", label: "Loại hàng", kind: "list", options: [], get: (f) => f.cargoCodes, set: (v) => ({ cargoCodes: v as string[] }) },
    { id: "unloadingIds", label: "Nơi dỡ tải", kind: "list", options: idOpts(ids?.unloadingPoints), get: (f) => f.unloadingIds, set: (v) => ({ unloadingIds: v as number[] }) },
    { id: "areaIds", label: "Khu vực xúc", kind: "list", options: idOpts(ids?.excavationAreas), get: (f) => f.areaIds, set: (v) => ({ areaIds: v as number[] }) },
    { id: "cargoIds", label: "Chủng loại hàng", kind: "list", options: idOpts(ids?.cargoTypes), get: (f) => f.cargoIds, set: (v) => ({ cargoIds: v as number[] }) },
    { id: "cargoSuffix", label: "Chủng loại hàng có đuôi", kind: "text", hint: "Chỉ lấy chủng loại hàng có MÃ kết thúc bằng chữ này (vd CN: Nomin.CN, NKSXLĐ_CN…)", placeholder: "CN", get: (f) => f.cargoSuffix, set: (v) => ({ cargoSuffix: v }) },
    { id: "cargoContains", label: "Chủng loại hàng có chữ", kind: "text", hint: "Chỉ lấy chủng loại hàng có MÃ chứa chữ này ở bất kỳ đâu (vd CN: Nomin.CN, B.TRON.CN.PA…)", placeholder: "CN", get: (f) => f.cargoContains ?? "", set: (v) => ({ cargoContains: v }) },
  ];
  const active = (s: SheetSource, d: FilterDef) => (d.kind === "text" ? d.get(s.filters) !== "" : d.get(s.filters).length > 0) || (added[s.id] ?? []).includes(d.id);
  /** một hàng của thẻ: nhãn cố định bên trái, giá trị bên phải — mọi hàng cùng một mẫu */
  const ROW = "flex items-center gap-2 rounded border bg-white px-2 py-1 text-xs";
  const LABEL = "w-24 shrink-0 truncate text-slate-500";
  /** Các giá trị đang chọn, ghi bằng chữ (thay cho chỉ "1/5"): "Dat_SX", "CTKT1, CTKT3"…; không chọn = Tất cả */
  const chosenText = (opts: { value: string | number; label: string }[], sel: (string | number)[]) =>
    sel.length === 0 ? "Tất cả" : sel.map((v) => opts.find((o) => o.value === v)?.label ?? String(v)).join(", ");
  /** chỉ xem: đủ mọi giá trị (máy xúc "P19" / "P19." gộp làm một) */
  const fullText = (opts: { value: string | number; label: string }[], sel: (string | number)[]) =>
    sel.length === 0 ? "Tất cả" : [...new Set(sel.map((v) => (opts.find((o) => o.value === v)?.label ?? String(v)).replace(/\.$/, "")))].join(", ");
  const measureLabel = (m: Measure) => MEASURES.find((x) => x.key === m)?.label ?? m;

  return (
    <div className="text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="flex items-center gap-1 font-semibold text-slate-700" onClick={() => setOpen(!open)}>
          {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />} Số liệu tự động ({config.items.length} cột)
        </button>
        {fixed ? (
          <span className="w-full text-xs text-gray-500">
            Mỗi thẻ = một cột cố định của mẫu và dữ liệu cấu thành nên nó{readOnly ? "" : " — bộ lọc đã chọn sẵn theo mẫu, có thể bỏ bớt hoặc lọc thêm"}; bảng tự điền theo ngày từ kết quả tính sản lượng. Ô nào gõ tay thì số gõ tay được giữ.
          </span>
        ) : (
        <span className="w-full text-xs text-gray-500">Mỗi thẻ = một cột của bảng: chọn <b>chỉ tiêu</b> và các <b>bộ lọc</b> (Tất cả hoặc từng giá trị); bảng tự điền theo ngày từ kết quả tính sản lượng. Ô nào gõ tay thì số gõ tay được giữ.</span>
        )}
        {loading && <span className="text-xs text-blue-700">Đang lấy số liệu…</span>}
        {onReset && (
          <button type="button" className="flex h-8 items-center gap-1 rounded border border-slate-300 bg-white px-2 text-slate-700 hover:bg-slate-50" title="Trả bộ lọc mọi cột về mặc định của mẫu" onClick={onReset}>
            <RotateCcw className="h-4 w-4" /> Lọc mặc định
          </button>
        )}
        {!fixed && (
          <button type="button" className="flex h-8 items-center gap-1 rounded border border-blue-600 px-2 text-blue-700 hover:bg-blue-50" onClick={add}>
            <Plus className="h-4 w-4" /> Thêm cột số liệu
          </button>
        )}
      </div>
      {open && (
        <div className="mt-2 space-y-2">
          <label className={ROW}>
            <span className={LABEL}>Cột chứa số ngày</span>
            {fixed ? (
              <span className="min-w-0 flex-1 font-semibold text-slate-800">{columns.find((x) => x.c === config.dayCol)?.label ?? colLetter(config.dayCol)}</span>
            ) : (
              <select className={`${select} min-w-0 flex-1`} value={config.dayCol} onChange={(e) => onChange({ ...config, dayCol: Number(e.target.value) })}>
                {columns.map((x) => (
                  <option key={x.c} value={x.c}>{x.label}</option>
                ))}
              </select>
            )}
          </label>
          {config.items.every((s) => s.row != null) && <div className="text-xs text-gray-500">Chưa khai cột nào. Bấm "Thêm cột số liệu".</div>}
          {config.items.filter((s) => s.row == null).map((s) => {
            const shown = defs.filter((d) => active(s, d));
            const rest = defs.filter((d) => !shown.includes(d));
            return (
              <section key={s.id} className="space-y-1.5 rounded border border-slate-200 bg-slate-50 p-2" data-testid="source-item">
                {/* mỗi thẻ một mẫu hàng chung: nhãn bên trái, giá trị bên phải (chủ dự án 2026-12-22: "cột - tên cột - số liệu … để cùng template") */}
                {!fixed && (
                <div className="flex items-center justify-end gap-2">
                  <button type="button" title="Nhân bản sang cột kế bên" className="flex h-7 items-center gap-1 rounded border bg-white px-2 text-xs text-slate-700 hover:bg-slate-50" onClick={() => copy(s)}>
                    <Copy className="h-3.5 w-3.5" /> Nhân bản
                  </button>
                  <button type="button" title="Bỏ nguồn này" className="flex h-7 items-center rounded border border-red-300 bg-white px-2 text-red-600 hover:bg-red-50" onClick={() => remove(s.id)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                )}
                {/* cố định cột (2026-12-22): mỗi thẻ chỉ còn Tên cột / Số liệu / các dòng lọc (SPNT, Đơn vị…) — không dòng Cột, không thêm / bỏ lọc */}
                {!fixed && (
                <div className={ROW}>
                  <span className={LABEL}>Cột</span>
                  {fixed ? (
                    <span className="min-w-0 flex-1 font-semibold text-slate-800" data-testid="source-col-fixed">{colLetter(s.col)}</span>
                  ) : (
                    <select className={`${select} min-w-0 flex-1`} value={s.col} title="Cột nhận số" onChange={(e) => set(s.id, { col: Number(e.target.value) })}>
                      {columns.map((x) => (
                        <option key={x.c} value={x.c}>{colLetter(x.c)}</option>
                      ))}
                    </select>
                  )}
                </div>
                )}
                <div className={ROW}>
                  <span className={LABEL}>Tên cột</span>
                  <span className="min-w-0 flex-1 font-semibold text-slate-800" data-testid="source-col-name">{headerLabel(model, s.col) || "(không có tiêu đề)"}</span>
                </div>
                <div className={ROW}>
                  <span className={LABEL}>Số liệu</span>
                  {fixed ? (
                    <span className="min-w-0 flex-1 font-semibold text-slate-800" data-testid="source-measure-fixed">{measureLabel(s.measure)}</span>
                  ) : (
                  <select className={`${select} min-w-0 flex-1`} value={s.measure} title="Chỉ tiêu" onChange={(e) => set(s.id, { measure: e.target.value as Measure })}>
                    {MEASURES.map((m) => (
                      <option key={m.key} value={m.key}>{m.label}</option>
                    ))}
                  </select>
                  )}
                </div>
                <div className="pt-1 text-xs font-semibold text-slate-700">{readOnly ? "Cấu thành dữ liệu" : "Lọc dữ liệu"}</div>
                {readOnly && shown.length === 0 && <div className="text-[11px] text-gray-500">Tất cả chuyến (không lọc).</div>}
                {!readOnly && shown.length === 0 && <div className="text-[11px] text-gray-500">Chưa lọc gì — lấy tất cả. Bấm "+ Thêm dữ liệu" để chọn trường lọc.</div>}
                {readOnly && shown.map((d) => (
                  <div key={d.id} className={`${ROW} items-start`} data-testid="source-filter">
                    <span className={LABEL} title={d.kind === "text" ? d.hint : d.label}>{d.label}</span>
                    <span className="min-w-0 flex-1 whitespace-normal break-words font-semibold text-slate-800" data-testid="source-filter-values">
                      {d.kind === "list" ? fullText(d.options, d.get(s.filters)) : d.get(s.filters)}
                    </span>
                  </div>
                ))}
                {!readOnly && shown.map((d) => (
                  <div key={d.id} className={`${ROW} items-start`} data-testid="source-filter">
                    <span className={LABEL} title={d.kind === "text" ? d.hint : d.label}>{d.label}</span>
                    <span className="min-w-0 flex-1">
                      {d.kind === "list" && (
                        <span className="block whitespace-normal break-words font-semibold text-slate-800" data-testid="source-filter-values">
                          {fixed ? fullText(d.options, d.get(s.filters)) : chosenText(d.options, d.get(s.filters))}
                        </span>
                      )}
                    </span>
                    {d.kind === "list" ? (
                      <Pick title={d.label} compact options={d.options} selected={d.get(s.filters)} onChange={(v) => setFilter(s.id, d.set(v as never[]))} />
                    ) : (
                      <input className="h-7 w-24 rounded border bg-white px-2 text-xs" value={d.get(s.filters)} placeholder={d.placeholder} title={d.hint} onChange={(e) => setFilter(s.id, d.set(e.target.value))} />
                    )}
                    {(
                    <button
                      type="button"
                      title="Bỏ bộ lọc này"
                      className="rounded p-1 text-red-500 hover:bg-red-50"
                      onClick={() => {
                        setFilter(s.id, d.kind === "text" ? d.set("") : d.set([]));
                        setAdded((a) => ({ ...a, [s.id]: (a[s.id] ?? []).filter((x) => x !== d.id) }));
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                    )}
                  </div>
                ))}
                {!readOnly && rest.length > 0 && (
                  <AddPicker label="Thêm dữ liệu" searchHint="Tìm trường…" options={rest.map((d) => ({ id: d.id, label: d.label }))} onAdd={(picked) => setAdded((a) => ({ ...a, [s.id]: [...new Set([...(a[s.id] ?? []), ...picked])] }))} />
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
