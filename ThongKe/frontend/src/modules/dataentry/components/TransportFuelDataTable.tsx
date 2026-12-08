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

interface TransportFuelDataTableProps {
  data: TransportRecord[];
  selectedIds: Set<string>;
  onToggleSelectAll: (checked: boolean) => void;
  onToggleSelectRow: (id: string) => void;
  /** Trang đang lọc (ca, số xe, từ khoá…) → xếp sớm → muộn (2026-12-05) */
  pageFiltered?: boolean;
  /** Phân trang / lọc / sắp TẠI MÁY CHỦ (2026-12-08) — `data` chỉ là trang đang xem. */
  server?: ServerTableState;
}

export const TransportFuelDataTable: React.FC<TransportFuelDataTableProps> = ({
  data,
  selectedIds,
  onToggleSelectAll,
  onToggleSelectRow,
  pageFiltered = false,
  server,
}) => {
  const [sorting, setSorting] = useState<SortingState>([]);
  // 2026-12-05 ("cả 2 đều để mới nhất lên nhé, khi lọc thì xếp thứ tự từ sớm đến muộn")
  const { rows, columnFilters, setColumnFilters } = useFilteredOrder(data, sortDayShiftAsc, pageFiltered);
  // ẩn/hiện cột nhớ theo máy (2026-12-01)
  const [columnVisibility, setColumnVisibility] = usePersistentColumnVisibility("tk.table.TransportFuelDataTable.columns");

  const columns = React.useMemo(
    () =>
      getTransportFuelColumns(
        selectedIds,
        onToggleSelectAll,
        onToggleSelectRow,
      ),
    [selectedIds, onToggleSelectAll, onToggleSelectRow],
  );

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
              table.getRowModel().rows.map((row, idx) => {
                const isSelected = selectedIds.has(row.original.id || "");
                return (
                  <TableRow
                    key={row.id}
                    className={`border-b border-gray-100 dark:border-gray-800/60 transition-colors ${
                      isSelected
                        ? "bg-blue-50/60 dark:bg-blue-950/30"
                        : idx % 2 === 0
                          ? "bg-white dark:bg-gray-900"
                          : "bg-slate-50/40 dark:bg-gray-900/50"
                    } hover:bg-blue-50/30 dark:hover:bg-blue-950/20`}
                  >
                    {row.getVisibleCells().map((cell) => (
                      <TableCell
                        key={cell.id}
                        style={{ width: cell.column.getSize() }}
                        data-col={cell.column.id}
                        className="px-2 py-2 text-center border-r border-gray-100 dark:border-gray-800/60 whitespace-nowrap overflow-hidden text-ellipsis"
                      >
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext(),
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                );
              })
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
