import React, { useMemo, useState } from "react";
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import { ArrowUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import RowsPerPage, { PageArrows } from "@/components/table/RowsPerPage";
import { displayTextFilter, useTanstackLayout } from "@/components/table/useTanstackLayout";
import { TanstackColumnToggle, usePersistentColumnVisibility } from "@/components/table/ColumnVisibilityPopover";
import { cn } from "@/lib/utils";

/**
 * Bảng của tab "Sản lượng" — CÙNG MẪU + TÍNH NĂNG với bảng Báo chuyến (2026-12-06, chủ dự án: "đồng bộ template/tính năng
 * giống bảng báo chuyến ấy", "thêm lọc vào các cột trong bảng"): tiêu đề xanh, sắp xếp ⇅, lọc ⋮ từng cột
 * (layout.filterButton), kéo độ rộng cột, ẩn/hiện cột (nhớ theo máy), "Hiển thị bảng" (độ rộng/chiều cao dòng), Số dòng +
 * phân trang. Thêm cho sản lượng: dòng Tổng cộng tính theo các dòng ĐANG LỌC, ô bấm được (xem chuyến cấu thành).
 */
export interface QuickCol<T> {
  id: string;
  header: string;
  /** chữ hiển thị — cũng là giá trị LỌC (như bảng Báo chuyến) */
  text: (row: T) => string;
  /** giá trị để SẮP XẾP (số thì sắp theo số); mặc định = text */
  sortValue?: (row: T) => number | string | null | undefined;
  right?: boolean;
  size?: number;
  /** ô bấm được (vd số liệu → xem chuyến cấu thành) */
  clickable?: boolean;
}

interface Props<T> {
  /** khoá nhớ độ rộng cột / ẩn hiện cột (theo máy) */
  storageKey: string;
  data: T[];
  columns: QuickCol<T>[];
  /** dòng Tổng cộng: chữ cho từng cột (theo các dòng đang lọc); bỏ trống = không có dòng tổng */
  footer?: (filtered: T[]) => Record<string, string>;
  onCellClick?: (row: T, colId: string) => void;
  /** bấm ô ở dòng Tổng cộng (nhận các dòng đang lọc) */
  onFooterClick?: (filtered: T[], colId: string) => void;
  highlight?: (row: T) => boolean;
  rowId?: (row: T, index: number) => string;
  emptyText: string;
  defaultPageSize?: number;
  /** nút/nhãn thêm bên trái thanh công cụ */
  toolbarLeft?: React.ReactNode;
  /** nút thêm ở cuối thanh công cụ (vd Đóng) */
  toolbarRight?: React.ReactNode;
  /** khung bảng ôm vừa các cột và nằm GIỮA vùng chứa (bảng ít cột như bảng sản lượng) */
  centered?: boolean;
}

export default function QuickDataTable<T>({
  storageKey,
  data,
  columns: cols,
  footer,
  onCellClick,
  onFooterClick,
  highlight,
  rowId,
  emptyText,
  defaultPageSize = 15,
  toolbarLeft,
  toolbarRight,
  centered,
}: Props<T>) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [columnVisibility, setColumnVisibility] = usePersistentColumnVisibility(`tk.table.${storageKey}.columns`, {});
  const layout = useTanstackLayout(storageKey);

  const columns = useMemo<ColumnDef<T>[]>(
    () =>
      cols.map((c) => ({
        id: c.id,
        accessorFn: (r: T) => c.text(r),
        meta: { headerTitle: c.header },
        header: ({ column }) => (
          <Button
            variant="ghost"
            onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
            className="h-7 px-1 text-sm font-bold hover:bg-transparent"
          >
            {c.header}
            <ArrowUpDown className="ml-1 h-3 w-3" />
          </Button>
        ),
        sortingFn: (a, b) => {
          const va = c.sortValue ? c.sortValue(a.original) : c.text(a.original);
          const vb = c.sortValue ? c.sortValue(b.original) : c.text(b.original);
          if (typeof va === "number" || typeof vb === "number") {
            // số so theo số; ô trống / chữ (vd "(Trống)") xếp trước
            const na = typeof va === "number" ? va : -Infinity;
            const nb = typeof vb === "number" ? vb : -Infinity;
            return na === nb ? 0 : na < nb ? -1 : 1;
          }
          return String(va ?? "").localeCompare(String(vb ?? ""), "vi", { numeric: true });
        },
        cell: ({ row, getValue }) =>
          c.clickable && onCellClick ? (
            <button
              type="button"
              onClick={() => onCellClick(row.original, c.id)}
              title="Bấm để xem các chuyến cấu thành số liệu này"
              className={cn("w-full hover:text-blue-700 hover:underline", c.right ? "text-right tabular-nums" : "text-left")}
            >
              {getValue<string>()}
            </button>
          ) : (
            <span className={c.right ? "block text-right tabular-nums" : undefined}>{getValue<string>()}</span>
          ),
        size: c.size ?? 110,
      })),
    [cols, onCellClick],
  );

  const table = useReactTable({
    data,
    columns,
    state: { columnSizing: layout.columnSizing, sorting, columnVisibility },
    onSortingChange: setSorting,
    onColumnSizingChange: layout.setColumnSizing,
    onColumnVisibilityChange: setColumnVisibility,
    enableColumnResizing: true,
    columnResizeMode: "onChange",
    defaultColumn: { filterFn: displayTextFilter },
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getRowId: rowId ? (r, i) => rowId(r, i) : undefined,
    initialState: { pagination: { pageSize: defaultPageSize } },
  });

  const filtered = table.getFilteredRowModel().rows.map((r) => r.original);
  const foot = footer ? footer(filtered) : null;
  const visible = table.getVisibleLeafColumns();
  const pg = table.getState().pagination;
  const total = table.getFilteredRowModel().rows.length;

  return (
    <div className={cn("space-y-3 min-w-0", centered && "w-fit max-w-full mx-auto")}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-gray-500 truncate">
          {toolbarLeft ?? (
            <>
              Tổng số bản ghi: <strong className="text-gray-900 dark:text-gray-100">{total}</strong>
              {total !== data.length && <span className="text-gray-400"> / {data.length}</span>}
            </>
          )}
        </span>
        <div className="flex items-center gap-2 shrink-0">
          {layout.button}
          <TanstackColumnToggle
            table={table}
            buttonClassName="inline-flex h-7 w-7 items-center justify-center rounded-md border border-blue-200 bg-white text-blue-700 hover:bg-blue-50 dark:bg-gray-900"
          />
          {toolbarRight}
        </div>
      </div>

      <div
        ref={layout.containerRef}
        className={`${layout.rowClass} w-fit max-w-full border border-gray-200 dark:border-gray-800 rounded-lg overflow-x-auto bg-white dark:bg-gray-900 shadow-sm`}
      >
        {/* rộng đúng tổng các cột (không ép 100%: ép thì "vừa nội dung" đo phải độ rộng bị giãn và lưu luôn) */}
        <Table className="text-xs border-collapse" style={{ width: table.getTotalSize(), tableLayout: "fixed" }}>
          <colgroup>
            {visible.map((column) => (
              <col key={column.id} style={{ width: column.getSize() }} />
            ))}
          </colgroup>
          <TableHeader className="bg-blue-500 dark:bg-blue-500">
            {table.getHeaderGroups().map((hg) => (
              <TableRow
                key={hg.id}
                className="bg-blue-500 hover:bg-blue-500 dark:bg-blue-500 dark:hover:bg-blue-500 text-white text-sm font-bold border-b border-blue-600 dark:border-blue-600"
              >
                {hg.headers.map((header) => (
                  <TableHead
                    key={header.id}
                    colSpan={header.colSpan}
                    style={{ width: header.getSize(), position: "relative", paddingRight: header.column.getCanFilter() ? 26 : undefined }}
                    data-col={header.column.id}
                    className="px-1.5 py-1.5 text-center border-r border-blue-400/60 dark:border-blue-400/60 text-white font-bold whitespace-normal break-words leading-tight align-middle min-h-[36px] overflow-hidden [&_button]:text-white [&_button]:hover:text-white [&_button]:hover:bg-blue-600/50"
                  >
                    {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                    {layout.filterButton(header)}
                    {layout.resizer(header)}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.length ? (
              table.getRowModel().rows.map((row, idx) => (
                <TableRow
                  key={row.id}
                  className={cn(
                    "border-b border-gray-100 dark:border-gray-800/60 transition-colors hover:bg-blue-50/30 dark:hover:bg-blue-950/20",
                    highlight?.(row.original)
                      ? "bg-blue-100 dark:bg-blue-900/50"
                      : idx % 2 === 0
                        ? "bg-white dark:bg-gray-900"
                        : "bg-slate-50/40 dark:bg-gray-900/50",
                  )}
                >
                  {row.getVisibleCells().map((cell) => (
                    <TableCell
                      key={cell.id}
                      style={{ width: cell.column.getSize() }}
                      data-col={cell.column.id}
                      className="px-2 py-2 text-center border-r border-gray-100 dark:border-gray-800/60 whitespace-nowrap overflow-hidden text-ellipsis"
                    >
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={visible.length || 1} className="h-24 text-center text-xs text-gray-400">
                  {emptyText}
                </TableCell>
              </TableRow>
            )}
            {foot && total > 0 && (
              <TableRow className="bg-blue-50 hover:bg-blue-50 dark:bg-blue-950/50 font-bold text-gray-900 dark:text-gray-100 border-t-2 border-blue-200 dark:border-blue-800">
                {visible.map((column, i) => {
                  const col = cols.find((c) => c.id === column.id);
                  const v = i === 0 && !foot[column.id] ? "Tổng cộng" : foot[column.id] ?? "";
                  return (
                    <TableCell key={column.id} className="px-2 py-2 border-r border-blue-100 dark:border-blue-900 whitespace-nowrap">
                      {onFooterClick && col?.clickable && v ? (
                        <button
                          type="button"
                          onClick={() => onFooterClick(filtered, column.id)}
                          title="Bấm để xem các chuyến cấu thành"
                          className={cn("w-full hover:text-blue-700 hover:underline", col.right ? "text-right tabular-nums" : "text-left")}
                        >
                          {v}
                        </button>
                      ) : (
                        <span className={col?.right ? "block text-right tabular-nums" : undefined}>{v}</span>
                      )}
                    </TableCell>
                  );
                })}
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <div className="flex flex-col sm:flex-row items-center justify-end gap-2 pt-1 text-xs text-gray-600 dark:text-gray-400">
        <RowsPerPage
          value={pg.pageSize}
          onChange={(n) => table.setPageSize(n)}
          from={total ? pg.pageIndex * pg.pageSize + 1 : 0}
          to={Math.min((pg.pageIndex + 1) * pg.pageSize, total)}
          total={total}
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
  );
}
