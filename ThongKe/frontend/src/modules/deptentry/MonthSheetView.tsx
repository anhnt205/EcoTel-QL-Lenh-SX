import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, Eye, Loader2 } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";
import AppDataTable from "@/components/table/AppDataTable";
import { variantFilter, type EntryConfig } from "./entryConfigs";
import { datesWithData, recentEntries } from "./deptEntryService";
import type { DeptEntry } from "./entryLogic";
import { CoKhiMonthModal } from "./CoKhiMonthModal";

type MonthRow = { id: string; year: string; month: string };

/**
 * Cơ khí "Sản lượng tháng": DANH SÁCH THÁNG có số liệu theo Năm / Tháng như bảng ngày của Khoan (2026-12-17, chủ dự án: "Bạn để dạng
 * Năm/Tháng như này giúp tôi nhé"): chọn năm, tick tháng rồi bấm Chỉnh sửa / Xóa ở đầu trang (`onSelectMonths`), bấm mắt (Xem) mới đổ bảng
 * tháng xuống. Tháng lấy ở máy chủ (grid/values cột `date`, theo năm) — không tải bản ghi.
 */
export function MonthSheetView({
  config,
  reloadKey,
  onSelectMonths,
  onEdit,
}: {
  config: EntryConfig;
  reloadKey?: unknown;
  /** các tháng ("yyyy-mm") đang tick */
  onSelectMonths?: (months: string[]) => void;
  /** nút «Sửa tháng» trong bảng đang xem */
  onEdit: (ym: string, machine?: string) => void;
}) {
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(0);
  /** tháng đang xem — trống tới khi bấm Xem */
  const [ym, setYm] = useState("");
  // mở năm có số liệu mới nhất (chưa có → năm nay)
  useEffect(() => {
    let alive = true;
    recentEntries(config.slug, variantFilter(config))
      .catch(() => [] as DeptEntry[])
      .then((list) => alive && setYear((y) => y || Number((list[0]?.reportDate ?? "").slice(0, 4)) || thisYear));
    return () => {
      alive = false;
    };
  }, [config, thisYear]);
  const daysQ = useQuery({
    queryKey: ["deptEntries", config.slug, config.variantLabel ?? "", "dates", year, reloadKey ?? 0],
    queryFn: () => datesWithData(config.slug, `${year}-01-01`, `${year}-12-31`, variantFilter(config)),
    enabled: year > 0,
  });
  const monthRows = useMemo<MonthRow[]>(() => {
    const set = new Set((daysQ.data ?? []).map((iso) => iso.slice(0, 7)));
    return [...set].sort().reverse().map((m) => ({ id: m, year: m.slice(0, 4), month: String(Number(m.slice(5, 7))) }));
  }, [daysQ.data]);
  // tháng đang xem không còn số liệu (đã xóa) → ẩn bảng
  useEffect(() => {
    if (ym && daysQ.data && !monthRows.some((r) => r.id === ym)) setYm("");
  }, [ym, daysQ.data, monthRows]);
  const years = [...new Set([thisYear - 3, thisYear - 2, thisYear - 1, thisYear, year || thisYear])].sort((a, b) => b - a);
  const listCols = useMemo<ColumnDef<MonthRow, unknown>[]>(
    () => [
      {
        id: "select",
        size: 40,
        enableSorting: false,
        enableColumnFilter: false,
        header: ({ table }) => (
          <input
            type="checkbox"
            aria-label="Chọn tất cả"
            className="h-4 w-4 cursor-pointer accent-blue-600"
            checked={table.getIsAllPageRowsSelected()}
            ref={(el) => {
              if (el) el.indeterminate = table.getIsSomePageRowsSelected();
            }}
            onChange={(e) => table.toggleAllPageRowsSelected(e.currentTarget.checked)}
          />
        ),
        cell: ({ row }) => (
          <input type="checkbox" aria-label="Chọn tháng" className="h-4 w-4 cursor-pointer accent-blue-600" checked={row.getIsSelected()} onChange={(e) => row.toggleSelected(e.currentTarget.checked)} />
        ),
      },
      { id: "stt", header: "STT", size: 56, enableSorting: false, enableColumnFilter: false, cell: ({ row, table }) => table.getPrePaginationRowModel().rows.findIndex((r) => r.id === row.id) + 1 },
      { id: "year", accessorKey: "year", header: "Năm" },
      { id: "month", accessorKey: "month", header: "Tháng", sortingFn: (a, b) => Number(a.original.month) - Number(b.original.month) },
      {
        id: "view",
        size: 48,
        header: "Xem",
        enableSorting: false,
        enableColumnFilter: false,
        // chỉ biểu tượng mắt ở cột cuối; tháng đang xem tô xanh, bấm lại để ẩn bảng
        cell: ({ row }) => {
          const on = row.original.id === ym;
          return (
            <button
              type="button"
              className={`mx-auto flex h-7 w-7 items-center justify-center rounded ${on ? "bg-blue-600 text-white hover:bg-blue-700" : "text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40"}`}
              onClick={() => setYm(on ? "" : row.original.id)}
              title={on ? "Đang xem — bấm để ẩn bảng" : "Xem bảng tháng này"}
              aria-label={on ? "Ẩn bảng tháng này" : "Xem bảng tháng này"}
            >
              <Eye className="h-4 w-4" />
            </button>
          );
        },
      },
    ],
    [ym],
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="text-xs font-bold text-blue-700 dark:text-blue-400 tracking-widest uppercase">Danh sách tháng có số liệu ({monthRows.length})</span>
        <label className="flex items-center gap-2 font-semibold">
          Năm
          <select className="h-8 rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-2" value={year || thisYear} onChange={(e) => setYear(Number(e.target.value))}>
            {years.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </label>
        {daysQ.isFetching && <Loader2 className="w-4 h-4 animate-spin text-gray-400" />}
        <span className="text-xs text-gray-500">Tick tháng rồi bấm Chỉnh sửa / Xóa ở trên; bấm Xem để hiện bảng tháng đó.</span>
      </div>
      <AppDataTable
        data={monthRows}
        columns={listCols}
        loading={daysQ.isLoading}
        getRowId={(r) => r.id}
        onSelectionChange={(rs) => onSelectMonths?.(rs.map((r) => r.id))}
        showToolbar={false}
        showColumnFilters
        sortableHeaders
        gridLines
        compact
        defaultPageSize={10}
      />
      {ym && (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <CalendarDays className="w-4 h-4 text-blue-600" />
            <span className="font-semibold">
              Tháng {ym.slice(5, 7)}/{ym.slice(0, 4)}
            </span>
          </div>
          <CoKhiMonthModal key={ym} config={config} initialMonth={ym} reloadKey={reloadKey} view={{ onEdit }} />
        </>
      )}
    </div>
  );
}
