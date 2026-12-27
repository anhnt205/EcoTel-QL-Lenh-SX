import { useCallback, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FilterX, Table2, ChevronDown, X } from "lucide-react";
import { DatePickerString } from "@/components/common/DatePickerString";
import NoticeIcon from "@/components/common/NoticeIcon";
import ExcelFilterPopup from "@/components/table/ExcelFilterPopup";
import { fullRange, cn, MAX_LIST_DAYS } from "@/lib/utils";
import {
  BLANK,
  DIM_LABEL,
  MEASURES,
  SIDE_CONFIG,
  ALL_ISSUES,
  applyFilters,
  filterByIssue,
  dimValue,
  distinctValues,
  groupKeyOf,
  sortDims,
  formatMeasure,
  pivot,
  sumLines,
  type DimKey,
  type MeasureKey,
  type PivotLine,
  type QuickFilters,
  type QuickProductionRow,
  type QuickSide,
} from "./quickProduction";
import { quickProductionService } from "./quickProductionService";
import QuickDataTable, { type QuickCol } from "./QuickDataTable";
import SangTuyenPivotTable from "./SangTuyenPivotTable";
import { FilterCell } from "./FilterCell";
import { SANG_TUYEN_PIVOT_DIMS } from "./sangTuyenPivot";
import type { NoteSheet } from "@/lib/excelBook";

/** 2026-12-19 (chủ dự án: "trống thì để trắng"): giá trị trống hiển thị TRẮNG (không "(Trống)"); lọc vẫn gọi là (Trống). */
const shownDim = (r: QuickProductionRow, d: DimKey): string => {
  const v = dimValue(r, d);
  return v === BLANK ? "" : v;
};

const exportName = (side: QuickSide) => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  const name = SIDE_CONFIG[side].fuelSheet ? `nhien-lieu-${side.replace("Fuel", "")}` : `san-luong-${side}`;
  return `${name}-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}.xlsx`;
};

/**
 * Tab "Sản lượng" của Nhập liệu Vận tải / Khai thác — sản lượng NHANH theo số liệu đã nhập (chưa cần duyệt Đối chiếu).
 * Giao diện theo 2 PivotTable chủ dự án gửi (2026-12-06): vùng lọc (mỗi trường một ô "(Tất cả) ▾", bấm để tick giá trị —
 * cùng hộp lọc kiểu Excel của phần mềm) + bảng gom theo một trường (Vận tải: Ngày; Khai thác: Máy xúc — đổi được ở
 * "Gom theo") + dòng Tổng cộng. Số liệu: quickProductionService.fetchRows (logic tính do chủ dự án đẩy sau).
 */

/** paper: xem như tờ báo cáo (mục Báo cáo 1.6, 2026-12-20) — bảng Sàng tuyển có đầu biểu chuẩn trên màn hình và trong file Excel. */
export default function QuickProductionView({ side, paper }: { side: QuickSide; paper?: { unit: string; title: string } }) {
  const cfg = SIDE_CONFIG[side];
  // bảng nhiên liệu: mỗi dòng là một phiếu, chữ trên màn đổi theo
  const noun = cfg.fuelSheet ? "nhiên liệu nhanh" : "sản lượng nhanh";
  const unit = cfg.fuelSheet ? "phiếu" : "chuyến";
  // 2026-12-06 (chủ dự án: "lọc ngày ... để mặc định đi, đừng chọn sẵn thế"): trống = mọi số liệu đã nhập; lọc bằng
  // ô Năm / Tháng, hoặc tự chọn Từ / Đến ngày (bấm ✕ để bỏ)
  // 2026-12-08 (chủ dự án: "Đổi như bảng lệnh. Đảm bảo luôn nhanh") THAY chốt trên: mặc định THÁNG HIỆN TẠI, tối đa MAX_LIST_DAYS ngày;
  // ô trống = theo tháng của ô còn lại (máy chủ cũng làm vậy) — không còn tính toàn bộ lịch sử mỗi lần mở tab.
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const range = useMemo(() => fullRange(fromDate, toDate), [fromDate, toDate]);
  const badRange = range.from > range.to;
  const [filters, setFilters] = useState<QuickFilters>({});
  // "Hiển thị số liệu theo": chọn các cột số hiện trong bảng (null = tất cả; 2026-12-19)
  const [pickedMeasures, setPickedMeasures] = useState<string[] | null>(null);
  const measures = useMemo(() => {
    const m = pickedMeasures ? cfg.measures.filter((k) => pickedMeasures.includes(MEASURES[k].label)) : cfg.measures;
    return m.length ? m : cfg.measures;
  }, [cfg.measures, pickedMeasures]);
  // 2026-12-18 (chủ dự án: "tôi muốn hiện cột Máy xúc / Tầng nhận tải / Nơi nhận tải"): gom theo NHIỀU trường, mỗi trường một cột
  const isPivotLayout = side === "sangTuyen"; // Sàng tuyển: bảng PivotTable cố định (sangTuyenPivot.ts), không có "Hiển thị dữ liệu theo"
  const [groupBy, setGroupBy] = useState<DimKey[]>([cfg.groupBy]);
  const toggleGroup = (k: DimKey) =>
    setGroupBy((prev) => (prev.includes(k) ? (prev.length > 1 ? prev.filter((x) => x !== k) : prev) : sortDims(side, [...prev, k])));
  /** Hộp chọn cột: các cột xếp theo thứ tự mặc định của bảng nhập liệu (kéo thả tiêu đề để đổi). */
  const applyGroups = (keys: DimKey[]) => setGroupBy((prev) => (keys.length ? sortDims(side, keys) : prev));

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["quick-production", side, range.from, range.to],
    queryFn: () => quickProductionService.fetch(side, range.from, range.to),
    enabled: !badRange,
    staleTime: 30_000,
  });
  const rows = useMemo<QuickProductionRow[]>(() => data?.rows ?? [], [data]);
  const issues = data?.issues ?? [];
  const errorText = (error as { response?: { data?: { message?: string } } } | null)?.response?.data?.message;

  // 2026-12-09 (chủ dự án: "khi hiện báo vàng cho phép ấn vào vùng đó để lọc những chuyến bị báo"): lọc theo lý do bị báo
  const [issueSel, setIssueSel] = useState<string | null>(null);
  const [issueOpen, setIssueOpen] = useState(false);
  const activeIssue = issueSel && (issueSel === ALL_ISSUES ? issues.length > 0 : issues.some((i) => i.message === issueSel)) ? issueSel : null;
  const base = useMemo(() => filterByIssue(rows, activeIssue), [rows, activeIssue]);
  const shown = useMemo(() => applyFilters(base, filters), [base, filters]);
  const table = useMemo(() => pivot(shown, isPivotLayout ? SANG_TUYEN_PIVOT_DIMS : groupBy), [shown, groupBy, isPivotLayout]);
  const activeCount = Object.keys(filters).length + (activeIssue ? 1 : 0) + (pickedMeasures ? 1 : 0);
  const groupOptions: DimKey[] = useMemo(() => sortDims(side, Array.from(new Set<DimKey>([cfg.groupBy, "day", "month", ...cfg.filters]))), [cfg, side]);

  // Sheet "Bộ lọc" của file Tải xuống: mọi điều kiện đang áp (khoảng ngày, gom theo, từng ô lọc, lý do bị báo)
  const filterSheet = useMemo<NoteSheet>(() => {
    const dmy = (iso: string) => iso.split("-").reverse().join("/");
    const lines: NoteSheet["lines"] = [
      [cfg.title, ""],
      ["Thời gian bắt đầu", dmy(range.from)],
      ["Thời gian kết thúc", dmy(range.to)],
      ["Hiển thị dữ liệu theo", groupBy.map((d) => DIM_LABEL[d]).join(", ")],
      ["Hiển thị số liệu theo", measures.map((k) => MEASURES[k].label).join(", ")],
      ...cfg.filters.map((k) => [DIM_LABEL[k], filters[k] ? filters[k]!.join(", ") : "(Tất cả)"]),
    ];
    if (activeIssue) lines.push([`Dòng ${unit} bị báo`, activeIssue === ALL_ISSUES ? `Tất cả ${unit} bị báo` : activeIssue]);
    lines.push([`Số dòng ${unit}`, shown.length], ["Xuất lúc", new Date().toLocaleString("vi-VN")]);
    return { name: "Bộ lọc", lines, widths: [26, 70] };
  }, [cfg, range, groupBy, measures, filters, activeIssue, shown.length, unit]);

  // ô đang xem chi tiết: keys = các giá trị nhóm (vd ngày ["7"]; dòng Tổng cộng khi đang lọc cột = các nhóm còn hiện),
  // null = tất cả các dòng đang lọc
  const [drill, setDrill] = useState<{ keys: string[] | null; title: string } | null>(null);
  const drillRows = useMemo(() => {
    if (!drill) return [];
    if (drill.keys == null) return shown;
    const set = new Set(drill.keys);
    return shown.filter((r) => set.has(groupKeyOf(r, isPivotLayout ? SANG_TUYEN_PIVOT_DIMS : groupBy)));
  }, [drill, shown, groupBy, isPivotLayout]);
  const openGroup = useCallback(
    (l: PivotLine) => setDrill({ keys: [l.key], title: groupBy.map((d, i) => `${DIM_LABEL[d]}: ${l.parts[i]}`).join(" · ") }),
    [groupBy],
  );
  const pivotCols = useMemo<QuickCol<PivotLine>[]>(
    () => [
      // mỗi trường "Gom theo" là một cột (Máy xúc | Tầng nhận tải | Nơi dỡ tải | …) rồi tới các cột số
      ...groupBy.map<QuickCol<PivotLine>>((d, i) => ({
        id: `g-${d}`,
        header: DIM_LABEL[d],
        text: (l) => l.parts[i],
        sortValue: (l) => numericKey(l.parts[i]),
        size: 130,
      })),
      ...measures.map<QuickCol<PivotLine>>((m) => ({
        id: m,
        header: MEASURES[m].label,
        text: (l) => formatMeasure(l.values[m], MEASURES[m].scale),
        sortValue: (l) => l.values[m],
        right: true,
        clickable: true,
        size: 120,
      })),
    ],
    [groupBy, measures],
  );

  /** Bấm khung báo: lọc đúng các chuyến bị báo (bỏ bộ lọc ô để số chuyến khớp con số trong khung) + mở danh sách; bấm lại để bỏ. */
  const pickIssue = (sel: string) => {
    const next = sel === activeIssue ? null : sel;
    setIssueSel(next);
    setIssueOpen(false); // đóng khung để nhìn thấy danh sách chuyến vừa lọc
    setFilters({});
    setDrill(next ? { keys: null, title: next === ALL_ISSUES ? `các ${unit} bị báo` : `${unit} bị báo: ${next}` } : null);
  };
  const clearAll = () => {
    setFilters({});
    setPickedMeasures(null);
    if (activeIssue) {
      setIssueSel(null);
      setDrill(null);
    }
  };

  const setFilter = (key: DimKey, values: string[] | null) =>
    setFilters((prev) => {
      const next = { ...prev };
      if (values == null) delete next[key];
      else next[key] = values;
      return next;
    });

  const emptyMsg = isLoading
    ? "Đang tải…"
    : isError
      ? errorText || `Không tải được số liệu ${noun}.`
      : rows.length === 0
        ? `Chưa có số liệu ${noun} trong khoảng ngày này.`
        : "Không có dòng nào khớp bộ lọc.";

  return (
    <div className="space-y-4">
      {/* ── Vùng lọc ─────────────────────────────────────────────── */}
      <div className="bg-white dark:bg-gray-900 p-4 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm space-y-3">
        <div className="flex flex-wrap items-end gap-3 text-xs">
          <label className="flex flex-col gap-1">
            <span className="font-medium text-gray-600 dark:text-gray-400">Thời gian bắt đầu</span>
            <DatePickerString value={fromDate} onChange={setFromDate} className="w-36" placeholder="(Tất cả)" allowClear />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-medium text-gray-600 dark:text-gray-400">Thời gian kết thúc</span>
            <DatePickerString value={toDate} onChange={setToDate} className="w-36" placeholder="(Tất cả)" allowClear />
          </label>
          {range.clamped && (
            <span className="pb-2 text-amber-700 dark:text-amber-400">
              Mỗi lần xem tối đa {MAX_LIST_DAYS} ngày — đang tính {range.from.split("-").reverse().join("/")} → {range.to.split("-").reverse().join("/")}
            </span>
          )}
          {/* Gom theo NHIỀU trường: ô COMBO multi-select (tick từng trường), mỗi trường tick là một cột của bảng. Cũng tick được ở ô nhỏ
              cạnh tên ô lọc bên dưới; kéo tiêu đề cột trong bảng để đổi chỗ cột. */}
          {!isPivotLayout && (
          <div className="flex flex-col gap-1">
            <span className="font-medium text-gray-600 dark:text-gray-400">Hiển thị dữ liệu theo:</span>
            <GroupByPicker options={groupOptions} selected={groupBy} onToggle={toggleGroup} onApply={applyGroups} onReset={() => setGroupBy([cfg.groupBy])} />
          </div>
          )}
          <button
            type="button"
            onClick={clearAll}
            disabled={!activeCount}
            className="h-9 inline-flex items-center gap-1.5 rounded-md border border-gray-300 dark:border-gray-700 px-3 text-gray-600 hover:bg-gray-50 disabled:opacity-40 dark:hover:bg-gray-800"
          >
            <FilterX className="h-3.5 w-3.5" />
            Bỏ lọc{activeCount ? ` (${activeCount})` : ""}
          </button>
          <div className="flex flex-col gap-1">
            <span className="font-medium text-gray-600 dark:text-gray-400">Hiển thị số liệu theo:</span>
            <MeasurePicker options={cfg.measures.map((k) => MEASURES[k].label)} selected={measures.map((k) => MEASURES[k].label)} onApply={setPickedMeasures} />
          </div>
          {badRange && <span className="text-amber-600">"Thời gian bắt đầu" đang sau "Thời gian kết thúc".</span>}
        </div>

        {/* các ô lọc như PivotTable: Nhãn | (Tất cả) ▾ */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-1.5">
          {cfg.filters.map((key) => (
            <FilterCell
              key={key}
              label={DIM_LABEL[key]}
              selected={filters[key]}
              values={() => distinctValues(applyFilters(base, filters, key), key)}
              onApply={(v) => setFilter(key, v)}
              asColumn={groupBy.includes(key)}
              onToggleColumn={isPivotLayout ? undefined : () => toggleGroup(key)}
            />
          ))}
        </div>
      </div>

      {/* ── Bảng ──────────────────────────────────────────────────── */}
      <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 text-sm font-bold text-gray-900 dark:text-gray-100">
            <Table2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>{cfg.title}</span>
            {/* chuyến chưa tính được (thiếu danh mục…) — 2026-12-11 (chủ dự án: "để icon warning là được rồi, ấn vào thì hiện,
                không lỗi thì không hiện icon"): vẫn đếm Số chuyến / Ca xe, các cột tính để trống */}
            {issues.length > 0 && (
              <NoticeIcon
                label={`Cảnh báo: ${data?.failedTrips ?? 0} ${cfg.fuelSheet ? "phiếu thiếu số liệu" : "chuyến chưa tính được"}`}
                active={!!activeIssue}
                open={issueOpen}
                onOpenChange={setIssueOpen}
              >
                  <button
                    type="button"
                    onClick={() => pickIssue(ALL_ISSUES)}
                    aria-pressed={activeIssue === ALL_ISSUES}
                    title={`Bấm để lọc tất cả ${unit} bị báo`}
                    className={cn("mb-0.5 block w-full text-left font-semibold hover:underline", activeIssue === ALL_ISSUES && "underline")}
                  >
                    {data?.failedTrips ?? 0} {cfg.fuelSheet ? "phiếu thiếu số liệu (chênh lệch tính vế thiếu là 0):" : "chuyến chưa tính được m3 / tấn / Tkm (vẫn tính Số chuyến, Ca xe):"}
                    <span className="ml-2 font-normal text-amber-700 dark:text-amber-400">
                      {activeIssue ? "đang lọc — bấm lại dòng đã chọn để bỏ" : `bấm để xem các ${unit} này`}
                    </span>
                  </button>
                  <ul className="list-disc pl-4">
                    {issues.map((it) => (
                      <li key={it.message}>
                        <button
                          type="button"
                          onClick={() => pickIssue(it.message)}
                          aria-pressed={activeIssue === it.message}
                          title={`Bấm để lọc các ${unit} bị báo lý do này`}
                          className={cn(
                            "w-full rounded px-1 text-left hover:bg-amber-100 dark:hover:bg-amber-900/40",
                            activeIssue === it.message && "bg-amber-200 font-semibold dark:bg-amber-900/60",
                          )}
                        >
                          {it.message}{" "}
                          <span className="text-amber-700 dark:text-amber-400">
                            ({it.count} {unit}{issueDays(it.fromDate, it.toDate)})
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
              </NoticeIcon>
            )}
          </div>
          <span className="text-xs text-gray-500">
            Theo số liệu đã nhập, chưa cần duyệt Đối chiếu{cfg.fuelSheet ? " · lít" : ""} · <strong className="text-gray-800 dark:text-gray-200">{shown.length}</strong> dòng
          </span>
        </div>
        {/* bảng tổng hợp (trái) + khung xem nhanh các chuyến cấu thành (phải, khi bấm một số) — 2026-12-06.
            Cả hai dùng cùng mẫu bảng Báo chuyến: sắp xếp, lọc ⋮ từng cột, kéo độ rộng, ẩn/hiện cột, phân trang. */}
        {/* bảng sản lượng hết chiều ngang; bấm một số mới thu lại một nửa, danh sách chuyến bên phải, bảng sản lượng căn
            giữa theo chiều dọc so với danh sách (chủ dự án 2026-12-06) */}
        <div className={cn("grid gap-4 items-start", drill && "lg:grid-cols-2")}>
          <div className={cn("min-w-0", drill && "lg:self-center")}>
          {isPivotLayout ? (
            <SangTuyenPivotTable
              rows={shown}
              emptyText={emptyMsg}
              fileName={exportName(side)}
              filterSheet={filterSheet}
              activeKeys={drill?.keys}
              measures={measures}
              onDrill={(keys, title) => setDrill({ keys, title })}
              heading={paper ? { unit: paper.unit, title: paper.title, period: range.from === range.to ? `Ngày ${dmyOf(range.from)}` : `Từ ngày ${dmyOf(range.from)} đến ngày ${dmyOf(range.to)}` } : undefined}
            />
          ) : (
          <QuickDataTable<PivotLine>
            key={groupBy.join() /* đổi "Gom theo" → bỏ lọc cột cũ của cột nhóm */}
            exportFile={{ fileName: exportName(side), sheetName: cfg.fuelSheet ? "Nhiên liệu" : "Sản lượng", extraSheets: [filterSheet] }}
            storageKey={`quick-${side}-pivot`}
            data={table.lines}
            columns={pivotCols}
            rowId={(l) => l.key}
            footer={(lines) => {
              const t = sumLines(lines);
              return Object.fromEntries(measures.map((m) => [m, formatMeasure(t.values[m], MEASURES[m].scale)]));
            }}
            onRowClick={openGroup /* bấm bất kỳ đâu trên dòng (2026-12-08) — trước chỉ các ô số */}
            onFooterClick={(lines) =>
              setDrill(
                lines.length === table.lines.length
                  ? { keys: null, title: `Tất cả các ${unit}` }
                  : { keys: lines.map((l) => l.key), title: `${groupBy.map((d) => DIM_LABEL[d]).join(" · ")}: ${lines.length} mục đang lọc` },
              )
            }
            highlight={(l) => drill?.keys?.length === 1 && drill.keys[0] === l.key}
            emptyText={
              isLoading
                ? "Đang tải…"
                : isError
                  ? errorText || `Không tải được số liệu ${noun}.`
                  : rows.length === 0
                    ? `Chưa có số liệu ${noun} trong khoảng ngày này.`
                    : "Không có dòng nào khớp bộ lọc."
            }
            defaultPageSize={50}
            fill
          />
          )}
          </div>
          {drill && (
            <TripDetailPanel
              side={side}
              onClose={() => setDrill(null)}
              title={drill.title}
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
  side,
  onClose,
  title,
  rows,
  measures,
}: {
  side: QuickSide;
  onClose: () => void;
  title: string;
  rows: QuickProductionRow[];
  measures: MeasureKey[];
}) {
  const detail = SIDE_CONFIG[side];
  const unit = detail.fuelSheet ? "phiếu" : "chuyến";
  const cols = useMemo<QuickCol<QuickProductionRow>[]>(
    () => [
      // Ngày · Ca · Số xe → các cột số (nhìn ngay, không phải cuộn) → các trường còn lại
      ...detail.detailLead.map<QuickCol<QuickProductionRow>>((d) =>
        d === "day"
          ? { id: d, header: DIM_LABEL[d], text: (r) => dmyOf(r.date), sortValue: (r) => r.date ?? "", size: 95 }
          : { id: d, header: DIM_LABEL[d], text: (r) => shownDim(r, d), sortValue: (r) => numericKey(dimValue(r, d)), size: 80 },
      ),
      ...measures.map<QuickCol<QuickProductionRow>>((m) => ({
        id: m,
        header: MEASURES[m].label,
        text: (r) => formatMeasure(Number(r[m] ?? 0), MEASURES[m].scale),
        sortValue: (r) => (r[m] == null ? null : Number(r[m])),
        right: true,
        size: 105,
      })),
      ...detail.detailRest.map<QuickCol<QuickProductionRow>>((d) => ({ id: d, header: DIM_LABEL[d], text: (r) => shownDim(r, d), size: 120 })),
    ],
    [measures, detail],
  );
  const sorted = useMemo(
    () => [...rows].sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "") || String(a.shift ?? "").localeCompare(String(b.shift ?? "")) || (a.tripId ?? 0) - (b.tripId ?? 0)),
    [rows],
  );
  return (
    // 2026-12-06 (chủ dự án: "cho bảng danh sách lui lên trên"): tiêu đề + nút Đóng nằm ngay trên thanh công cụ của bảng →
    // dòng tiêu đề cột của danh sách ngang hàng với bảng sản lượng bên trái.
    <section aria-label={`Các ${unit} cấu thành`} className="min-w-0">
        <QuickDataTable<QuickProductionRow>
          toolbarLeft={
            <span className="text-gray-900 dark:text-gray-100" title={title}>
              Các {unit} cấu thành — {title} · <span className="text-gray-500 font-normal">{rows.length} dòng</span>
            </span>
          }
          toolbarRight={
            <button
              type="button"
              onClick={onClose}
              aria-label={`Đóng khung xem ${unit}`}
              title="Đóng"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-gray-200 bg-white text-gray-500 hover:bg-gray-100 hover:text-gray-800 dark:bg-gray-900 dark:hover:bg-gray-800"
            >
              <X className="h-4 w-4" />
            </button>
          }
          exportFile={{ fileName: exportName(side).replace(/^(san-luong|nhien-lieu)-/, detail.fuelSheet ? "phieu-cau-thanh-" : "chuyen-cau-thanh-"), sheetName: detail.fuelSheet ? "Phiếu cấu thành" : "Chuyến cấu thành" }}
          storageKey={`quick-${side}-trips`}
          data={sorted}
          columns={cols}
          rowId={(r, i) => String(r.tripId ?? `i${i}`)}
          footer={(list) => {
            const t = pivot(list, "month").total;
            return Object.fromEntries(measures.map((m) => [m, formatMeasure(t.values[m], MEASURES[m].scale)]));
          }}
          emptyText={`Không có ${unit} nào.`}
          defaultPageSize={20}
        />
    </section>
  );
}

/** Khoá nhóm dạng số ("7", "12") thì sắp theo số; còn lại theo chữ. */
const numericKey = (k: string): number | string => (/^-?\d+(\.\d+)?$/.test(k) ? Number(k) : k);

const dmyOf = (iso?: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "");

export type { QuickProductionRow };

/** ", ngày 01/12" hoặc ", ngày 01/12 – 04/12" (khoảng ngày của một lý do chưa tính được). */
const issueDays = (from?: string | null, to?: string | null) => {
  const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  if (!from) return "";
  return !to || to === from ? `, ngày ${dm(from)}` : `, ngày ${dm(from)} – ${dm(to)}`;
};

/**
 * Ô combo MULTI-SELECT "Gom theo": các trường đang chọn là chip trong ô (✕ để bỏ); bấm ô mở HỘP CHỌN kiểu Excel (cùng mẫu hộp lọc cột:
 * tìm kiếm, (Chọn tất cả), tick, x/y được chọn, Xóa lọc / Hủy / Áp dụng) — 2026-12-18, chủ dự án: "bạn để giống như thế này đi".
 */
function GroupByPicker({
  options,
  selected,
  onToggle,
  onApply,
  onReset,
}: {
  options: DimKey[];
  selected: DimKey[];
  onToggle: (k: DimKey) => void;
  onApply: (keys: DimKey[]) => void;
  onReset: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const toKeys = (labels: string[]) => labels.map((l) => options.find((k) => DIM_LABEL[k] === l)).filter((k): k is DimKey => !!k);
  return (
    <div className="relative">
      <div
        ref={ref}
        role="combobox"
        aria-expanded={open}
        aria-label="Hiển thị dữ liệu theo"
        tabIndex={0}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setOpen((o) => !o))}
        className="flex min-h-9 w-80 max-w-full cursor-pointer items-center gap-1.5 rounded-md border border-gray-300 bg-white px-1.5 py-1 dark:border-gray-700 dark:bg-gray-900"
      >
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
          {selected.map((k) => (
            <span key={k} className="inline-flex h-6 items-center gap-1 rounded border border-blue-300 bg-blue-50 pl-1.5 pr-0.5 text-blue-800 dark:border-blue-700 dark:bg-blue-950/40 dark:text-blue-200">
              {DIM_LABEL[k]}
              {selected.length > 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggle(k);
                  }}
                  aria-label={`Bỏ cột ${DIM_LABEL[k]}`}
                  title="Bỏ cột này"
                  className="rounded p-0.5 hover:bg-blue-200/60"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </span>
          ))}
        </div>
        <ChevronDown className="h-4 w-4 shrink-0 opacity-60" />
      </div>
      {open && ref.current && (
        <ExcelFilterPopup
          anchor={ref.current}
          title="Gom theo"
          heading="Hiển thị dữ liệu theo:"
          countLabel="cột được chọn"
          values={options.map((k) => DIM_LABEL[k])}
          selected={selected.map((k) => DIM_LABEL[k])}
          onApply={(next) => {
            onApply(next === null ? options : toKeys(next));
            setOpen(false);
          }}
          onClear={() => {
            onReset(); // về cột mặc định của tab
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}

/** "Hiển thị số liệu theo:" — chọn các cột số hiện trong bảng (mặc định tất cả). */
function MeasurePicker({ options, selected, onApply }: { options: string[]; selected: string[]; onApply: (v: string[] | null) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const all = selected.length === options.length;
  return (
    <div className="relative">
      <button
        ref={ref}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-label="Hiển thị số liệu theo"
        onClick={() => setOpen((o) => !o)}
        className="flex h-9 w-72 max-w-full items-center justify-between gap-2 rounded-md border border-gray-300 bg-white px-2 text-left text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
      >
        <span className="truncate">{all ? "(Tất cả số liệu)" : selected.join(", ")}</span>
        <ChevronDown className="h-4 w-4 shrink-0 opacity-60" />
      </button>
      {open && ref.current && (
        <ExcelFilterPopup
          anchor={ref.current}
          title="Số liệu"
          heading="Hiển thị số liệu theo:"
          countLabel="số liệu được chọn"
          values={options}
          selected={all ? null : selected}
          onApply={(next) => {
            onApply(next);
            setOpen(false);
          }}
          onClear={() => {
            onApply(null);
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}
