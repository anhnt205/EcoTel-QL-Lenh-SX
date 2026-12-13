import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Pick } from "../sheet/SheetSourcesPanel";
import { BY_LABEL, DEFAULT_LAYOUT, mergeLayout, type By, type ChiTieuSheet, type ColDef, type ColGroup, type Kind, type Layout, type Measure, type PaMode, type RowDef, type RowRule, type UnloadMode } from "./chiTieuLogic";
import type { ConveyorDoc } from "./conveyorLogic";

const select = "h-7 rounded border bg-white px-1 text-xs";
const input = "h-7 rounded border bg-white px-1.5 text-xs";
const smallBtn = "inline-flex items-center gap-1 rounded border border-dashed px-2 py-1 text-xs font-semibold border-blue-400 text-blue-700 hover:bg-blue-50";
const KIND_LABEL: Record<Kind, string> = { section: "Đề mục (chỉ tiêu đề)", data: "Số liệu (lấy theo quy tắc)", sum: "Cộng các dòng khác", ratio: "Tỉ số (Tkm ÷ khối lượng)" };
const MEASURE_LABEL: Record<Measure, string> = { m3: "Khối lượng m³", ton: "Khối lượng tấn", tkm: "Tkm" };
let seq = 0;
const newId = (p: string) => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`;
const noRule = (): RowRule => ({ products: [], pa: "any", unload: "any", unloadings: [], cargos: [], areas: [] });

/** Sửa CẤU TRÚC bảng: nhóm cột, cột trong nhóm, dòng (đề mục / số liệu / cộng / tỉ số) và quy tắc lấy số của từng dòng. */
export default function ChiTieuLayoutForm({ doc, edit, sheet }: { doc: ConveyorDoc; edit: (patch: Partial<ConveyorDoc>) => void; sheet: ChiTieuSheet }) {
  const layout = mergeLayout(doc.layout, doc.rules);
  const save = (l: Layout) => edit({ layout: l });
  const setGroup = (id: string, patch: Partial<ColGroup>) => save({ ...layout, groups: layout.groups.map((g) => (g.id === id ? { ...g, ...patch } : g)) });
  const setCol = (gid: string, cid: string, patch: Partial<ColDef>) =>
    setGroup(gid, { cols: layout.groups.find((g) => g.id === gid)!.cols.map((c) => (c.id === cid ? { ...c, ...patch } : c)) });
  const setRow = (id: string, patch: Partial<RowDef>) => save({ ...layout, rows: layout.rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  const setRule = (id: string, patch: Partial<RowRule>) => setRow(id, { rule: { ...(layout.rows.find((r) => r.id === id)?.rule ?? noRule()), ...patch } });
  const move = (i: number, d: -1 | 1) => {
    const rows = [...layout.rows];
    const j = i + d;
    if (j < 0 || j >= rows.length) return;
    [rows[i], rows[j]] = [rows[j], rows[i]];
    save({ ...layout, rows });
  };
  const removeRow = (id: string) => save({ ...layout, rows: layout.rows.filter((r) => r.id !== id).map((r) => (r.of ? { ...r, of: r.of.filter((x) => x !== id) } : r)) });
  const strOpts = (v: string[]) => v.map((x) => ({ value: x, label: x || "(trống)" }));
  const firstGroup = layout.groups[0]?.id ?? "";

  return (
    <div className="mt-3 space-y-2 border-t pt-3" data-testid="chitieu-layout">
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-bold text-slate-800">Cấu trúc bảng</h3>
        <button type="button" className="ml-auto rounded border px-2 py-0.5 text-xs text-slate-700 hover:bg-slate-50" onClick={() => save(DEFAULT_LAYOUT)}>
          Về mẫu gốc
        </button>
      </div>
      <p className="text-xs text-gray-500">Tự thêm / bớt / đổi tên nhóm cột, cột và dòng; mỗi dòng số liệu có quy tắc lấy số riêng. Mặc định theo file mẫu.</p>

      <details className="rounded border border-slate-200 bg-white px-2 py-1" open>
        <summary className="cursor-pointer text-xs font-bold text-slate-700">Nhóm cột và cột ({layout.groups.length} nhóm)</summary>
        <div className="mt-1 space-y-2">
          {layout.groups.map((g) => (
            <div key={g.id} className="space-y-1 rounded border border-slate-200 bg-slate-50 p-1.5" data-testid={`group-${g.id}`}>
              <div className="flex flex-wrap items-center gap-1">
                <input className={`${input} w-28 font-bold`} aria-label="Tên nhóm cột" value={g.label} onChange={(e) => setGroup(g.id, { label: e.target.value })} />
                <select className={`${select} min-w-0 flex-1`} aria-label="Chia cột theo" value={g.by} onChange={(e) => setGroup(g.id, { by: e.target.value as By })}>
                  {(Object.keys(BY_LABEL) as By[]).map((b) => (
                    <option key={b} value={b}>Chia theo: {BY_LABEL[b]}</option>
                  ))}
                </select>
                <button type="button" title="Bỏ nhóm cột này" className="rounded p-1 text-red-500 hover:bg-red-50" onClick={() => save({ groups: layout.groups.filter((x) => x.id !== g.id), rows: layout.rows })}>
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
              {g.cols.map((c) => (
                <div key={c.id} className="flex items-center gap-1">
                  <input className={`${input} w-20`} aria-label="Tên cột" value={c.label} onChange={(e) => setCol(g.id, c.id, { label: e.target.value, ...(c.match.trim() ? {} : { match: c.label }) })} />
                  <input className={`${input} min-w-0 flex-1`} aria-label="Mã khớp" placeholder={`mã khớp (để trống = "${c.label}")`} value={c.match} onChange={(e) => setCol(g.id, c.id, { match: e.target.value })} />
                  <button type="button" title="Bỏ cột" className="rounded p-1 text-red-500 hover:bg-red-50" onClick={() => setGroup(g.id, { cols: g.cols.filter((x) => x.id !== c.id) })}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              <div className="flex items-center gap-3">
                <button type="button" className={smallBtn} onClick={() => setGroup(g.id, { cols: [...g.cols, { id: newId("c"), label: "Cột mới", match: "" }] })}>
                  <Plus className="h-3 w-3" /> Thêm cột
                </button>
                <label className="flex items-center gap-1 text-xs">
                  <input type="checkbox" checked={g.other} onChange={(e) => setGroup(g.id, { other: e.target.checked })} /> Cột "Khác" (gom phần không khớp)
                </label>
              </div>
            </div>
          ))}
          <button type="button" className={smallBtn} onClick={() => save({ ...layout, groups: [...layout.groups, { id: newId("g"), label: "Nhóm mới", by: "area", other: true, cols: [] }] })}>
            <Plus className="h-3 w-3" /> Thêm nhóm cột
          </button>
        </div>
      </details>

      <details className="rounded border border-slate-200 bg-white px-2 py-1" open>
        <summary className="cursor-pointer text-xs font-bold text-slate-700">Các dòng ({layout.rows.length})</summary>
        <div className="mt-1 space-y-1">
          {layout.rows.map((r, i) => {
            const rl = r.rule ?? noRule();
            return (
              <details key={r.id} className="rounded border border-slate-200 bg-slate-50 px-2 py-1" data-testid={`row-${r.id}`}>
                <summary className={`cursor-pointer text-xs ${r.kind === "section" || r.level === 0 ? "font-bold" : ""} ${rl.off ? "text-gray-400 line-through" : "text-slate-700"}`} style={{ paddingLeft: r.level * 10 }}>
                  {r.tt ? `${r.tt}. ` : ""}{r.label || "(chưa đặt tên)"} <span className="font-normal text-gray-400">· {r.kind === "section" ? "đề mục" : r.kind === "data" ? MEASURE_LABEL[r.measure ?? "m3"] : r.kind === "sum" ? "cộng" : "tỉ số"}</span>
                </summary>
                <div className="mt-1 space-y-1 pb-1">
                  <div className="flex flex-wrap items-center gap-1">
                    <input className={`${input} w-12`} aria-label="TT" placeholder="TT" value={r.tt} onChange={(e) => setRow(r.id, { tt: e.target.value })} />
                    <input className={`${input} min-w-0 flex-1`} aria-label="Nội dung dòng" value={r.label} onChange={(e) => setRow(r.id, { label: e.target.value })} />
                    <input className={`${input} w-14`} aria-label="ĐVT" placeholder="ĐVT" value={r.unit} onChange={(e) => setRow(r.id, { unit: e.target.value })} />
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    <select className={select} aria-label="Loại dòng" value={r.kind} onChange={(e) => {
                      const kind = e.target.value as Kind;
                      setRow(r.id, { kind, ...(kind === "data" ? { rule: r.rule ?? noRule(), measure: r.measure ?? "m3" } : {}), ...(kind === "sum" || kind === "ratio" ? { of: r.of ?? [], per: r.per ?? "ton" } : {}) });
                    }}>
                      {(Object.keys(KIND_LABEL) as Kind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
                    </select>
                    {r.kind !== "section" && (
                      <select className={select} aria-label="Hiện số ở nhóm cột" value={r.group} onChange={(e) => setRow(r.id, { group: e.target.value })}>
                        {!layout.groups.some((g) => g.id === r.group) && <option value={r.group}>(chọn nhóm cột)</option>}
                        {layout.groups.map((g) => <option key={g.id} value={g.id}>Cột: {g.label}</option>)}
                      </select>
                    )}
                    <select className={select} aria-label="Thụt lề" value={r.level} onChange={(e) => setRow(r.id, { level: Number(e.target.value) as 0 | 1 | 2 })}>
                      <option value={0}>Cấp 1 (đậm)</option>
                      <option value={1}>Cấp 2</option>
                      <option value={2}>Cấp 3</option>
                    </select>
                    <span className="flex-1" />
                    <button type="button" title="Lên" className="rounded p-1 hover:bg-slate-200" onClick={() => move(i, -1)}><ArrowUp className="h-3.5 w-3.5" /></button>
                    <button type="button" title="Xuống" className="rounded p-1 hover:bg-slate-200" onClick={() => move(i, 1)}><ArrowDown className="h-3.5 w-3.5" /></button>
                    <button type="button" title="Bỏ dòng này" className="rounded p-1 text-red-500 hover:bg-red-50" onClick={() => removeRow(r.id)}><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>

                  {r.kind === "data" && (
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
                      <Pick title="SP nghiệm thu" options={strOpts(sheet.options.products)} selected={rl.products} onChange={(v) => setRule(r.id, { products: v })} />
                      <Pick title="Nơi dỡ tải (chọn)" options={strOpts(sheet.options.unloadings)} selected={rl.unloadings} onChange={(v) => setRule(r.id, { unloadings: v })} />
                      <Pick title="Chủng loại hàng" options={strOpts(sheet.options.cargos)} selected={rl.cargos} onChange={(v) => setRule(r.id, { cargos: v })} />
                      <Pick title="Khu vực xúc" options={strOpts(sheet.options.areas)} selected={rl.areas} onChange={(v) => setRule(r.id, { areas: v })} />
                    </div>
                  )}
                  {r.kind === "sum" && (
                    <Pick title="Cộng các dòng" options={layout.rows.filter((x) => x.id !== r.id && x.kind !== "section").map((x) => ({ value: x.id, label: `${x.tt ? `${x.tt}. ` : ""}${x.label}` }))} selected={r.of ?? []} onChange={(v) => setRow(r.id, { of: v })} />
                  )}
                  {r.kind === "ratio" && (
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
          <div className="flex flex-wrap gap-2 pt-1">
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
          </div>
        </div>
      </details>
    </div>
  );
}
