import { useEffect, useRef, useState } from "react";
import { ChevronDown, GripVertical, Plus, Trash2 } from "lucide-react";
import { conveyorService } from "./conveyorService";
import { Pick } from "../sheet/SheetSourcesPanel";
import { BY_LABEL, colConds, colKeys, isTripBy, TRIP_BY_LABEL, DEFAULT_LAYOUT, matchKey, mergeLayout, ruleConds, TOP_LABEL, type By, type Cond, type ChiTieuSheet, type ColDef, type ColGroup, type Kind, type Layout, type Measure, type PaMode, type RowDef, type RowRule, type TopCol, type TopKind, type UnloadMode } from "./chiTieuLogic";
import type { ConveyorDoc } from "./conveyorLogic";

const select = "h-7 rounded border bg-white px-1 text-xs";
const input = "h-7 rounded border bg-white px-1.5 text-xs";
const smallBtn = "inline-flex items-center gap-1 rounded border border-dashed px-2 py-1 text-xs font-semibold border-blue-400 text-blue-700 hover:bg-blue-50";
const KIND_LABEL: Record<Kind, string> = { section: "Đề mục (chỉ tiêu đề)", data: "Số liệu (lấy theo quy tắc)", sum: "Cộng các dòng khác", ratio: "Tỉ số (Tkm ÷ khối lượng)" };
const MEASURE_LABEL: Record<Measure, string> = { m3: "Khối lượng m³", ton: "Khối lượng tấn", tkm: "Tkm", trips: "Số chuyến", km: "Cung độ TB (Tkm ÷ tấn)" };
let seq = 0;

/** Danh sách đơn vị (phòng ban) — tải một lần cho cả trang. */
let unitsCache: { code: string; name: string }[] | null = null;
function useUnits() {
  const [units, setUnits] = useState(unitsCache ?? []);
  useEffect(() => {
    if (unitsCache) return;
    let live = true;
    conveyorService.targetUnits().then((u) => { unitsCache = u; if (live) setUnits(u); }).catch(() => undefined);
    return () => { live = false; };
  }, []);
  return units;
}

/** Ô chọn nhiều giá trị dạng combo box (bấm mở danh sách có ô tích) — các giá trị đã chọn được GOM vào cùng một cột. */
function MultiCombo({ options, isOn, onToggle, summary }: { options: { value: string; label: string }[]; isOn: (value: string) => boolean; onToggle: (value: string, on: boolean) => void; summary: string }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const shown = options.filter((o) => o.label.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div ref={box} className="relative min-w-0 flex-1">
      <button type="button" aria-label="Chọn đơn vị gom vào cột" onClick={() => setOpen(!open)} className="flex h-7 w-full items-center gap-1 rounded border bg-white px-1.5 text-left text-xs">
        <span className="min-w-0 flex-1 truncate">{summary}</span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500" />
      </button>
      {open && (
        <div className="absolute left-0 top-8 z-30 w-64 rounded border bg-white p-1 shadow-lg">
          <input autoFocus className={`${input} mb-1 w-full`} placeholder="Tìm…" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="max-h-56 overflow-y-auto">
            {shown.length === 0 && <div className="px-2 py-1 text-xs text-gray-400">Không có giá trị nào</div>}
            {shown.map((o) => (
              <label key={o.value} className="flex cursor-pointer items-center gap-1.5 rounded px-1.5 py-0.5 text-xs hover:bg-slate-100">
                <input type="checkbox" checked={isOn(o.value)} onChange={(e) => onToggle(o.value, e.target.checked)} />
                <span className="truncate">{o.label}</span>
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
const newId = (p: string) => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`;
const noRule = (): RowRule => ({ products: [], pa: "any", unload: "any", unloadings: [], cargos: [], areas: [] });

/** Chèn một tên cột vào cuối công thức: nếu đứng ngay sau một cột/số/")" thì tự thêm dấu — "," khi đang trong ngoặc hàm, "+" khi ở ngoài. */
function insertRef(formula: string, ref: string): string {
  const t = formula.trimEnd();
  if (!t || /[(,:+*/<>=-]$/.test(t)) return `${t}${ref}`;
  const open = t.split("(").length - t.split(")").length;
  return `${t}${open > 0 ? "," : "+"}${ref}`;
}

/** Ví dụ công thức dựng từ tên cột THẬT đang có trên tờ (không dùng tên giả). */
function example(sheet: ChiTieuSheet, kind: 0 | 1): string {
  const data = sheet.entries.filter((e) => e.kind === "data" && e.name !== "Khác");
  const first = data[0]?.name ?? "tên cột", last = data[data.length - 1]?.name ?? "tên cột";
  const group = sheet.tops.find((t) => t.kind === "group")?.label ?? "tên nhóm";
  return kind === 0 ? `SUM([${first}]:[${last}])` : `SUM({${group}})`;
}

/** Sửa CẤU TRÚC bảng: nhóm cột, cột trong nhóm, dòng (đề mục / số liệu / cộng / tỉ số) và quy tắc lấy số của từng dòng. */
/** Kéo thả đổi thứ tự trong danh sách: tay nắm (GripVertical) để kéo, cả khối là vùng thả. */
function useReorder() {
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
const Grip = ({ props, title }: { props: object; title: string }) => (
  <span {...props} title={title} aria-label={title} role="button" className="cursor-grab touch-none rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 active:cursor-grabbing">
    <GripVertical className="h-4 w-4" />
  </span>
);
const reorder = <T,>(list: T[], from: number, to: number): T[] => {
  const next = [...list];
  const [it] = next.splice(from, 1);
  next.splice(to, 0, it);
  return next;
};

/** Danh sách bộ lọc: mỗi hàng chọn danh mục / trường lọc của bảng Báo chuyến bằng combo rồi chọn giá trị. Dùng cho cả dòng và cột. */
function CondList({ conds, onChange, optionsFor, title, testId }: { conds: Cond[]; onChange: (next: Cond[]) => void; optionsFor: (by: By) => { value: string; label: string }[]; title: string; testId: string }) {
  return (
    <div className="w-full space-y-1 border-t border-slate-200 pt-1.5" data-testid={testId}>
      {title && <div className="text-[11px] font-semibold text-slate-600">{title}</div>}
      {conds.length === 0 && <div className="text-[11px] text-gray-500">Chưa lọc — lấy mọi chuyến.</div>}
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

const BLANK_LAYOUT = (): Layout => ({
  cols: [
    { id: "t-tt", kind: "tt", label: "TT" },
    { id: "t-lb", kind: "label", label: "NỘI DUNG" },
    { id: "t-un", kind: "unit", label: "ĐVT" },
    { id: "g-g1", kind: "group", label: "", group: "g1" },
    { id: "t-tot", kind: "total", label: "Tổng cộng" },
  ],
  groups: [{ id: "g1", label: "Số liệu", by: "exc", other: true, cols: [] }],
  rows: [{ id: "r1", tt: "1", label: "Dòng 1", unit: "M3", level: 1, kind: "data", group: "g1", rule: noRule(), measure: "m3" }],
});

/**
 * variant "dynamic" (Báo cáo động): hai bước — Bước 1 dựng khung (chữ của cột, dòng, đề mục), Bước 2 chọn từng cột / dòng lấy dữ liệu từ đâu.
 * variant "simple" (báo cáo Chỉ tiêu, mẫu cố định): chỉ chọn đơn vị gom vào từng cột.
 */
export default function ChiTieuLayoutForm({ doc, edit, sheet, variant = "dynamic" }: { doc: ConveyorDoc; edit: (patch: Partial<ConveyorDoc>) => void; sheet: ChiTieuSheet; variant?: "dynamic" | "simple" }) {
  const simple = variant === "simple";
  const [step, setStep] = useState<1 | 2>(1);
  const st1 = !simple && step === 1;
  const st2 = !simple && step === 2;
  const layout = mergeLayout(doc.layout, doc.rules);
  const units = useUnits();
  /** Giá trị chọn được cho một nhóm cột, theo trường nhóm chia. */
  const optionsFor = (by: By): { value: string; label: string }[] => {
    const raw = (list: string[]) => list.map((v) => ({ value: v, label: v || "(trống)" }));
    if (by === "exc" || by === "veh") return units.map((u) => ({ value: u.code, label: `${u.code} — ${u.name}` }));
    if (by === "area") return raw(sheet.options.areas);
    if (by === "cargo") return raw(sheet.options.cargos);
    if (by === "loading") return raw(sheet.options.loadings);
    if (by === "unloading") return raw(sheet.options.unloadings);
    if (isTripBy(by)) return raw(sheet.options.trip[by] ?? []);
    return raw(sheet.options.products);
  };
  const save = (l: Layout) => edit({ layout: l });
  const setGroup = (id: string, patch: Partial<ColGroup>) => save({ ...layout, groups: layout.groups.map((g) => (g.id === id ? { ...g, ...patch } : g)) });
  const setCol = (gid: string, cid: string, patch: Partial<ColDef>) =>
    setGroup(gid, { cols: layout.groups.find((g) => g.id === gid)!.cols.map((c) => (c.id === cid ? { ...c, ...patch } : c)) });
  const setRow = (id: string, patch: Partial<RowDef>) => save({ ...layout, rows: layout.rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  const setRule = (id: string, patch: Partial<RowRule>) => setRow(id, { rule: { ...(layout.rows.find((r) => r.id === id)?.rule ?? noRule()), ...patch } });
  const setTop = (id: string, patch: Partial<TopCol>) => save({ ...layout, cols: layout.cols.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
  const removeTop = (c: TopCol) =>
    c.kind === "group" ? save({ ...layout, groups: layout.groups.filter((g) => g.id !== c.group) }) : save({ ...layout, cols: layout.cols.filter((x) => x.id !== c.id) });
  const addTop = (kind: Exclude<TopKind, "group">) => {
    if (kind === "formula") return save({ ...layout, cols: [...layout.cols, { id: newId("t"), kind, label: "Công thức", formula: "" }] });
    const label = kind === "text" ? "Cột mới" : TOP_LABEL[kind].split(" (")[0];
    save({ ...layout, cols: [...layout.cols, { id: newId("t"), kind, label }] });
  };
  /** thêm một cột số liệu vào nhóm cuối (chưa có nhóm thì tạo nhóm "Số liệu") */
  const addDataCol = () => {
    const col: ColDef = { id: newId("c"), label: "Cột mới", match: "", conds: [] };
    const last = layout.groups[layout.groups.length - 1];
    if (last) return save({ ...layout, groups: layout.groups.map((x) => (x.id === last.id ? { ...x, cols: [...x.cols, col] } : x)) });
    const gid = newId("g");
    save({ ...layout, cols: [...layout.cols, { id: newId("t"), kind: "group", label: "", group: gid }], groups: [{ id: gid, label: "Số liệu", by: "exc", other: false, cols: [col] }] });
  };
  const dnd = useReorder();
  const textCols = layout.cols.filter((c) => c.kind === "text");
  const calcCols = layout.cols.filter((c) => c.kind === "total" || c.kind === "formula");
  const removeRow = (id: string) => save({ ...layout, rows: layout.rows.filter((r) => r.id !== id).map((r) => (r.of ? { ...r, of: r.of.filter((x) => x !== id) } : r)) });
  const firstGroup = layout.groups[0]?.id ?? "";

  return (
    <div className="mt-3 space-y-2 border-t pt-3" data-testid="chitieu-layout">
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-bold text-slate-800">{simple ? "Đơn vị của từng cột" : "Cấu trúc bảng"}</h3>
        {st1 && (
          <button type="button" className="ml-auto rounded border px-2 py-0.5 text-xs text-slate-700 hover:bg-slate-50" title="Xoá hết cột và dòng, dựng lại từ đầu" onClick={() => save(BLANK_LAYOUT())}>
            Bảng trống
          </button>
        )}
        <button type="button" className={`${st1 ? "" : "ml-auto "}rounded border px-2 py-0.5 text-xs text-slate-700 hover:bg-slate-50`} onClick={() => save(DEFAULT_LAYOUT)}>
          Về mẫu gốc
        </button>
      </div>
      {!simple && (
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 text-xs font-semibold" role="tablist">
          <button type="button" role="tab" aria-selected={step === 1} className={`rounded-md px-2 py-1.5 ${step === 1 ? "bg-white text-blue-700 shadow-sm" : "text-slate-600"}`} onClick={() => setStep(1)}>
            Bước 1: Dựng bảng
          </button>
          <button type="button" role="tab" aria-selected={step === 2} className={`rounded-md px-2 py-1.5 ${step === 2 ? "bg-white text-blue-700 shadow-sm" : "text-slate-600"}`} onClick={() => setStep(2)}>
            Bước 2: Chọn dữ liệu
          </button>
        </div>
      )}
      <p className="text-xs text-gray-500">
        {simple
          ? "Mẫu bảng đã cố định theo biểu mẫu; chỉ cần chọn đơn vị (phòng ban) gom vào từng cột."
          : st1
            ? "Dựng khung bảng bằng chữ: thêm / bớt / đổi tên cột, nhóm cột, dòng và đề mục. Chưa cần chọn dữ liệu — sang Bước 2 để chọn từng cột, từng dòng lấy số từ đâu."
            : "Chọn dữ liệu cho khung đã dựng: mỗi cột và mỗi dòng có các bộ lọc — chọn danh mục hoặc trường của bảng Báo chuyến (đơn vị, loại hàng, ca, số xe…) rồi chọn giá trị. Ô của bảng = số của các chuyến thoả bộ lọc của cả cột lẫn dòng. Dòng chọn thêm lấy m³, tấn hay Tkm; cột tính toán dùng công thức."}
      </p>

      {!simple && (
      <details className="rounded border border-slate-200 bg-white px-2 py-1" open>
        <summary className="cursor-pointer text-xs font-bold text-slate-700">{st1 ? `Các cột của tờ, từ trái sang phải (${layout.cols.length})` : "Cột tính toán (Tổng cộng, Công thức)"}</summary>
        <div className="mt-1 space-y-1" data-testid="top-cols">
          {layout.cols.map((c, i) => (st1 || c.kind === "total" || c.kind === "formula") && (
            <div key={c.id} data-testid={`top-${c.id}`} {...(st1 ? dnd.zone("top", i, (a, b) => save({ ...layout, cols: reorder(layout.cols, a, b) })) : {})} className={`rounded ${dnd.mark("top", i)} ${dnd.dragging("top", i) ? "opacity-40" : ""}`}>
            <div className="flex items-center gap-1">
              {st1 && <Grip props={dnd.handle("top", i)} title="Kéo để đổi vị trí cột" />}
              <span className="w-24 shrink-0 truncate text-[11px] text-slate-500" title={TOP_LABEL[c.kind]}>{TOP_LABEL[c.kind]}</span>
              {c.kind === "group" ? (
                <span className="min-w-0 flex-1 truncate text-xs font-semibold">{layout.groups.find((g) => g.id === c.group)?.label} <span className="font-normal text-gray-400">(sửa ở khung bên dưới)</span></span>
              ) : !st1 ? (
                <span className="min-w-0 flex-1 truncate text-xs font-semibold">{c.label}</span>
              ) : (
                <input className={`${input} min-w-0 flex-1`} aria-label="Tiêu đề cột" value={c.label} onChange={(e) => setTop(c.id, { label: e.target.value })} />
              )}
              
              
              {st1 && <button type="button" title="Bỏ cột này" className="rounded p-1 text-red-500 hover:bg-red-50" onClick={() => removeTop(c)}><Trash2 className="h-3.5 w-3.5" /></button>}
            </div>
            {st2 && (c.kind === "total" || c.kind === "formula") && (
              <div className="ml-1 mt-0.5 space-y-0.5 rounded border border-slate-200 bg-slate-50 p-1.5">
                <div className="flex items-center gap-1">
                  <span className="shrink-0 text-xs font-bold text-slate-600">=</span>
                  <input
                    className={`${input} min-w-0 flex-1 font-mono`}
                    aria-label="Công thức cột"
                    placeholder={c.kind === "total" ? `để trống = cộng các cột số liệu của dòng; hoặc gõ vd: ${example(sheet, 0)}` : `vd: ${example(sheet, 1)}`}
                    value={c.formula ?? ""}
                    onChange={(e) => setTop(c.id, { formula: e.target.value })}
                  />
                </div>
                {sheet.formulaErrors[c.id] && <div className="text-[11px] text-red-600">Lỗi công thức: {sheet.formulaErrors[c.id]}</div>}
                <div className="flex flex-wrap items-center gap-1 text-[11px] text-slate-500">
                  Dấu:
                  {["(", ")", ",", ":", "+", "-", "*", "/"].map((op) => (
                    <button key={op} type="button" className="min-w-6 rounded border border-slate-300 bg-white px-1.5 font-mono text-xs hover:bg-blue-50" onClick={() => setTop(c.id, { formula: `${c.formula ?? ""}${op}` })}>
                      {op}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-1 text-[11px] text-slate-500">
                  Bấm để chèn (tự thêm dấu phẩy hoặc dấu +):
                  {sheet.entries.filter((e) => e.id !== c.id).map((e) => (
                    <button key={`${e.kind}${e.id}`} type="button" className="rounded border border-slate-300 bg-white px-1 hover:bg-blue-50" onClick={() => setTop(c.id, { formula: insertRef(c.formula ?? "", `[${e.name}]`) })}>
                      [{e.name}]
                    </button>
                  ))}
                  {layout.groups.map((g) => (
                    <button key={g.id} type="button" className="rounded border border-slate-300 bg-white px-1 hover:bg-blue-50" onClick={() => setTop(c.id, { formula: insertRef(c.formula ?? "", `{${g.label}}`) })}>
                      {"{"}{g.label}{"}"}
                    </button>
                  ))}
                </div>
                <div className="text-[11px] text-slate-500">Hàm: SUM, AVERAGE, MIN, MAX, ROUND, ABS, IF · phép tính + - * / ( ) (gõ × ÷ cũng được) và so sánh &gt; &lt; = · chia cột này cho cột kia: [Cột A]/[Cột B] · dải cột: [cột đầu]:[cột cuối] · Excel tải xuống có công thức thật.</div>
              </div>
            )}
            </div>
          ))}
          {st1 && (<div className="flex flex-wrap gap-1.5 pt-1">
            {(["tt", "label", "unit", "total", "formula", "note", "text"] as const).map((k) => (
              <button key={k} type="button" className={smallBtn} onClick={() => addTop(k)}>
                <Plus className="h-3 w-3" /> {TOP_LABEL[k].split(" (")[0]}
              </button>
            ))}
            <button type="button" className={smallBtn} onClick={addDataCol}>
              <Plus className="h-3 w-3" /> Cột số liệu
            </button>
            <button type="button" className={smallBtn} onClick={() => save({ ...layout, groups: [...layout.groups, { id: newId("g"), label: "Nhóm mới", by: "area", other: true, cols: [] }] })}>
              <Plus className="h-3 w-3" /> Nhóm cột số liệu
            </button>
          </div>)}
          {st1 && <p className="text-[11px] text-gray-500">Bỏ cột "Ghi chú" hay "Tổng cộng" cũng được; cột "Chữ tự nhập" có ô gõ riêng cho từng dòng. Cột Tổng cộng / Công thức tính ở Bước 2.</p>}
        </div>
      </details>
      )}

      <details className="rounded border border-slate-200 bg-white px-2 py-1" open>
        <summary className="cursor-pointer text-xs font-bold text-slate-700">Nhóm cột số liệu và cột ({layout.groups.length} nhóm)</summary>
        <div className="mt-1 space-y-2">
          {layout.groups.map((g) => (
            <div key={g.id} className="space-y-1 rounded border border-slate-200 bg-slate-50 p-1.5" data-testid={`group-${g.id}`}>
              <div className="flex flex-wrap items-center gap-1">
                {st1 ? <input className={`${input} w-28 font-bold`} aria-label="Tên nhóm cột" value={g.label} onChange={(e) => setGroup(g.id, { label: e.target.value })} /> : <span className="w-28 truncate text-xs font-bold">{g.label}</span>}
                {st1 && <button type="button" title="Bỏ nhóm cột này" className="rounded p-1 text-red-500 hover:bg-red-50" onClick={() => save({ ...layout, groups: layout.groups.filter((x) => x.id !== g.id) })}>
                  <Trash2 className="h-4 w-4" />
                </button>}
              </div>
              {g.cols.map((c, ci) => (
                <div key={c.id} {...(st1 ? dnd.zone(`col-${g.id}`, ci, (a, b) => setGroup(g.id, { cols: reorder(g.cols, a, b) })) : {})} className={`${dnd.mark(`col-${g.id}`, ci)} ${dnd.dragging(`col-${g.id}`, ci) ? "opacity-40" : ""} ${st2 ? "space-y-1 rounded border border-slate-200 bg-white p-1.5" : "flex items-center gap-1"}`} data-testid={`col-${c.id}`}>
                  {st1 && <Grip props={dnd.handle(`col-${g.id}`, ci)} title="Kéo để đổi vị trí cột" />}
                  {st1 ? <input className={`${input} min-w-0 flex-1`} aria-label="Tên cột" value={c.label} onChange={(e) => setCol(g.id, c.id, { label: e.target.value, ...(c.match.trim() ? {} : { match: c.label }) })} /> : <span className={st2 ? "block text-xs font-semibold" : "w-20 shrink-0 truncate text-xs font-semibold"} title={c.label}>{st2 ? `Cột "${c.label}" lấy dữ liệu từ:` : c.label}</span>}
                  {st2 && (
                    <label className="flex items-center gap-1 text-xs">
                      <span className="shrink-0 text-slate-500">Lấy:</span>
                      <select className={select} aria-label="Số đo của cột" value={c.measure ?? ""} onChange={(e) => setCol(g.id, c.id, { measure: (e.target.value || undefined) as Measure | undefined })}>
                        <option value="">Theo từng dòng</option>
                        {(Object.keys(MEASURE_LABEL) as Measure[]).map((m) => <option key={m} value={m}>{MEASURE_LABEL[m]}</option>)}
                      </select>
                    </label>
                  )}
                  {st2 && <CondList testId={`conds-col-${c.id}`} title="" conds={colConds(g, c)} onChange={(next) => setCol(g.id, c.id, { conds: next })} optionsFor={optionsFor} />}
                  {simple && (() => {
                    const opts = optionsFor(g.by);
                    const have = new Set(colKeys(g, c));
                    const isOn = (v: string) => have.has(matchKey(g.by, v));
                    const chosen = opts.filter((o) => isOn(o.value));
                    const tokens = c.match.split(",").map((x) => x.trim()).filter(Boolean);
                    return (
                      <MultiCombo
                        options={opts}
                        isOn={isOn}
                        summary={chosen.length ? chosen.map((o) => o.value).join(", ") : tokens.length ? tokens.join(", ") : `(khớp theo tên cột "${c.label}")`}
                        onToggle={(v, on) => {
                          // giữ các mã tự gõ không thuộc danh sách; thêm/bỏ giá trị vừa tích
                          const keep = tokens.filter((t) => !opts.some((o) => matchKey(g.by, o.value) === matchKey(g.by, t)));
                          const picked = chosen.map((o) => o.value).filter((x) => matchKey(g.by, x) !== matchKey(g.by, v));
                          setCol(g.id, c.id, { match: [...keep, ...picked, ...(on ? [v] : [])].join(", ") });
                        }}
                      />
                    );
                  })()}
                  {st1 && <button type="button" title="Bỏ cột" className="rounded p-1 text-red-500 hover:bg-red-50" onClick={() => setGroup(g.id, { cols: g.cols.filter((x) => x.id !== c.id) })}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>}
                </div>
              ))}
              <div className="flex items-center gap-3">
                {st1 && <button type="button" className={smallBtn} onClick={() => setGroup(g.id, { cols: [...g.cols, { id: newId("c"), label: "Cột mới", match: "", conds: [] }] })}>
                  <Plus className="h-3 w-3" /> Thêm cột
                </button>}
                {st1 && <label className="flex items-center gap-1 text-xs">
                  <input type="checkbox" checked={g.other} onChange={(e) => setGroup(g.id, { other: e.target.checked })} /> Cột "Khác" (gom phần không khớp)
                </label>}
              </div>
            </div>
          ))}
        </div>
      </details>

      {!simple && (
      <details className="rounded border border-slate-200 bg-white px-2 py-1" open>
        <summary className="cursor-pointer text-xs font-bold text-slate-700">Các dòng ({layout.rows.length})</summary>
        <div className="mt-1 space-y-1">
          {layout.rows.map((r, i) => {
            const rl = r.rule ?? noRule();
            /** các bộ lọc cũ (SP nghiệm thu, nơi dỡ, chủng loại, khu vực) hiện chung một danh sách với bộ lọc tự chọn */
            const conds = ruleConds(rl);
            const setCondList = (next: Cond[]) => setRule(r.id, { products: [], unloadings: [], cargos: [], areas: [], conds: next });
            if (st2 && r.kind === "section") return null;
            return (
              <details key={r.id} {...(st1 ? dnd.zone("row", i, (a, b) => save({ ...layout, rows: reorder(layout.rows, a, b) })) : {})} className={`rounded border border-slate-200 bg-slate-50 px-2 py-1 ${dnd.mark("row", i)} ${dnd.dragging("row", i) ? "opacity-40" : ""}`} data-testid={`row-${r.id}`}>
                <summary className={`cursor-pointer text-xs ${r.kind === "section" || r.level === 0 ? "font-bold" : ""} ${rl.off ? "text-gray-400 line-through" : "text-slate-700"}`} style={{ paddingLeft: r.level * 16 }}>
                  {st1 && <Grip props={dnd.handle("row", i)} title="Kéo để đổi vị trí dòng" />}
                  {r.tt ? `${r.tt}. ` : ""}{r.label || "(chưa đặt tên)"} <span className="font-normal text-gray-400">· {r.kind === "section" ? "đề mục" : r.kind === "data" ? MEASURE_LABEL[r.measure ?? "m3"] : r.kind === "sum" ? "cộng" : "tỉ số"}</span>
                </summary>
                <div className="mt-1 space-y-1 pb-1">
                  {st1 && <div className="flex flex-wrap items-center gap-1">
                    <input className={`${input} w-12`} aria-label="TT" placeholder="TT" value={r.tt} onChange={(e) => setRow(r.id, { tt: e.target.value })} />
                    <input className={`${input} min-w-0 flex-1`} aria-label="Nội dung dòng" value={r.label} onChange={(e) => setRow(r.id, { label: e.target.value })} />
                    <input className={`${input} w-14`} aria-label="ĐVT" placeholder="ĐVT" value={r.unit} onChange={(e) => setRow(r.id, { unit: e.target.value })} />
                  </div>}
                  <div className="flex flex-wrap items-center gap-1">
                    {st1 && <select className={select} aria-label="Loại dòng" value={r.kind} onChange={(e) => {
                      const kind = e.target.value as Kind;
                      setRow(r.id, { kind, ...(kind === "data" ? { rule: r.rule ?? noRule(), measure: r.measure ?? "m3" } : {}), ...(kind === "sum" || kind === "ratio" ? { of: r.of ?? [], per: r.per ?? "ton" } : {}) });
                    }}>
                      {(Object.keys(KIND_LABEL) as Kind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
                    </select>}
                    {st2 && r.kind !== "section" && (
                      <select className={select} aria-label="Hiện số ở nhóm cột" value={r.group} onChange={(e) => setRow(r.id, { group: e.target.value })}>
                        {!layout.groups.some((g) => g.id === r.group) && <option value={r.group}>(chọn nhóm cột)</option>}
                        {layout.groups.map((g) => <option key={g.id} value={g.id}>Cột: {g.label}</option>)}
                      </select>
                    )}
                    {st1 && <select className={select} aria-label="Thụt lề" value={r.level} onChange={(e) => setRow(r.id, { level: Number(e.target.value) as 0 | 1 | 2 })}>
                      <option value={0}>Cấp I (đậm, sát lề)</option>
                      <option value={1}>Cấp II (thụt vào)</option>
                      <option value={2}>Cấp III (thụt sâu hơn)</option>
                    </select>}
                    <span className="flex-1" />
                    
                    
                    {st1 && <button type="button" title="Bỏ dòng này" className="rounded p-1 text-red-500 hover:bg-red-50" onClick={() => removeRow(r.id)}><Trash2 className="h-3.5 w-3.5" /></button>}
                  </div>

                  {st2 && calcCols.map((cc) => (
                    <label key={cc.id} className="flex items-center gap-1 text-xs">
                      <span className="w-24 shrink-0 truncate text-slate-500" title={cc.label}>{cc.label} =</span>
                      <input className={`${input} min-w-0 flex-1 font-mono`} placeholder="công thức riêng của dòng (trống = theo cột)" value={r.formulas?.[cc.id] ?? ""} onChange={(e) => setRow(r.id, { formulas: { ...(r.formulas ?? {}), [cc.id]: e.target.value } })} />
                    </label>
                  ))}
                  {st1 && textCols.map((tc) => (
                    <label key={tc.id} className="flex items-center gap-1 text-xs">
                      <span className="w-24 shrink-0 truncate text-slate-500" title={tc.label}>{tc.label}:</span>
                      <input className={`${input} min-w-0 flex-1`} value={r.texts?.[tc.id] ?? ""} onChange={(e) => setRow(r.id, { texts: { ...(r.texts ?? {}), [tc.id]: e.target.value } })} />
                    </label>
                  ))}
                  {st2 && r.kind === "data" && (
                    <div className="flex flex-wrap items-center gap-1.5 rounded border border-slate-200 bg-white p-1.5">
                      <select className={select} aria-label="Số đo" value={r.measure ?? "m3"} onChange={(e) => setRow(r.id, { measure: e.target.value as Measure })}>
                        {(Object.keys(MEASURE_LABEL) as Measure[]).map((m) => <option key={m} value={m}>Lấy: {MEASURE_LABEL[m]}</option>)}
                      </select>
                      <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={!!rl.off} onChange={(e) => setRule(r.id, { off: e.target.checked })} /> Tắt dòng này</label>
                      <select className={select} value={rl.pa} title="Nơi nhận tải có đuôi .PA" onChange={(e) => setRule(r.id, { pa: e.target.value as PaMode })}>
                        <option value="any">Nơi nhận tải: tất cả</option>
                        <option value="only">Chỉ vỉa có đuôi .PA</option>
                        <option value="except">Bỏ vỉa có đuôi .PA</option>
                      </select>
                      <select className={select} value={rl.unload} title="Nơi dỡ tải" onChange={(e) => setRule(r.id, { unload: e.target.value as UnloadMode })}>
                        <option value="any">Nơi dỡ tải: tất cả</option>
                        <option value="conveyor">Chỉ băng tải</option>
                        <option value="other">Không phải băng tải</option>
                      </select>
                      <CondList testId={`conds-${r.id}`} title="Dòng này lấy dữ liệu từ (lọc theo đơn vị, rồi theo loại hàng, sản phẩm…):" conds={conds} onChange={setCondList} optionsFor={optionsFor} />
                    </div>
                  )}
                  {st2 && r.kind === "sum" && (
                    <Pick title="Cộng các dòng" options={layout.rows.filter((x) => x.id !== r.id && x.kind !== "section").map((x) => ({ value: x.id, label: `${x.tt ? `${x.tt}. ` : ""}${x.label}` }))} selected={r.of ?? []} onChange={(v) => setRow(r.id, { of: v })} />
                  )}
                  {st2 && r.kind === "ratio" && (
                    <div className="flex flex-wrap items-center gap-1.5 rounded border border-slate-200 bg-white p-1.5 text-xs">
                      Tử số (dòng Tkm):
                      <select className={select} aria-label="Dòng tử số" value={r.of?.[0] ?? ""} onChange={(e) => setRow(r.id, { of: [e.target.value] })}>
                        <option value="">(chọn dòng)</option>
                        {layout.rows.filter((x) => x.kind === "data").map((x) => <option key={x.id} value={x.id}>{`${x.tt ? `${x.tt}. ` : ""}${x.label} — ${MEASURE_LABEL[x.measure ?? "m3"]}`}</option>)}
                      </select>
                      chia cho
                      <select className={select} aria-label="Mẫu số" value={r.per ?? "ton"} onChange={(e) => setRow(r.id, { per: e.target.value as "ton" | "m3" })}>
                        <option value="ton">tấn</option>
                        <option value="m3">m³</option>
                      </select>
                    </div>
                  )}
                </div>
              </details>
            );
          })}
          {st1 && <div className="flex flex-wrap gap-2 pt-1">
            <button type="button" className={smallBtn} onClick={() => save({ ...layout, rows: [...layout.rows, { id: newId("r"), tt: "", label: "Dòng mới", unit: "M3", level: 1, kind: "data", group: firstGroup, rule: noRule(), measure: "m3" }] })}>
              <Plus className="h-3 w-3" /> Thêm dòng số liệu
            </button>
            <button type="button" className={smallBtn} onClick={() => save({ ...layout, rows: [...layout.rows, { id: newId("r"), tt: "", label: "ĐỀ MỤC MỚI", unit: "", level: 0, kind: "section", group: firstGroup }] })}>
              <Plus className="h-3 w-3" /> Thêm đề mục
            </button>
            <button type="button" className={smallBtn} onClick={() => {
              const id = newId("r");
              save({ ...layout, rows: [...layout.rows,
                { id, tt: "", label: "Dòng mới", unit: "M3", level: 1, kind: "data", group: firstGroup, rule: noRule(), measure: "m3" },
                { id: `${id}-tkm`, tt: "", label: "TKM", unit: "TKm", level: 1, kind: "data", group: firstGroup, rule: noRule(), measure: "tkm" },
                { id: `${id}-km`, tt: "", label: "Cung độ", unit: "Km", level: 1, kind: "ratio", group: firstGroup, of: [`${id}-tkm`], per: "ton" },
              ] });
            }}>
              <Plus className="h-3 w-3" /> Thêm bộ 3 dòng (khối lượng, Tkm, cung độ)
            </button>
          </div>}
        </div>
      </details>
      )}
    </div>
  );
}
