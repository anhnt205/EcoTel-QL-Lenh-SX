import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Moon, RefreshCw, Sun } from "lucide-react";
import { DatePickerString } from "@/components/common/DatePickerString";
import { conveyorService } from "../../report/conveyor/conveyorService";
import { buildChiTieuSheet, fmtQty, mergeLayout, tripDims, type ChiTieuSheet, type Line, type TargetRow, type Top } from "../../report/conveyor/chiTieuLogic";
import { NO_HIDDEN } from "../../report/conveyor/conveyorLogic";
import { fmt, productionDay, shiftIsoDay } from "./boardMath";

/**
 * BẢNG THỐNG KÊ SẢN LƯỢNG — tab thứ hai của Dashboard. 2026-12-20 (chủ dự án: "Bảng điều hành lấy theo thông tin ở bảng
 * [Các chỉ tiêu khối lượng thực hiện]… thiết kế lại như này, lấy thông tin từ báo cáo này lên; các trường lọc giữ nguyên"):
 * hiện ĐÚNG bảng của báo cáo «Các chỉ tiêu khối lượng thực hiện» (cùng số liệu, cùng cấu trúc dòng / cột đã lưu của báo cáo) cho khoảng
 * ngày chọn, vẽ đúng như biểu mẫu (tiêu đề giữa, lưới kẻ, nhóm cột Bốc xúc / Vận chuyển); các ô lọc cũ (Từ – Đến, Ca, Đơn vị, Số máy,
 * Số xe, Tìm kiếm) áp lên số liệu trước khi cộng. Cột = đúng cột đã lưu của báo cáo (muốn bớt cột thì sửa ở báo cáo).
 * Số liệu = kết quả tính sản lượng (như màn Báo cáo thống kê) → cần quyền xem mục Báo cáo; chia theo Ca / Số máy / Số xe chỉ gọi máy
 * chủ gộp thêm khi người dùng thật sự lọc theo trường đó (PERFORMANCE_CONVENTIONS).
 */

const REPORT_KEY = "chi-tieu";
const THEME_KEY = "tk.dashboard.theme";
const SANS = '"Inter","Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif';
const SHIFT_OPTIONS: [string, string][] = [["", "Tất cả"], ["1", "Ca 1"], ["2", "Ca 2"], ["3", "Ca 3"]];
const MAX_DAYS = 366;
const EMPTY_ROWS: TargetRow[] = [];

interface Palette {
  dark: boolean;
  accent: string;
  ink: string;
  soft: string;
  muted: string;
  track: string;
  hudBg: string;
  hudBorder: string;
  panelBg: string;
  cardSolid: string;
  cardBorder: string;
  centerBig: string;
  warn: string;
  land: string;
  coal: string;
  rowLine: string;
  headBg: string;
  nodeBg: string;
}

// Màu theo ĐÚNG tab Dashboard (dashboard3d.css + METRIC_STYLE của ProductionDashboardPage) — 2026-12-19, chủ dự án: "Nền
// giống dashboard": tím chủ đạo, khung trắng viền tím nhạt; Đất = màu thẻ "Tổng m3" (xanh), Than = màu thẻ "Than" (cam).
const DARK: Palette = {
  dark: true,
  accent: "#9085e9",
  ink: "#f1efff",
  soft: "#c3bde6",
  muted: "#8d88b3",
  track: "rgba(40,32,90,0.6)",
  hudBg: "rgba(10,8,28,0.85)",
  hudBorder: "rgba(146,128,255,0.18)",
  panelBg: "rgba(14,11,36,0.92)",
  cardSolid: "rgba(22,18,52,0.96)",
  cardBorder: "rgba(146,128,255,0.3)",
  centerBig: "#b9adff",
  warn: "#ff6b6b",
  land: "#3987e5",
  coal: "#d95926",
  rowLine: "rgba(146,128,255,0.1)",
  headBg: "rgba(14,11,36,0.97)",
  nodeBg: "rgba(30,24,66,0.97)",
};

const LIGHT: Palette = {
  dark: false,
  accent: "#6250d6",
  ink: "#15123a",
  soft: "#4c4870",
  muted: "#8a87a8",
  track: "#eeebff",
  hudBg: "rgba(255,255,255,0.92)",
  hudBorder: "rgba(98,80,214,0.14)",
  panelBg: "#ffffff",
  cardSolid: "#ffffff",
  cardBorder: "rgba(98,80,214,0.18)",
  centerBig: "#6250d6",
  warn: "#e5483d",
  land: "#2a78d6",
  coal: "#eb6834",
  rowLine: "rgba(98,80,214,0.08)",
  headBg: "rgba(247,246,255,0.98)",
  nodeBg: "rgba(238,235,255,0.98)",
};

const PaletteCtx = React.createContext<Palette>(DARK);
const usePalette = () => React.useContext(PaletteCtx);

const loadDark = () => {
  try {
    return localStorage.getItem(THEME_KEY) === "dark"; // mặc định nền sáng như tab Dashboard
  } catch {
    return false;
  }
};

/** Chiều cao còn lại của cửa sổ tính từ mép trên của khung → cả bảng vừa đúng một màn hình (như tab Dashboard). */
function useFitHeight(ref: React.RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const apply = () => {
      const top = el.getBoundingClientRect().top + window.scrollY;
      el.style.height = `${Math.max(560, Math.floor(window.innerHeight - top))}px`;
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


const dmy = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const firstOfMonth = (iso: string) => `${iso.slice(0, 8)}01`;
const lastOfMonth = (iso: string) => {
  const [y, m] = iso.split("-").map(Number);
  return `${y}-${String(m).padStart(2, "0")}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`;
};
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
const byCodeNat = (a: string, b: string) => a.localeCompare(b, "vi", { numeric: true });

/** Giá trị gõ vào ô chỉ gửi đi lọc sau khi người dùng ngừng gõ một chút. */
function useDebounced<T>(value: T, ms = 400): T {
  const [v, setV] = useState(value);
  React.useEffect(() => {
    const id = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(id);
  }, [value, ms]);
  return v;
}

const hud = (p: Palette): React.CSSProperties => ({
  background: p.hudBg,
  border: `1px solid ${p.hudBorder}`,
  borderRadius: 8,
  backdropFilter: "blur(6px)",
  color: p.ink,
});

/** Khung khối = khung `.tkd-panel` của tab Dashboard (nền trắng / tím đậm, viền tím nhạt, bóng tím mờ). */
const slab = (p: Palette): React.CSSProperties => {
  return {
    position: "relative",
    flex: "1 1 auto",
    minWidth: 0,
    minHeight: 0,
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
    borderRadius: 14,
    background: p.dark ? "linear-gradient(160deg, rgba(30,24,66,0.82), rgba(12,10,32,0.9))" : "rgba(255,255,255,0.92)",
    border: `1px solid ${p.cardBorder}`,
    boxShadow: p.dark ? "0 18px 40px rgba(0,0,0,0.45)" : "0 18px 40px rgba(40,30,110,0.12), 0 2px 6px rgba(40,30,110,0.06)",
    contain: "layout paint",
  };
};

/**
 * Nền cả trang = ĐÚNG nền của tab Dashboard (2026-12-19, chủ dự án: "Để nền giống dashboard nhé"): lưới ô vuông 32px tím mờ +
 * hai quầng sáng tím / xanh — cùng giá trị với `.tkd-root` / `.tkd-root.is-dark` trong dashboard3d.css.
 */
function Backdrop() {
  const p = usePalette();
  const c = p.dark
    ? { bg: "#07051a", line: "rgba(148,130,255,0.05)", a: "rgba(124,92,255,0.2)", b: "rgba(57,135,229,0.12)" }
    : { bg: "#f6f7fb", line: "rgba(98,80,214,0.06)", a: "rgba(98,80,214,0.1)", b: "rgba(42,120,214,0.08)" };
  return (
    <div
      aria-hidden
      style={{
        position: "absolute",
        inset: 0,
        zIndex: -1,
        background: [
          `radial-gradient(1000px 520px at 70% 35%, ${c.a}, transparent 60%)`,
          `radial-gradient(800px 420px at 15% 10%, ${c.b}, transparent 60%)`,
          `linear-gradient(${c.line} 1px, transparent 1px) 0 0 / 32px 32px`,
          `linear-gradient(90deg, ${c.line} 1px, transparent 1px) 0 0 / 32px 32px`,
          c.bg,
        ].join(", "),
      }}
    />
  );
}

export default function TargetBoardPage() {
  const rootRef = useRef<HTMLDivElement>(null);
  useFitHeight(rootRef);
  const [dark, setDark] = useState(loadDark);
  const p = dark ? DARK : LIGHT;
  const toggleTheme = () =>
    setDark((d) => {
      try {
        localStorage.setItem(THEME_KEY, d ? "light" : "dark");
      } catch {
        /* trình duyệt chặn lưu — bỏ qua */
      }
      return !d;
    });

  // mặc định: từ đầu tháng đến nay (báo cáo chỉ tiêu theo tháng; một ngày thường còn quá ít số liệu)
  const [from, setFromRaw] = useState(() => firstOfMonth(productionDay()));
  const [to, setToRaw] = useState(() => productionDay());
  const [shift, setShift] = useState("");
  const [unit, setUnit] = useState("");
  const [machineQ, setMachineQ] = useState("");
  const [vehicleQ, setVehicleQ] = useState("");
  const [q, setQ] = useState("");
  const setRange = (f: string, t: string) => {
    setFromRaw(f);
    setToRaw(t);
  };
  const span = from && to ? daysBetween(from, to) + 1 : 0;
  const rangeError = !from || !to ? "Chọn Từ ngày và Đến ngày." : span < 1 ? "Từ ngày phải trước hoặc bằng Đến ngày." : span > MAX_DAYS ? `Chỉ xem tối đa ${MAX_DAYS} ngày một lần.` : null;

  const dMachine = useDebounced(machineQ.trim().toLowerCase());
  const dVehicle = useDebounced(vehicleQ.trim().toLowerCase());
  const dNeedle = useDebounced(q.trim().toLowerCase());

  // cấu trúc dòng / cột đã lưu của báo cáo (tháng của "Đến ngày"); chưa lưu thì dùng mẫu mặc định
  const period = to.slice(0, 7);
  const saved = useQuery({ queryKey: ["report-documents", REPORT_KEY, "doc", period], queryFn: () => conveyorService.document(REPORT_KEY, period), staleTime: 60_000, retry: 1 });
  const savedDoc = saved.data?.data as { layout?: unknown; rules?: unknown } | null | undefined;
  const layoutParam = savedDoc?.layout ?? savedDoc?.rules;
  const settled = saved.isSuccess || saved.isError;

  // máy chủ chỉ gộp thêm Ca / Máy xúc / Số xe khi cần (bố cục báo cáo dùng hoặc người dùng đang lọc theo)
  const dims = useMemo(() => {
    const set = new Set<string>(tripDims(mergeLayout(layoutParam, layoutParam)));
    if (shift) set.add("shift");
    if (dMachine || dNeedle) set.add("excavator");
    if (dVehicle || dNeedle) set.add("vehicle");
    return [...set].sort();
  }, [layoutParam, shift, dMachine, dVehicle, dNeedle]);

  const data = useQuery<TargetRow[]>({
    queryKey: ["target-board", from, to, dims.join(",")],
    queryFn: () => conveyorService.targetRowsRange(from, to, dims),
    enabled: !rangeError && settled,
    placeholderData: (prev) => prev,
    refetchInterval: to >= productionDay() ? 180_000 : false, // chỉ khoảng có hôm nay mới tự làm mới (3 phút); khoảng đã qua không đổi
    refetchIntervalInBackground: false,
    retry: 1,
  });
  const allRows = data.data;

  const baseRows = allRows ?? EMPTY_ROWS;
  const unitOptions = useMemo(() => [...new Set(baseRows.flatMap((r) => [r.excavatorUnit, r.vehicleUnit]).filter((u): u is string => !!u))].sort(byCodeNat), [baseRows]);
  const machineOptions = useMemo(() => [...new Set(baseRows.map((r) => r.extra?.excavator).filter((u): u is string => !!u))].sort(byCodeNat), [baseRows]);
  const vehicleOptions = useMemo(() => [...new Set(baseRows.map((r) => r.extra?.vehicle).filter((u): u is string => !!u))].sort(byCodeNat), [baseRows]);

  const rows = useMemo(() => {
    const has = (x: string | null | undefined, n: string) => (x ?? "").toLowerCase().includes(n);
    return baseRows.filter((r) => {
      if (unit && r.excavatorUnit !== unit && r.vehicleUnit !== unit) return false;
      if (shift && r.extra?.shift !== shift) return false;
      if (dMachine && !has(r.extra?.excavator, dMachine)) return false;
      if (dVehicle && !has(r.extra?.vehicle, dVehicle)) return false;
      if (dNeedle && ![r.extra?.excavator, r.extra?.vehicle, r.loadingPoint, r.unloadingPoint, r.area, r.cargo, r.excavatorUnit, r.vehicleUnit].some((x) => has(x, dNeedle))) return false;
      return true;
    });
  }, [baseRows, unit, shift, dMachine, dVehicle, dNeedle]);

  // vừa đổi bộ lọc cần thêm trường (Ca / Số máy / Số xe) mà dữ liệu cũ chưa có trường đó → chờ dữ liệu mới, tránh lọc nhầm ra bảng trống
  const waitingDims = data.isPlaceholderData && !!(shift || dMachine || dVehicle || dNeedle);
  const sheet = useMemo(() => buildChiTieuSheet(rows, NO_HIDDEN, layoutParam, layoutParam), [rows, layoutParam]);
  const totalId = sheet.tops.find((t) => t.kind === "total")?.id;
  const kpi = (id: string): number | null => {
    const v = totalId ? sheet.lines.find((l) => l.id === id)?.calc[totalId] : null;
    return typeof v === "number" ? v : null;
  };
  const trips = rows.reduce((a, r) => a + (r.trips || 0), 0);

  const today = productionDay();
  const isToday = from === today && to === today;
  const isMonth = from === firstOfMonth(today) && to === today;
  const wholeMonth = from === firstOfMonth(from) && to === lastOfMonth(from);
  const periodText = wholeMonth ? `Tháng ${Number(from.slice(5, 7))} năm ${from.slice(0, 4)}` : `Từ ${dmy(from)} đến ${dmy(to)}`;

  const control: React.CSSProperties = { ...hud(p), background: p.panelBg, height: 34, display: "flex", alignItems: "center", fontFamily: SANS, fontSize: 13, color: p.ink };
  const chip = (label: string, value: string, color?: string, title?: string) => (
    <div
      key={label}
      title={title}
      style={{
        ...hud(p),
        background: p.panelBg,
        padding: "4px 9px",
        display: "flex",
        alignItems: "baseline",
        gap: 5,
        whiteSpace: "nowrap",
        borderRadius: 10,
        boxShadow: p.dark ? "0 8px 18px rgba(0,0,0,.45)" : "0 6px 14px rgba(40,30,110,.1), 0 1px 3px rgba(40,30,110,.06)",
      }}
    >
      <span style={{ fontFamily: SANS, fontSize: 11, color: color ?? p.muted, fontWeight: color ? 700 : 400 }}>{label}</span>
      <span style={{ fontFamily: SANS, fontWeight: 800, fontSize: 15, color: p.ink }}>{value}</span>
    </div>
  );
  const iconBtn: React.CSSProperties = { background: "none", border: 0, padding: 4, cursor: "pointer", color: p.ink, display: "flex" };
  const pickerCls = "h-7 w-[118px] justify-start border-0 bg-transparent px-1 text-[13px] font-normal shadow-none hover:bg-transparent";
  const quick = (active: boolean): React.CSSProperties => ({
    ...control,
    padding: "0 11px",
    cursor: "pointer",
    fontWeight: 700,
    color: active ? "#fff" : p.accent,
    background: active ? p.accent : p.panelBg,
    borderColor: active ? p.accent : p.hudBorder,
  });
  const shiftChip = (id: string): React.CSSProperties => {
    const on = shift === id;
    return { ...control, padding: "0 11px", cursor: "pointer", fontWeight: 700, color: on ? "#fff" : p.soft, background: on ? p.accent : p.panelBg, borderColor: on ? p.accent : p.hudBorder };
  };
  const status = (data.error as { response?: { status?: number } } | null)?.response?.status;

  return (
    <PaletteCtx.Provider value={p}>
      <div
        ref={rootRef}
        aria-busy={data.isFetching}
        style={{ position: "relative", isolation: "isolate", display: "flex", flexDirection: "column", gap: 8, padding: 6, minHeight: 560, minWidth: 0, maxWidth: "100%", overflowX: "hidden", fontFamily: SANS, background: p.dark ? "#07051a" : "#f6f7fb" }}
      >
        <Backdrop />

        {/* Thanh điều khiển — giữ nguyên các ô lọc */}
        <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 8, flex: "none" }}>
          <div style={{ ...control, padding: "0 8px", gap: 4 }}>
            <button type="button" style={iconBtn} onClick={() => setRange(shiftIsoDay(from, -1), shiftIsoDay(to, -1))} aria-label="Lùi một ngày">
              <ChevronLeft size={16} />
            </button>
            <span style={{ fontSize: 12, color: p.muted }}>Thời gian bắt đầu</span>
            <DatePickerString value={from} onChange={(v) => setRange(v, v > to ? v : to)} className={pickerCls} />
            <span style={{ fontSize: 12, color: p.muted }}>Thời gian kết thúc</span>
            <DatePickerString value={to} onChange={(v) => setRange(v < from ? v : from, v)} className={pickerCls} />
            <button type="button" style={iconBtn} onClick={() => setRange(shiftIsoDay(from, 1), shiftIsoDay(to, 1))} aria-label="Tiến một ngày">
              <ChevronRight size={16} />
            </button>
          </div>
          <button type="button" style={quick(isToday)} onClick={() => setRange(today, today)}>
            Hôm nay
          </button>
          <button type="button" style={quick(isMonth)} onClick={() => setRange(firstOfMonth(today), today)} title="Từ đầu tháng đến hôm nay">
            Tháng này
          </button>
          <div style={{ display: "flex", gap: 4 }} role="radiogroup" aria-label="Ca">
            {SHIFT_OPTIONS.map(([id, label]) => (
              <button key={id || "all"} type="button" role="radio" aria-checked={shift === id} style={shiftChip(id)} onClick={() => setShift(id)}>
                {label}
              </button>
            ))}
          </div>
          <select value={unit} onChange={(ev) => setUnit(ev.target.value)} aria-label="Đơn vị" style={{ ...control, padding: "0 8px", minWidth: 150, colorScheme: p.dark ? "dark" : "light" }}>
            <option value="">Tất cả đơn vị</option>
            {unitOptions.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <input list="board-machines" placeholder="Số máy" value={machineQ} onChange={(ev) => setMachineQ(ev.target.value)} aria-label="Lọc theo số máy" style={{ ...control, padding: "0 10px", width: 110, outline: "none" }} />
          <datalist id="board-machines">
            {machineOptions.map((o) => (
              <option key={o} value={o} />
            ))}
          </datalist>
          <input list="board-vehicles" placeholder="Số xe" value={vehicleQ} onChange={(ev) => setVehicleQ(ev.target.value)} aria-label="Lọc theo số xe" style={{ ...control, padding: "0 10px", width: 100, outline: "none" }} />
          <datalist id="board-vehicles">
            {vehicleOptions.map((o) => (
              <option key={o} value={o} />
            ))}
          </datalist>
          <input
            placeholder="Tìm máy xúc, xe, tầng xúc, nơi nhận / dỡ…"
            value={q}
            onChange={(ev) => setQ(ev.target.value)}
            style={{ ...control, padding: "0 10px", minWidth: 150, flex: "1 1 160px", maxWidth: 300, outline: "none" }}
          />
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginLeft: "auto", flexWrap: "wrap", justifyContent: "flex-end" }}>
            {chip("Chuyến", fmt(trips, 0), undefined, "Tổng số chuyến trong bảng (kết quả tính sản lượng)")}
            {chip("Đất", kpi("dat") === null ? "—" : `${fmt(kpi("dat") ?? 0, 0)} m³`, p.land, "Đất đá bốc xúc (dòng II của bảng)")}
            {chip("Than", kpi("than") === null ? "—" : `${fmt(kpi("than") ?? 0, 0)} tấn`, p.coal, "Than nguyên khai vỉa (dòng I của bảng)")}
            {chip("Vận chuyển", kpi("B") === null ? "—" : `${fmt(kpi("B") ?? 0, 0)} Tkm`, p.accent, "Tổng Tkm vận chuyển (dòng B của bảng)")}
            <button
              type="button"
              onClick={() => void data.refetch()}
              disabled={data.isFetching || !!rangeError}
              aria-label="Làm mới"
              title="Làm mới (tự làm mới mỗi phút)"
              style={{ ...iconBtn, color: p.accent }}
            >
              <RefreshCw size={17} className={data.isFetching ? "animate-spin" : undefined} />
            </button>
            <button type="button" onClick={toggleTheme} aria-label="Đổi nền sáng / tối" title="Đổi nền sáng / tối" style={{ ...iconBtn, color: p.accent }}>
              {p.dark ? <Sun size={17} /> : <Moon size={17} />}
            </button>
          </div>
        </div>

        {rangeError && <div style={{ fontSize: 12.5, color: p.warn, flex: "none", paddingLeft: 4 }}>{rangeError}</div>}
        {data.isError && !allRows && (
          <div style={{ fontSize: 13, color: p.warn, flex: "none", paddingLeft: 4 }}>
            {status === 403 ? "Bạn chưa có quyền xem mục Báo cáo nên chưa lấy được số liệu bảng này." : "Không tải được số liệu của báo cáo."}
          </div>
        )}

        <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
          <div style={slab(p)}>
            <div style={{ flex: "none", padding: "10px 12px 8px", textAlign: "center", background: p.cardSolid, borderBottom: `2px solid ${p.accent}` }}>
              <div style={{ fontWeight: 800, fontSize: 16, letterSpacing: ".06em", textTransform: "uppercase", color: p.ink }}>Báo cáo các chỉ tiêu khối lượng thực hiện</div>
              <div style={{ fontWeight: 700, fontSize: 13, textTransform: "uppercase", color: p.soft, marginTop: 2 }}>
                {periodText}
                {sheet.pending > 0 && <span style={{ color: p.warn, textTransform: "none", fontWeight: 600 }}> · {fmt(sheet.pending, 0)} chuyến chưa tính được</span>}
              </div>
            </div>
            <BoardTable sheet={sheet} loading={data.isLoading || (!settled && !allRows) || waitingDims} empty={!!allRows && !waitingDims && rows.length === 0} />
          </div>
        </div>
      </div>
    </PaletteCtx.Provider>
  );
}

/**
 * Bảng chỉ tiêu: dòng chỉ tiêu × cột đã lưu của báo cáo, ĐÚNG thứ tự cột như tờ báo cáo (TT, Nội dung, ĐVT, Tổng cộng / công thức, nhóm cột,
 * Ghi chú, chữ tự nhập) — vẽ theo kiểu Dashboard, lưới kẻ như biểu mẫu; thu nhỏ vừa khung (không cuộn ngang).
 */
function BoardTable({ sheet, loading, empty }: { sheet: ChiTieuSheet; loading: boolean; empty: boolean }) {
  const p = usePalette();
  const tops = sheet.tops;
  const widthOf = (t: Top) => (t.kind === "group" ? t.span * 76 : t.kind === "tt" ? 44 : t.kind === "label" ? 236 : t.kind === "unit" ? 54 : t.kind === "note" ? 190 : t.kind === "text" ? 120 : 104);
  const natural = tops.reduce((w, t) => w + widthOf(t), 0);
  const frame = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  useLayoutEffect(() => {
    const el = frame.current;
    if (!el) return;
    const fit = () => el.clientWidth && setZoom(Math.max(0.5, Math.min(1.25, el.clientWidth / natural)));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [natural]);

  const unitColor = (u: string) => (u === "M3" ? p.land : u === "Tấn" ? p.coal : /^tkm$/i.test(u) ? p.accent : u === "Km" ? p.muted : undefined);
  const grid = p.dark ? "rgba(146,128,255,.32)" : "rgba(60,50,120,.28)"; // lưới kẻ như biểu mẫu
  const th: React.CSSProperties = { padding: "6px 6px", textAlign: "center", fontWeight: 800, fontSize: 12.5, color: p.ink, whiteSpace: "nowrap", background: p.headBg, borderRight: `1px solid ${grid}`, borderBottom: `1px solid ${grid}`, position: "sticky", zIndex: 2 };
  const td: React.CSSProperties = { padding: "4px 7px", borderRight: `1px solid ${grid}`, borderBottom: `1px solid ${grid}`, fontSize: 13, whiteSpace: "nowrap" };
  const num = (l: Line, v: number | null | "ERR" | undefined, bold?: boolean) =>
    v === "ERR" ? <span style={{ color: p.warn }}>#LỖI</span> : <span style={{ fontWeight: bold ? 800 : 500, color: unitColor(l.unit) }}>{fmtQty(typeof v === "number" ? v : null, l.unit)}</span>;
  const groupTops = tops.filter((t) => t.kind === "group");

  return (
    <div ref={frame} style={{ flex: 1, minHeight: 0, minWidth: 0, overflowY: "auto", overflowX: "hidden" }}>
      {loading && <div style={{ fontSize: 13, color: p.muted, padding: 16 }}>Đang tải…</div>}
      {!loading && empty && <div style={{ fontSize: 13, color: p.muted, padding: "10px 14px" }}>Chưa có kết quả tính sản lượng trong khoảng ngày / bộ lọc này.</div>}
      <table style={{ width: natural, zoom, borderCollapse: "separate", borderSpacing: 0, tableLayout: "fixed", fontVariantNumeric: "tabular-nums", color: p.ink, borderTop: `1px solid ${grid}`, borderLeft: `1px solid ${grid}`, opacity: loading ? 0.45 : 1 }}>
        <colgroup>
          {tops.flatMap((t) => (t.kind === "group" ? sheet.columns.filter((c) => c.group === t.group).map((c) => <col key={c.key} style={{ width: 76 }} />) : [<col key={t.id} style={{ width: widthOf(t) }} />]))}
        </colgroup>
        <thead>
          <tr>
            {tops.map((t) =>
              t.kind === "group" ? (
                <th key={t.id} colSpan={t.span} style={{ ...th, top: 0, color: p.accent, borderBottom: `2px solid ${p.accent}` }}>
                  {t.label}
                </th>
              ) : (
                <th key={t.id} rowSpan={2} style={{ ...th, top: 0, textAlign: t.kind === "label" ? "left" : "center" }}>
                  {t.label}
                </th>
              ),
            )}
          </tr>
          <tr>
            {groupTops.flatMap((t) =>
              sheet.columns
                .filter((c) => c.group === t.group)
                .map((c) => (
                  <th key={c.key} style={{ ...th, top: 30 }}>
                    {c.label}
                  </th>
                )),
            )}
          </tr>
        </thead>
        <tbody>
          {sheet.lines.map((l) => {
            const head = l.kind === "section" || l.level === 0;
            const bg = head ? p.track : undefined;
            return (
              <tr key={l.id} style={{ fontWeight: head ? 800 : 500 }}>
                {tops.map((t) => {
                  switch (t.kind) {
                    case "tt":
                      return <td key={t.id} style={{ ...td, background: bg, textAlign: "center", color: p.muted }}>{l.tt}</td>;
                    case "label":
                      return <td key={t.id} style={{ ...td, background: bg, paddingLeft: 7 + l.level * 14, overflow: "hidden", textOverflow: "ellipsis", color: l.level === 2 ? p.soft : p.ink }} title={l.label}>{l.label}</td>;
                    case "unit":
                      return <td key={t.id} style={{ ...td, background: bg, textAlign: "center", color: p.muted, fontWeight: 600 }}>{l.unit}</td>;
                    case "total":
                    case "formula":
                      return <td key={t.id} style={{ ...td, background: bg, textAlign: "right", fontWeight: 800 }}>{num(l, l.calc[t.id], true)}</td>;
                    case "note":
                      return <td key={t.id} style={{ ...td, background: bg, whiteSpace: "pre-wrap", fontSize: 11, fontWeight: 400, color: p.soft }}>{l.note}</td>;
                    case "text":
                      return <td key={t.id} style={{ ...td, background: bg, whiteSpace: "pre-wrap", fontSize: 11, fontWeight: 400, color: p.soft }}>{l.texts[t.id] ?? ""}</td>;
                    default:
                      return sheet.columns
                        .filter((c) => c.group === t.group)
                        .map((c) => (
                          <td key={c.key} style={{ ...td, background: bg, textAlign: "right" }}>
                            {l.kind !== "section" && c.group === l.group ? num(l, l.values[c.key] ?? null) : ""}
                          </td>
                        ));
                  }
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
