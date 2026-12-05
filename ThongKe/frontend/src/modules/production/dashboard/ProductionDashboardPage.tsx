import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Mountain, Gem, Truck, Route, Hash, Fuel, type LucideIcon } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { DatePickerString } from "@/components/common/DatePickerString";
import { ALL_TIME_FROM, ALL_TIME_TO, cn } from "@/lib/utils";
import { productionService } from "../productionService";
import {
  DAILY_LIMIT_DAYS,
  DASH_METRICS,
  defaultRange,
  filterRows,
  formatNumber,
  rangeSeries,
  shiftsOf,
  summarize,
  unitsOf,
  vehicleTypesOf,
} from "./dashboardMath";
import moong1 from "@/assets/dashboard/moong-cao-son-1.png";
import moong2 from "@/assets/dashboard/moong-cao-son-2.png";
import "./dashboard3d.css";

/**
 * DASHBOARD sản lượng — bản vẽ lại 2026-12-05 (chủ dự án: "Ngày xem: Từ ngày đến ngày, Lọc theo đơn vị phân xưởng, lọc theo
 * chủng loại xe. Thẻ cho màu sắc và cho gọn vào. Thiết kế kiểu như ảnh tôi gửi. Đưa hình ảnh moong Cao Sơn vào các cạnh của
 * kim cương. Bảng kia bên cạnh là liệt kê các sản lượng. Có đường chấm tròn chạy từ kim cương ra như thể hiện truyền dữ liệu.
 * Thiết kế dạng 3D.")
 *
 * Số liệu: CHỈ cộng dòng của bảng Sản lượng thống kê (dùng chung truy vấn + bộ nhớ đệm) — xem dashboardMath.ts.
 * Kim cương: khối bát diện CSS 3D (4 mặt trên + 4 mặt dưới) dán ảnh moong Cao Sơn, tự xoay; đường chấm tròn (SVG) nối kim
 * cương tới từng dòng sản lượng, chấm chạy dọc đường. Tắt chuyển động khi máy đặt "giảm chuyển động".
 * Biểu đồ: cột chồng theo ca + đường lũy kế — HAI biểu đồ riêng (không hai trục y); khoảng > 62 ngày gộp theo tháng.
 */

/** Màu nhận diện từng chỉ tiêu (bảng màu phân loại, bậc cho nền tối) — chữ vẫn màu chữ, màu chỉ ở chấm/viền. */
const METRIC_STYLE: Record<string, { color: string; icon: LucideIcon }> = {
  earthM3: { color: "#3987e5", icon: Mountain },
  coalTon: { color: "#d95926", icon: Gem },
  tkm: { color: "#199e70", icon: Truck },
  trips: { color: "#c98500", icon: Hash },
  km: { color: "#d55181", icon: Route },
  fuel: { color: "#9085e9", icon: Fuel },
};
const SHIFT_COLORS = ["#3987e5", "#d95926", "#199e70", "#c98500"];

const dmy = (iso: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "");
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export default function ProductionDashboardPage() {
  // cùng khoá truy vấn với bảng Sản lượng thống kê → mở qua lại không tải lại
  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["production-rows-by-date", ALL_TIME_FROM, ALL_TIME_TO],
    queryFn: () => productionService.rowsByDate(ALL_TIME_FROM, ALL_TIME_TO),
    staleTime: 60_000,
  });

  const def = useMemo(() => defaultRange(rows, todayIso()), [rows]);
  const [fromPicked, setFrom] = useState("");
  const [toPicked, setTo] = useState("");
  const [unit, setUnit] = useState("");
  const [vehicleType, setVehicleType] = useState("");
  const from = fromPicked || def.from;
  const to = toPicked || def.to;

  const units = useMemo(() => unitsOf(rows), [rows]);
  const vehicleTypes = useMemo(() => vehicleTypesOf(rows), [rows]);
  const shown = useMemo(() => filterRows(rows, { from, to, unit, vehicleType }), [rows, from, to, unit, vehicleType]);
  const shifts = useMemo(() => shiftsOf(shown), [shown]);
  const summary = useMemo(() => summarize(shown), [shown]);

  const [metricKey, setMetricKey] = useState(DASH_METRICS[0].key);
  const metric = DASH_METRICS.find((m) => m.key === metricKey) ?? DASH_METRICS[0];
  const series = useMemo(() => rangeSeries(shown, metric, from, to, shifts), [shown, metric, from, to, shifts]);
  const monthly = series.length > 0 && series[0].key.length === 7;
  const fmt = (v: number) => formatNumber(v, metric.scale);
  const rangeLabel = from === to ? dmy(from) : `${dmy(from)} → ${dmy(to)}`;

  return (
    // "dark" bọc cả trang: mọi ô chọn/nút dùng sẵn kiểu tối (biến thể dark: của Tailwind)
    <div className="dark tkd-root min-h-screen p-4 md:p-6 text-slate-100 space-y-4 overflow-x-hidden">
      {/* ── Đầu trang + bộ lọc ───────────────────────────────────────── */}
      <section className="tkd-panel p-4">
        <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
          <div>
            <div className="tkd-kicker">◆ CAO SƠN · SẢN LƯỢNG THỐNG KÊ</div>
            {/* màu chữ đặt lại trong dashboard3d.css (tk-skin ép màu h1 bằng !important) */}
            <h1 className="mt-1 text-xl md:text-2xl font-bold tracking-tight">DASHBOARD SẢN LƯỢNG</h1>
            <p className="mt-0.5 text-xs text-slate-400">Số liệu lấy từ Sản lượng thống kê (chuyến đã đối chiếu và tính toán)</p>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
            <Field label="Từ ngày">
              <DatePickerString value={from} onChange={setFrom} className="tkd-input w-full" />
            </Field>
            <Field label="Đến ngày">
              <DatePickerString value={to} onChange={setTo} className="tkd-input w-full" />
            </Field>
            <Field label="Đơn vị (phân xưởng)">
              <select value={unit} onChange={(e) => setUnit(e.target.value)} className="tkd-select" aria-label="Lọc theo đơn vị">
                <option value="">Tất cả đơn vị</option>
                {units.map((u) => (
                  <option key={u} value={u}>{u}</option>
                ))}
              </select>
            </Field>
            <Field label="Chủng loại xe">
              <select value={vehicleType} onChange={(e) => setVehicleType(e.target.value)} className="tkd-select" aria-label="Lọc theo chủng loại xe">
                <option value="">Tất cả chủng loại</option>
                {vehicleTypes.map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
            </Field>
          </div>
        </div>
        {from > to && <p className="mt-2 text-xs text-amber-300">"Từ ngày" đang sau "Đến ngày" — không có dòng nào trong khoảng này.</p>}
      </section>

      {!isLoading && rows.length === 0 && (
        <div role="status" className="tkd-panel px-4 py-2 text-xs text-amber-200 border-amber-500/40">
          Chưa có số liệu Sản lượng thống kê — các thẻ và biểu đồ sẽ có số khi bảng Sản lượng thống kê có dữ liệu.
        </div>
      )}

      {/* ── Thẻ gọn có màu ───────────────────────────────────────────── */}
      <section className="grid grid-cols-2 md:grid-cols-3 2xl:grid-cols-6 gap-3">
        {summary.map((s) => {
          const st = METRIC_STYLE[s.metric.key];
          const Icon = st.icon;
          const active = s.metric.key === metric.key;
          return (
            <button
              key={s.metric.key}
              type="button"
              onClick={() => setMetricKey(s.metric.key)}
              aria-pressed={active}
              className={cn("tkd-tile text-left", active && "is-active")}
              style={{ "--c": st.color } as React.CSSProperties}
            >
              <div className="flex items-center gap-2">
                <span className="tkd-tile-icon"><Icon className="h-4 w-4" /></span>
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-300 truncate">{s.metric.short}</span>
              </div>
              <div className="mt-2 flex items-baseline gap-1">
                <span className="text-2xl font-bold tabular-nums text-white">{formatNumber(s.total, s.metric.scale)}</span>
                <span className="text-xs text-slate-400">{s.metric.unit}</span>
              </div>
            </button>
          );
        })}
      </section>

      {/* ── Kim cương 3D + bảng sản lượng, nối bằng đường chấm tròn ─────── */}
      <CrystalStage summary={summary} shifts={shifts} metricKey={metric.key} onPick={setMetricKey} rangeLabel={rangeLabel} />

      {/* ── Biểu đồ ───────────────────────────────────────────────────── */}
      <section className="grid grid-cols-[minmax(0,1fr)] xl:grid-cols-2 gap-4">
        <ChartPanel title={`${metric.label} (${metric.unit}) — theo ${monthly ? "tháng" : "ngày"}, chia theo ca`}>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={series} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
              <CartesianGrid stroke="#2a2547" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#a9a3c9" }} tickLine={false} axisLine={{ stroke: "#2a2547" }} minTickGap={12} />
              <YAxis tick={{ fontSize: 11, fill: "#a9a3c9" }} tickLine={false} axisLine={false} tickFormatter={fmt} width={70} />
              <Tooltip formatter={(v) => fmt(Number(v))} cursor={{ fill: "#ffffff10" }} contentStyle={TOOLTIP_STYLE} labelStyle={{ color: "#e9e6ff" }} />
              <Legend wrapperStyle={{ fontSize: 12, color: "#cfcae8" }} />
              {shifts.map((s, i) => (
                <Bar
                  key={s}
                  dataKey={`ca:${s}`}
                  name={`Ca ${s}`}
                  stackId="d"
                  fill={SHIFT_COLORS[i % SHIFT_COLORS.length]}
                  stroke="#0d0a1f"
                  strokeWidth={1}
                  maxBarSize={28}
                  radius={i === shifts.length - 1 ? [4, 4, 0, 0] : 0}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </ChartPanel>
        <ChartPanel title={`${metric.label} (${metric.unit}) — lũy kế ${rangeLabel}`}>
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={series} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
              <CartesianGrid stroke="#2a2547" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#a9a3c9" }} tickLine={false} axisLine={{ stroke: "#2a2547" }} minTickGap={12} />
              <YAxis tick={{ fontSize: 11, fill: "#a9a3c9" }} tickLine={false} axisLine={false} tickFormatter={fmt} width={70} />
              <Tooltip formatter={(v) => fmt(Number(v))} contentStyle={TOOLTIP_STYLE} labelStyle={{ color: "#e9e6ff" }} />
              <Line type="monotone" dataKey="cumulative" name="Lũy kế" stroke={METRIC_STYLE[metric.key].color} strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
            </LineChart>
          </ResponsiveContainer>
        </ChartPanel>
      </section>
      {monthly && (
        <p className="text-[11px] text-slate-500">Khoảng ngày dài hơn {DAILY_LIMIT_DAYS} ngày nên biểu đồ gộp theo tháng.</p>
      )}
    </div>
  );
}

const TOOLTIP_STYLE = { background: "#15112b", border: "1px solid #3b3470", borderRadius: 8, color: "#e9e6ff", fontSize: 12 };

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 min-w-0">
      <span className="tkd-kicker !text-[10px]">{label}</span>
      {children}
    </label>
  );
}

function ChartPanel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="tkd-panel p-4">
      <div className="tkd-kicker mb-2">◆ {title}</div>
      {children}
    </div>
  );
}

/* ───────────────────────── Kim cương 3D ───────────────────────── */

// Kích thước khối bát diện (px): cạnh đáy vuông S, chóp trên cao HT, chóp dưới cao HB
const S = 150;
const HT = 170;
const HB = 120;
const LT = Math.hypot(HT, S / 2);
const LB = Math.hypot(HB, S / 2);
const AT = (Math.atan(S / 2 / HT) * 180) / Math.PI;
const AB = (Math.atan(S / 2 / HB) * 180) / Math.PI;

function Crystal() {
  const faces = [0, 1, 2, 3];
  return (
    <div className="tkd-crystal-wrap" aria-hidden="true">
      <div className="tkd-orbit tkd-orbit-a" />
      <div className="tkd-orbit tkd-orbit-b" />
      <div className="tkd-crystal">
        {faces.map((k) => (
          <div
            key={`t${k}`}
            className="tkd-face tkd-face-top"
            style={{
              width: S,
              height: LT,
              left: -S / 2,
              top: -LT,
              transform: `rotateY(${k * 90}deg) translateZ(${S / 2}px) rotateX(${AT}deg)`,
              backgroundImage: `url(${k % 2 ? moong2 : moong1})`,
              filter: `brightness(${[1.15, 0.85, 1, 0.7][k]})`,
            }}
          >
            <FaceEdge points="50,0 100,100 0,100" />
          </div>
        ))}
        {faces.map((k) => (
          <div
            key={`b${k}`}
            className="tkd-face tkd-face-bottom"
            style={{
              width: S,
              height: LB,
              left: -S / 2,
              top: 0,
              transform: `rotateY(${k * 90}deg) translateZ(${S / 2}px) rotateX(${-AB}deg)`,
              backgroundImage: `url(${k % 2 ? moong1 : moong2})`,
              filter: `brightness(${[0.8, 0.6, 0.75, 0.55][k]})`,
            }}
          >
            <FaceEdge points="0,0 100,0 50,100" />
          </div>
        ))}
        <div className="tkd-core" />
      </div>
      <div className="tkd-base" />
    </div>
  );
}

function FaceEdge({ points }: { points: string }) {
  return (
    <svg className="tkd-face-edge" viewBox="0 0 100 100" preserveAspectRatio="none">
      <polygon points={points} fill="none" stroke="#d8ccff" strokeWidth={1.4} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

interface StageProps {
  summary: ReturnType<typeof summarize>;
  shifts: string[];
  metricKey: string;
  onPick: (k: string) => void;
  rangeLabel: string;
}

/** Kim cương bên trái, bảng sản lượng bên phải; SVG phủ trên vẽ đường chấm tròn từ kim cương tới từng dòng. */
function CrystalStage({ summary, shifts, metricKey, onPick, rangeLabel }: StageProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [geo, setGeo] = useState<{ w: number; h: number; ax: number; ay: number; ends: { x: number; y: number }[] } | null>(null);

  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    const stage = stageRef.current;
    if (!wrap || !stage) return;
    const measure = () => {
      const wr = wrap.getBoundingClientRect();
      const sr = stage.getBoundingClientRect();
      const ends = rowRefs.current.map((el) => {
        const r = el?.getBoundingClientRect();
        return r ? { x: r.left - wr.left, y: r.top - wr.top + r.height / 2 } : { x: 0, y: 0 };
      });
      // chỉ vẽ đường khi bảng nằm BÊN PHẢI kim cương (màn hình hẹp: bảng xuống dưới → không vẽ)
      const side = ends.length > 0 && ends[0].x > sr.right - wr.left - 4;
      setGeo(side ? { w: wr.width, h: wr.height, ax: sr.left - wr.left + sr.width / 2 + 40, ay: sr.top - wr.top + sr.height / 2 - 10, ends } : null);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [summary.length, shifts.length]);

  // khuôn cột: Chỉ tiêu | Ca… | Tổng (không có ca nào thì bỏ hẳn phần Ca — repeat(0, …) không hợp lệ)
  const cols = `minmax(0,1fr)${shifts.length ? ` repeat(${shifts.length}, 76px)` : ""} 110px`;

  return (
    <section ref={wrapRef} className="relative grid grid-cols-[minmax(0,1fr)] xl:grid-cols-[minmax(320px,5fr)_minmax(0,7fr)] gap-4">
      <div ref={stageRef} className="tkd-panel tkd-stage relative overflow-hidden min-h-[420px]">
        <div className="tkd-kicker absolute left-4 top-3 z-10">◆ MOONG CAO SƠN</div>
        <div className="tkd-kicker absolute right-4 top-3 z-10 !text-slate-400">{rangeLabel}</div>
        <Crystal />
      </div>

      <div className="tkd-panel p-4 relative z-[1] min-w-0 overflow-x-auto">
        <div className="min-w-[420px]">
        <div className="flex items-center justify-between mb-2">
          <div className="tkd-kicker">◆ SẢN LƯỢNG</div>
          <div className="text-[11px] text-slate-400">Bấm một dòng để xem biểu đồ</div>
        </div>
        <div className="grid text-[11px] text-slate-400 px-3 pb-1" style={{ gridTemplateColumns: cols }}>
          <span>Chỉ tiêu</span>
          {shifts.map((s) => (
            <span key={s} className="text-right">Ca {s}</span>
          ))}
          <span className="text-right">Tổng</span>
        </div>
        <div className="space-y-1.5" role="radiogroup" aria-label="Chọn chỉ tiêu cho biểu đồ">
          {summary.map((s, i) => {
            const st = METRIC_STYLE[s.metric.key];
            const active = s.metric.key === metricKey;
            return (
              <div
                key={s.metric.key}
                ref={(el) => {
                  rowRefs.current[i] = el;
                }}
                role="radio"
                aria-checked={active}
                tabIndex={0}
                onClick={() => onPick(s.metric.key)}
                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onPick(s.metric.key)}
                className={cn("tkd-row grid items-center px-3 py-2 cursor-pointer", active && "is-active")}
                style={{ gridTemplateColumns: cols, "--c": st.color } as React.CSSProperties}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span className="tkd-dot" />
                  <span className="truncate text-slate-100">{s.metric.label}</span>
                  <span className="text-[11px] text-slate-500 shrink-0">({s.metric.unit})</span>
                </span>
                {shifts.map((sh) => (
                  <span key={sh} className="text-right tabular-nums text-xs text-slate-300">{formatNumber(s.byShift[sh] ?? 0, s.metric.scale)}</span>
                ))}
                <span className="text-right tabular-nums font-bold text-white">{formatNumber(s.total, s.metric.scale)}</span>
              </div>
            );
          })}
        </div>
        </div>
      </div>

      {geo && (
        <svg className="tkd-links pointer-events-none absolute inset-0" width={geo.w} height={geo.h} aria-hidden="true">
          {geo.ends.map((e, i) => {
            const dx = Math.max(40, (e.x - geo.ax) / 2);
            const d = `M ${geo.ax} ${geo.ay} C ${geo.ax + dx} ${geo.ay}, ${e.x - dx} ${e.y}, ${e.x} ${e.y}`;
            const color = METRIC_STYLE[summary[i]?.metric.key]?.color ?? "#9085e9";
            return (
              <g key={i}>
                <path d={d} className="tkd-link" stroke={color} />
                <circle r={3.5} fill={color} className="tkd-packet">
                  <animateMotion dur="2.6s" repeatCount="indefinite" begin={`${i * 0.35}s`} path={d} />
                </circle>
                <circle cx={e.x} cy={e.y} r={4} fill="#0d0a1f" stroke={color} strokeWidth={2} />
              </g>
            );
          })}
          <circle cx={geo.ax} cy={geo.ay} r={6} className="tkd-hub" />
        </svg>
      )}
    </section>
  );
}
