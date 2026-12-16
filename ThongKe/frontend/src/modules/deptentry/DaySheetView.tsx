import React, { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, ChevronLeft, ChevronRight, Eye, Loader2, Pencil } from "lucide-react";
import { MonthPicker } from "@/modules/catalog/design/MonthInput";
import { Button } from "@/components/ui/button";
import { variantFilter, type EntryConfig } from "./entryConfigs";
import { daysWithData, entriesBetween, recentEntries } from "./deptEntryService";
import { buildColumns, type DeptEntry } from "./entryLogic";
import { dayBlocks, groupTitles, totalsOf } from "./sheetLogic";

/**
 * Khoan "Theo dõi sản lượng máy khoan" — XEM THEO TỪNG NGÀY (2026-12-16, chủ dự án: "ở bảng view thì bạn hiện dạng danh sách cho từng
 * ngày"): chọn ngày (◀ ▶), hiện đúng dạng biểu nhập / file: Ca 1 → Ca 2 → Ca 3, trong ca chia nhóm chủng loại máy, dòng Cộng ca, dòng
 * TỔNG NGÀY. "Sửa ngày này" mở biểu bảng ca với cả ngày. Mặc định mở ngày mới nhất có số liệu.
 */
const pad2 = (n: number) => String(n).padStart(2, "0");
const isoOf = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const fmt = (v: string | number | undefined) => {
  if (v === undefined || v === "") return "";
  const n = typeof v === "number" ? v : Number(v);
  return typeof v === "number" || (/^-?\d+(\.\d+)?$/.test(String(v)) && Number.isFinite(n)) ? n.toLocaleString("vi-VN", { maximumFractionDigits: 2 }) : String(v);
};

export function DaySheetView({ config, onEditDay }: { config: EntryConfig; onEditDay: (list: DeptEntry[]) => void }) {
  const sheet = config.sheet!;
  const [day, setDay] = useState("");
  const [ym, setYm] = useState("");
  // mở tháng / ngày mới nhất có số liệu (chưa có → hôm nay)
  useEffect(() => {
    let alive = true;
    recentEntries(config.slug, variantFilter(config))
      .catch(() => [] as DeptEntry[])
      .then((list) => {
        if (!alive) return;
        const first = (list[0]?.reportDate ?? "").slice(0, 10) || isoOf(new Date());
        setDay((d) => d || first);
        setYm((v) => v || first.slice(0, 7));
      });
    return () => {
      alive = false;
    };
  }, [config]);
  // DANH SÁCH NGÀY có số liệu trong tháng (2026-12-16, chủ dự án: "Nhìn thế này sẽ không biết ngày nào có dữ liệu, Bạn hiện theo danh sách
  // Năm/Tháng/Ngày rồi ấn view thì sẽ đổ bảng này xuống") — máy chủ trả các ngày riêng biệt, không tải bản ghi
  const [yy, mm] = ym ? ym.split("-").map(Number) : [0, 0];
  const daysQ = useQuery({
    queryKey: ["deptEntries", config.slug, config.variantLabel ?? "", "days", ym],
    queryFn: () => daysWithData(config.slug, `${ym}-01`, `${ym}-${pad2(new Date(yy, mm, 0).getDate())}`, variantFilter(config)),
    enabled: !!ym,
  });
  const dayList = useMemo(() => daysQ.data ?? [], [daysQ.data]);
  // đổi tháng / mới tải: ngày đang xem không thuộc tháng có số liệu → mở ngày mới nhất trong danh sách
  useEffect(() => {
    if (!dayList.length || (day.startsWith(ym) && dayList.includes(Number(day.slice(8, 10))))) return;
    setDay(`${ym}-${pad2(dayList[0])}`);
  }, [dayList, ym, day]);
  /** ◀ ▶: sang ngày có số liệu liền trước / sau trong tháng (danh sách xếp mới nhất trước: +1 = ngày trước) */
  const stepDay = (by: number) => {
    const i = dayList.indexOf(Number(day.slice(8, 10)));
    const n = dayList[i + by];
    if (i >= 0 && n) setDay(`${ym}-${pad2(n)}`);
  };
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
        <span className="text-xs font-bold text-blue-700 dark:text-blue-400 tracking-widest uppercase">Danh sách ngày có số liệu ({dayList.length})</span>
        <label className="flex items-center gap-2 font-semibold">
          Tháng
          <MonthPicker value={ym} onChange={setYm} />
        </label>
        {daysQ.isFetching && <Loader2 className="w-4 h-4 animate-spin text-gray-400" />}
      </div>
      <div className="overflow-auto max-h-[220px] border border-gray-200 dark:border-gray-700 rounded-lg">
        <table className="border-collapse text-xs w-full">
          <thead className="sticky top-0 z-10 bg-gray-100 dark:bg-gray-900 text-gray-800 dark:text-gray-100 font-bold">
            <tr>
              {["STT", "Năm", "Tháng", "Ngày", ""].map((h, i) => (
                <th key={i} className={`${bd} px-2 py-2 text-left`} style={i === 4 ? { width: 110 } : i === 0 ? { width: 56 } : undefined}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {!dayList.length ? (
              <tr>
                <td colSpan={5} className={`${bd} px-2 py-4 text-center text-gray-500`}>
                  {daysQ.isLoading ? "Đang tải…" : `Tháng ${mm}/${yy} chưa có số liệu.`}
                </td>
              </tr>
            ) : (
              dayList.map((n, i) => {
                const iso = `${ym}-${pad2(n)}`;
                const on = iso === day;
                return (
                  <tr key={n} className={`cursor-pointer ${on ? "bg-blue-50 dark:bg-blue-950/40 font-semibold" : "hover:bg-gray-50 dark:hover:bg-gray-900"}`} onClick={() => setDay(iso)}>
                    <td className={`${bd} px-2 py-1 text-center`}>{i + 1}</td>
                    <td className={`${bd} px-2 py-1`}>{yy}</td>
                    <td className={`${bd} px-2 py-1`}>{mm}</td>
                    <td className={`${bd} px-2 py-1`}>{n}</td>
                    <td className={`${bd} px-1 py-1`}>
                      <Button variant={on ? "default" : "outline"} size="sm" className="h-7 w-full gap-1 text-xs" onClick={(e) => (e.stopPropagation(), setDay(iso))}>
                        <Eye className="w-3.5 h-3.5" /> {on ? "Đang xem" : "Xem"}
                      </Button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <CalendarDays className="w-4 h-4 text-blue-600" />
        <span className="font-semibold">{day ? `Ngày ${d}/${m}/${y}` : "Chưa chọn ngày"}</span>
        <Button variant="outline" size="sm" className="h-8 w-8 p-0" title="Ngày có số liệu trước" onClick={() => stepDay(1)}>
          <ChevronLeft className="w-4 h-4" />
        </Button>
        <Button variant="outline" size="sm" className="h-8 w-8 p-0" title="Ngày có số liệu sau" onClick={() => stepDay(-1)}>
          <ChevronRight className="w-4 h-4" />
        </Button>
        <span className="text-xs text-gray-500">{q.isFetching ? "Đang tải…" : `${list.length} bản ghi · ${blocks.length} ca`}</span>
        <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs ml-auto" disabled={!list.length} onClick={() => onEditDay(list)}>
          <Pencil className="w-3.5 h-3.5" /> Sửa ngày này
        </Button>
      </div>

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
                  TT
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
    </div>
  );
}
