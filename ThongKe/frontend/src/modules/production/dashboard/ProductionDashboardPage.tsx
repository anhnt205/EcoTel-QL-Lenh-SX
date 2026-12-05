import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { LayoutDashboard } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { DatePickerString } from "@/components/common/DatePickerString";
import { ALL_TIME_FROM, ALL_TIME_TO } from "@/lib/utils";
import { cn } from "@/lib/utils";
import { productionService } from "../productionService";
import { DASH_METRICS, formatNumber, latestDate, monthSeries, shiftsOf, summarize } from "./dashboardMath";

/**
 * DASHBOARD sản lượng (2026-12-05, chủ dự án: "thêm menu Dashboard: Card thông tin: Sản lượng đất đá, mét khoan ...
 * Biểu đồ tương ứng. Lấy thông tin từ sản lượng thống kê lên"). Dùng CHUNG dữ liệu (và bộ nhớ đệm) với bảng Sản lượng
 * thống kê — chỉ cộng lại, không tính mới. Mặc định xem ngày gần nhất có số liệu.
 *
 * Biểu đồ: (1) theo ngày trong tháng, cột chồng theo ca; (2) lũy kế tháng — HAI biểu đồ riêng, không dùng hai trục y.
 * Màu ca theo thứ tự cố định (ca 1 xanh, ca 2 cam, ca 3 xanh ngọc — 3 màu đầu bảng màu đã kiểm mù màu).
 */
const DASH_CSS = `
.tk-dash { --s1:#2a78d6; --s2:#eb6834; --s3:#1baf7a; --s4:#eda100; --surface:#ffffff; --grid:#e5e7eb; --ink2:#52514e; }
.dark .tk-dash { --s1:#3987e5; --s2:#d95926; --s3:#199e70; --s4:#c98500; --surface:#111827; --grid:#374151; --ink2:#c3c2b7; }
`;
const SHIFT_COLORS = ["var(--s1)", "var(--s2)", "var(--s3)", "var(--s4)"];

export default function ProductionDashboardPage() {
  // cùng khoá truy vấn với bảng Sản lượng thống kê → mở qua lại không tải lại
  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["production-rows-by-date", ALL_TIME_FROM, ALL_TIME_TO],
    queryFn: () => productionService.rowsByDate(ALL_TIME_FROM, ALL_TIME_TO),
    staleTime: 60_000,
  });

  const latest = useMemo(() => latestDate(rows), [rows]);
  const [picked, setPicked] = useState("");
  const date = picked || latest || new Date().toISOString().slice(0, 10);
  const [metricKey, setMetricKey] = useState(DASH_METRICS[0].key);
  const metric = DASH_METRICS.find((m) => m.key === metricKey) ?? DASH_METRICS[0];

  const shifts = useMemo(() => shiftsOf(rows), [rows]);
  const summary = useMemo(() => summarize(rows, date), [rows, date]);
  const series = useMemo(() => monthSeries(rows, metric, date, shifts), [rows, metric, date, shifts]);
  const fmt = (v: number) => formatNumber(v, metric.scale);
  const dmy = `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`;

  return (
    <div className="tk-dash p-6 space-y-5 bg-slate-50/50 dark:bg-gray-950 min-h-screen text-slate-900 dark:text-slate-100">
      <style>{DASH_CSS}</style>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-gray-900 p-4 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 rounded-xl border border-blue-200/60 dark:border-blue-800/60">
            <LayoutDashboard className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight">DASHBOARD SẢN LƯỢNG</h1>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              Số liệu lấy từ Sản lượng thống kê (chuyến đã đối chiếu và tính toán)
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="font-semibold text-gray-600 dark:text-gray-300">Ngày xem</span>
          <div className="w-40">
            <DatePickerString value={date} onChange={(v) => setPicked(v)} />
          </div>
        </div>
      </div>

      {!isLoading && rows.length === 0 && (
        <div role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          Chưa có số liệu Sản lượng thống kê — các thẻ và biểu đồ sẽ có số khi bảng Sản lượng thống kê có dữ liệu.
        </div>
      )}

      {/* Thẻ: số của NGÀY đang xem + lũy kế tháng. Bấm thẻ để xem biểu đồ của chỉ tiêu đó. */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
        {summary.map((s) => {
          const active = s.metric.key === metric.key;
          return (
            <button
              key={s.metric.key}
              type="button"
              onClick={() => setMetricKey(s.metric.key)}
              aria-pressed={active}
              className={cn(
                "text-left rounded-xl border bg-white dark:bg-gray-900 p-4 shadow-sm transition-colors",
                active ? "border-blue-500 ring-1 ring-blue-500" : "border-gray-200 dark:border-gray-800 hover:border-blue-300",
              )}
            >
              <div className="text-xs font-semibold text-gray-500 dark:text-gray-400">
                {s.metric.label} ({s.metric.unit})
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums">{formatNumber(s.day, s.metric.scale)}</div>
              <div className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                Ngày {dmy} · Lũy kế tháng{" "}
                <strong className="tabular-nums text-gray-800 dark:text-gray-200">{formatNumber(s.monthToDate, s.metric.scale)}</strong>
              </div>
            </button>
          );
        })}
      </div>

      {/* Bảng chỉ tiêu × Ca / Ngày / Lũy kế — chọn dòng để đổi biểu đồ */}
      <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-gray-200 dark:border-gray-800 text-gray-600 dark:text-gray-300">
              <th className="px-3 py-2 text-left font-bold">Sản lượng ngày {dmy}</th>
              {shifts.map((s) => (
                <th key={s} className="px-3 py-2 text-right font-bold">Ca {s}</th>
              ))}
              <th className="px-3 py-2 text-right font-bold">Ngày</th>
              <th className="px-3 py-2 text-right font-bold">Lũy kế tháng</th>
            </tr>
          </thead>
          <tbody>
            {summary.map((s) => (
              <tr
                key={s.metric.key}
                onClick={() => setMetricKey(s.metric.key)}
                className={cn(
                  "cursor-pointer border-b border-gray-100 dark:border-gray-800/60",
                  s.metric.key === metric.key ? "bg-blue-50/70 dark:bg-blue-950/30" : "hover:bg-gray-50 dark:hover:bg-gray-800/40",
                )}
              >
                <td className="px-3 py-2">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="dash-metric"
                      checked={s.metric.key === metric.key}
                      onChange={() => setMetricKey(s.metric.key)}
                    />
                    {s.metric.label} ({s.metric.unit})
                  </label>
                </td>
                {shifts.map((sh) => (
                  <td key={sh} className="px-3 py-2 text-right tabular-nums">{formatNumber(s.byShift[sh] ?? 0, s.metric.scale)}</td>
                ))}
                <td className="px-3 py-2 text-right tabular-nums font-semibold">{formatNumber(s.day, s.metric.scale)}</td>
                <td className="px-3 py-2 text-right tabular-nums font-semibold">{formatNumber(s.monthToDate, s.metric.scale)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
        <ChartCard title={`${metric.label} (${metric.unit}) — theo ngày, chia theo ca`}>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={series} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
              <CartesianGrid stroke="var(--grid)" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--ink2)" }} tickLine={false} axisLine={{ stroke: "var(--grid)" }} />
              <YAxis tick={{ fontSize: 11, fill: "var(--ink2)" }} tickLine={false} axisLine={false} tickFormatter={fmt} width={70} />
              <Tooltip formatter={(v) => fmt(Number(v))} cursor={{ fill: "var(--grid)", opacity: 0.4 }} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              {shifts.map((s, i) => (
                <Bar
                  key={s}
                  dataKey={`ca:${s}`}
                  name={`Ca ${s}`}
                  stackId="day"
                  fill={SHIFT_COLORS[i % SHIFT_COLORS.length]}
                  stroke="var(--surface)"
                  strokeWidth={1}
                  maxBarSize={28}
                  radius={i === shifts.length - 1 ? [4, 4, 0, 0] : 0}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title={`${metric.label} (${metric.unit}) — lũy kế tháng`}>
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={series} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
              <CartesianGrid stroke="var(--grid)" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--ink2)" }} tickLine={false} axisLine={{ stroke: "var(--grid)" }} />
              <YAxis tick={{ fontSize: 11, fill: "var(--ink2)" }} tickLine={false} axisLine={false} tickFormatter={fmt} width={70} />
              <Tooltip formatter={(v) => fmt(Number(v))} />
              <Line type="monotone" dataKey="cumulative" name="Lũy kế" stroke="var(--s1)" strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>
    </div>
  );
}

function ChartCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm p-4">
      <div className="mb-2 text-sm font-bold">{title}</div>
      {children}
    </div>
  );
}
