import React from "react";
import { flexRender, getCoreRowModel, useReactTable, type ColumnDef } from "@tanstack/react-table";
import { ArrowUpDown } from "lucide-react";
import RowsPerPage, { PageArrows } from "@/components/table/RowsPerPage";
import { displayTextFilter, useTanstackLayout } from "@/components/table/useTanstackLayout";
import { TanstackColumnToggle, usePersistentColumnVisibility } from "@/components/table/ColumnVisibilityPopover";
import { MemoTableRow, selectColumn, type SelectionStore } from "@/components/table/rowSelection";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ENTRY_CELL_CLASS } from "@/modules/dataentry/shared/constants";
import { serverTableOptions, type GridRowOut, type ServerTableState } from "@/modules/dataentry/shared/serverGrid";
import type { EntryConfig } from "./entryConfigs";
import { buildColumns, headerSegments, defaultHiddenKeys } from "./entryLogic";

/**
 * Bảng danh sách Nhập liệu phân xưởng — DÙNG CHUNG cho mọi màn, cột dựng theo cấu hình (entryConfigs.ts): STT / ô chọn, Năm, Tháng,
 * Ngày, Ca, các trường, Ghi chú. Mô phỏng `TransportTripsDataTable` (2026-12-09): phân trang / lọc ⋮ theo cột / sắp xếp TẠI MÁY CHỦ,
 * ẩn/hiện cột + độ rộng cột nhớ theo máy, kho chọn dòng ngoài + dòng ghi nhớ (chọn dòng không vẽ lại cả bảng — xem
 * docs/PERFORMANCE_CONVENTIONS.md mục 15). Chữ từng ô do máy chủ tính (`cells`) — lọc cũng theo đúng chữ đó.
 */

const sortable = (title: string): ColumnDef<GridRowOut>["header"] =>
  ({ column }) => (
    <Button variant="ghost" onClick={() => column.toggleSorting(column.getIsSorted() === "asc")} className="h-7 px-1 text-sm font-bold hover:bg-transparent">
      {title}
      <ArrowUpDown className="ml-1 h-3 w-3" />
    </Button>
  );

/** Cột dựng MỘT lần theo (cấu hình, kho chọn) — không phụ thuộc tập chọn (ô tick đọc kho). */
export function getDeptColumns(config: EntryConfig, selection: SelectionStore): ColumnDef<GridRowOut>[] {
  const data: ColumnDef<GridRowOut>[] = buildColumns(config).map((c) => ({
    id: c.key,
    accessorFn: (r) => r.cells?.[c.key] ?? "",
    meta: { headerTitle: c.label },
    header: sortable(c.label),
    cell: ({ getValue }) => {
      const v = getValue<string>();
      return c.kind === "num" ? <span className="block text-right tabular-nums">{v}</span> : c.kind === "note" ? <span title={v}>{v}</span> : <span>{v}</span>;
    },
    size: Math.max(60, Math.round(c.w * 0.95)),
  }));
  // tiêu đề hai tầng: gói các cột cùng nhóm vào một cột cha, tầng dưới ghi tên ngắn (lọc / ẩn hiện vẫn theo cột lá)
  const grouped: ColumnDef<GridRowOut>[] = headerSegments(buildColumns(config)).flatMap((seg) => {
    const leaves = data.slice(seg.start, seg.start + seg.cols.length);
    if (!seg.group) return leaves;
    const short = leaves.map((d, k) => ({ ...d, header: sortable(seg.cols[k].short ?? seg.cols[k].label) }) as ColumnDef<GridRowOut>);
    return [{ id: `grp_${seg.start}`, header: seg.group, columns: short } as ColumnDef<GridRowOut>];
  });
  return [
    selectColumn<GridRowOut>(selection, (r) => r.id),
    {
      id: "stt",
      header: "STT",
      cell: ({ row, table }) => (
        // số thứ tự nối tiếp qua các trang
        <span className="text-gray-500">{table.getState().pagination.pageIndex * table.getState().pagination.pageSize + row.index + 1}</span>
      ),
      size: 45,
      enableSorting: false,
    },
    ...grouped,
    // 2026-12-11 (chủ dự án: "Nhập liệu STTT thêm Người nhập chuyến vào", rồi "thêm cột người nhập chuyến cho tôi") — cột cuối của MỌI
    // màn Nhập liệu phân xưởng; chữ do máy chủ tính nên lọc / sắp được như cột khác
    {
      id: "enteredBy",
      accessorFn: (r: GridRowOut) => r.cells?.enteredBy ?? "",
      meta: { headerTitle: "Người nhập chuyến" },
      header: sortable("Người nhập chuyến"),
      cell: ({ getValue }) => <span>{getValue<string>()}</span>,
      size: 180,
    } as ColumnDef<GridRowOut>,
  ];
}

const groupLine = (r: GridRowOut, field: string) => {
  const c = r.cells ?? {};
  return `${c.day}/${c.month}/${c.year} — Ca ${c.shift} — ${c[field] || "Chưa chọn máy"}`;
};

interface Props {
  config: EntryConfig;
  /** trang đang xem (mỗi dòng có `cells` do máy chủ tính) */
  data: GridRowOut[];
  selection: SelectionStore;
  server: ServerTableState;
}

const DeptEntryTableInner: React.FC<Props> = ({ config, data, selection, server }) => {
  // ẩn/hiện cột nhớ theo máy; ẩn sẵn các trường `defaultHidden` của cấu hình
  const [columnVisibility, setColumnVisibility] = usePersistentColumnVisibility(
    `tk.table.DeptEntryTable.${config.storeKey ?? config.slug}.columns.v1`,
    Object.fromEntries(defaultHiddenKeys(config).map((k) => [k, false])),
  );
  // dựng MỘT lần — không phụ thuộc tập chọn (docs/PERFORMANCE_CONVENTIONS.md mục 15)
  const columns = React.useMemo(() => getDeptColumns(config, selection), [config, selection]);
  const layout = useTanstackLayout(`dept-${config.storeKey ?? config.slug}`);

  const table = useReactTable({
    data,
    columns,
    state: {
      columnSizing: layout.columnSizing,
      sorting: server.sorting,
      columnVisibility,
      columnFilters: server.columnFilters,
      pagination: server.pagination,
    },
    onSortingChange: server.setSorting,
    onColumnFiltersChange: server.setColumnFilters,
    ...serverTableOptions(server),
    onColumnSizingChange: layout.setColumnSizing,
    enableColumnResizing: true,
    columnResizeMode: "onChange",
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
    defaultColumn: { filterFn: displayTextFilter },
    getRowId: (row) => row.id,
  });

  const total = server.total;
  const { pageIndex, pageSize } = table.getState().pagination;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-gray-500">
          Tổng số bản ghi: <strong className="text-gray-900 dark:text-gray-100">{total}</strong>
        </span>
        <div className="flex items-center gap-2">
          {layout.button}
          <TanstackColumnToggle table={table} buttonClassName="inline-flex h-7 w-7 items-center justify-center rounded-md border border-blue-200 bg-white text-blue-700 hover:bg-blue-50 dark:bg-gray-900" />
        </div>
      </div>

      <div ref={layout.containerRef} className={`${layout.rowClass} border border-gray-200 dark:border-gray-800 rounded-lg overflow-x-auto bg-white dark:bg-gray-900 shadow-sm`}>
        <Table className="text-xs border-collapse" style={{ width: "100%", minWidth: table.getTotalSize(), tableLayout: "fixed" }}>
          <colgroup>
            {table.getVisibleLeafColumns().map((column) => (
              <col key={column.id} style={{ width: column.getSize() }} />
            ))}
          </colgroup>
          <TableHeader className="bg-blue-500 dark:bg-blue-500">
            {table.getHeaderGroups().map((headerGroup, level, levels) => (
              <TableRow key={headerGroup.id} className="bg-blue-500 hover:bg-blue-500 dark:bg-blue-500 dark:hover:bg-blue-500 text-white text-sm font-bold border-b border-blue-600 dark:border-blue-600">
                {headerGroup.headers.map((top) => {
                  // cột không thuộc nhóm: ô tiêu đề đứng ở tầng trên và cao cả hai tầng (tầng dưới bỏ qua)
                  const tall = levels.length > 1 && top.column.depth === 0 && top.column.columns.length === 0;
                  if (tall && level > 0) return null;
                  const header = tall ? levels[levels.length - 1].headers.find((h) => h.column.id === top.column.id)! : top;
                  return (
                  <TableHead
                    key={header.id}
                    colSpan={header.colSpan}
                    rowSpan={tall ? levels.length : 1}
                    style={{ width: header.getSize(), position: "relative", paddingRight: header.column.getCanFilter() ? 26 : undefined }}
                    data-col={header.column.id}
                    className="px-1.5 py-1.5 text-center border-r border-blue-400/60 dark:border-blue-400/60 text-white font-bold whitespace-normal break-words leading-tight align-middle min-h-[36px] overflow-hidden [&_button]:text-white [&_button]:hover:text-white [&_button]:hover:bg-blue-600/50"
                  >
                    {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                    {layout.filterButton(header)}
                    {layout.resizer(header)}
                    {layout.groupResizer(header)}
                  </TableHead>
                  );
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows?.length ? (
              // dòng GHI NHỚ — chọn dòng chỉ vẽ lại ô tick; màu dòng đã chọn bằng CSS (tk-skin.css :has(:checked))
              table.getRowModel().rows.map((row, idx, all) => (
                <React.Fragment key={row.id}>
                {/* bảng ca: dòng nhóm "ngày — ca — chủng loại máy" khi đổi nhóm */}
                {config.sheet && (idx === 0 || groupLine(all[idx - 1].original, config.sheet.groupField) !== groupLine(row.original, config.sheet.groupField)) && (
                  <TableRow className="bg-amber-50/60 hover:bg-amber-50/60 dark:bg-gray-900">
                    <TableCell colSpan={table.getVisibleLeafColumns().length} className="px-2 py-1 font-bold">
                      {groupLine(row.original, config.sheet.groupField)}
                    </TableCell>
                  </TableRow>
                )}
                <MemoTableRow
                  row={row}
                  sizing={table.getState().columnSizing}
                  visibility={table.getState().columnVisibility}
                  extra={pageIndex * pageSize}
                  className={`border-b border-gray-100 dark:border-gray-800/60 ${idx % 2 === 0 ? "bg-white dark:bg-gray-900" : "bg-slate-50/40 dark:bg-gray-900/50"} hover:bg-blue-50/30 dark:hover:bg-blue-950/20`}
                  cellClassName={ENTRY_CELL_CLASS}
                />
                </React.Fragment>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={table.getVisibleLeafColumns().length} className="h-24 text-center text-xs text-gray-400">
                  {server.isFetching ? "Đang tải…" : "Không có bản ghi nào phù hợp bộ lọc!"}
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
};

/** GHI NHỚ bảng: chỉ vẽ lại khi cấu hình / dữ liệu trang / trạng thái máy chủ (trang, sắp, lọc) / kho chọn đổi. */
export const DeptEntryTable = React.memo(DeptEntryTableInner, (a, b) => a.config === b.config && a.data === b.data && a.server === b.server && a.selection === b.selection);
