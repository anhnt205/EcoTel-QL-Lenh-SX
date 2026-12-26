import RowsPerPage, { PageArrows } from "@/components/table/RowsPerPage";
import { useMemo, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";
import {
  useReactTable,
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  getFilteredRowModel,
  getGroupedRowModel,
  getExpandedRowModel,
  flexRender,
  type ColumnDef,
  type SortingState,
  type ColumnFiltersState,
  type GroupingState,
  type ExpandedState,
} from "@tanstack/react-table";
import { SortIcon } from "@/components/table/SortHeader";
import { BarChart3, Pencil, Download, Table2, ChevronRight, ChevronDown } from "lucide-react";
import GroupByBar, { groupDragProps } from "@/components/table/GroupByBar";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { TanstackColumnToggle, usePersistentColumnVisibility } from "@/components/table/ColumnVisibilityPopover";
import ColumnFilterButton from "@/components/table/ColumnFilterButton";
import { displayTextFilter, useTanstackLayout } from "@/components/table/useTanstackLayout";
import { ALL_TIME_FROM, ALL_TIME_TO } from "@/lib/utils";
import { productionService, type ProductionReportRow } from "./productionService";
import { ALL_REPORT_COLUMNS, SUM_COLUMN_KEYS, TOTAL_ROUND1_KEYS, avgDistance, cellValue, formatCell } from "./productionReportColumns";
import { downloadProductionRows } from "./productionExcel";
import { ROCK_VIEW_TABS, rowsForRockView, type RockView } from "./rockView";

const ROCK_VIEW_KEY = "tk.production.rockView";
import { PRODUCTION_ROWS_KEY, RecalcIconButton, useAutoCalcStatus } from "./ProductionAutoCalc";
import { DatePickerString } from "@/components/common/DatePickerString";
import { useMasterData } from "@/modules/dataentry/hooks/useMasterData";
import { useAuthStore } from "@/stores/authStore";
import { createSelectionStore, selectColumn, useSelectedIds } from "@/components/table/rowSelection";
import EditableCell, { ProductionEditContext, createDraftStore, initialText, type ProductionEditApi } from "./EditableCell";
import { COMBO_KINDS, EDIT_SPECS, optionsFor, parseEdit } from "./productionEdit";

const widthOf = (w: string): number => Number(w.match(/(\d+)px/)?.[1] ?? 120);

/** Tổng của dòng nhóm: cộng các ô có số; không ô nào có số → null (ô trống). */
const sumPresent = (columnId: string, leafRows: { getValue: (id: string) => unknown }[]): number | null => {
  let sum = 0;
  let any = false;
  for (const r of leafRows) {
    const v = r.getValue(columnId);
    if (typeof v === "number" && Number.isFinite(v)) {
      sum += v;
      any = true;
    }
  }
  return any ? sum : null;
};

// Cột đang nhóm — nhớ theo máy (tiện lợi, không bắt buộc): mở lại trang vẫn giữ cách nhóm
const GROUPING_KEY = "tk.production-report.grouping";
const COL_LABEL = new Map(ALL_REPORT_COLUMNS.map((c) => [c.key, c.label]));
const COL_BY_KEY = new Map(ALL_REPORT_COLUMNS.map((c) => [c.key, c]));
const loadGrouping = (): GroupingState => {
  try {
    const v = JSON.parse(localStorage.getItem(GROUPING_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((id) => typeof id === "string" && COL_LABEL.has(id)) : [];
  } catch {
    return [];
  }
};
const saveGrouping = (g: GroupingState) => {
  try {
    localStorage.setItem(GROUPING_KEY, JSON.stringify(g));
  } catch {
    /* trình duyệt chặn lưu — bỏ qua */
  }
};

/**
 * Báo cáo thống kê — BẢNG XEM thống kê sản lượng sau khi đã có số liệu (cùng kiểu màn Báo chuyến):
 * không theo kỳ, không thẻ tổng hợp, chưa có bộ lọc phía trên (sẽ bổ sung sau). Tạm hiện số liệu của THÁNG HIỆN TẠI
 * theo ngày sản xuất. Số liệu do hệ thống tự tính sau khi Đối chiếu duyệt chuyến (xem `ProductionAutoRecalculateListener`).
 * Cột dùng chung với file Excel xuất ra.
 */
export default function ProductionReportPage() {
  // 2026-12-01 (chủ dự án: "bộ lọc để hiện tất cả, không fix lọc thời gian theo tháng hiện tại"): mặc định TẤT CẢ.
  // 2026-12-05 ("Thêm chọn thời gian từ ngày đến ngày ở cạnh tải excel"): ô Từ ngày / Đến ngày (bỏ trống = tất cả).
  // 2026-12-22 ("mở các màn thống kê sản lượng đơ quá"; đo: tải TOÀN BỘ lịch sử = 41.000 dòng, 104 MB, ~5 giây rồi trình duyệt lọc/nhóm hết
  // 41.000 dòng): MẶC ĐỊNH 7 ngày gần nhất và máy chủ chỉ trả đúng khoảng ngày đang chọn. Nút "Tất cả" (hoặc xoá cả hai ô ngày) vẫn là
  // tất cả thời gian như quyết định cũ — chỉ chậm khi chủ động chọn.
  const [fromDate, setFromDate] = useState(() => dayjs().subtract(6, "day").format("YYYY-MM-DD"));
  const [toDate, setToDate] = useState(() => dayjs().format("YYYY-MM-DD"));
  const startDate = fromDate || ALL_TIME_FROM;
  const endDate = toDate || ALL_TIME_TO;
  // trạng thái tự tính (máy chủ tự tính khi duyệt / sửa danh mục) — có lượt tính mới thì bảng tự tải lại
  useAutoCalcStatus(); // có lượt tự tính mới → bảng tự tải lại

  const [sorting, setSorting] = useState<SortingState>([]);
  const [columnVisibility, setColumnVisibility] = usePersistentColumnVisibility("tk.table.ProductionReportPage.columns.v1");
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  // Nhóm dòng (2026-12-05): kéo tiêu đề cột lên thanh nhóm. Nhóm mặc định thu gọn — bấm ▸ để mở.
  const [grouping, setGroupingState] = useState<GroupingState>(loadGrouping);
  const [expanded, setExpanded] = useState<ExpandedState>({});
  const setGrouping = (g: GroupingState) => {
    setGroupingState(g);
    setExpanded({});
    saveGrouping(g);
  };

  const rowsKey = [PRODUCTION_ROWS_KEY, startDate, endDate];
  const { data: allRows = [], isLoading, isFetching } = useQuery({
    queryKey: rowsKey,
    queryFn: () => productionService.rowsByDate(startDate, endDate),
    // đổi khoảng ngày: giữ bảng cũ tới khi có số mới (không nháy trắng); không tải lại mỗi lần quay lại cửa sổ (khối dữ liệu lớn);
    // bỏ so sánh sâu cấu trúc của react-query (O(số dòng × 108 trường) mỗi lần tải lại, vô ích vì tính lại sản lượng là đổi hết)
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    structuralSharing: false,
  });
  // 2 tab Trước / Sau trừ đá (2026-12-22) — nhớ tab đang xem theo máy; mặc định Sau trừ đá (số như trước nay)
  const [rockView, setRockViewState] = useState<RockView>(() => (localStorage.getItem(ROCK_VIEW_KEY) === "before" ? "before" : "after"));
  const setRockView = (v: RockView) => {
    setRockViewState(v);
    localStorage.setItem(ROCK_VIEW_KEY, v);
  };
  // khoảng ngày do MÁY CHỦ lọc (không còn lọc ở trình duyệt)
  const rows = useMemo(() => rowsForRockView(allRows, rockView), [allRows, rockView]);

  // Hiển thị bảng do người dùng chọn (độ rộng cột, chiều cao hàng), lưu theo từng bảng — như các bảng khác
  const layout = useTanstackLayout("production-report");

  // Sửa ô → ghi ngược về Vận tải + Khai thác (2026-12-12). Danh mục tra mã/tên → id lấy từ useMasterData (đã có bộ nhớ đệm).
  const qc = useQueryClient();
  const md = useMasterData();
  const canEdit = useAuthStore((st) => Boolean(st.user?.permissions?.production?.u));
  // Chỉnh sửa (2026-12-22, chủ dự án: "để sẵn nút tick, tick dòng nào thì ấn chỉnh sửa sẽ sửa dòng đó, xong thì ấn Xác nhận … làm giống
  // các bảng khác, có điều là sửa thẳng vào bảng không cần popup"): cột tick luôn hiện (người có quyền Sửa — phòng Thống kê); bấm Chỉnh sửa
  // → ô sửa được của các dòng đã tick thành ô nhập ngay trong bảng; Xác nhận lưu hết (mỗi dòng một lần, ghi ngược Nhập liệu + Đối chiếu
  // như trước); Huỷ bỏ các thay đổi chưa lưu.
  const [editMode, setEditMode] = useState(false);
  const [saving, setSaving] = useState(false);
  const selection = useMemo(() => createSelectionStore(), []);
  const drafts = useMemo(() => createDraftStore(), []);
  const [rowErrors, setRowErrors] = useState<Map<number, string>>(new Map());
  const pickedCount = useSelectedIds(selection).size;
  const lookups = useMemo(
    () => ({
      vehicles: md.rawVehicles,
      excavators: md.rawExcavators,
      cargoTypes: md.rawCargoTypes,
      receivingPoints: md.rawReceivingPoints,
      unloadingPoints: md.rawUnloadingPoints,
    }),
    [md.rawVehicles, md.rawExcavators, md.rawCargoTypes, md.rawReceivingPoints, md.rawUnloadingPoints],
  );
  const startEdit = () => {
    if (!pickedCount) return void toast.error("Tick ít nhất một dòng cần chỉnh sửa.");
    drafts.clear();
    setRowErrors(new Map());
    setEditMode(true);
  };
  const cancelEdit = () => {
    drafts.clear();
    setRowErrors(new Map());
    setEditMode(false);
  };
  const confirmEdit = async () => {
    const byId = new Map(allRows.map((r) => [r.id, r] as const));
    const jobs: { row: ProductionReportRow; body: Record<string, unknown>; patch: Partial<ProductionReportRow> }[] = [];
    const errors = new Map<number, string>();
    for (const [rowId, cells] of drafts.entries()) {
      const row = byId.get(rowId);
      if (!row || !selection.has(String(rowId))) continue;
      const body: Record<string, unknown> = {};
      let patch: Partial<ProductionReportRow> = {};
      try {
        for (const [colKey, text] of cells) {
          const col = ALL_REPORT_COLUMNS.find((c) => c.key === colKey);
          const spec = EDIT_SPECS[colKey];
          if (!col || !spec || text.trim() === initialText(row, col).trim()) continue;
          const p = parseEdit(colKey, spec, text, lookups);
          Object.assign(body, p.body);
          patch = { ...patch, ...(p.patch as Partial<ProductionReportRow>) };
        }
      } catch (e) {
        errors.set(rowId, e instanceof Error ? e.message : "Giá trị không hợp lệ");
        continue;
      }
      if (Object.keys(body).length) jobs.push({ row, body, patch });
    }
    if (!jobs.length && !errors.size) {
      toast.info("Không có ô nào thay đổi.");
      return cancelEdit();
    }
    setSaving(true);
    let ok = 0;
    for (const { row, body, patch } of jobs) {
      try {
        await productionService.editSource(row.id, body);
        ok++;
        drafts.clear(row.id);
        // vá ngay dòng đang xem; máy chủ tính lại sau ít giây rồi bảng tự tải lại
        qc.setQueryData<ProductionReportRow[]>(rowsKey, (old) =>
          old?.map((r) => (r.id === row.id ? ({ ...r, ...patch } as ProductionReportRow) : r)),
        );
      } catch (e) {
        const m = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
        errors.set(row.id, m || "Máy chủ không lưu được");
      }
    }
    setSaving(false);
    void qc.invalidateQueries({ queryKey: ["reconciliation-search"] });
    if (ok) toast.success(`Đã lưu ${ok} dòng — ghi ngược về Nhập liệu và Đối chiếu, sản lượng tự tính lại sau ít giây.`);
    if (errors.size) {
      setRowErrors(errors);
      toast.error(`${errors.size} dòng chưa lưu được (ô viền đỏ — rê chuột vào ô để xem lý do): ${[...errors.values()][0]}`);
      return;
    }
    selection.clear();
    cancelEdit();
  };
  // danh sách thả xuống của các ô tra danh mục — chỉ dựng khi đang sửa (danh mục xe / máy xúc hàng nghìn mục)
  const options = useMemo(
    () => (editMode ? Object.fromEntries(COMBO_KINDS.map((k) => [k, optionsFor(k, lookups)])) : {}),
    [editMode, lookups],
  );
  const editApi = useMemo<ProductionEditApi>(
    () => ({ lookups, options, canEdit, editing: editMode, selection, drafts, errors: rowErrors }),
    [lookups, options, canEdit, editMode, selection, drafts, rowErrors],
  );

  // Cột bảng sinh từ định nghĩa dùng chung (cùng thứ tự/nhãn với file Excel)
  const columns = useMemo<ColumnDef<ProductionReportRow>[]>(
    () => [
      ...(canEdit ? [pickColumn(selection)] : []),
      // Cột STT (2026-12-24, chủ dự án: "thêm cột STT cho tôi nhé") — số thứ tự theo thứ tự đang sắp / lọc, nối tiếp qua các trang; dòng nhóm để trống.
      sttColumn(),
      // Còn lại đúng các cột trong danh sách của chủ dự án.
      ...ALL_REPORT_COLUMNS.map<ColumnDef<ProductionReportRow>>((c) => ({
        id: c.key,
        accessorFn: (row) => cellValue(row, c),
        meta: { headerTitle: c.label },
        header: ({ column }) => (
          // kéo phần chữ tiêu đề lên thanh nhóm để nhóm theo cột này (bấm vẫn sắp xếp như cũ)
          <span {...groupDragProps(c.key)} className="inline-flex cursor-grab active:cursor-grabbing">
            <Button
              variant="ghost"
              onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
              className="h-7 px-1 text-sm font-bold hover:bg-transparent"
              title={`${c.excel ? `${c.label} — cột ${c.excel} của sheet tinh toan` : c.label}. Kéo lên thanh phía trên để nhóm theo cột này`}
            >
              {c.label}
              <SortIcon dir={column.getIsSorted()} className="ml-1 h-3 w-3" />
            </Button>
          </span>
        ),
        cell: ({ getValue, row }) =>
          EDIT_SPECS[c.key] && !row.getIsGrouped() ? (
            <EditableCell row={row.original} col={c} />
          ) : (
            <span className={c.numeric ? "tabular-nums" : undefined}>{formatCell(getValue(), c)}</span>
          ),
        // dòng nhóm: cột cộng dồn được hiện TỔNG, cột khác để trống
        // tổng chỉ tính các ô có số; cả nhóm không ô nào có số → để trống (không hiện "0" giả)
        aggregationFn: SUM_COLUMN_KEYS.has(c.key) ? sumPresent : () => null,
        aggregatedCell: ({ getValue, row }) => {
          if (c.key === "__laiXeBoTuc") {
            // dòng nhóm: mỗi ô tick tính 1, cộng lên
            const n = row.getLeafRows().filter((l) => l.original.supplementaryVehicle).length;
            return n ? <span className="tabular-nums font-semibold">{n}</span> : null;
          }
          if (c.key === "avgDistanceKm") {
            // CĐBQ của nhóm = tổng Tkm ÷ tổng tấn của các dòng trong nhóm
            let tkm = 0, ton = 0;
            for (const l of row.getLeafRows()) { tkm += l.original.totalTkm ?? 0; ton += l.original.totalTon ?? 0; }
            return <span className="tabular-nums font-semibold">{formatCell(avgDistance(tkm, ton), c)}</span>;
          }
          // dòng tổng (dòng nhóm): Tổng m3 / Tổng KLVC (tấn) / Tổng Tkm làm tròn 1 chữ số thập phân, từng dòng giữ nguyên (2026-12-24, chủ dự án: "cả 3 m3, tấn, tkm làm tròn 1 chữ số thập phân", "Chỉ dòng tổng")
          const totalCol = TOTAL_ROUND1_KEYS.has(c.key) ? { ...c, scale: 1 } : c;
          return SUM_COLUMN_KEYS.has(c.key) ? <span className="tabular-nums font-semibold">{formatCell(getValue(), totalCol)}</span> : null;
        },
        size: Math.max(widthOf(c.width), c.label.length * 9 + 56),
      })),
    ],
    [canEdit, selection],
  );

  // Cột tick luôn hiện — đã từng bị ẩn vì cấu hình cột cũ lưu trong máy (2026-12-23, chủ dự án: "bị ẩn … nút chọn cột")
  const visibleWithPick = useMemo(() => ({ ...columnVisibility, select: true }), [columnVisibility]);

  const table = useReactTable({
    data: rows,
    columns,
    state: { sorting, columnVisibility: visibleWithPick, columnFilters, grouping, expanded, columnSizing: layout.columnSizing },
    onGroupingChange: (u) => setGrouping(typeof u === "function" ? u(grouping) : u),
    onExpandedChange: setExpanded,
    getGroupedRowModel: getGroupedRowModel(),
    getExpandedRowModel: getExpandedRowModel(),
    autoResetExpanded: false,
    onSortingChange: setSorting,
    onColumnVisibilityChange: setColumnVisibility,
    onColumnFiltersChange: setColumnFilters,
    onColumnSizingChange: layout.setColumnSizing,
    enableColumnResizing: true,
    columnResizeMode: "onChange",
    defaultColumn: { filterFn: displayTextFilter },
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getRowId: (row) => String(row.id),
    initialState: { pagination: { pageSize: 15 } },
  });

  // Hàng TỔNG dưới tiêu đề (2026-12-26, chủ dự án: "hiển thị dữ liệu tổng mỗi cột … khi lọc thì tự tính tổng theo lọc … các cột số liệu thôi"):
  // cộng trên đúng các dòng còn lại sau khi lọc cột (không chỉ trang đang xem); cột chữ để trống
  const filteredRowsForTotal = table.getFilteredRowModel().rows;
  const columnTotals = useMemo(() => {
    const out: Record<string, string> = {};
    for (const key of SUM_COLUMN_KEYS) {
      const col = COL_BY_KEY.get(key);
      if (!col) continue;
      const v = sumPresent(key, filteredRowsForTotal);
      if (v !== null) out[key] = formatCell(v, { ...col, scale: 2, minScale: 0 }); // hàng tổng làm tròn 2 chữ số thập phân (chủ dự án 2026-12-26)
    }
    // CĐBQ = tổng Tkm ÷ tổng tấn (đúng như dòng nhóm)
    const avgCol = COL_BY_KEY.get("avgDistanceKm");
    if (avgCol) {
      let tkm = 0, ton = 0;
      for (const r of filteredRowsForTotal) { tkm += r.original.totalTkm ?? 0; ton += r.original.totalTon ?? 0; }
      const a = avgDistance(tkm, ton);
      if (a !== null) out.avgDistanceKm = formatCell(a, { ...avgCol, scale: 2, minScale: 0 });
    }
    return out;
  }, [filteredRowsForTotal]);

  const filteredCount = table.getFilteredRowModel().rows.length;
  // số dòng đang phân trang: khi nhóm là số dòng nhóm (+ dòng con của nhóm đang mở), không nhóm = số dòng dữ liệu
  const pagedCount = table.getPrePaginationRowModel().rows.length;

  const handleExport = async () => {
    // Xuất đúng các dòng DỮ LIỆU đang xem (sau lọc cột), theo thứ tự đang sắp xếp — kể cả khi đang nhóm (bỏ dòng nhóm)
    const shown = table.getSortedRowModel().flatRows.filter((r) => !r.getIsGrouped()).map((r) => r.original);
    if (shown.length === 0) {
      toast.warning("Không có dòng thống kê nào để xuất Excel!");
      return;
    }
    await downloadProductionRows(shown, startDate, endDate);
    toast.success(`Đã xuất ${shown.length} dòng ra file Excel.`);
  };

  const pageState = table.getState().pagination;

  return (
    <ProductionEditContext.Provider value={editApi}>
    <div className="p-6 space-y-6 bg-slate-50/50 dark:bg-gray-950 min-h-screen text-slate-900 dark:text-slate-100">
      {/* ══ 1. TOP HEADER BAR ═══════════════════════════════════════════════ */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-gray-900 p-4 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 rounded-xl border border-blue-200/60 dark:border-blue-800/60">
            <BarChart3 className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-gray-900 dark:text-gray-100 tracking-tight">BÁO CÁO THỐNG KÊ SẢN LƯỢNG</h1>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              Số liệu thống kê sản lượng từng chuyến sau khi đối chiếu và tính toán
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-36">
            <DatePickerString value={fromDate} onChange={setFromDate} placeholder="Thời gian bắt đầu" allowClear />
          </div>
          <span className="text-xs text-gray-400">→</span>
          <div className="w-36">
            <DatePickerString value={toDate} onChange={setToDate} placeholder="Thời gian kết thúc" allowClear />
          </div>
          {/* chọn nhanh khoảng ngày — "Tất cả" = bỏ trống cả hai ô (tải toàn bộ lịch sử, chậm hơn) */}
          {[
            { label: "7 ngày", from: () => dayjs().subtract(6, "day").format("YYYY-MM-DD"), to: () => dayjs().format("YYYY-MM-DD") },
            { label: "Tháng này", from: () => dayjs().startOf("month").format("YYYY-MM-DD"), to: () => dayjs().format("YYYY-MM-DD") },
            { label: "Tất cả", from: () => "", to: () => "" },
          ].map((p) => {
            const active = fromDate === p.from() && toDate === p.to();
            return (
              <Button
                key={p.label}
                type="button"
                size="sm"
                variant={active ? "default" : "outline"}
                className="h-9 px-2.5 text-xs font-semibold"
                title={p.label === "Tất cả" ? "Toàn bộ lịch sử — nhiều dòng nên tải và thao tác chậm hơn" : undefined}
                onClick={() => {
                  setFromDate(p.from());
                  setToDate(p.to());
                }}
              >
                {p.label}
              </Button>
            );
          })}
          {isFetching && !isLoading && <span className="text-xs text-gray-500">Đang tải…</span>}
          <RecalcIconButton from={fromDate} to={toDate} />
          {canEdit && !editMode && (
            <Button
              onClick={startEdit}
              size="sm"
              variant="outline"
              className="h-9 gap-1.5 text-xs font-semibold"
              title="Tick các dòng cần sửa rồi bấm — ô sửa được của các dòng đó thành ô nhập ngay trong bảng; xong bấm Xác nhận"
            >
              <Pencil className="w-3.5 h-3.5" />
              {`Chỉnh sửa${pickedCount ? ` (${pickedCount})` : ""}`}
            </Button>
          )}
          {canEdit && editMode && (
            <>
              <Button onClick={cancelEdit} size="sm" variant="outline" disabled={saving} className="h-9 text-xs font-semibold">
                Huỷ
              </Button>
              <Button
                onClick={() => void confirmEdit()}
                size="sm"
                disabled={saving}
                className="h-9 gap-1.5 text-xs bg-blue-600 hover:bg-blue-700 text-white font-semibold"
                title="Lưu các ô đã sửa — ghi ngược về Nhập liệu và Đối chiếu"
              >
                {saving ? "Đang lưu..." : `Xác nhận${pickedCount ? ` (${pickedCount} dòng)` : ""}`}
              </Button>
            </>
          )}
          <Button
            onClick={handleExport}
            size="sm"
            className="h-9 gap-1.5 text-xs bg-blue-600 hover:bg-blue-700 text-white font-semibold shadow-xs"
          >
            <Download className="w-3.5 h-3.5" />
            Tải xuống (Excel)
          </Button>
        </div>
      </div>

      {/* 2026-12-06 (chủ dự án: "bỏ chỗ này đi"): bỏ ô báo "Tháng … chưa tự tính được" — vẫn tự tính + tự làm mới */}

      {/* 2 tab Trước / Sau trừ đá (2026-12-22) — Trước: than vẫn gồm đá, không có dòng DaXit.NK; Sau: như trước nay */}
      <div className="flex items-center gap-1 border-b border-gray-200 dark:border-gray-800">
        {ROCK_VIEW_TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setRockView(t.key)}
            className={`px-4 py-2 text-sm font-semibold border-b-2 -mb-px transition-colors ${rockView === t.key ? "border-blue-600 text-blue-700 dark:text-blue-400" : "border-transparent text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* ══ 2. TABLE CARD ═══════════════════════════════════════════════════ */}
      <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm overflow-hidden space-y-3 p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5 text-sm font-bold text-gray-900 dark:text-gray-100">
            <Table2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>BẢNG THỐNG KÊ SẢN LƯỢNG</span>
          </div>
        </div>

        {/* Thanh công cụ: nút chỉnh bảng BÊN TRÁI (Hiển thị cột, Hiển thị bảng), rồi tổng số bản ghi */}
        <div className="flex items-center gap-2">
          <TanstackColumnToggle table={table} buttonClassName="inline-flex h-7 w-7 items-center justify-center rounded-md border border-blue-200 bg-white text-blue-700 hover:bg-blue-50 dark:bg-gray-900" />
          {layout.button}
          <span className="ml-1 text-xs font-semibold text-gray-500">
            Tổng số bản ghi: <strong className="text-gray-900 dark:text-gray-100">{filteredCount}</strong>
          </span>
        </div>

        <GroupByBar grouping={grouping} onChange={setGrouping} labelOf={(id) => COL_LABEL.get(id) ?? id} />

        <div
          ref={layout.containerRef}
          className={`${layout.rowClass} border border-gray-200 dark:border-gray-800 rounded-lg overflow-x-auto bg-white dark:bg-gray-900 shadow-sm`}
        >
          <Table containerStyle={{ maxHeight: "calc(100vh - 100px)" }} className="text-xs border-collapse" style={{ width: "100%", minWidth: table.getTotalSize(), tableLayout: "fixed" }}>
            <colgroup>
              {table.getVisibleLeafColumns().map((column) => (
                <col key={column.id} style={{ width: column.getSize() }} />
              ))}
            </colgroup>
            <TableHeader className="bg-blue-500 dark:bg-blue-500 sticky top-0 z-[5]">
              {table.getHeaderGroups().map((headerGroup) => (
                <TableRow
                  key={headerGroup.id}
                  className="bg-blue-500 hover:bg-blue-500 dark:bg-blue-500 dark:hover:bg-blue-500 text-white text-sm font-bold border-b border-blue-600 dark:border-blue-600"
                >
                  {headerGroup.headers.map((header) => (
                    <TableHead
                      key={header.id}
                      colSpan={header.colSpan}
                      data-col={header.column.id}
                      style={{ width: header.getSize(), position: "relative" }}
                      className="px-1.5 py-1.5 text-center border-r border-blue-400/60 dark:border-blue-400/60 text-white font-bold whitespace-normal break-words leading-tight align-middle min-h-[36px] overflow-hidden [&_button]:text-white [&_button]:hover:text-white [&_button]:hover:bg-blue-600/50"
                    >
                      {header.isPlaceholder ? null : (
                        <div className="flex items-center justify-center gap-0.5">
                          <span className="min-w-0 truncate">{flexRender(header.column.columnDef.header, header.getContext())}</span>
                          {header.column.getCanFilter() && <ColumnFilterButton column={header.column} table={table} />}
                        </div>
                      )}
                      {layout.resizer(header)}
                    </TableHead>
                  ))}
                </TableRow>
              ))}
              {/* hàng TỔNG: dính ngay dưới tiêu đề, theo bộ lọc đang áp; chỉ cột số liệu có tổng */}
              <TableRow className="bg-blue-50 hover:bg-blue-50 dark:bg-blue-950 dark:hover:bg-blue-950 border-b border-blue-200 dark:border-blue-900" data-totals-row>
                {table.getVisibleLeafColumns().map((column, i) => (
                  <TableCell
                    key={column.id}
                    data-col={column.id}
                    style={{ width: column.getSize(), backgroundColor: "#e3f0ff", color: "#0b2a5b", borderBottom: "1px solid #93c5fd" }}
                    className="px-2 py-1.5 text-center border-r border-blue-200 whitespace-nowrap overflow-hidden text-ellipsis text-xs font-extrabold tabular-nums"
                  >
                    {column.id === "stt" || (i === 0 && !table.getColumn("stt")?.getIsVisible()) ? "Tổng" : (columnTotals[column.id] ?? "")}
                  </TableCell>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {table.getRowModel().rows.length ? (
                table.getRowModel().rows.map((row) => (
                  <TableRow
                    key={row.id}
                    className={`border-b border-gray-100 dark:border-gray-800/60 transition-colors ${
                      row.getIsGrouped()
                        ? "bg-blue-50/70 dark:bg-blue-950/30 font-semibold"
                        : row.index % 2 === 0
                          ? "bg-white dark:bg-gray-950"
                          : "bg-gray-50/50 dark:bg-gray-900/40"
                    } hover:bg-blue-50/30 dark:hover:bg-blue-950/20`}
                  >
                    {row.getVisibleCells().map((cell) => (
                      <TableCell
                        key={cell.id}
                        data-col={cell.column.id}
                        style={{ width: cell.column.getSize() }}
                        className="px-2 py-2 text-center border-r border-gray-100 dark:border-gray-800/60 whitespace-nowrap overflow-hidden text-ellipsis"
                      >
                        {cell.getIsGrouped() ? (
                          // ô của cột đang nhóm: nút mở/thu + giá trị nhóm + số dòng
                          <button
                            type="button"
                            onClick={row.getToggleExpandedHandler()}
                            className="inline-flex max-w-full items-center gap-1 text-left"
                            style={{ paddingLeft: row.depth * 12 }}
                            aria-expanded={row.getIsExpanded()}
                          >
                            {row.getIsExpanded() ? (
                              <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                            ) : (
                              <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                            )}
                            <span className="truncate">{String(cell.getValue() ?? "") || "(trống)"}</span>
                            <span className="shrink-0 font-normal text-gray-500" title="Số dòng trong nhóm">
                              ({row.getLeafRows().filter((r) => !r.getIsGrouped()).length})
                            </span>
                          </button>
                        ) : cell.getIsAggregated() ? (
                          flexRender(cell.column.columnDef.aggregatedCell ?? cell.column.columnDef.cell, cell.getContext())
                        ) : cell.getIsPlaceholder() ? null : (
                          flexRender(cell.column.columnDef.cell, cell.getContext())
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={columns.length} className="h-24 text-center text-xs text-gray-400">
                    {isLoading
                      ? "Đang tải…"
                      : rows.length === 0
                        ? "Chưa có số liệu thống kê."
                        : "Không có dòng thống kê nào phù hợp bộ lọc cột!"}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-end gap-2 pt-1 text-xs text-gray-600 dark:text-gray-400">
          <RowsPerPage
            value={pageState.pageSize}
            onChange={(n) => table.setPageSize(n)}
            from={pagedCount ? pageState.pageIndex * pageState.pageSize + 1 : 0}
            to={Math.min((pageState.pageIndex + 1) * pageState.pageSize, pagedCount)}
            total={pagedCount}
          />
          <PageArrows
            canPrev={table.getCanPreviousPage()}
            canNext={table.getCanNextPage()}
            onPrev={() => table.previousPage()}
            onNext={() => table.nextPage()}
            onFirst={() => table.setPageIndex(0)}
            onLast={() => table.setPageIndex(Math.max(0, table.getPageCount() - 1))}
          />
        </div>
      </div>
    </div>
    </ProductionEditContext.Provider>
  );
}

/** Cột tick dòng ở chế độ Chỉnh sửa — bỏ qua dòng nhóm (dòng nhóm mượn `original` của dòng con đầu). */
function sttColumn(): ColumnDef<ProductionReportRow> {
  return {
    id: "stt",
    header: "STT",
    meta: { headerTitle: "STT" },
    size: 56,
    enableSorting: false,
    enableColumnFilter: false,
    enableGrouping: false,
    cell: ({ row, table }) => {
      if (row.getIsGrouped()) return null;
      const { pageIndex, pageSize } = table.getState().pagination;
      return <span className="tabular-nums">{pageIndex * pageSize + table.getRowModel().rows.indexOf(row) + 1}</span>;
    },
  };
}

function pickColumn(selection: ReturnType<typeof createSelectionStore>): ColumnDef<ProductionReportRow> {
  const base = selectColumn<ProductionReportRow>(selection, (r) => (r?.id != null ? String(r.id) : null), 44);
  const baseCell = base.cell as (ctx: never) => unknown;
  return {
    ...base,
    cell: (ctx) => (ctx.row.getIsGrouped() ? null : (baseCell(ctx as never) as React.ReactNode)),
  };
}
