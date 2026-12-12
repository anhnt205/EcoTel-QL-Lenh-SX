import { Pick } from "../sheet/SheetSourcesPanel";
import { DEFAULT_RULES, mergeRules, RULE_DEFS, type ChiTieuSheet, type PaMode, type RowRule, type UnloadMode } from "./chiTieuLogic";
import type { ConveyorDoc } from "./conveyorLogic";

const select = "h-7 rounded border bg-white px-1 text-xs";

/** Quy tắc lấy số liệu của từng dòng chỉ tiêu: sản phẩm nghiệm thu, nơi nhận tải (đuôi .PA), nơi dỡ tải, chủng loại hàng, khu vực xúc. */
export default function ChiTieuRulesForm({ doc, edit, sheet }: { doc: ConveyorDoc; edit: (patch: Partial<ConveyorDoc>) => void; sheet: ChiTieuSheet }) {
  const rules = mergeRules(doc.rules);
  const set = (key: string, patch: Partial<RowRule>) => edit({ rules: { ...rules, [key]: { ...rules[key], ...patch } } });
  const strOpts = (v: string[], empty: string) => v.map((x) => ({ value: x, label: x || empty }));
  return (
    <div className="mt-3 space-y-1 border-t pt-3" data-testid="chitieu-rules">
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-bold text-slate-800">Quy tắc lấy số liệu từng dòng</h3>
        <button type="button" className="ml-auto rounded border px-2 py-0.5 text-xs text-slate-700 hover:bg-slate-50" onClick={() => edit({ rules: DEFAULT_RULES })}>
          Về mặc định
        </button>
      </div>
      <p className="text-xs text-gray-500">Mặc định theo cột Ghi chú của file mẫu. Các điều kiện cùng đúng thì chuyến mới được tính vào dòng; để trống = không lọc.</p>
      {RULE_DEFS.map(({ key, label }) => {
        const r = rules[key];
        return (
          <details key={key} className="rounded border border-slate-200 bg-slate-50 px-2 py-1" data-testid={`rule-${key}`}>
            <summary className={`cursor-pointer text-xs font-semibold ${r.off ? "text-gray-400 line-through" : "text-slate-700"}`}>{label}</summary>
            <div className="mt-1 flex flex-wrap items-center gap-2 pb-1">
              <label className="flex items-center gap-1 text-xs">
                <input type="checkbox" checked={!!r.off} onChange={(e) => set(key, { off: e.target.checked })} /> Tắt dòng này
              </label>
              <select className={select} value={r.pa} title="Nơi nhận tải có đuôi .PA" onChange={(e) => set(key, { pa: e.target.value as PaMode })}>
                <option value="any">Nơi nhận tải: tất cả</option>
                <option value="only">Chỉ vỉa có đuôi .PA</option>
                <option value="except">Bỏ vỉa có đuôi .PA</option>
              </select>
              <select className={select} value={r.unload} title="Nơi dỡ tải" onChange={(e) => set(key, { unload: e.target.value as UnloadMode })}>
                <option value="any">Nơi dỡ tải: tất cả</option>
                <option value="conveyor">Chỉ băng tải</option>
                <option value="other">Không phải băng tải</option>
              </select>
              <Pick title="SP nghiệm thu" options={strOpts(sheet.options.products, "(chưa có)")} selected={r.products} onChange={(v) => set(key, { products: v })} />
              <Pick title="Nơi dỡ tải (chọn)" options={strOpts(sheet.options.unloadings, "(chưa có)")} selected={r.unloadings} onChange={(v) => set(key, { unloadings: v })} />
              <Pick title="Chủng loại hàng" options={strOpts(sheet.options.cargos, "(chưa có)")} selected={r.cargos} onChange={(v) => set(key, { cargos: v })} />
              <Pick title="Khu vực xúc" options={strOpts(sheet.options.areas, "(chưa có)")} selected={r.areas} onChange={(v) => set(key, { areas: v })} />
            </div>
          </details>
        );
      })}
    </div>
  );
}
