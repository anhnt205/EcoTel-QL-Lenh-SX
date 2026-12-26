import { Trash2 } from "lucide-react";
import AddPicker from "./AddPicker";
import { ValueFilter } from "./DynamicFilterBar";
import type { ConveyorDoc } from "./conveyorLogic";
import { cleanPivot, DYNAMIC_HIDDEN_DIMS, type PivotConfig } from "./dynamicLogic";
import { usePivotFields } from "./pivotFields";
import { UNIT_DIM } from "./unitViews";

const BLOCK = "space-y-1.5 rounded border p-2";
const CHIP = "flex items-center gap-1 rounded border bg-white px-1.5 py-1";
const SELECT = "h-8 min-w-0 flex-1 rounded border bg-white px-2 text-xs";

/**
 * Khung thiết kế của hai biểu theo đơn vị (Hệ số ngày mưa, Chênh lệch trắc địa) — cùng kiểu khung Báo cáo động (2026-12-27): DỮ LIỆU (Đơn vị; Ngày mưa
 * Có / Không chỉ ở biểu hệ số ngày mưa), SỐ LIỆU (cột số lấy vào), NƠI NHẬN. Các trường đã chọn sẵn theo biểu; người dùng đổi được. Tháng ở thanh phía trên.
 */
export default function UnitForm({ doc, edit, year, month }: { doc: ConveyorDoc; edit: (patch: Partial<ConveyorDoc>) => void; year: number; month: number }) {
  const fields = usePivotFields();
  const cfg = cleanPivot(doc.layout);
  const set = (patch: Partial<PivotConfig>) => edit({ layout: { ...cfg, ...patch } });
  const measures = fields?.measures ?? [];
  const label = (id: string) => fields?.dims.find((d) => d.id === id)?.label ?? id;
  const pick = (i: number, id: string) => set({ measures: Object.assign([...cfg.measures], { [i]: id }) });
  const select = (i: number, title: string) => (
    <label className={CHIP} key={i}>
      <span className="w-24 shrink-0 text-slate-500">{title}</span>
      <select className={SELECT} value={cfg.measures[i] ?? ""} onChange={(e) => pick(i, e.target.value)} data-testid={`unit-measure-${i}`}>
        {measures.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
      </select>
    </label>
  );
  const rain = cfg.view === "rain";
  // Lọc thêm (PXVT, loại hàng, khu vực xúc…): nằm ở khung này, không còn ở thanh phía trên bảng (chủ dự án 2026-12-27: "cho vào bảng bên trái")
  const shownHere = [...cfg.rows, ...(cfg.view === "xtab" ? [] : [UNIT_DIM]), ...(rain ? ["rainy"] : [])];
  const extraIds = Object.keys(cfg.filters).filter((id) => !shownHere.includes(id));
  const addable = (fields?.dims ?? []).filter((d) => !shownHere.includes(d.id) && !extraIds.includes(d.id) && !DYNAMIC_HIDDEN_DIMS.includes(d.id) && !(rain && d.id === "rainy"));
  const dropFilter = (id: string) => { const { [id]: _drop, ...rest } = cfg.filters; return rest; };
  const filterSection = (
    <section className={BLOCK} data-testid="unit-filters">
      <div className="font-semibold">Lọc dữ liệu <span className="font-normal text-gray-500">(Tất cả hoặc từng giá trị)</span></div>
      {extraIds.map((id) => (
        <div key={id} className={CHIP} data-testid={`unit-filter-${id}`}>
          <span className="flex-1 truncate">{label(id)}</span>
          <ValueFilter id={id} label={label(id)} cfg={cfg} year={year} month={month} set={(filters) => set({ filters })} compact keepEmpty />
          <button type="button" title="Bỏ bộ lọc này" className="rounded p-1 text-red-500 hover:bg-red-50" onClick={() => set({ filters: dropFilter(id) })}><Trash2 className="h-3.5 w-3.5" /></button>
        </div>
      ))}
      <AddPicker label="Thêm bộ lọc" searchHint="Tìm trường…" options={addable} onAdd={(ids) => set({ filters: { ...cfg.filters, ...Object.fromEntries(ids.map((id) => [id, [] as string[]])) } })} />
    </section>
  );
  if (cfg.view === "xtab") {
    return (
      <div className="space-y-3 text-xs" data-testid="unit-form">
        <section className={BLOCK}>
          <div className="font-semibold">Dòng <span className="font-normal text-gray-500">(mỗi xe một dòng)</span></div>
          {cfg.rows.map((id, i) => <div key={id} className={CHIP}><span className="w-4 text-gray-400">{i + 1}</span><span className="flex-1 truncate">{label(id)}</span></div>)}
        </section>
        <section className={BLOCK}>
          <div className="font-semibold">Cột <span className="font-normal text-gray-500">(chia theo)</span></div>
          {(cfg.cols ?? []).map((id, i) => <div key={id} className={CHIP}><span className="w-4 text-gray-400">{i + 1}</span><span className="flex-1 truncate">{label(id)}</span></div>)}
        </section>
        <section className={BLOCK}>
          <div className="font-semibold">Số liệu <span className="font-normal text-gray-500">(số điền vào ô)</span></div>
          {select(0, "Số liệu")}
        </section>
        {filterSection}
        <div className="text-[11px] text-gray-500">Chọn nhiều tháng: dùng thanh phía trên bảng.</div>
      </div>
    );
  }

  return (
    <div className="space-y-3 text-xs" data-testid="unit-form">
      <section className={BLOCK}>
        <div className="font-semibold">Dữ liệu <span className="font-normal text-gray-500">(báo cáo lọc theo dữ liệu)</span></div>
        <div className="text-[11px] text-gray-500">Mỗi đơn vị một dòng. Bên phải mỗi trường: chọn <b>Tất cả</b> hoặc từng giá trị.</div>
        <div className={CHIP} data-testid="unit-dim-unit">
          <span className="flex-1 truncate">{label(UNIT_DIM)}</span>
          <ValueFilter id={UNIT_DIM} label={label(UNIT_DIM)} cfg={cfg} year={year} month={month} set={(filters) => set({ filters })} compact />
        </div>
        {rain && (
          <div className={CHIP} data-testid="unit-dim-rainy">
            <span className="flex-1 truncate">{label("rainy")} <span className="text-gray-400">(Có / Không → cột Ngày mưa / không mưa)</span></span>
            <ValueFilter id="rainy" label={label("rainy")} cfg={cfg} year={year} month={month} set={(filters) => set({ filters })} compact keepEmpty />
          </div>
        )}
      </section>

      <section className={BLOCK}>
        <div className="font-semibold">Số liệu <span className="font-normal text-gray-500">(cột số lấy vào báo cáo)</span></div>
        {rain ? select(0, "Số liệu") : (
          <>
            {select(0, "Số thống kê")}
            {select(1, "Số nghiệm thu")}
          </>
        )}
        <div className="text-[11px] text-gray-500">
          {rain ? "Tổng số = không mưa + mưa; tỷ lệ khuyến khích = ngày mưa ÷ tổng số." : "Chênh lệch = số nghiệm thu − số thống kê; tỷ lệ = chênh lệch ÷ số nghiệm thu."}
        </div>
      </section>

      {filterSection}

      <section className={BLOCK}>
        <div className="font-semibold">Nơi nhận</div>
        <textarea
          className="min-h-20 w-full rounded border bg-white px-2 py-1 text-xs"
          value={cfg.recipients ?? ""}
          placeholder="Mỗi dòng một nơi nhận"
          onChange={(e) => set({ recipients: e.target.value })}
          data-testid="unit-recipients"
        />
      </section>
      <div className="text-[11px] text-gray-500">Chọn nhiều tháng: dùng thanh phía trên bảng.</div>
    </div>
  );
}
