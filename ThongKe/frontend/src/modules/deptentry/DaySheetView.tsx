import React, { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, Eye, Loader2 } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";
import AppDataTable from "@/components/table/AppDataTable";
import { variantFilter, type EntryConfig } from "./entryConfigs";
import { datesWithData, entriesBetween, recentEntries } from "./deptEntryService";
import { buildColumns, type DeptEntry } from "./entryLogic";
import { dayBlocks, daySummary, groupTitles, totalsOf } from "./sheetLogic";
import { DaySummaryTable } from "./DaySummaryTable";
import { KhoanDayModal } from "./KhoanDayModal";

/**
 * Khoan "Theo dõi sản lượng máy khoan" — XEM THEO TỪNG NGÀY (2026-12-16, chủ dự án: "ở bảng view thì bạn hiện dạng danh sách cho từng
 * ngày"): chọn ngày (◀ ▶), hiện đúng dạng biểu nhập / file: Ca 1 → Ca 2 → Ca 3, trong ca chia nhóm chủng loại máy, dòng Cộng ca, dòng
 * TỔNG NGÀY. Sửa / xóa: tick ngày ở danh sách rồi bấm Chỉnh sửa / Xóa ở đầu trang.
 */
const fmt = (v: string | number | undefined) => {
  if (v === undefined || v === "") return "";
  const n = typeof v === "number" ? v : Number(v);
  return typeof v === "number" || (/^-?\d+(\.\d+)?$/.test(String(v)) && Number.isFinite(n)) ? n.toLocaleString("vi-VN", { maximumFractionDigits: 2 }) : String(v);
};

type DayRow = { id: string; year: string; month: string; day: string };

/**
 * DANH SÁCH NGÀY có số liệu (2026-12-16, chủ dự án: "Nhìn thế này sẽ không biết ngày nào có dữ liệu, Bạn hiện theo danh sách Năm/Tháng/Ngày
 * rồi ấn view thì sẽ đổ bảng này xuống"; rồi: "Màu tiêu đề giống các biểu khác, có lọc, sắp xếp / Đầu dòng là nút view/tick (để ấn chỉnh
 * sửa/xóa) / Ấn view thì mới đổ bảng xuống"). Ngày lấy ở máy chủ (grid/values cột `date`, theo năm) — không tải bản ghi. Tick ngày → nút
 * Chỉnh sửa / Xóa ở đầu trang làm trên cả ngày (`onSelectDays`).
 */
export function DaySheetView({
  config,
  onSelectDays,
}: {
  config: EntryConfig;
  /** không dùng nữa (2026-12-16 bỏ nút «Sửa ngày này»: "chọn tick ấn chỉnh sửa là được") — giữ cho nơi gọi cũ */
  onEditDay?: (list: DeptEntry[]) => void;
  onSelectDays?: (days: string[]) => void;
}) {
  const sheet = config.sheet!;
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(0);
  /** ngày đang xem — trống tới khi bấm Xem */
  const [day, setDay] = useState("");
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
    queryKey: ["deptEntries", config.slug, config.variantLabel ?? "", "dates", year],
    queryFn: () => datesWithData(config.slug, `${year}-01-01`, `${year}-12-31`, variantFilter(config)),
    enabled: year > 0,
  });
  const dayRows = useMemo<DayRow[]>(
    () => (daysQ.data ?? []).map((iso) => ({ id: iso, year: iso.slice(0, 4), month: String(Number(iso.slice(5, 7))), day: String(Number(iso.slice(8, 10))) })),
    [daysQ.data],
  );
  const years = [...new Set([thisYear - 3, thisYear - 2, thisYear - 1, thisYear, year || thisYear])].sort((a, b) => b - a);
  const listCols = useMemo<ColumnDef<DayRow, unknown>[]>(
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
          <input type="checkbox" aria-label="Chọn ngày" className="h-4 w-4 cursor-pointer accent-blue-600" checked={row.getIsSelected()} onChange={(e) => row.toggleSelected(e.currentTarget.checked)} />
        ),
      },
      { id: "stt", header: "STT", size: 56, enableSorting: false, enableColumnFilter: false, cell: ({ row, table }) => table.getPrePaginationRowModel().rows.findIndex((r) => r.id === row.id) + 1 },
      { id: "year", accessorKey: "year", header: "Năm" },
      { id: "month", accessorKey: "month", header: "Tháng", sortingFn: (a, b) => Number(a.original.month) - Number(b.original.month) },
      { id: "day", accessorKey: "day", header: "Ngày", sortingFn: (a, b) => Number(a.original.day) - Number(b.original.day) },
      {
        id: "view",
        size: 48,
        header: "Xem",
        enableSorting: false,
        enableColumnFilter: false,
        // chỉ biểu tượng mắt, cột cuối cùng (2026-12-16, chủ dự án: "để cái mắt view thôi", "cột xem cho xuống cuối cùng");
        // ngày đang xem tô xanh, bấm lại để ẩn bảng
        cell: ({ row }) => {
          const on = row.original.id === day;
          return (
            <button
              type="button"
              className={`mx-auto flex h-7 w-7 items-center justify-center rounded ${on ? "bg-blue-600 text-white hover:bg-blue-700" : "text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40"}`}
              onClick={() => setDay(on ? "" : row.original.id)}
              title={on ? "Đang xem — bấm để ẩn bảng" : "Xem bảng ngày này"}
              aria-label={on ? "Ẩn bảng ngày này" : "Xem bảng ngày này"}
            >
              <Eye className="h-4 w-4" />
            </button>
          );
        },
      },
    ],
    [day],
  );

  const q = useQuery({
    queryKey: ["deptEntries", config.slug, config.variantLabel ?? "", "day", day],
    queryFn: () => entriesBetween(config.slug, day, day, variantFilter(config)),
    enabled: !!day,
  });
  const list = useMemo(() => q.data ?? [], [q.data]);
  const blocks = useMemo(() => dayBlocks(config, list), [config, list]);
  const dayTotals = useMemo(() => totalsOf(blocks.flatMap((b) => b.rows), sheet.totals), [blocks, sheet.totals]);
  const titles = useMemo(() => groupTitles(blocks.flatMap((b) => b.rows.map((r) => r[sheet.groupField] ?? ""))), [blocks, sheet.groupField]);
  const cols = useMemo(() => buildColumns(config).filter((c) => !["year", "month", "day", "shift", sheet.groupField].includes(c.key)), [config, sheet.groupField]);
  // bản ghi đã lưu đều là dòng đã nhập
  const summary = useMemo(() => daySummary(config, blocks.flatMap((b) => b.rows), () => true), [config, blocks]);
  const [sumOpen, setSumOpen] = useState(true);
  const [y, m, d] = day ? day.split("-") : ["", "", ""];

  const bd = "border-r border-b border-gray-200 dark:border-gray-700";
  const groups: { label: string; n: number; first: (typeof cols)[number] }[] = [];
  for (const c of cols) {
    const last = groups[groups.length - 1];
    if (c.group && last?.label === c.group) last.n++;
    else groups.push({ label: c.group ?? "", n: 1, first: c });
  }
  const sumRow = (key: string, label: string, t: Record<string, number>, cls: string) => (
    <tr key={key} className={`font-semibold ${cls}`}>
      <td className={`${bd} px-2 py-1 whitespace-nowrap`} colSpan={2}>
        {label}
      </td>
      {cols.slice(1).map((c) => (
        <td key={c.key} className={`${bd} px-2 py-1 text-right tabular-nums`}>
          {c.key in t ? fmt(t[c.key]) : ""}
        </td>
      ))}
    </tr>
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="text-xs font-bold text-blue-700 dark:text-blue-400 tracking-widest uppercase">Danh sách ngày có số liệu ({dayRows.length})</span>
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
        <span className="text-xs text-gray-500">Tick ngày rồi bấm Chỉnh sửa / Xóa ở trên; bấm Xem để hiện bảng ngày đó.</span>
      </div>
      <AppDataTable
        data={dayRows}
        columns={listCols}
        loading={daysQ.isLoading}
        getRowId={(r) => r.id}
        onSelectionChange={(rs) => onSelectDays?.(rs.map((r) => r.id))}
        showToolbar={false}
        showColumnFilters
        sortableHeaders
        gridLines
        compact
        defaultPageSize={10}
      />

      {day && (
      <>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <CalendarDays className="w-4 h-4 text-blue-600" />
        {/* 2026-12-16, chủ dự án: "ghi thành Ngày 11/12/2026/ 1 Ca", "bao nhiêu bản ghi, bỏ nút <> đi" */}
        <span className="font-semibold">
          Ngày {`${d}/${m}/${y}`} / {blocks.length} Ca
        </span>
        <span className="text-xs text-gray-500">{q.isFetching ? "Đang tải…" : `${list.length} bản ghi`}</span>
      </div>

      {/* tab Năng suất: bảng 3 ca NẰM NGANG như biểu nhập (2026-12-17, chủ dự án: "Bảng view chi tiết báo cáo bạn để ngang như biểu nhập") */}
      {config.dayGrid ? (
        <KhoanDayModal key={day} config={config} initialDate={day} view />
      ) : (
      <>
      <div className="overflow-auto max-h-[70vh] border border-gray-200 dark:border-gray-700 rounded-lg">
        {!day || (q.isLoading && !q.data) ? (
          <div className="py-10 flex items-center justify-center gap-2 text-sm text-gray-500">
            <Loader2 className="w-4 h-4 animate-spin" /> Đang tải…
          </div>
        ) : !list.length ? (
          <div className="py-10 text-center text-sm text-gray-500">Ngày {`${d}/${m}/${y}`} chưa có số liệu.</div>
        ) : (
          <table className="border-separate border-spacing-0 text-xs w-max min-w-full">
            <thead className="sticky top-0 z-10 bg-gray-100 dark:bg-gray-900 text-gray-800 dark:text-gray-100 font-bold">
              <tr>
                <th rowSpan={2} className={`${bd} px-2 py-1 w-10`}>
                  STT
                </th>
                {groups.map((g, i) =>
                  g.label ? (
                    <th key={i} colSpan={g.n} className={`${bd} px-2 py-1 text-center`}>
                      {g.label}
                    </th>
                  ) : (
                    <th key={i} rowSpan={2} className={`${bd} px-2 py-1 text-center`} style={{ minWidth: Math.min(g.first.w, 200) }}>
                      {g.first.label}
                    </th>
                  ),
                )}
              </tr>
              <tr>
                {cols
                  .filter((c) => c.group)
                  .map((c) => (
                    <th key={c.key} className={`${bd} px-2 py-1 text-center font-medium`} style={{ minWidth: 70 }}>
                      {c.short ?? c.label}
                    </th>
                  ))}
              </tr>
            </thead>
            <tbody>
              {blocks.map((b) => (
                <React.Fragment key={b.shift}>
                  <tr>
                    <td colSpan={cols.length + 1} className={`${bd} px-2 py-1.5 font-bold text-blue-800 dark:text-blue-200 bg-blue-100/70 dark:bg-blue-900/50`}>
                      {b.shift ? `Ca ${b.shift}` : "Chưa có ca"} ngày {d} tháng {m} năm {y}
                    </td>
                  </tr>
                  {b.rows.map((r, i) => {
                    const g = r[sheet.groupField] ?? "";
                    const newGroup = i === 0 || (b.rows[i - 1][sheet.groupField] ?? "") !== g;
                    return (
                      <React.Fragment key={r._id}>
                        {newGroup && (
                          <tr className="bg-amber-50/60 dark:bg-gray-900">
                            <td colSpan={cols.length + 1} className={`${bd} px-2 py-1 font-bold`}>
                              {titles.get(g)}
                            </td>
                          </tr>
                        )}
                        <tr className="hover:bg-blue-50/40 dark:hover:bg-blue-950/20">
                          <td className={`${bd} px-2 py-1 text-center`}>{i + 1}</td>
                          {cols.map((c) => (
                            <td key={c.key} className={`${bd} px-2 py-1 ${c.kind === "num" ? "text-right tabular-nums" : ""} ${c.derived ? "bg-gray-50 dark:bg-gray-900" : ""}`}>
                              {c.kind === "num" ? fmt(r[c.key]) : r[c.key]}
                            </td>
                          ))}
                        </tr>
                      </React.Fragment>
                    );
                  })}
                  {sumRow(`s${b.shift}`, `Cộng ca ${b.shift}`, b.totals, "bg-blue-50 dark:bg-blue-950/40")}
                </React.Fragment>
              ))}
              {sumRow("day", "TỔNG NGÀY", dayTotals, "bg-gray-100 dark:bg-gray-900 font-bold")}
            </tbody>
          </table>
        )}
      </div>
      {/* bảng tổng hợp ngày (cộng các ca) như biểu nhập, ở DƯỚI bảng các ca (2026-12-17, chủ dự án: "Bảng tổng hợp theo dõi sản lượng
          máy khoan trong nhập liệu bạn cũng hiển thị ra ngoài bảng view nhé", "cho xuống dưới í") */}
      {!sheet.monthDays && list.length > 0 && (
        <div className="flex max-h-[70vh] flex-col pt-2">
          <DaySummaryTable summary={summary} open={sumOpen} onToggle={() => setSumOpen((v) => !v)} />
        </div>
      )}
      </>
      )}
      </>
      )}
    </div>
  );
}
