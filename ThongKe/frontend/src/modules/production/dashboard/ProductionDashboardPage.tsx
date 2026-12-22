import { Fragment, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { Mountain, Gem, Flame, Layers, Route, Hash, Fuel, Droplets, Truck, Pickaxe, Sun, Moon, type LucideIcon } from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { DatePickerString } from "@/components/common/DatePickerString";
import { cn } from "@/lib/utils";
import { productionService } from "../productionService";
import {
  DASH_METRICS,
  cumulativeSeries,
  defaultRange,
  deviceFuelLines,
  excavatorTypesOf,
  excavatorUnitsOf,
  filterForGroup,
  formatNumber,
  groupDeviceFuel,
  shiftsOf,
  summarize,
  summarizeSplit,
  vehicleTypesOf,
  vehicleUnitsOf,
} from "./dashboardMath";
import moong1 from "@/assets/dashboard/moong-cao-son-1.png";
import moong2 from "@/assets/dashboard/moong-cao-son-2.png";
import "./dashboard3d.css";

/**
 * DASHBOARD sản lượng (2026-12-05). Chủ dự án: "Ngày xem: Từ ngày đến ngày, Lọc theo đơn vị phân xưởng, lọc theo chủng loại
 * xe. Thẻ cho màu sắc và cho gọn vào. Thiết kế kiểu như ảnh tôi gửi. Đưa hình ảnh moong Cao Sơn vào các cạnh của kim cương.
 * Bảng kia bên cạnh là liệt kê các sản lượng. Có đường chấm tròn chạy từ kim cương ra như thể hiện truyền dữ liệu. Thiết kế
 * dạng 3D." + "Để nền trắng nhé (cho đổi chế độ sáng tối)" + "Giữ lại 1 bảng lũy kế thôi. Theo ngày thì chọn trùng từ ngày
 * đến ngày là được. Thiết kế gọn để trong thành 1 màn không phải scroll".
 *
 * Bố cục (khung ≥ 1024px — kể cả khi nhúng trong Điều phối cạnh thanh menu — gói trong ĐÚNG MỘT MÀN HÌNH): đầu trang +
 * bộ lọc một hàng · 6 thẻ một hàng · bên trái tấm 3D
 * nghiêng (bảng sản lượng) trên biểu đồ lũy kế, bên phải kim cương khung lưới (mặt dán ảnh moong, nút sáng ở đỉnh, tự xoay);
 * đường chấm tròn (SVG) chạy từ kim cương tới từng dòng bảng. Màn hẹp: xếp dọc, cuộn bình thường, không vẽ đường nối.
 * Số liệu (2026-12-08): Sản lượng nhanh — Vận tải (tab Sản lượng của Nhập liệu Vận tải, chưa cần duyệt), máy chủ cộng sẵn
 * — GET /production/quick-transport, xem dashboardMath.ts. Bỏ icon "tính lại" (chỉ dùng cho Sản lượng thống kê chính thức).
 */

/** Màu nhận diện từng chỉ tiêu — bảng màu phân loại, mỗi chế độ một bậc (sáng/tối). Chữ vẫn màu chữ. */
const METRIC_STYLE: Record<string, { light: string; dark: string; icon: LucideIcon }> = {
  earthM3: { light: "#2a78d6", dark: "#3987e5", icon: Mountain },
  coalTon: { light: "#eb6834", dark: "#d95926", icon: Gem },
  thanKT: { light: "#1baf7a", dark: "#199e70", icon: Flame },
  datKT: { light: "#a07a3a", dark: "#b88c44", icon: Layers },
  trips: { light: "#eda100", dark: "#c98500", icon: Hash },
  kmAvg: { light: "#e87ba4", dark: "#d55181", icon: Route },
  fuelTkm: { light: "#6250d6", dark: "#9085e9", icon: Fuel },
  fuelM3: { light: "#2aa3c4", dark: "#3bb5d6", icon: Droplets },
};

const THEME_KEY = "tk.dashboard.theme";
const loadDark = () => {
  try {
    return localStorage.getItem(THEME_KEY) === "dark";
  } catch {
    return false;
  }
};

const dmy = (iso: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "");
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Chiều cao còn lại của cửa sổ tính từ mép trên của khung (trừ thanh menu / đầu trang của ứng dụng) — để khung vừa ĐÚNG một màn hình dù được đặt ở đâu. */
function useFitHeight(ref: React.RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const apply = () => {
      const top = el.getBoundingClientRect().top + window.scrollY;
      const h = Math.max(0, Math.floor(window.innerHeight - top));
      el.style.setProperty("--tkd-h", `${h}px`);
      // cỡ khung còn lại: scroll = quá thấp, cuộn bình thường · xs = bỏ 8 thẻ (bảng đã có đủ số) · sm = thẻ gọn · md = đầy đủ
      el.dataset.fit = h < 480 ? "scroll" : h < 640 ? "xs" : h < 760 ? "sm" : "md";
    };
    apply();
    window.addEventListener("resize", apply);
    const ro = new ResizeObserver(apply);
    ro.observe(document.body);
    return () => {
      window.removeEventListener("resize", apply);
      ro.disconnect();
    };
  }, [ref]);
}

export default function ProductionDashboardPage() {
  const rootRef = useRef<HTMLDivElement>(null);
  useFitHeight(rootRef);
  const [dark, setDark] = useState(loadDark);
  const toggleTheme = () => {
    setDark((d) => {
      try {
        localStorage.setItem(THEME_KEY, d ? "light" : "dark");
      } catch {
        /* trình duyệt chặn lưu — bỏ qua */
      }
      return !d;
    });
  };
  const mode = dark ? "dark" : "light";
  const colorOf = (key: string) => METRIC_STYLE[key]?.[mode] ?? "#6250d6";

  // mặc định: ngày 1 của tháng hiện tại → hôm nay
  const def = useMemo(() => defaultRange([], todayIso()), []);
  const [fromPicked, setFrom] = useState("");
  const [toPicked, setTo] = useState("");
  const [unit, setUnit] = useState("");
  const [vehicleType, setVehicleType] = useState("");
  const [excavatorType, setExcavatorType] = useState("");
  const from = fromPicked || def.from;
  const to = toPicked || def.to;

  // 2026-12-08 (chủ dự án: "nối Dashboard với sản lượng trong tab của nhập liệu vận tải"): số Sản lượng nhanh — Vận tải của
  // khoảng ngày đang xem, máy chủ cộng sẵn (không tải từng chuyến). Lọc đơn vị / chủng loại xe làm ngay trên các dòng gom.
  const { data, isError, error, isFetching } = useQuery({
    queryKey: ["dashboard-quick-transport", from, to],
    queryFn: () => productionService.quickTransportDashboard(from, to),
    enabled: !!from && !!to && from <= to,
    staleTime: 60_000,
    placeholderData: (prev) => prev,
    // máy chủ trả tạm số cũ (đang dựng lại ngầm sau khi có người nhập liệu) → hỏi lại sau vài giây để lấy số mới
    refetchInterval: (q) => (q.state.data?.stale ? 3000 : false),
  });
  const rows = useMemo(() => data?.rows ?? [], [data]);
  const errorText = isError
    ? ((error as { response?: { data?: { message?: string } } })?.response?.data?.message ??
      "Không tải được số liệu Sản lượng nhanh — thử tải lại trang.")
    : "";

  // 2026-12-22 ("ấn đơn vị vận tải thì bên vận tải nhảy số, ấn khai thác thì bên khai thác nhảy số"): danh sách chia hai nhóm
  const vtUnits = useMemo(() => vehicleUnitsOf(rows), [rows]);
  const ktUnits = useMemo(() => excavatorUnitsOf(rows), [rows]);
  const vehicleTypes = useMemo(() => vehicleTypesOf(rows), [rows]);
  const excavatorTypes = useMemo(() => excavatorTypesOf(rows), [rows]);
  // 2026-12-22: Chủng loại xe chỉ lọc nhóm Vận tải, Chủng loại máy xúc chỉ lọc nhóm Khai thác
  const shownVT = useMemo(
    () => filterForGroup(rows, { from, to, unit, vehicleType, excavatorType }, "Vận tải"),
    [rows, from, to, unit, vehicleType, excavatorType],
  );
  const shownKT = useMemo(
    () => filterForGroup(rows, { from, to, unit, vehicleType, excavatorType }, "Khai thác"),
    [rows, from, to, unit, vehicleType, excavatorType],
  );
  const shifts = useMemo(() => shiftsOf([...shownVT, ...shownKT]), [shownVT, shownKT]);
  const summary = useMemo(() => summarizeSplit(shownVT, shownKT), [shownVT, shownKT]);

  // 2026-12-22 (chủ dự án: "khi di chuột vào ô nhiên liệu bình quân đó sẽ nổi lên bảng theo từng đầu máy / đầu xe")
  const [pop, setPop] = useState<{ key: string; left: number; top: number } | null>(null);
  const closeTimer = useRef<number | undefined>(undefined);
  const keepPop = () => window.clearTimeout(closeTimer.current);
  const closePopSoon = () => {
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setPop(null), 180);
  };
  const openPop = (key: string, el: HTMLElement) => {
    keepPop();
    const r = el.getBoundingClientRect();
    setPop({ key, left: Math.max(8, Math.min(r.left, window.innerWidth - 608)), top: r.bottom + 6 });
  };
  const devices = useMemo(() => data?.devices ?? [], [data]);
  const popGroup = pop?.key === "fuelTkm" ? "VT" : "KT";
  const popLines = useMemo(
    // đơn vị chỉ lọc bảng của đúng nhóm (đơn vị xe → bảng đầu xe, đơn vị máy xúc → bảng đầu máy)
    () => (pop ? deviceFuelLines(devices, popGroup, { unit: (popGroup === "VT" ? vtUnits : ktUnits).includes(unit) ? unit : "", vehicleType, excavatorType }) : []),
    [pop, devices, popGroup, unit, vtUnits, ktUnits, vehicleType, excavatorType],
  );

  const [metricKey, setMetricKey] = useState(DASH_METRICS[0].key);
  const metric = DASH_METRICS.find((m) => m.key === metricKey) ?? DASH_METRICS[0];
  const shown = metric.group === "Vận tải" ? shownVT : shownKT;
  const series = useMemo(() => cumulativeSeries(shown, metric, from, to, shifts), [shown, metric, from, to, shifts]);
  const byShift = from === to;
  const monthly = !byShift && series.length > 0 && series[0].key.length === 7;
  const fmt = (v: number) => formatNumber(v, metric.scale);
  const rangeLabel = from === to ? dmy(from) : `${dmy(from)} → ${dmy(to)}`;
  const totalTrips = summary.find((s) => s.metric.key === "trips")?.total ?? 0;
  const color = colorOf(metric.key);

  const chart = {
    grid: dark ? "#2a2547" : "#e7e5f3",
    ink: dark ? "#a9a3c9" : "#6a6790",
    tooltip: {
      background: dark ? "#15112b" : "#ffffff",
      border: `1px solid ${dark ? "#3b3470" : "#dcd7f5"}`,
      borderRadius: 8,
      color: dark ? "#e9e6ff" : "#15123a",
      fontSize: 12,
    },
  };

  return (
    // màn rộng: đúng MỘT màn hình (100dvh), không cuộn; chế độ tối thêm "dark" để ô chọn/nút dùng sẵn kiểu tối
    <div
      ref={rootRef}
      aria-busy={isFetching}
      className={cn(
        "tkd-root tkd-fit p-3 md:p-4 flex flex-col gap-3 lg:gap-2 min-h-screen overflow-x-hidden",
        dark && "is-dark dark",
        isFetching && "tkd-loading",
      )}
    >
      {/* ── Đầu trang + bộ lọc: một hàng ───────────────────────────────── */}
      <section className="tkd-panel px-4 py-2.5 shrink-0">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="tkd-kicker !text-[10px]">◆ CAO SƠN · SẢN LƯỢNG NHANH — VẬN TẢI{isFetching ? " · ĐANG TẢI SỐ LIỆU KHOẢNG NGÀY MỚI…" : ""}</div>
            {/* màu chữ đặt lại trong dashboard3d.css (tk-skin ép màu h1 bằng !important) */}
            <h1 className="text-lg font-bold tracking-tight leading-tight">DASHBOARD SẢN LƯỢNG</h1>
          </div>
          <div className="flex flex-wrap items-end gap-2 text-xs">
            <Field label="Thời gian bắt đầu" className="w-[136px]">
              <DatePickerString value={from} onChange={setFrom} className="tkd-input w-full" />
            </Field>
            <Field label="Thời gian kết thúc" className="w-[136px]">
              <DatePickerString value={to} onChange={setTo} className="tkd-input w-full" />
            </Field>
            <Field label="Đơn vị (phân xưởng)" className="w-[160px]">
              <select value={unit} onChange={(e) => setUnit(e.target.value)} className="tkd-select" aria-label="Lọc theo đơn vị">
                <option value="">Tất cả đơn vị</option>
                {vtUnits.length > 0 && (
                  <optgroup label="Vận tải (đơn vị xe)">
                    {vtUnits.map((u) => (
                      <option key={`vt-${u}`} value={u}>{u}</option>
                    ))}
                  </optgroup>
                )}
                {ktUnits.filter((u) => !vtUnits.includes(u)).length > 0 && (
                  <optgroup label="Khai thác (đơn vị máy xúc)">
                    {ktUnits.filter((u) => !vtUnits.includes(u)).map((u) => (
                      <option key={`kt-${u}`} value={u}>{u}</option>
                    ))}
                  </optgroup>
                )}
              </select>
            </Field>
            <Field label="Chủng loại xe" className="w-[150px]">
              <select value={vehicleType} onChange={(e) => setVehicleType(e.target.value)} className="tkd-select" aria-label="Lọc theo chủng loại xe">
                <option value="">Tất cả chủng loại</option>
                {vehicleTypes.map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
            </Field>
            {/* 2026-12-22 (chủ dự án: "Cho lọc chủng loại máy xúc bên cạnh") */}
            <Field label="Chủng loại máy xúc" className="w-[170px]">
              <select value={excavatorType} onChange={(e) => setExcavatorType(e.target.value)} className="tkd-select" aria-label="Lọc theo chủng loại máy xúc">
                <option value="">Tất cả máy xúc</option>
                {excavatorTypes.map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
            </Field>
            <button type="button" onClick={toggleTheme} className="tkd-toggle" aria-pressed={dark} title="Đổi nền sáng / tối">
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              {dark ? "Sáng" : "Tối"}
            </button>
          </div>
        </div>
        {/* 2026-12-06 (chủ dự án: "bỏ dòng này đi"): bỏ dòng "Sản lượng thống kê chưa có dòng nào…" — chỉ giữ lỗi tải / sai khoảng ngày */}
        {(isError || from > to) && (
          <p role="status" className="mt-1.5 text-[11px] text-amber-600 dark:text-amber-300">
            {from > to ? "\"Thời gian bắt đầu\" đang sau \"Thời gian kết thúc\" — không có dòng nào trong khoảng này." : errorText}
          </p>
        )}
        {/* 2026-12-06 (chủ dự án: "bỏ chỗ này đi"): bỏ ô báo "Tháng … chưa tự tính được" */}
      </section>

      {/* ── 8 thẻ gọn có màu, chia 2 nhóm Vận tải / Khai thác (2026-12-10) ─────────────────────────────────── */}
      <div className="tkd-tiles grid grid-cols-1 xl:grid-cols-2 gap-2 lg:gap-3 shrink-0">
        {(["Vận tải", "Khai thác"] as const).map((g) => {
          const GroupIcon = g === "Vận tải" ? Truck : Pickaxe;
          const accent = g === "Vận tải" ? "#2a78d6" : "#1baf7a";
          return (
          // nhóm CHA: khung riêng có tiêu đề to (2026-12-10, chủ dự án: "chia nhóm thêm chữ Vận tải, Khai thác dạng group parent cho rõ ràng")
          <section key={g} aria-label={g} className="tkd-panel flex flex-col gap-1.5 px-3 py-2" style={{ borderTop: `3px solid ${accent}` }}>
            <div className="flex items-center gap-2">
              <span className="inline-grid h-6 w-6 place-items-center rounded-md text-white" style={{ background: accent }}><GroupIcon className="h-3.5 w-3.5" /></span>
              <h2 className="text-sm font-extrabold uppercase tracking-[0.14em] tkd-ink">{g}</h2>
              <span className="text-[11px] tkd-ink3">{g === "Vận tải" ? "theo bảng Nhập liệu Vận tải" : "theo bảng Nhập liệu Khai thác"}</span>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 lg:gap-3">
              {summary.filter((s) => s.metric.group === g).map((s) => {
                const Icon = METRIC_STYLE[s.metric.key].icon;
                const active = s.metric.key === metric.key;
                const isFuel = s.metric.key === "fuelTkm" || s.metric.key === "fuelM3";
                return (
                  <button
                    key={s.metric.key}
                    type="button"
                    onClick={() => setMetricKey(s.metric.key)}
                    onMouseEnter={isFuel ? (e) => openPop(s.metric.key, e.currentTarget) : undefined}
                    onMouseLeave={isFuel ? closePopSoon : undefined}
                    onFocus={isFuel ? (e) => openPop(s.metric.key, e.currentTarget) : undefined}
                    onBlur={isFuel ? closePopSoon : undefined}
                    aria-haspopup={isFuel ? "dialog" : undefined}
                    aria-pressed={active}
                    className={cn("tkd-tile text-left", active && "is-active")}
                    style={{ "--c": colorOf(s.metric.key) } as React.CSSProperties}
                  >
                    <div className="flex items-center gap-2">
                      <span className="tkd-tile-icon"><Icon className="h-4 w-4" /></span>
                      <span className="text-[11px] font-semibold uppercase tracking-wide tkd-ink2 truncate">{s.metric.short}</span>
                    </div>
                    <div className="mt-1 flex items-baseline gap-1 min-w-0">
                      <span className="text-lg 2xl:text-xl font-bold tabular-nums tkd-ink truncate">{formatNumber(s.total, s.metric.scale)}</span>
                      <span className="text-xs tkd-ink3 shrink-0">{s.metric.unit}</span>
                    </div>
                  </button>
                );
              })}
            </div>
            {/* 2026-12-22: bỏ dòng "NL bình quân theo chủng loại máy" (chủ dự án: "bỏ cái nl bình quân thôi chủng loại máy ấy, ấn lọc là được rồi") */}
          </section>
          );
        })}
      </div>

      {/* ── Tấm 3D bảng sản lượng + biểu đồ lũy kế ⟵ đường chấm tròn ⟵ kim cương ── */}
      <CrystalStage
        summary={summary}
        shifts={shifts}
        metricKey={metric.key}
        onPick={setMetricKey}
        rangeLabel={rangeLabel}
        colorOf={colorOf}
        totalTrips={totalTrips}
        rowCount={shownVT.length + shownKT.length}
        chart={
          <div className="tkd-panel p-3 flex flex-col min-h-[220px] lg:min-h-[96px] lg:flex-1 lg:basis-0">
            <div className="tkd-kicker !text-[10px] mb-1 truncate">
              ◆ LŨY KẾ · {metric.label} ({metric.unit}) · {byShift ? `theo ca, ngày ${rangeLabel}` : `${monthly ? "theo tháng" : "theo ngày"}, ${rangeLabel}`}
            </div>
            <div className="flex-1 min-h-[180px] lg:min-h-0">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={series} margin={{ top: 6, right: 10, left: 4, bottom: 0 }}>
                  <defs>
                    <linearGradient id="tkd-cum" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={color} stopOpacity={0.35} />
                      <stop offset="100%" stopColor={color} stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke={chart.grid} vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: chart.ink }} tickLine={false} axisLine={{ stroke: chart.grid }} minTickGap={16} />
                  <YAxis tick={{ fontSize: 11, fill: chart.ink }} tickLine={false} axisLine={false} tickFormatter={fmt} width={64} />
                  <Tooltip formatter={(v) => fmt(Number(v))} contentStyle={chart.tooltip} />
                  <Area
                    type="monotone"
                    dataKey="cumulative"
                    name={`Lũy kế (${metric.unit})`}
                    stroke={color}
                    strokeWidth={2}
                    fill="url(#tkd-cum)"
                    dot={series.length <= 12 ? { r: 3, fill: color } : false}
                    activeDot={{ r: 4 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        }
      />

      {pop && (
        <DeviceFuelPopup
          key={pop.key}
          dark={dark}
          group={popGroup}
          lines={popLines}
          left={pop.left}
          top={pop.top}
          caption={[rangeLabel, unit, popGroup === "VT" ? vehicleType : excavatorType].filter(Boolean).join(" · ")}
          color={colorOf(pop.key)}
          onEnter={keepPop}
          onLeave={closePopSoon}
        />
      )}
    </div>
  );
}

/**
 * Bảng nổi NL theo từng đầu xe / đầu máy — ngay dưới thẻ, giữ mở khi chuột đi vào bảng (để cuộn).
 * Vẽ qua portal vào <body> (2026-12-22, chủ dự án: "di chuột vào thì hiện bên dưới luôn, sao nhảy tít xuống dưới thế"): đặt
 * position: fixed bên trong khung Dashboard thì khung bao của ứng dụng (có transform / overflow) làm toạ độ lệch xuống dưới.
 * Lớp bọc mang "tkd-root" (+ is-dark) chỉ để nhận biến màu sáng / tối, không có nền.
 */
function DeviceFuelPopup({ dark, group, lines, left, top, caption, color, onEnter, onLeave }: {
  dark: boolean;
  group: "VT" | "KT";
  lines: ReturnType<typeof deviceFuelLines>;
  left: number;
  top: number;
  caption: string;
  color: string;
  onEnter: () => void;
  onLeave: () => void;
}) {
  const vt = group === "VT";
  const per = 1000;
  const unitLabel = vt ? "L/1000Tkm" : "L/1000m³";
  const withFuel = lines.filter((l) => l.liters != null);
  const sumL = withFuel.reduce((a, l) => a + (l.liters ?? 0), 0);
  const sumB = withFuel.reduce((a, l) => a + l.base, 0);
  // dạng CÂY (2026-12-22, chủ dự án: "group theo từng chủng loại, hiện số của chủng loại luôn … kiểu biểu đồ cây"): dòng cha = chủng loại
  // (số cộng của chủng loại), bấm để mở các đầu xe / đầu máy bên dưới
  const groups = useMemo(() => groupDeviceFuel(lines), [lines]);
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const allOpen = groups.length > 0 && groups.every((g) => open.has(g.type));
  const toggle = (t: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(t)) n.delete(t);
      else n.add(t);
      return n;
    });
  const noun = vt ? "xe" : "máy";
  const cell = "px-1.5 py-0.5 text-right";
  return createPortal(
    <div className={cn("tkd-root", dark && "is-dark dark")} style={{ background: "none", position: "static" }}>
    <div
      role="dialog"
      aria-label={vt ? "Nhiên liệu bình quân theo từng đầu xe" : "Nhiên liệu bình quân theo từng đầu máy xúc"}
      className="tkd-panel fixed z-[3000] flex w-[600px] max-w-[calc(100vw-16px)] flex-col p-2 text-xs"
      style={{
        // ĐẶT INLINE: .tkd-panel (dashboard3d.css, ngoài @layer) có position: relative — thắng lớp tiện ích "fixed" của Tailwind
        // (nằm trong @layer utilities), làm popup rơi xuống cuối trang thay vì nổi ngay dưới ô (lỗi thật 2026-12-22)
        position: "fixed",
        zIndex: 3000,
        left,
        top,
        maxHeight: `min(460px, calc(100vh - ${Math.round(top) + 12}px))`,
        borderTop: `3px solid ${color}`,
        background: dark ? "#14102e" : "#ffffff", // nền đặc: popup nằm trên mọi thứ, không để chữ phía sau xuyên qua
      }}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
    >
      <div className="mb-1 flex items-baseline justify-between gap-2 px-1">
        <span className="font-bold uppercase tracking-wide tkd-ink">NL bình quân theo chủng loại · {vt ? "đầu xe" : "đầu máy xúc"}</span>
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="truncate text-[11px] tkd-ink3">{caption}</span>
          {groups.length > 0 && (
            <button
              type="button"
              className="shrink-0 rounded border px-1.5 text-[11px] tkd-ink2"
              style={{ borderColor: "var(--panel-border)" }}
              onClick={() => setOpen(allOpen ? new Set() : new Set(groups.map((g) => g.type)))}
            >
              {allOpen ? "Thu gọn" : "Mở tất cả"}
            </button>
          )}
        </span>
      </div>
      {lines.length === 0 ? (
        <p className="px-1 py-2 tkd-ink3">Chưa có số liệu trong khoảng ngày / bộ lọc này.</p>
      ) : (
        <div className="min-h-0 overflow-auto">
          <table className="w-full tabular-nums whitespace-nowrap">
            <thead className="sticky top-0" style={{ background: dark ? "#14102e" : "#ffffff" }}>
              <tr className="text-[11px] tkd-ink3">
                <th className="px-1.5 py-1 text-left font-semibold">Chủng loại / {vt ? "đầu xe" : "đầu máy"}</th>
                <th className="px-1.5 py-1 text-right font-semibold">NL sử dụng (lít)</th>
                <th className="px-1.5 py-1 text-right font-semibold">{vt ? "Tkm" : "Sản lượng m³"}</th>
                <th className="px-1.5 py-1 text-right font-semibold">{unitLabel}</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => {
                const isOpen = open.has(g.type);
                const nFuel = g.items.filter((l) => l.liters != null).length;
                return (
                  <Fragment key={g.type}>
                    <tr
                      className="cursor-pointer border-t font-bold tkd-ink"
                      style={{ borderColor: "var(--row-border)", background: `color-mix(in srgb, ${color} 10%, transparent)` }}
                      onClick={() => toggle(g.type)}
                      aria-expanded={isOpen}
                    >
                      <td className="px-1.5 py-1">
                        <span className="inline-block w-3 tkd-ink3">{isOpen ? "▾" : "▸"}</span>
                        {g.type}
                        <span className="ml-1 text-[11px] font-normal tkd-ink3">({nFuel}/{g.items.length} {noun} có NL)</span>
                      </td>
                      <td className={cell}>{g.liters == null ? "—" : formatNumber(g.liters, 0)}</td>
                      <td className={cell}>{formatNumber(g.liters == null ? g.output : g.base, 1)}</td>
                      <td className={cell}>{g.avg == null ? <span className="font-normal tkd-ink3">chưa khai NL</span> : formatNumber(g.avg, 2)}</td>
                    </tr>
                    {isOpen &&
                      g.items.map((l) => (
                        <tr key={l.code} className="border-t" style={{ borderColor: "var(--row-border)" }}>
                          <td className="py-0.5 pl-6 pr-1.5 tkd-ink2">└ {l.code}</td>
                          <td className={cn(cell, "tkd-ink2")}>{l.liters == null ? "—" : formatNumber(l.liters, 0)}</td>
                          <td className={cn(cell, "tkd-ink2")}>{formatNumber(l.liters == null ? l.output : l.base, 1)}</td>
                          <td className={cn(cell, "tkd-ink")}>{l.avg == null ? <span className="tkd-ink3">chưa khai NL</span> : formatNumber(l.avg, 2)}</td>
                        </tr>
                      ))}
                  </Fragment>
                );
              })}
            </tbody>
            <tfoot className="sticky bottom-0" style={{ background: dark ? "#14102e" : "#ffffff" }}>
              <tr className="border-t font-bold tkd-ink" style={{ borderColor: "var(--row-border)" }}>
                <td className="px-1.5 py-1">Cộng ({withFuel.length}/{lines.length} {noun} có NL)</td>
                <td className="px-1.5 py-1 text-right">{formatNumber(sumL, 0)}</td>
                <td className="px-1.5 py-1 text-right">{formatNumber(sumB, 1)}</td>
                <td className="px-1.5 py-1 text-right">{sumB > 0 ? formatNumber((sumL * per) / sumB, 2) : "—"}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
    </div>,
    document.body,
  );
}

function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn("flex flex-col gap-0.5 min-w-0", className)}>
      <span className="tkd-kicker !text-[9px]">{label}</span>
      {children}
    </label>
  );
}

/* ───────────────────────── Kim cương 3D ───────────────────────── */

// Khối lưỡng tháp lục giác: đáy 6 cạnh bán kính R, chóp trên cao HT (dài như ảnh mẫu), chóp dưới cao HB
const N = 6;
const R = 96;
const HT = 212;
const HB = 112;
const SIDE = 2 * R * Math.sin(Math.PI / N);
const APO = R * Math.cos(Math.PI / N);
const LT = Math.hypot(HT, APO);
const LB = Math.hypot(HB, APO);
const AT = (Math.atan(APO / HT) * 180) / Math.PI;
const AB = (Math.atan(APO / HB) * 180) / Math.PI;
const FACE_LIGHT = [1.12, 0.95, 0.8, 0.7, 0.82, 1];

function Crystal({ zoom = 1 }: { zoom?: number }) {
  const ks = Array.from({ length: N }, (_, k) => k);
  // đỉnh: chóp trên, chóp dưới, 6 góc đáy (góc nằm giữa hai mặt kề nhau)
  const nodes: [number, number, number][] = [
    [0, -HT, 0],
    [0, HB, 0],
    ...ks.map((k): [number, number, number] => {
      const t = ((k * 360) / N + 180 / N) * (Math.PI / 180);
      return [R * Math.sin(t), 0, R * Math.cos(t)];
    }),
  ];
  return (
    <div className="tkd-crystal-wrap" aria-hidden="true" style={{ transform: `scale(${zoom})`, transformOrigin: "50% 56%" }}>
      <div className="tkd-orbit tkd-orbit-a" />
      <div className="tkd-orbit tkd-orbit-b" />
      <div className="tkd-crystal">
        {ks.map((k) => (
          <div
            key={`t${k}`}
            className="tkd-face tkd-face-top"
            style={{
              width: SIDE,
              height: LT,
              left: -SIDE / 2,
              top: -LT,
              transform: `rotateY(${(k * 360) / N}deg) translateZ(${APO}px) rotateX(${AT}deg)`,
              backgroundImage: `url(${k % 2 ? moong2 : moong1})`,
              filter: `brightness(${FACE_LIGHT[k]})`,
            }}
          >
            <FaceEdge points="50,0 100,100 0,100" />
          </div>
        ))}
        {ks.map((k) => (
          <div
            key={`b${k}`}
            className="tkd-face tkd-face-bottom"
            style={{
              width: SIDE,
              height: LB,
              left: -SIDE / 2,
              top: 0,
              transform: `rotateY(${(k * 360) / N}deg) translateZ(${APO}px) rotateX(${-AB}deg)`,
              backgroundImage: `url(${k % 2 ? moong1 : moong2})`,
              filter: `brightness(${FACE_LIGHT[k] * 0.8})`,
            }}
          >
            <FaceEdge points="0,0 100,0 50,100" />
          </div>
        ))}
        {nodes.map(([x, y, z], i) => (
          <div key={`n${i}`} className="tkd-node" style={{ transform: `translate3d(${x}px, ${y}px, ${z}px)` }}>
            <i />
          </div>
        ))}
      </div>
      <div className="tkd-base" />
    </div>
  );
}

function FaceEdge({ points }: { points: string }) {
  return (
    <svg className="tkd-face-edge" viewBox="0 0 100 100" preserveAspectRatio="none">
      <polygon points={points} fill="none" strokeWidth={1.6} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

interface StageProps {
  summary: ReturnType<typeof summarize>;
  shifts: string[];
  metricKey: string;
  onPick: (k: string) => void;
  rangeLabel: string;
  colorOf: (key: string) => string;
  totalTrips: number;
  rowCount: number;
  chart: React.ReactNode;
}

/** Bên trái: tấm 3D bảng sản lượng + biểu đồ lũy kế; bên phải: kim cương. SVG phủ trên vẽ đường chấm tròn kim cương → dòng bảng. */
function CrystalStage({ summary, shifts, metricKey, onPick, rangeLabel, colorOf, totalTrips, rowCount, chart }: StageProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [geo, setGeo] = useState<{ w: number; h: number; ax: number; ay: number; ends: { x: number; y: number }[] } | null>(null);
  // kim cương thu nhỏ theo khung (màn thấp / hẹp) để không bị cắt hay đè lên thẻ phía trên
  const [zoom, setZoom] = useState(1);

  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    const stage = stageRef.current;
    if (!wrap || !stage) return;
    const measure = () => {
      const wr = wrap.getBoundingClientRect();
      const sr = stage.getBoundingClientRect();
      const ends = rowRefs.current.map((el) => {
        const r = el?.getBoundingClientRect();
        return r ? { x: r.right - wr.left, y: r.top - wr.top + r.height / 2 } : { x: 0, y: 0 };
      });
      // chỉ vẽ đường khi tấm bảng nằm BÊN TRÁI kim cương (màn hình hẹp: xếp dọc → không vẽ)
      const side = ends.length > 0 && ends[0].x < sr.left - wr.left + 4;
      setZoom(Math.max(0.42, Math.min(1, ((0.56 * sr.height - 24) / 212) * 0.97, (0.44 * sr.height) / 190, sr.width / 500)));
      const cx = sr.left - wr.left + sr.width / 2;
      const cy = sr.top - wr.top + sr.height * 0.56; // = top của .tkd-crystal (dashboard3d.css)
      setGeo(side ? { w: wr.width, h: wr.height, ax: cx - 78, ay: cy - 10, ends } : null);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(wrap);
    ro.observe(stage);
    // tấm bảng nghiêng có hiệu ứng chuyển (transition) → đo lại khi chuyển xong
    wrap.addEventListener("transitionend", measure);
    return () => {
      ro.disconnect();
      wrap.removeEventListener("transitionend", measure);
    };
  }, [summary.length, shifts.length]);

  // khuôn cột: Chỉ tiêu | Ca… | Tổng (không có ca nào thì bỏ hẳn phần Ca — repeat(0, …) không hợp lệ)
  const cols = `minmax(0,1fr)${shifts.length ? ` repeat(${shifts.length}, 72px)` : ""} 104px`;

  return (
    <section
      ref={wrapRef}
      className="tkd-main relative grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,7fr)_minmax(280px,4fr)] gap-4 lg:flex-1 lg:min-h-0"
    >
      <div className="flex flex-col gap-3 lg:gap-2 min-w-0 lg:min-h-0">
        <div className="tkd-tilt-wrap min-w-0 relative z-[1] shrink-0 lg:shrink lg:min-h-0 lg:flex lg:flex-col">
          <div className="tkd-tilt lg:flex-1 lg:min-h-0">
            <div className="tkd-panel overflow-hidden lg:h-full lg:flex lg:flex-col">
              <div className="tkd-window-bar !py-1.5">
                <span className="tkd-kicker !text-[10px]">◆ SẢN LƯỢNG · {rangeLabel}</span>
                <span className="tkd-kicker !text-[10px] tkd-ink3">bấm dòng → biểu đồ</span>
              </div>
              <div className="px-3 py-2 overflow-x-auto lg:flex-1 lg:min-h-0 lg:flex lg:flex-col">
                <div className="min-w-[420px] lg:flex-1 lg:min-h-0 lg:flex lg:flex-col">
                  <div className="grid text-[11px] tkd-ink3 px-3 pb-1" style={{ gridTemplateColumns: cols }}>
                    <span>&gt; Chỉ tiêu</span>
                    {shifts.map((s) => (
                      <span key={s} className="text-right">Ca {s}</span>
                    ))}
                    <span className="text-right">Tổng</span>
                  </div>
                  <div className="space-y-1 lg:space-y-0 lg:gap-1 lg:flex-1 lg:min-h-0 lg:flex lg:flex-col" role="radiogroup" aria-label="Chọn chỉ tiêu cho biểu đồ">
                    {summary.map((s, i) => {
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
                          className={cn("tkd-row grid items-center px-3 py-1.5 lg:py-0.5 lg:flex-[1_1_34px] lg:min-h-[22px] cursor-pointer", active && "is-active")}
                          style={{ gridTemplateColumns: cols, "--c": colorOf(s.metric.key) } as React.CSSProperties}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <span className="tkd-dot" />
                            <span className="truncate tkd-ink">{s.metric.label}</span>
                            <span className="text-[11px] tkd-ink3 shrink-0">({s.metric.unit})</span>
                          </span>
                          {shifts.map((sh) => (
                            <span key={sh} className="text-right tabular-nums text-xs tkd-ink2">{formatNumber(s.byShift[sh] ?? 0, s.metric.scale)}</span>
                          ))}
                          <span className="text-right tabular-nums font-bold tkd-ink">{formatNumber(s.total, s.metric.scale)}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        {chart}
      </div>

      <div ref={stageRef} className="tkd-stage min-h-[420px] lg:min-h-0">
        <Crystal zoom={zoom} />
        <span className="tkd-tag" style={{ left: "6%", top: "6%" }}>moong-cao-son</span>
        <span className="tkd-tag" style={{ right: "2%", top: "26%" }}>
          {formatNumber(totalTrips, 0)} chuyến{rowCount ? "" : " · chưa có số liệu"}
        </span>
        <span className="tkd-tag" style={{ left: "8%", bottom: "6%" }}>{rangeLabel}</span>
      </div>

      {geo && (
        <svg className="tkd-links pointer-events-none absolute inset-0" width={geo.w} height={geo.h} aria-hidden="true">
          {geo.ends.map((e, i) => {
            const dx = Math.max(40, (geo.ax - e.x) / 2);
            // chạy TỪ kim cương RA dòng bảng (dữ liệu "truyền" sang bảng)
            const d = `M ${geo.ax} ${geo.ay} C ${geo.ax - dx} ${geo.ay}, ${e.x + dx} ${e.y}, ${e.x} ${e.y}`;
            const c = colorOf(summary[i]?.metric.key ?? "");
            return (
              <g key={i}>
                <path d={d} className="tkd-link" stroke={c} />
                <circle r={3.6} fill={c} className="tkd-packet">
                  <animateMotion dur="2.6s" repeatCount="indefinite" begin={`${i * 0.35}s`} path={d} />
                </circle>
                <circle cx={e.x} cy={e.y} r={4} fill="var(--surface-gap)" stroke={c} strokeWidth={2} />
              </g>
            );
          })}
          <circle cx={geo.ax} cy={geo.ay} r={6} className="tkd-hub" />
        </svg>
      )}
    </section>
  );
}
