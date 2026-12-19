import { useMemo, useState } from "react";
import { flexRender, getCoreRowModel, useReactTable, type ColumnDef } from "@tanstack/react-table";
import { ArrowUpDown, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DatePickerString } from "@/components/common/DatePickerString";
import RowsPerPage, { PageArrows } from "@/components/table/RowsPerPage";
import { displayTextFilter, useTanstackLayout } from "@/components/table/useTanstackLayout";
import { useLiveQueryInvalidation } from "@/hooks/useLiveQueryInvalidation";
import { fullRange } from "@/lib/utils";
import {
  SERVER_ROW_OPTIONS,
  serverTableOptions,
  useDebouncedValue,
  useServerGrid,
  type GridBase,
  type GridPage,
  type GridRowOut,
} from "@/modules/dataentry/shared/serverGrid";
import { computeCommonSpans } from "@/modules/reconciliation/columns/reconSpans";
import { ReconciliationTabs } from "@/modules/reconciliation/components/ReconciliationTabs";

/**
 * ĐỐI CHIẾU Vận tải ↔ Sàng tuyển tiêu thụ (2026-12-19). Chỉ xem lệch — không duyệt. Máy chủ ghép theo Ngày + Ca + Số xe rồi so
 * Máy xúc, Chủng loại hàng, Số chuyến, Nơi nhận tải, Nơi đổ tải (xem SangTuyenReconciliationService.java). Dữ liệu đọc thẳng từ Nhập
 * liệu → Vận tải sửa ở đâu (Nhập liệu, Đối chiếu Khai thác) màn này cũng đổi theo.
 */

type Counts = { all: number; [status: string]: number };
type CompareGrid = GridPage<unknown> & { counts?: Counts };

const STATUS = { MATCH: "Khớp", DIFF: "Lệch", ONLY_VT: "Chỉ có Vận tải", ONLY_ST: "Chỉ có Sàng tuyển" } as const;

const STATUS_CLASS: Record<string, string> = {
  [STATUS.MATCH]: "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200",
  [STATUS.DIFF]: "bg-amber-200 text-amber-900 dark:bg-amber-800/60 dark:text-amber-50",
  [STATUS.ONLY_VT]: "bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200",
  [STATUS.ONLY_ST]: "bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-200",
};

/** Ô lệch: tô vàng đúng ô (như màn Đối chiếu Vận tải ↔ Khai thác). */
const DIFF_CELL = "bg-amber-200 font-semibold text-amber-950 dark:bg-amber-800/60 dark:text-amber-50";

type R = GridRowOut;
const cellOf = (r: R, k: string) => r.cells?.[k] ?? "";
const diffOf = (r: R) => new Set((r.cells?.diff ?? "").split(",").filter(Boolean));

/** Cột chữ; `diffKey` = tên trong ô `diff` của máy chủ (Excavator, Cargo, Trips, From, To). */
const DIFF_KEY: Record<string, string> = {};

/** Vùng màu như bảng Đối chiếu Vận tải ↔ Khai thác (tk-skin.css `.tks-recon` + data-zone): chung = xanh đậm, Vận tải = xanh lá,
 *  Sàng tuyển = xanh da trời, Kết quả = tím. */
const zoneOf = (id: string): string => (id === "g-vt" ? "transport" : id === "g-st" ? "mining" : id === "status" ? "result" : "common");

function col(id: string, header: string, size: number, opts: { diffKey?: string; sortable?: boolean; right?: boolean } = {}): ColumnDef<R> {
  if (opts.diffKey) DIFF_KEY[id] = opts.diffKey;
  return {
    id,
    accessorFn: (r) => cellOf(r, id),
    meta: { headerTitle: header },
    size,
    header: opts.sortable
      ? ({ column }) => (
          <Button variant="ghost" onClick={() => column.toggleSorting(column.getIsSorted() === "asc")} className="h-7 px-1 text-sm font-bold hover:bg-transparent">
            {header}
            <ArrowUpDown className="ml-1 h-3 w-3" />
          </Button>
        )
      : header,
    cell: ({ getValue }) => <span className={opts.right ? "tabular-nums" : ""}>{getValue<string>()}</span>,
  };
}

const COLUMNS: ColumnDef<R>[] = [
  {
    id: "g-common",
    header: "THÔNG TIN CHUNG",
    columns: [
      {
        id: "stt",
        header: "STT",
        size: 50,
        enableSorting: false,
        enableColumnFilter: false,
        cell: ({ row, table }) => <span className="text-gray-500">{table.getState().pagination.pageIndex * table.getState().pagination.pageSize + row.index + 1}</span>,
      },
      col("year", "Năm", 64, { sortable: true }),
      col("month", "Tháng", 64, { sortable: true }),
      col("day", "Ngày", 64, { sortable: true }),
      col("shift", "Ca", 56),
      col("vehicleNo", "Số xe", 90, { sortable: true }),
    ],
  },
  {
    id: "g-vt",
    header: "VẬN TẢI",
    columns: [
      col("vtExcavator", "Máy xúc", 100, { diffKey: "Excavator" }),
      col("vtCargo", "Chủng loại hàng", 130, { diffKey: "Cargo" }),
      col("vtTrips", "Số chuyến", 80, { diffKey: "Trips", right: true }),
      col("vtFrom", "Nơi nhận tải", 130, { diffKey: "From" }),
      col("vtTo", "Nơi đổ tải", 130, { diffKey: "To" }),
      col("vtBy", "Người nhập", 150),
    ],
  },
  {
    id: "g-st",
    header: "SÀNG TUYỂN TIÊU THỤ",
    columns: [
      col("stExcavator", "Máy xúc", 100, { diffKey: "Excavator" }),
      col("stCargo", "Chủng loại hàng", 130, { diffKey: "Cargo" }),
      col("stTrips", "Số chuyến", 80, { diffKey: "Trips", right: true }),
      col("stFrom", "Nơi nhận tải", 130, { diffKey: "From" }),
      col("stTo", "Nơi đổ tải", 130, { diffKey: "To" }),
      col("stType", "Loại nhập", 150),
      col("stBy", "Người nhập", 150),
    ],
  },
  {
    id: "status",
    accessorFn: (r) => cellOf(r, "status"),
    meta: { headerTitle: "Kết quả" },
    header: "Kết quả",
    size: 140,
    cell: ({ getValue }) => {
      const v = getValue<string>();
      return <span className={`inline-block rounded px-2 py-0.5 text-[11px] font-bold ${STATUS_CLASS[v] ?? ""}`}>{v}</span>;
    },
  },
];

const CARDS: { key: string; label: string; filter?: string; tone: string }[] = [
  { key: "all", label: "Tất cả", tone: "border-gray-200 text-gray-800" },
  { key: STATUS.MATCH, label: "Khớp", filter: STATUS.MATCH, tone: "border-green-300 text-green-700" },
  { key: STATUS.DIFF, label: "Lệch", filter: STATUS.DIFF, tone: "border-amber-300 text-amber-700" },
  { key: STATUS.ONLY_VT, label: "Chỉ có Vận tải", filter: STATUS.ONLY_VT, tone: "border-rose-300 text-rose-700" },
  { key: STATUS.ONLY_ST, label: "Chỉ có Sàng tuyển", filter: STATUS.ONLY_ST, tone: "border-violet-300 text-violet-700" },
];

export default function SangTuyenReconciliationPage() {
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [keyword, setKeyword] = useState("");
  const debounced = useDebouncedValue(keyword);
  const range = useMemo(() => fullRange(startDate, endDate), [startDate, endDate]);
  const base = useMemo<GridBase>(() => ({ fromDate: range.from, toDate: range.to, q: debounced }), [range.from, range.to, debounced]);

  // khoá bắt đầu "transportReports" → tín hiệu realtime khi Vận tải/Khai thác sửa dữ liệu làm mới bảng này
  const grid = useServerGrid<unknown>({
    url: "/reconciliation/sang-tuyen/grid",
    valuesUrl: "/reconciliation/sang-tuyen/values",
    queryKey: ["transportReports", "sangTuyenCompare"],
    base,
  });
  useLiveQueryInvalidation([["transportReports"]]);

  const data = grid.data as CompareGrid | undefined;
  const rows = data?.rows ?? [];
  const counts = data?.counts;
  const server = grid.server;
  const activeStatus = (server.columnFilters.find((f) => f.id === "status")?.value as string[] | undefined)?.[0];

  const setStatusFilter = (value?: string) =>
    server.setColumnFilters((prev) => [...prev.filter((f) => f.id !== "status"), ...(value ? [{ id: "status", value: [value] }] : [])]);

  const layout = useTanstackLayout("sang-tuyen-compare");
  const table = useReactTable({
    data: rows,
    columns: COLUMNS,
    state: { columnSizing: layout.columnSizing, sorting: server.sorting, columnFilters: server.columnFilters, pagination: server.pagination },
    onSortingChange: server.setSorting,
    onColumnFiltersChange: server.setColumnFilters,
    ...serverTableOptions(server),
    onColumnSizingChange: layout.setColumnSizing,
    enableColumnResizing: true,
    columnResizeMode: "onChange",
    getCoreRowModel: getCoreRowModel(),
    defaultColumn: { filterFn: displayTextFilter },
    getRowId: (row) => row.id,
  });

  const pageRows = table.getRowModel().rows;
  const pageSpans = computeCommonSpans(
    pageRows.map((r) => r.original),
    (r) => ["year", "month", "day", "shift", "vehicleNo"].map((k) => cellOf(r, k)).join("|"),
    (r, colId) => cellOf(r, colId),
    ["year", "month", "day", "shift", "vehicleNo"],
  );

  const total = server.total;
  const { pageIndex, pageSize } = server.pagination;

  return (
    <div className="p-6 space-y-4 bg-slate-50/50 dark:bg-gray-950 min-h-screen">
      <div className="space-y-3">
        <h1 className="text-xl font-bold text-[#1e293b] dark:text-gray-100 tracking-tight">ĐỐI CHIẾU VẬN TẢI ↔ SÀNG TUYỂN TIÊU THỤ</h1>
        <ReconciliationTabs />
        <p className="text-xs text-gray-500">
          Ghép theo Ngày + Ca + Số xe, so Máy xúc · Chủng loại hàng · Số chuyến · Nơi nhận tải · Nơi đổ tải (Số chuyến cộng gộp theo xe). Ô lệch tô vàng.
          Chỉ xem — sửa dữ liệu ở Nhập liệu Vận tải / Sàng tuyển; bảng tự cập nhật.
        </p>
      </div>

      <div className="bg-white dark:bg-gray-900 p-4 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm">
        <div className="flex flex-wrap items-end gap-3 text-xs">
          <div className="flex flex-col gap-1">
            <span className="font-medium text-gray-600 dark:text-gray-400">Thời gian bắt đầu</span>
            <DatePickerString value={startDate} onChange={setStartDate} className="w-36" placeholder="(Tháng này)" allowClear />
          </div>
          <span className="pb-2 text-gray-400 font-bold">-</span>
          <div className="flex flex-col gap-1">
            <span className="font-medium text-gray-600 dark:text-gray-400">Thời gian kết thúc</span>
            <DatePickerString value={endDate} onChange={setEndDate} className="w-36" placeholder="(Tháng này)" allowClear />
          </div>
          <div className="flex flex-col gap-1 min-w-[220px]">
            <span className="font-medium text-gray-600 dark:text-gray-400">Tìm kiếm</span>
            <div className="relative">
              <Search className="absolute left-2 top-2 h-3.5 w-3.5 text-gray-400" />
              <Input value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="Số xe, chủng loại, máy xúc…" className="h-8 pl-7 text-xs" />
            </div>
          </div>
        </div>
      </div>

      {/* 3 thẻ + 2 thẻ phụ: đếm theo dữ liệu đang lọc ở bảng dưới; bấm thẻ = lọc cột Kết quả */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {CARDS.map((c) => {
          const active = (c.filter ?? undefined) === activeStatus;
          return (
            <button
              key={c.key}
              type="button"
              onClick={() => setStatusFilter(c.filter)}
              className={`rounded-xl border bg-white px-4 py-3 text-left shadow-sm transition dark:bg-gray-900 ${c.tone} ${active ? "ring-2 ring-blue-500" : "hover:bg-blue-50/40"}`}
            >
              <div className="text-xs font-semibold">{c.label}</div>
              <div className="text-2xl font-bold tabular-nums">{(counts?.[c.key] ?? 0).toLocaleString("vi-VN")}</div>
            </button>
          );
        })}
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-gray-500">
            Tổng số dòng: <strong className="text-gray-900 dark:text-gray-100">{total.toLocaleString("vi-VN")}</strong>
          </span>
          <div className="flex items-center gap-2">{layout.button}</div>
        </div>

        <div ref={layout.containerRef} className={`${layout.rowClass} border border-gray-200 dark:border-gray-800 rounded-xl overflow-x-auto dark:bg-gray-900 shadow-sm`}>
          <Table containerClassName="tks-recon" style={{ width: table.getTotalSize(), tableLayout: "fixed" }}>
            <colgroup>
              {table.getVisibleLeafColumns().map((c) => (
                <col key={c.id} style={{ width: c.getSize() }} />
              ))}
            </colgroup>
            {/* template như Đối chiếu Vận tải ↔ Khai thác: mỗi vùng một gam màu (tk-skin.css .tks-recon, data-zone) */}
            <TableHeader>
              {table.getHeaderGroups().map((headerGroup) => (
                <TableRow key={headerGroup.id} className="border-b border-gray-200 dark:border-gray-800 text-sm font-bold">
                  {headerGroup.headers.map((header) => (
                    <TableHead
                      key={header.id}
                      colSpan={header.colSpan}
                      style={{ width: header.getSize(), position: "relative", paddingRight: header.column.getCanFilter() && header.colSpan === 1 ? 26 : undefined }}
                      data-col={header.column.id}
                      data-zone={zoneOf(header.column.parent?.id ?? header.column.id)}
                      className="px-2 py-2.5 text-center border-r border-gray-200 dark:border-gray-700 last:border-r-0 font-bold whitespace-normal break-words leading-tight align-middle overflow-hidden"
                    >
                      {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                      {header.colSpan === 1 && !header.isPlaceholder && layout.filterButton(header)}
                      {header.colSpan === 1 && layout.resizer(header)}
                    </TableHead>
                  ))}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {table.getRowModel().rows.length ? (
                table.getRowModel().rows.map((row, rowIdx) => (
                  <TableRow key={row.id} className="border-b border-gray-100 dark:border-gray-800 transition-colors">
                    {row.getVisibleCells().map((cell) => {
                      const dk = DIFF_KEY[cell.column.id];
                      const flagged = dk ? diffOf(row.original).has(dk) : false;
                      // gom nhóm Thông tin chung như Đối chiếu Khai thác: dòng liền nhau cùng Ngày + Ca + Số xe gộp một ô
                      const spanInfo = pageSpans[rowIdx];
                      const rowSpan = spanInfo?.spans[cell.column.id];
                      if (rowSpan === 0) return null;
                      const groupEnd = spanInfo && (spanInfo.groupEnd || (rowSpan && rowSpan > 1 && rowIdx + rowSpan - 1 < pageSpans.length && pageSpans[rowIdx + rowSpan - 1].groupEnd));
                      return (
                        <TableCell
                          key={cell.id}
                          data-zone={zoneOf(cell.column.parent?.id ?? cell.column.id)}
                          data-status={flagged ? "diff" : undefined}
                          data-col={cell.column.id}
                          rowSpan={rowSpan && rowSpan > 1 ? rowSpan : undefined}
                          className={`text-center px-2 py-2 overflow-hidden align-middle ${rowSpan && rowSpan > 1 ? "font-medium" : ""} ${groupEnd ? "!border-b-2 !border-b-[#9fb6d6]" : ""} ${flagged ? DIFF_CELL : ""}`}
                        >
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </TableCell>
                      );
                    })}
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={table.getVisibleLeafColumns().length} className="h-24 text-center text-xs text-gray-400">
                    {grid.query.isFetching ? "Đang tải…" : "Không có dòng nào phù hợp bộ lọc!"}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-end gap-2 pt-1 text-xs text-gray-600 dark:text-gray-400">
          <RowsPerPage
            value={pageSize}
            onChange={(n) => table.setPageSize(n)}
            from={total ? pageIndex * pageSize + 1 : 0}
            to={Math.min((pageIndex + 1) * pageSize, total)}
            total={total}
            options={SERVER_ROW_OPTIONS}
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
  );
}
