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
import { ArrowUpDown, Download } from "lucide-react";
import type { NoteSheet } from "@/lib/excelBook";
import { ColumnOrderReset, useColumnDrag } from "@/modules/dataentry/components/FlatColumnOrder";
import { applyColumnOrder, parseColumnOrder, serializeColumnOrder } from "@/modules/dataentry/shared/columnOrder";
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
  /**
   * Bấm BẤT KỲ chỗ nào trên dòng (2026-12-08, chủ dự án: "ấn vào dòng nào thì nhảy ra bảng chi tiết bên cạnh … hiện tại phải
   * ấn vào cột chuyến mới nhảy"). Dòng `highlight` tô xanh nhạt (data-active — tk-skin.css).
   */
  onRowClick?: (row: T) => void;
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
  /**
   * Bảng TRẢI HẾT chiều ngang vùng chứa (bảng ít cột như bảng sản lượng — 2026-12-06, chủ dự án: "để bảng hết chiều
   * ngang, khi nào ấn mới thu lại"): độ rộng cột theo TỈ LỆ (%) nên co giãn theo khung, kéo cột vẫn đổi tỉ lệ.
   */
  fill?: boolean;
  /**
   * Nút "Tải xuống" (Excel) — 2026-12-18 (chủ dự án: "bổ sung nút Tải xuống… tải cả bộ lọc và bảng xuống"): ghi ĐÚNG cái đang
   * xem (các cột đang hiện, các dòng sau khi lọc ⋮ + sắp xếp, dòng Tổng cộng); `extraSheets` = sheet ghi các điều kiện lọc.
   */
  exportFile?: { fileName: string; sheetName: string; extraSheets?: NoteSheet[] };
}

/** "1.084,72" (kiểu Việt) → 1084.72; "-" → 0; không phải số → null. */
const parseVnNumber = (s: string): number | null => {
  const t = s.trim();
  if (t === "-") return 0;
  if (!/^-?[\d.]*\d(,\d+)?$/.test(t)) return null;
  return Number(t.replace(/\./g, "").replace(",", "."));
};

export default function QuickDataTable<T>({
  storageKey,
  data,
  columns: cols,
  footer,
  onCellClick,
  onRowClick,
  onFooterClick,
  highlight,
  rowId,
  emptyText,
  defaultPageSize = 15,
  toolbarLeft,
  toolbarRight,
  fill,
  exportFile,
}: Props<T>) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [exporting, setExporting] = useState(false);
  const [columnVisibility, setColumnVisibility] = usePersistentColumnVisibility(`tk.table.${storageKey}.columns`, {});
  const layout = useTanstackLayout(storageKey);
  // 2026-12-18 (chủ dự án: "cho kéo thả sắp xếp cột"): kéo tiêu đề cột thả lên cột khác (vạch xanh), nhớ theo máy tính này
  const orderKey = `tk.table.${storageKey}.order`;
  const [savedOrder, setSavedOrder] = useState<string[] | null>(() => {
    try {
      return parseColumnOrder(localStorage.getItem(orderKey));
    } catch {
      return null;
    }
  });
  const changeOrder = (order: string[] | null) => {
    setSavedOrder(order);
    try {
      if (order) localStorage.setItem(orderKey, serializeColumnOrder(order));
      else localStorage.removeItem(orderKey);
    } catch {
      /* không lưu được thì chỉ nhớ trong phiên */
    }
  };
  const colDrag = useColumnDrag(changeOrder);
  const columnOrder = useMemo(() => applyColumnOrder(cols.map((c) => c.id), savedOrder), [cols, savedOrder]);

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
            data-drag-ok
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
    state: { columnSizing: layout.columnSizing, sorting, columnVisibility, columnOrder },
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
  const sizeSum = visible.reduce((s, c) => s + c.getSize(), 0) || 1;
  /** độ rộng cột: px (bảng nhiều cột, cuộn ngang) hoặc % (fill) */
  const colWidth = (size: number) => (fill ? `${((size / sizeSum) * 100).toFixed(3)}%` : size);

  /** Tải xuống Excel: các cột đang hiện, mọi dòng đang lọc (đúng thứ tự sắp), số ghi là SỐ THẬT, thêm dòng Tổng cộng. */
  const download = async () => {
    if (!exportFile || exporting) return;
    setExporting(true);
    try {
      const { downloadPlainWorkbook } = await import("@/lib/excelBook");
      const defs = visible.map((c) => cols.find((x) => x.id === c.id)!).filter(Boolean);
      const body = table.getPrePaginationRowModel().rows.map((r) =>
        defs.map((d) => {
          if (d.right) {
            const sv = d.sortValue ? d.sortValue(r.original) : null;
            if (typeof sv === "number") return sv;
            const p = parseVnNumber(d.text(r.original));
            return p ?? d.text(r.original);
          }
          return d.text(r.original);
        }),
      );
      if (foot && body.length) {
        body.push(
          defs.map((d, i) => {
            const v = foot[d.id] ?? (i === 0 ? "Tổng cộng" : "");
            return d.right ? (parseVnNumber(v) ?? v) : v;
          }),
        );
      }
      await downloadPlainWorkbook(exportFile.fileName, [
        { name: exportFile.sheetName, headers: defs.map((d) => d.header), rows: body, widths: defs.map((d) => Math.max(d.header.length + 4, d.right ? 14 : 16)) },
        ...(exportFile.extraSheets ?? []),
      ]);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-3 min-w-0">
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
          {exportFile && (
            <button
              type="button"
              onClick={download}
              disabled={exporting || total === 0}
              title="Tải xuống Excel: bảng đang xem + các điều kiện lọc"
              className="inline-flex h-7 items-center gap-1 rounded-md border border-blue-200 bg-white px-2 text-xs font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-40 dark:bg-gray-900"
            >
              <Download className="h-3.5 w-3.5" />
              {exporting ? "Đang tạo file…" : "Tải xuống (Excel)"}
            </button>
          )}
          <ColumnOrderReset show={!!savedOrder} onReset={() => changeOrder(null)} />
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
        // không bo góc / đổ bóng khung bảng (chủ dự án 2026-12-06)
        className={cn(layout.rowClass, "max-w-full border border-gray-200 dark:border-gray-800 overflow-x-auto bg-white dark:bg-gray-900", fill ? "w-full" : "w-fit")}
      >
        {/* không fill: rộng đúng tổng các cột (ép 100% thì "vừa nội dung" đo phải độ rộng bị giãn và lưu luôn);
            fill: 100% khung, cột theo tỉ lệ nên độ rộng đo được dù giãn cũng chỉ đổi tỉ lệ */}
        <Table
          className="text-xs border-collapse"
          style={fill ? { width: "100%", minWidth: visible.length * 90, tableLayout: "fixed" } : { width: table.getTotalSize(), tableLayout: "fixed" }}
        >
          <colgroup>
            {visible.map((column) => (
              <col key={column.id} style={{ width: colWidth(column.getSize()) }} />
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
                    style={{ width: colWidth(header.getSize()), position: "relative", paddingRight: header.column.getCanFilter() ? 26 : undefined }}
                    data-col={header.column.id}
                    title="Kéo tiêu đề thả lên cột khác để đổi chỗ cột"
                    {...colDrag.thProps(header.column.id, columnOrder)}
                    className={cn(
                      "px-1.5 py-1.5 text-center border-r border-blue-400/60 dark:border-blue-400/60 text-white font-bold whitespace-normal break-words leading-tight align-middle min-h-[36px] overflow-hidden [&_button]:text-white [&_button]:hover:text-white [&_button]:hover:bg-blue-600/50",
                      colDrag.thClass(header.column.id),
                    )}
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
              table.getRowModel().rows.map((row, idx) => {
                const active = !!highlight?.(row.original);
                return (
                <TableRow
                  key={row.id}
                  data-active={active || undefined}
                  aria-selected={onRowClick ? active : undefined}
                  tabIndex={onRowClick ? 0 : undefined}
                  title={onRowClick ? "Bấm để xem các chuyến cấu thành dòng này" : undefined}
                  onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                  onKeyDown={
                    onRowClick
                      ? (e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            onRowClick(row.original);
                          }
                        }
                      : undefined
                  }
                  className={cn(
                    "border-b border-gray-100 dark:border-gray-800/60 transition-colors hover:bg-blue-50/30 dark:hover:bg-blue-950/20",
                    onRowClick && "cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-500",
                    active
                      ? "bg-blue-100 dark:bg-blue-900/50"
                      : idx % 2 === 0
                        ? "bg-white dark:bg-gray-900"
                        : "bg-slate-50/40 dark:bg-gray-900/50",
                  )}
                >
                  {row.getVisibleCells().map((cell) => (
                    <TableCell
                      key={cell.id}
                      style={{ width: colWidth(cell.column.getSize()) }}
                      data-col={cell.column.id}
                      className="px-2 py-2 text-center border-r border-gray-100 dark:border-gray-800/60 whitespace-nowrap overflow-hidden text-ellipsis"
                    >
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
                );
              })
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
