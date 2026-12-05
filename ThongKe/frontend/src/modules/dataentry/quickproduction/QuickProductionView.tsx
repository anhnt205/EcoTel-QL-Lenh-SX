import { useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Filter, FilterX, Table2, ChevronDown, X } from "lucide-react";
import { DatePickerString } from "@/components/common/DatePickerString";
import ExcelFilterPopup from "@/components/table/ExcelFilterPopup";
import { cn } from "@/lib/utils";
import {
  DETAIL_LEAD,
  DETAIL_REST,
  DIM_LABEL,
  MEASURES,
  SIDE_CONFIG,
  applyFilters,
  dimValue,
  distinctValues,
  formatMeasure,
  pivot,
  rowsOfGroup,
  type DimKey,
  type MeasureKey,
  type QuickFilters,
  type QuickProductionRow,
  type QuickSide,
} from "./quickProduction";
import { quickProductionService } from "./quickProductionService";

/**
 * Tab "Sản lượng" của Nhập liệu Vận tải / Khai thác — sản lượng NHANH theo số liệu đã nhập (chưa cần duyệt Đối chiếu).
 * Giao diện theo 2 PivotTable chủ dự án gửi (2026-12-06): vùng lọc (mỗi trường một ô "(Tất cả) ▾", bấm để tick giá trị —
 * cùng hộp lọc kiểu Excel của phần mềm) + bảng gom theo một trường (Vận tải: Ngày; Khai thác: Máy xúc — đổi được ở
 * "Gom theo") + dòng Tổng cộng. Số liệu: quickProductionService.fetchRows (logic tính do chủ dự án đẩy sau).
 */
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const monthStart = () => {
  const d = new Date();
  return iso(new Date(d.getFullYear(), d.getMonth(), 1));
};

/** Chữ hiện trong ô lọc, như PivotTable: (Tất cả) / giá trị duy nhất / (Nhiều mục). */
const filterText = (sel: string[] | undefined) => (!sel ? "(Tất cả)" : sel.length === 1 ? sel[0] : `(Nhiều mục: ${sel.length})`);

export default function QuickProductionView({ side }: { side: QuickSide }) {
  const cfg = SIDE_CONFIG[side];
  const [fromDate, setFromDate] = useState(monthStart);
  const [toDate, setToDate] = useState(() => iso(new Date()));
  const [filters, setFilters] = useState<QuickFilters>({});
  const [groupBy, setGroupBy] = useState<DimKey>(cfg.groupBy);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["quick-production", side, fromDate, toDate],
    queryFn: () => quickProductionService.fetch(side, fromDate, toDate),
    enabled: Boolean(fromDate && toDate && fromDate <= toDate),
    staleTime: 30_000,
  });
  const rows = useMemo<QuickProductionRow[]>(() => data?.rows ?? [], [data]);
  const issues = data?.issues ?? [];
  const errorText = (error as { response?: { data?: { message?: string } } } | null)?.response?.data?.message;

  const shown = useMemo(() => applyFilters(rows, filters), [rows, filters]);
  const table = useMemo(() => pivot(shown, groupBy), [shown, groupBy]);
  const activeCount = Object.keys(filters).length;
  const groupOptions: DimKey[] = useMemo(() => Array.from(new Set<DimKey>([cfg.groupBy, "day", "month", ...cfg.filters])), [cfg]);

  // ô đang xem chi tiết: key = giá trị nhóm (vd ngày "7"), null = dòng Tổng cộng
  const [drill, setDrill] = useState<{ key: string | null } | null>(null);
  const drillRows = useMemo(() => (drill ? rowsOfGroup(shown, groupBy, drill.key) : []), [drill, shown, groupBy]);

  const setFilter = (key: DimKey, values: string[] | null) =>
    setFilters((prev) => {
      const next = { ...prev };
      if (values == null) delete next[key];
      else next[key] = values;
      return next;
    });

  return (
    <div className="space-y-4">
      {/* ── Vùng lọc ─────────────────────────────────────────────── */}
      <div className="bg-white dark:bg-gray-900 p-4 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm space-y-3">
        <div className="flex flex-wrap items-end gap-3 text-xs">
          <label className="flex flex-col gap-1">
            <span className="font-medium text-gray-600 dark:text-gray-400">Từ ngày</span>
            <DatePickerString value={fromDate} onChange={setFromDate} className="w-36" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-medium text-gray-600 dark:text-gray-400">Đến ngày</span>
            <DatePickerString value={toDate} onChange={setToDate} className="w-36" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-medium text-gray-600 dark:text-gray-400">Gom theo</span>
            <select
              value={groupBy}
              onChange={(e) => setGroupBy(e.target.value as DimKey)}
              className="h-9 rounded-md border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-2 text-xs min-w-40"
              aria-label="Gom theo"
            >
              {groupOptions.map((k) => (
                <option key={k} value={k}>{DIM_LABEL[k]}</option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => setFilters({})}
            disabled={!activeCount}
            className="h-9 inline-flex items-center gap-1.5 rounded-md border border-gray-300 dark:border-gray-700 px-3 text-gray-600 hover:bg-gray-50 disabled:opacity-40 dark:hover:bg-gray-800"
          >
            <FilterX className="h-3.5 w-3.5" />
            Bỏ lọc{activeCount ? ` (${activeCount})` : ""}
          </button>
          {fromDate > toDate && <span className="text-amber-600">"Từ ngày" đang sau "Đến ngày".</span>}
        </div>

        {/* các ô lọc như PivotTable: Nhãn | (Tất cả) ▾ */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-1.5">
          {cfg.filters.map((key) => (
            <FilterCell
              key={key}
              label={DIM_LABEL[key]}
              selected={filters[key]}
              values={() => distinctValues(applyFilters(rows, filters, key), key)}
              onApply={(v) => setFilter(key, v)}
            />
          ))}
        </div>
      </div>

      {/* chuyến chưa tính được (thiếu danh mục…) — vẫn đếm Số chuyến / Ca xe, các cột tính để trống */}
      {issues.length > 0 && (
        <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200 max-h-32 overflow-y-auto">
          <div className="font-semibold mb-0.5">
            {data?.failedTrips ?? 0} chuyến chưa tính được m3 / tấn / Tkm (vẫn tính Số chuyến, Ca xe):
          </div>
          <ul className="list-disc pl-4">
            {issues.map((it) => (
              <li key={it.message}>
                {it.message} <span className="text-amber-700 dark:text-amber-400">({it.count} chuyến)</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* ── Bảng ──────────────────────────────────────────────────── */}
      <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 text-sm font-bold text-gray-900 dark:text-gray-100">
            <Table2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>{cfg.title}</span>
          </div>
          <span className="text-xs text-gray-500">
            Theo số liệu đã nhập, chưa cần duyệt Đối chiếu · <strong className="text-gray-800 dark:text-gray-200">{shown.length}</strong> dòng
          </span>
        </div>
        {/* bảng tổng hợp (trái) + khung xem nhanh các chuyến cấu thành (phải, khi bấm một số) — 2026-12-06 */}
        <div className={cn("grid gap-3 items-start", drill && "lg:grid-cols-2")}>
        <div className="overflow-auto max-h-[65vh] rounded-lg border border-gray-200 dark:border-gray-800">
          <table className="w-full text-xs border-collapse">
            <thead className="sticky top-0 z-[1]">
              <tr className="bg-blue-600 text-white">
                <th className="px-3 py-2 text-left font-bold border-r border-blue-400/60 min-w-24">{DIM_LABEL[groupBy]}</th>
                {cfg.measures.map((m) => (
                  <th key={m} className="px-3 py-2 text-right font-bold border-r border-blue-400/60 last:border-r-0 whitespace-nowrap">
                    {MEASURES[m].label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.lines.length === 0 ? (
                <tr>
                  <td colSpan={cfg.measures.length + 1} className="h-28 text-center text-gray-400">
                    {isLoading
                      ? "Đang tải…"
                      : isError
                        ? errorText || "Không tải được số liệu sản lượng nhanh."
                        : rows.length === 0
                          ? "Chưa có số liệu sản lượng nhanh trong khoảng ngày này."
                          : "Không có dòng nào khớp bộ lọc."}
                  </td>
                </tr>
              ) : (
                table.lines.map((l, i) => (
                  <tr
                    key={l.key}
                    className={cn(
                      "border-b border-gray-100 dark:border-gray-800/60",
                      drill?.key === l.key
                        ? "bg-blue-100 dark:bg-blue-900/50"
                        : i % 2
                          ? "bg-gray-50/60 dark:bg-gray-900/40"
                          : "bg-white dark:bg-gray-950",
                    )}
                  >
                    <td className="px-3 py-1.5 font-medium text-gray-800 dark:text-gray-200 border-r border-gray-100 dark:border-gray-800">{l.key}</td>
                    {cfg.measures.map((m) => (
                      <td key={m} className="border-r border-gray-100 dark:border-gray-800 last:border-r-0 p-0">
                        {/* bấm số → các chuyến cấu thành (như nhấp đúp ô PivotTable) */}
                        <button
                          type="button"
                          onClick={() => setDrill({ key: l.key })}
                          title="Bấm để xem các chuyến cấu thành số liệu này"
                          className="w-full px-3 py-1.5 text-right tabular-nums hover:bg-blue-50 hover:text-blue-700 hover:underline dark:hover:bg-blue-950/40"
                        >
                          {formatMeasure(l.values[m], MEASURES[m].scale)}
                        </button>
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
            {table.lines.length > 0 && (
              <tfoot className="sticky bottom-0">
                <tr className="bg-blue-50 dark:bg-blue-950/50 font-bold text-gray-900 dark:text-gray-100 border-t-2 border-blue-200 dark:border-blue-800">
                  <td className="px-3 py-2 border-r border-blue-100 dark:border-blue-900">Tổng cộng</td>
                  {cfg.measures.map((m) => (
                    <td key={m} className="border-r border-blue-100 dark:border-blue-900 last:border-r-0 p-0">
                      <button
                        type="button"
                        onClick={() => setDrill({ key: null })}
                        title="Bấm để xem tất cả các chuyến"
                        className="w-full px-3 py-2 text-right tabular-nums font-bold hover:bg-blue-100 hover:underline dark:hover:bg-blue-900/50"
                      >
                        {formatMeasure(table.total.values[m], MEASURES[m].scale)}
                      </button>
                    </td>
                  ))}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        {drill && (
          <TripDetailPanel
            onClose={() => setDrill(null)}
            title={drill.key == null ? "Tất cả các chuyến" : `${DIM_LABEL[groupBy]}: ${drill.key}`}
            rows={drillRows}
            measures={cfg.measures}
          />
        )}
        </div>
      </div>
    </div>
  );
}

/**
 * Khung XEM NHANH bên phải: các chuyến cấu thành một ô (như sheet "Details" Excel tạo khi nhấp đúp ô PivotTable) —
 * 2026-12-06, chủ dự án: "bảng danh sách để dạng preview bên phải nhé, nhìn cho khách quan".
 */
function TripDetailPanel({
  onClose,
  title,
  rows,
  measures,
}: {
  onClose: () => void;
  title: string;
  rows: QuickProductionRow[];
  measures: MeasureKey[];
}) {
  const total = useMemo(() => pivot(rows, "month").total, [rows]);
  const sorted = useMemo(
    () => [...rows].sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "") || String(a.shift ?? "").localeCompare(String(b.shift ?? "")) || (a.tripId ?? 0) - (b.tripId ?? 0)),
    [rows],
  );
  return (
    <section aria-label="Các chuyến cấu thành" className="rounded-lg border border-blue-200 dark:border-blue-900 bg-white dark:bg-gray-950 flex flex-col min-w-0 max-h-[65vh]">
      <div className="flex items-start justify-between gap-2 px-3 py-2 border-b border-blue-100 dark:border-blue-900 bg-blue-50/60 dark:bg-blue-950/30 rounded-t-lg">
        <div className="min-w-0">
          <div className="text-xs font-bold text-gray-900 dark:text-gray-100 truncate">Các chuyến cấu thành — {title}</div>
          <div className="text-[11px] text-gray-500">{rows.length} dòng chuyến</div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng khung xem chuyến"
          className="shrink-0 rounded p-1 text-gray-500 hover:bg-gray-200 hover:text-gray-800 dark:hover:bg-gray-800"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
        <div className="flex-1 min-h-0 overflow-auto">
          <table className="w-full text-xs border-collapse">
            <thead className="sticky top-0 z-[1]">
              <tr className="bg-blue-600 text-white">
                {/* Ngày · Ca · Số xe → các cột số (nhìn ngay, không phải cuộn) → các trường còn lại */}
                <th className="px-2 py-1.5 text-right font-bold">#</th>
                {DETAIL_LEAD.map((d) => (
                  <th key={d} className="px-2 py-1.5 text-left font-bold whitespace-nowrap">{DIM_LABEL[d]}</th>
                ))}
                {measures.map((m) => (
                  <th key={m} className="px-2 py-1.5 text-right font-bold whitespace-nowrap">{MEASURES[m].label}</th>
                ))}
                {DETAIL_REST.map((d) => (
                  <th key={d} className="px-2 py-1.5 text-left font-bold whitespace-nowrap">{DIM_LABEL[d]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted.map((r, i) => (
                <tr key={r.tripId ?? i} className={cn("border-b border-gray-100 dark:border-gray-800/60", i % 2 ? "bg-gray-50/60 dark:bg-gray-900/40" : "")}>
                  <td className="px-2 py-1 text-right text-gray-400 tabular-nums">{i + 1}</td>
                  {DETAIL_LEAD.map((d) => (
                    <td key={d} className="px-2 py-1 whitespace-nowrap">{d === "day" ? dmyOf(r.date) : dimValue(r, d)}</td>
                  ))}
                  {measures.map((m) => (
                    <td key={m} className="px-2 py-1 text-right tabular-nums">{formatMeasure(Number(r[m] ?? 0), MEASURES[m].scale)}</td>
                  ))}
                  {DETAIL_REST.map((d) => (
                    <td key={d} className="px-2 py-1 whitespace-nowrap">{dimValue(r, d)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
            <tfoot className="sticky bottom-0">
              <tr className="bg-blue-50 dark:bg-blue-950/50 font-bold border-t-2 border-blue-200 dark:border-blue-800">
                <td className="px-2 py-1.5" colSpan={DETAIL_LEAD.length + 1}>Tổng cộng</td>
                {measures.map((m) => (
                  <td key={m} className="px-2 py-1.5 text-right tabular-nums">{formatMeasure(total.values[m], MEASURES[m].scale)}</td>
                ))}
                <td colSpan={DETAIL_REST.length} />
              </tr>
            </tfoot>
          </table>
        </div>
    </section>
  );
}

const dmyOf = (iso?: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "");

/** Một ô lọc kiểu PivotTable: nhãn + nút "(Tất cả) ▾" mở hộp tick giá trị. */
function FilterCell({
  label,
  selected,
  values,
  onApply,
}: {
  label: string;
  selected: string[] | undefined;
  values: () => string[];
  onApply: (v: string[] | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const list = useMemo(() => (open ? values() : []), [open, values]);
  const active = !!selected;
  return (
    <div className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)] items-center gap-2 text-xs">
      <span className="truncate font-medium text-gray-600 dark:text-gray-400" title={label}>{label}</span>
      <button
        ref={ref}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={`Lọc theo ${label}`}
        className={cn(
          "h-8 inline-flex items-center justify-between gap-2 rounded-md border px-2 text-left min-w-0",
          active
            ? "border-blue-400 bg-blue-50 text-blue-800 dark:border-blue-700 dark:bg-blue-950/40 dark:text-blue-200"
            : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300",
        )}
      >
        <span className="truncate">{filterText(selected)}</span>
        {active ? <Filter className="h-3.5 w-3.5 shrink-0" /> : <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" />}
      </button>
      {open && ref.current && (
        <ExcelFilterPopup
          anchor={ref.current}
          title={label}
          values={list}
          selected={selected ?? null}
          onApply={(next) => {
            onApply(next);
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}

export type { QuickProductionRow };
