import RowsPerPage, { PageArrows } from "@/components/table/RowsPerPage";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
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
import { BarChart3, Pencil, Download, ArrowUpDown, Table2, ChevronRight, ChevronDown } from "lucide-react";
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
import { ALL_REPORT_COLUMNS, SUM_COLUMN_KEYS, avgDistance, cellValue, formatCell } from "./productionReportColumns";
import { downloadProductionRows } from "./productionExcel";
import { ROCK_VIEW_TABS, rowsForRockView, type RockView } from "./rockView";

const ROCK_VIEW_KEY = "tk.production.rockView";
import { PRODUCTION_ROWS_KEY, RecalcIconButton, useAutoCalcStatus } from "./ProductionAutoCalc";
import { DatePickerString } from "@/components/common/DatePickerString";
import { useMasterData } from "@/modules/dataentry/hooks/useMasterData";
import { useAuthStore } from "@/stores/authStore";
import { createSelectionStore, selectColumn, useSelectedIds } from "@/components/table/rowSelection";
import EditableCell, { ProductionEditContext, type ProductionEditApi } from "./EditableCell";
import { EDIT_SPECS, parseEdit } from "./productionEdit";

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
  // 2026-12-05 ("Thêm chọn thời gian từ ngày đến ngày ở cạnh tải excel"): ô Từ ngày / Đến ngày (bỏ trống = tất cả) lọc
  // bảng ở trình duyệt; vẫn tải MỘT lần toàn bộ (chung bộ nhớ đệm với Dashboard).
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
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

  const { data: allRows = [], isLoading } = useQuery({
    queryKey: [PRODUCTION_ROWS_KEY, ALL_TIME_FROM, ALL_TIME_TO],
    queryFn: () => productionService.rowsByDate(ALL_TIME_FROM, ALL_TIME_TO),
  });
  // 2 tab Trước / Sau trừ đá (2026-12-22) — nhớ tab đang xem theo máy; mặc định Sau trừ đá (số như trước nay)
  const [rockView, setRockViewState] = useState<RockView>(() => (localStorage.getItem(ROCK_VIEW_KEY) === "before" ? "before" : "after"));
  const setRockView = (v: RockView) => {
    setRockViewState(v);
    localStorage.setItem(ROCK_VIEW_KEY, v);
  };
  const rows = useMemo(
    () =>
      rowsForRockView(
        fromDate || toDate
          ? allRows.filter((r) => {
              const d = (r.productionDate ?? "").slice(0, 10);
              return !!d && (!fromDate || d >= fromDate) && (!toDate || d <= toDate);
            })
          : allRows,
        rockView,
      ),
    [allRows, fromDate, toDate, rockView],
  );

  // Hiển thị bảng do người dùng chọn (độ rộng cột, chiều cao hàng), lưu theo từng bảng — như các bảng khác
  const layout = useTanstackLayout("production-report");

  // Sửa ô → ghi ngược về Vận tải + Khai thác (2026-12-12). Danh mục tra mã/tên → id lấy từ useMasterData (đã có bộ nhớ đệm).
  const qc = useQueryClient();
  const md = useMasterData();
  const canEdit = useAuthStore((st) => Boolean(st.user?.permissions?.production?.u));
  // Nút Chỉnh sửa (2026-12-19, chủ dự án: "chỉ cho phòng Thống kê chỉnh sửa, tick dòng sẽ chỉnh sửa được"): quyền Sửa của Sản lượng thống kê
  // chỉ cấp cho phòng Thống kê. Bật chế độ → hiện cột tick; chỉ dòng được tick mới sửa được, lưu = ghi ngược Nhập liệu + Đối chiếu như trước.
  const [editMode, setEditMode] = useState(false);
  const selection = useMemo(() => createSelectionStore(), []);
  const pickedCount = useSelectedIds(selection).size;
  const toggleEditMode = () => {
    if (editMode) selection.clear();
    setEditMode(!editMode);
  };
  const editApi = useMemo<ProductionEditApi>(() => {
    const lookups = {
      vehicles: md.rawVehicles,
      excavators: md.rawExcavators,
      cargoTypes: md.rawCargoTypes,
      receivingPoints: md.rawReceivingPoints,
      unloadingPoints: md.rawUnloadingPoints,
    };
    return {
      lookups,
      canEdit: canEdit && editMode,
      selection,
      save: async (row, col, text) => {
        const spec = EDIT_SPECS[col.key];
        const { body, patch } = parseEdit(col.key, spec, text, lookups);
        let message: string;
        try {
          message = await productionService.editSource(row.id, body);
        } catch (e) {
          const m = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
          throw new Error(m || "Máy chủ không lưu được");
        }
        // vá ngay dòng đang xem cho người dùng thấy; máy chủ tính lại sau ít giây rồi bảng tự tải lại
        qc.setQueryData<ProductionReportRow[]>([PRODUCTION_ROWS_KEY, ALL_TIME_FROM, ALL_TIME_TO], (old) =>
          old?.map((r) => (r.id === row.id ? ({ ...r, ...patch } as ProductionReportRow) : r)),
        );
        toast.success(message || "Đã lưu");
        void qc.invalidateQueries({ queryKey: ["reconciliation-search"] });
      },
    };
  }, [md.rawVehicles, md.rawExcavators, md.rawCargoTypes, md.rawReceivingPoints, md.rawUnloadingPoints, qc, canEdit, editMode, selection]);

  // Cột bảng sinh từ định nghĩa dùng chung (cùng thứ tự/nhãn với file Excel)
  const columns = useMemo<ColumnDef<ProductionReportRow>[]>(
    () => [
      ...(editMode ? [pickColumn(selection)] : []),
      // Chỉ đúng các cột trong danh sách của chủ dự án — không thêm cột STT hay cột nào khác.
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
              <ArrowUpDown className="ml-1 h-3 w-3" />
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
          return SUM_COLUMN_KEYS.has(c.key) ? <span className="tabular-nums font-semibold">{formatCell(getValue(), c)}</span> : null;
        },
        size: Math.max(widthOf(c.width), c.label.length * 9 + 56),
      })),
    ],
    [editMode, selection],
  );

  const table = useReactTable({
    data: rows,
    columns,
    state: { sorting, columnVisibility, columnFilters, grouping, expanded, columnSizing: layout.columnSizing },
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
          <RecalcIconButton from={fromDate} to={toDate} />
          {canEdit && (
            <Button
              onClick={toggleEditMode}
              size="sm"
              variant={editMode ? "default" : "outline"}
              className="h-9 gap-1.5 text-xs font-semibold"
              title={editMode ? "Tắt chế độ chỉnh sửa" : "Bật chỉnh sửa: tick dòng cần sửa, nhấp đúp ô (hoặc bấm bút) để nhập — lưu xong ghi ngược về Nhập liệu và Đối chiếu"}
            >
              <Pencil className="w-3.5 h-3.5" />
              {editMode ? `Xong chỉnh sửa${pickedCount ? ` (${pickedCount} dòng)` : ""}` : "Chỉnh sửa"}
            </Button>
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
          <Table className="text-xs border-collapse" style={{ width: "100%", minWidth: table.getTotalSize(), tableLayout: "fixed" }}>
            <colgroup>
              {table.getVisibleLeafColumns().map((column) => (
                <col key={column.id} style={{ width: column.getSize() }} />
              ))}
            </colgroup>
            <TableHeader className="bg-blue-500 dark:bg-blue-500">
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
function pickColumn(selection: ReturnType<typeof createSelectionStore>): ColumnDef<ProductionReportRow> {
  const base = selectColumn<ProductionReportRow>(selection, (r) => (r?.id != null ? String(r.id) : null), 44);
  const baseCell = base.cell as (ctx: never) => unknown;
  return {
    ...base,
    cell: (ctx) => (ctx.row.getIsGrouped() ? null : (baseCell(ctx as never) as React.ReactNode)),
  };
}
