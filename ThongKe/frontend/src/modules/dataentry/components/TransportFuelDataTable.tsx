import { withSortHeaders } from "@/components/table/SortHeader";
import RowsPerPage, { PageArrows } from "@/components/table/RowsPerPage";
import { displayTextFilter, useTanstackLayout } from "@/components/table/useTanstackLayout";
import React, { useState } from "react";
import {
  useReactTable,
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  getFilteredRowModel,
  flexRender,
  type SortingState,
} from "@tanstack/react-table";
import type { TransportRecord } from "@/modules/dataentry/types/thong-ke";
import { getTransportFuelColumns } from "@/modules/dataentry/columns/transportFuelColumns";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { TanstackColumnToggle, usePersistentColumnVisibility } from "@/components/table/ColumnVisibilityPopover";
import { sortDayShiftAsc } from "@/modules/dataentry/shared/constants";
import { useFilteredOrder } from "@/modules/dataentry/shared/useFilteredOrder";
import { serverTableOptions, type ServerTableState } from "@/modules/dataentry/shared/serverGrid";
import { MemoTableRow, type SelectionStore } from "@/components/table/rowSelection";
import { ENTRY_CELL_CLASS } from "@/modules/dataentry/shared/constants";

interface TransportFuelDataTableProps {
  data: TransportRecord[];
  /** Kho chọn dòng (2026-12-08, components/table/rowSelection.tsx) */
  selection: SelectionStore;
  /** Trang đang lọc (ca, số xe, từ khoá…) → xếp sớm → muộn (2026-12-05) */
  pageFiltered?: boolean;
  /** Phân trang / lọc / sắp TẠI MÁY CHỦ (2026-12-08) — `data` chỉ là trang đang xem. */
  server?: ServerTableState;
}

const TransportFuelDataTableInner: React.FC<TransportFuelDataTableProps> = ({
  data,
  selection,
  pageFiltered = false,
  server,
}) => {
  const [sorting, setSorting] = useState<SortingState>([]);
  // 2026-12-05 ("cả 2 đều để mới nhất lên nhé, khi lọc thì xếp thứ tự từ sớm đến muộn")
  const { rows, columnFilters, setColumnFilters } = useFilteredOrder(data, sortDayShiftAsc, pageFiltered);
  // ẩn/hiện cột nhớ theo máy (2026-12-01)
  const [columnVisibility, setColumnVisibility] = usePersistentColumnVisibility("tk.table.TransportFuelDataTable.columns");

  // dựng MỘT lần — không phụ thuộc tập chọn (2026-12-08)
  const columns = React.useMemo(() => withSortHeaders(getTransportFuelColumns(selection)), [selection]);

  const layout = useTanstackLayout("transport-fuel");
  const table = useReactTable({
    data: server ? data : rows,
    columns,
    state: {
      columnSizing: layout.columnSizing,
      sorting: server ? server.sorting : sorting,
      columnVisibility,
      columnFilters: server ? server.columnFilters : columnFilters,
      ...(server ? { pagination: server.pagination } : {}),
    },
    onSortingChange: server ? server.setSorting : setSorting,
    onColumnFiltersChange: server ? server.setColumnFilters : setColumnFilters,
    ...serverTableOptions(server),
    onColumnSizingChange: layout.setColumnSizing,
    enableColumnResizing: true,
    columnResizeMode: "onChange",
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
    // lọc theo cột (nút ba chấm ở tiêu đề): so khớp chứa, không phân biệt hoa thường, dùng được cho cả cột số
    defaultColumn: { filterFn: displayTextFilter },
    getPaginationRowModel: getPaginationRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getRowId: (row, relativeIndex) => `${row.id || "tr_fuel"}_f_${relativeIndex}`,
    initialState: {
      pagination: {
        pageSize: 15,
      },
    },
  });

  // tổng số dòng sau lọc: máy chủ đếm (bảng máy chủ) hoặc đếm tại chỗ
  const shownTotal = server ? server.total : table.getFilteredRowModel().rows.length;

  return (
    <div className="space-y-3">
      {/* Top Toolbar (Column visibility toggle) */}
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-gray-500">
          Tổng số bản ghi:{" "}
          <strong className="text-gray-900 dark:text-gray-100">
            {server ? server.total : data.length}
          </strong>
        </span>

        <div className="flex items-center gap-2">
        {layout.button}
        <TanstackColumnToggle table={table} buttonClassName="inline-flex h-7 w-7 items-center justify-center rounded-md border border-blue-200 bg-white text-blue-700 hover:bg-blue-50 dark:bg-gray-900" />
        </div>
      </div>

      {/* Main Data Table */}
      <div ref={layout.containerRef} className={`${layout.rowClass} border border-gray-200 dark:border-gray-800 rounded-lg overflow-x-auto bg-white dark:bg-gray-900 shadow-sm`}>
        <Table
          className="text-xs border-collapse"
          style={{ width: "100%", minWidth: table.getTotalSize(), tableLayout: "fixed" }}
        >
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
                    style={{ width: header.getSize(), position: "relative", paddingRight: header.column.getCanFilter() ? 26 : undefined }}
                    data-col={header.column.id}
                    className="px-1.5 py-1.5 text-center border-r border-blue-400/60 dark:border-blue-400/60 text-white font-bold whitespace-normal break-words leading-tight align-middle min-h-[40px] overflow-hidden [&_button]:text-white [&_button]:hover:text-white [&_button]:hover:bg-blue-600/50"
                  >
                    {header.isPlaceholder
                      ? null
                      : flexRender(
                          header.column.columnDef.header,
                          header.getContext(),
                        )}
                    {layout.filterButton(header)}
                    {layout.resizer(header)}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows?.length ? (
              // dòng GHI NHỚ + màu chọn bằng CSS — xem TransportTripsDataTable (2026-12-08)
              table.getRowModel().rows.map((row, idx) => (
                <MemoTableRow
                  key={row.id}
                  row={row}
                  sizing={table.getState().columnSizing}
                  visibility={table.getState().columnVisibility}
                  className={`border-b border-gray-100 dark:border-gray-800/60 ${
                    idx % 2 === 0 ? "bg-white dark:bg-gray-900" : "bg-slate-50/40 dark:bg-gray-900/50"
                  } hover:bg-blue-50/30 dark:hover:bg-blue-950/20`}
                  cellClassName={ENTRY_CELL_CLASS}
                />
              ))
            ) : (
              <TableRow>
                <TableCell
                  colSpan={columns.length}
                  className="h-24 text-center text-xs text-gray-400"
                >
                  Không có bản ghi báo nhiên liệu nào phù hợp bộ lọc!
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {/* Pagination Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-end gap-2 pt-1 text-xs text-gray-600 dark:text-gray-400">
        <RowsPerPage
          value={table.getState().pagination.pageSize}
          onChange={(n) => table.setPageSize(n)}
          from={shownTotal ? table.getState().pagination.pageIndex * table.getState().pagination.pageSize + 1 : 0}
          to={Math.min((table.getState().pagination.pageIndex + 1) * table.getState().pagination.pageSize, shownTotal)}
          total={shownTotal}
        />

        <PageArrows canPrev={table.getCanPreviousPage()} canNext={table.getCanNextPage()} onPrev={() => table.previousPage()} onNext={() => table.nextPage()} onFirst={() => table.setPageIndex(0)} onLast={() => table.setPageIndex(Math.max(0, table.getPageCount() - 1))} />
      </div>
    </div>
  );
};

/**
 * GHI NHỚ bảng (2026-12-08, hiệu năng "200 dòng ấn chọn tất cả là treo"): trang Nhập liệu vẽ lại mỗi lần tick (đếm số chọn, nút
 * Xóa (n)…) — bảng chỉ vẽ lại khi dữ liệu trang / trạng thái máy chủ (trang, sắp, lọc) / kho chọn đổi. Các tham số còn lại
 * (onEditRow, bộ lọc trạng thái cũ) không dùng trong bảng.
 */
export const TransportFuelDataTable = React.memo(
  TransportFuelDataTableInner,
  (a, b) => a.data === b.data && a.pageFiltered === b.pageFiltered && a.server === b.server && a.selection === b.selection,
);
