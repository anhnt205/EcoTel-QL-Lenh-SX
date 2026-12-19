import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { Tooltip as TooltipPrimitive } from "radix-ui";
import { ChevronDown, ChevronLeft, ChevronRight, Maximize2, Minimize2, Moon, RefreshCw, Sun } from "lucide-react";
import { productionService } from "../productionService";
import {
  boardTotals,
  coalText,
  fmt,
  groupByUnit,
  landText,
  productionDay,
  searchText,
  shiftIsoDay,
  subgroupByDepartment,
  vehicleTypeRows,
  type BoardData,
  type BoardExcavator,
  type Output,
  type UnitGroup,
  type VehicleTypeRow,
} from "./boardMath";
import imgExcavator from "@/assets/dashboard/board/may-xuc.png";
import imgTruck from "@/assets/dashboard/board/xe-tai.png";

/**
 * BẢNG ĐIỀU HÀNH — tab thứ hai của Dashboard (2026-12-19, chủ dự án: "Lên cho tôi bảng điều hành này ở dashboard (thêm tab)
 * giống bên lệnh. Tuy nhiên dữ liệu thì lấy đúng ở thống kê."). Bố cục chép theo Bảng điều hành bên Lệnh
 * (WebApp/Frontend/src/pages/dashboard/ExcavatorBoard.tsx + BoardPanels.tsx + BoardCard.tsx — bản đó dùng MUI, bản này viết
 * thuần cho Thống kê): hàng trên Máy xúc | Xe vận tải, hàng dưới mỗi đơn vị (Khai thác, Sàng tuyển, Cơ khí…) một khối, rê
 * chuột vào máy → thẻ chi tiết, nút góc khối mở toàn màn hình.
 *
 * Số liệu: GET /production/dispatch-board (DispatchBoardService) — chuyến Nhập liệu Vận tải của một ngày sản xuất, trừ nháp,
 * chưa cần duyệt, cùng cách tính với tab Dashboard. Tự làm mới mỗi phút.
 * Không hiện trạng thái "đang chạy" (chủ dự án: "Không cần chỗ xe đang chạy nhé. Quan trọng là sản lượng và số chuyến") —
 * mọi khối hiện Số chuyến + Đất / Than; màu + khung theo tab Dashboard ("Nền giống dashboard").
 */

const REFRESH_MS = 60_000;
// chung nút sáng / tối với tab Dashboard (2026-12-19, chủ dự án: "Để nền giống dashboard nhé")
const THEME_KEY = "tk.dashboard.theme";
const SANS = '"Inter","Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif';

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

/** Màn rộng (≥1536px, mốc "xl" bên Lệnh): thêm cột thanh tỉ lệ. */
function useWide() {
  const q = "(min-width: 1536px)";
  const [wide, setWide] = useState(() => typeof window !== "undefined" && window.matchMedia(q).matches);
  React.useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setWide(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return wide;
}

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

export default function DispatchBoardPage() {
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

  const [date, setDateRaw] = useState(() => productionDay());
  // Thống kê nhập SAU ca nên hôm nay thường chưa có chuyến: lần mở đầu tiên tự nhảy tới ngày gần nhất có số liệu (một lần;
  // người dùng tự chọn ngày thì không nhảy nữa)
  const autoJump = useRef(true);
  const [jumpedFrom, setJumpedFrom] = useState<string | null>(null);
  const setDate = (v: string | ((d: string) => string)) => {
    autoJump.current = false;
    setJumpedFrom(null);
    setDateRaw(v);
  };
  const [shift, setShift] = useState("");
  const [q, setQ] = useState("");
  const [dept, setDept] = useState("");
  const board = useQuery<BoardData>({
    queryKey: ["dispatch-board", date, shift],
    queryFn: () => productionService.dispatchBoard(date, shift),
    refetchInterval: REFRESH_MS,
    refetchIntervalInBackground: false,
    placeholderData: (prev) => prev,
    retry: 1,
  });
  const data = board.data;
  React.useEffect(() => {
    if (!autoJump.current || !data || data.date !== date) return;
    autoJump.current = false;
    if (data.latestDate && data.latestDate !== date) {
      setJumpedFrom(date);
      setDateRaw(data.latestDate);
    }
  }, [data, date]);

  const depts = useMemo(
    () =>
      [...new Set((data?.excavators ?? []).map((e) => e.department?.code).filter(Boolean) as string[])].sort((a, b) =>
        a.localeCompare(b, "vi", { numeric: true }),
      ),
    [data],
  );
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (data?.excavators ?? []).filter((e) => (!dept || e.department?.code === dept) && (!needle || searchText(e).includes(needle)));
  }, [data, q, dept]);
  const sums = useMemo(() => boardTotals(shown), [shown]);
  const vehicleRows = useMemo(() => vehicleTypeRows(shown), [shown]);
  const groups = useMemo(() => groupByUnit(shown), [shown]);
  const hasKinds = sums.land.cubicMeter + sums.coal.cubicMeter + sums.coal.ton > 0;
  const today = productionDay();

  const control: React.CSSProperties = {
    ...hud(p),
    background: p.panelBg,
    height: 34,
    display: "flex",
    alignItems: "center",
    fontFamily: SANS,
    fontSize: 13,
    color: p.ink,
  };
  const chip = (label: string, value: string, color?: string) => (
    <div
      key={label}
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

  return (
    <PaletteCtx.Provider value={p}>
      <div
        ref={rootRef}
        aria-busy={board.isFetching}
        style={{ position: "relative", isolation: "isolate", display: "flex", flexDirection: "column", gap: 8, padding: 6, minHeight: 560, fontFamily: SANS, background: p.dark ? "#07051a" : "#f6f7fb" }}
      >
        <Backdrop />

        {/* Thanh điều khiển */}
        <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 8, flex: "none" }}>
          <div style={{ ...control, padding: "0 4px" }}>
            <button type="button" style={iconBtn} onClick={() => setDate((d) => shiftIsoDay(d, -1))} aria-label="Ngày trước">
              <ChevronLeft size={16} />
            </button>
            <input
              type="date"
              value={date}
              onChange={(ev) => ev.target.value && setDate(ev.target.value)}
              aria-label="Ngày sản xuất"
              style={{ background: "transparent", border: 0, outline: "none", color: p.ink, fontFamily: SANS, fontSize: 13, width: 130, colorScheme: p.dark ? "dark" : "light" }}
            />
            <button type="button" style={iconBtn} onClick={() => setDate((d) => shiftIsoDay(d, 1))} aria-label="Ngày sau">
              <ChevronRight size={16} />
            </button>
          </div>
          {date !== today && (
            <span onClick={() => setDate(today)} style={{ fontSize: 12, color: p.accent, cursor: "pointer", textDecoration: "underline" }}>
              Hôm nay
            </span>
          )}
          <select
            value={shift}
            onChange={(ev) => setShift(ev.target.value)}
            aria-label="Ca"
            style={{ ...control, padding: "0 8px", minWidth: 96, colorScheme: p.dark ? "dark" : "light" }}
          >
            <option value="">Cả ngày</option>
            <option value="1">Ca 1</option>
            <option value="2">Ca 2</option>
            <option value="3">Ca 3</option>
          </select>
          <select
            value={dept}
            onChange={(ev) => setDept(ev.target.value)}
            aria-label="Đơn vị"
            style={{ ...control, padding: "0 8px", minWidth: 150, colorScheme: p.dark ? "dark" : "light" }}
          >
            <option value="">Tất cả đơn vị</option>
            {depts.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <input
            placeholder="Tìm máy xúc, xe, khu vực xúc, nơi đổ…"
            value={q}
            onChange={(ev) => setQ(ev.target.value)}
            style={{ ...control, padding: "0 10px", minWidth: 150, flex: "1 1 160px", maxWidth: 300, outline: "none" }}
          />
          {/* các ô tổng + nút: một cụm, dồn phải, không tách dòng giữa chừng */}
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginLeft: "auto", flexWrap: "nowrap" }}>
          {chip("Máy xúc", String(shown.length))}
          {chip("Xe VT", String(sums.vehicles))}
          {chip("Chuyến", fmt(sums.trips, 0))}
          {hasKinds ? (
            <>
              {chip("Đất", landText(sums.land), p.land)}
              {chip("Than", coalText(sums.coal), p.coal)}
            </>
          ) : (
            chip("Sản lượng", `${fmt(sums.m3, 0)} m³${sums.ton > 0 ? ` · ${fmt(sums.ton, 0)} tấn` : ""}`)
          )}
          <button
            type="button"
            onClick={() => board.refetch()}
            disabled={board.isFetching}
            aria-label="Làm mới"
            title={data ? `Cập nhật ${new Date(data.generatedAt).toLocaleTimeString("vi-VN")} · tự làm mới mỗi phút` : "Làm mới"}
            style={{ ...iconBtn, color: p.accent }}
          >
            <RefreshCw size={17} className={board.isFetching ? "animate-spin" : undefined} />
          </button>
          <button type="button" onClick={toggleTheme} aria-label="Đổi nền sáng / tối" title="Đổi nền sáng / tối" style={{ ...iconBtn, color: p.accent }}>
            {p.dark ? <Sun size={17} /> : <Moon size={17} />}
          </button>
          </div>
        </div>

        {jumpedFrom && (
          <div style={{ fontSize: 12.5, color: p.accent, flex: "none", paddingLeft: 4 }}>
            Ngày {dmy(jumpedFrom)} chưa có chuyến vận tải nào được nhập — đang xem ngày gần nhất có số liệu ({dmy(date)}).
          </div>
        )}
        {data && (data.noExcavatorTrips > 0 || data.failedTrips > 0) && (
          <div style={{ fontSize: 12, color: p.muted, flex: "none", paddingLeft: 4 }}>
            Nguồn: Nhập liệu Vận tải (đã báo, chưa cần duyệt).
            {data.noExcavatorTrips > 0 && <> {fmt(data.noExcavatorTrips, 0)} chuyến chưa ghi máy xúc — không gắn vào máy nào.</>}
            {data.failedTrips > 0 && <> {fmt(data.failedTrips, 0)} dòng chuyến chưa tính được m³ / tấn (thiếu danh mục) — sản lượng để 0.</>}
          </div>
        )}

        {/* Sàn: cả trang vừa một màn hình, từng khối cuộn trong khung */}
        <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", gap: 10 }}>
          {board.isLoading && <div style={{ fontSize: 13, color: p.muted, padding: 16 }}>Đang tải bảng điều hành…</div>}
          {board.isError && !data && (
            <div style={{ fontSize: 13, color: p.warn, padding: 16 }}>
              Không tải được bảng điều hành:{" "}
              {(board.error as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message ??
                (board.error as Error)?.message}
            </div>
          )}
          {data && shown.length === 0 && (
            <div style={{ fontSize: 13, color: p.muted, padding: 16 }}>
              {data.excavators.length === 0 ? `Ngày ${dmy(date)} chưa có chuyến vận tải nào gắn máy xúc.` : "Không có máy xúc khớp bộ lọc."}
            </div>
          )}
          {data && shown.length > 0 && (
            <>
              {/* Hàng trên: Máy xúc | Xe vận tải — cùng rộng, cùng cao */}
              <div style={{ flex: "1.45 1 0", minHeight: 250, display: "grid", gap: 12, gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }}>
                <ExcavatorPanel rows={shown} land={sums.land} coal={sums.coal} trips={sums.trips} />
                <VehiclePanel rows={vehicleRows} total={sums.vehicles} trips={sums.trips} />
              </div>
              {/* Hàng dưới: mỗi đơn vị một khối, từ trái qua phải */}
              <div
                style={{
                  flex: "1 1 0",
                  minHeight: 190,
                  display: "grid",
                  gap: 12,
                  gridTemplateColumns:
                    groups.length <= 2
                      ? "repeat(2, minmax(0, 1fr))"
                      : groups.length <= 4
                        ? groups.map((g) => `minmax(0, ${1 + Math.min(1, g.excavators.length / 12)}fr)`).join(" ")
                        : "repeat(auto-fit, minmax(min(100%, 300px), 1fr))",
                }}
              >
                {groups.map((g) => (
                  <UnitPanel key={g.key || "none"} group={g} />
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </PaletteCtx.Provider>
  );
}

const dmy = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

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

interface ExpandProps {
  expanded?: boolean;
  onToggle?: () => void;
}

/** Bọc một khối: nút ở góc mở nó ra toàn màn hình (Esc hoặc nút thu nhỏ để đóng). */
function Expandable({ render }: { render: (x: Required<ExpandProps>) => React.ReactNode }) {
  const p = usePalette();
  const [open, setOpen] = useState(false);
  const toggle = React.useCallback(() => setOpen((v) => !v), []);
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  return (
    <>
      {render({ expanded: false, onToggle: toggle })}
      {open &&
        createPortal(
          <PaletteCtx.Provider value={p}>
            <div
              role="dialog"
              aria-modal="true"
              style={{ position: "fixed", inset: 0, zIndex: 1300, background: p.dark ? "#07051a" : "#f6f7fb", padding: 12, display: "flex", flexDirection: "column", fontFamily: SANS }}
            >
              {/* toàn màn hình thì phóng chữ / số lên cho đứng xa vẫn đọc được */}
              <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", zoom: 1.3 }}>{render({ expanded: true, onToggle: toggle })}</div>
            </div>
          </PaletteCtx.Provider>,
          document.body,
        )}
    </>
  );
}

/** Chọn máy để xem chi tiết (khi mở toàn màn hình): mặc định máy đầu tiên. */
function useSelected(list: BoardExcavator[]) {
  const [id, setId] = useState<string | null>(null);
  const selected = list.find((e) => e.id === id) ?? list[0] ?? null;
  return { selected, select: setId };
}

function DetailPane({ e }: { e: BoardExcavator | null }) {
  const p = usePalette();
  return (
    <div style={{ flex: "1 1 0", minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column", padding: 12, borderLeft: `1px solid ${p.hudBorder}` }}>
      {e ? <ExcavatorCard e={e} full /> : <span style={{ color: p.muted, fontSize: 14 }}>Bấm vào một máy để xem chi tiết.</span>}
    </div>
  );
}

const nowrap: React.CSSProperties = { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" };

function SlabHeader({ title, right, expanded, onToggle }: { title: string; right?: React.ReactNode } & ExpandProps) {
  const p = usePalette();
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 12px", borderBottom: `2px solid ${p.accent}`, background: p.cardSolid, flex: "none", position: "relative" }}>
      <div style={{ width: 4, alignSelf: "stretch", borderRadius: 2, background: p.accent, boxShadow: `0 0 10px ${p.accent}` }} />
      <span title={title} style={{ ...nowrap, fontWeight: 800, fontSize: 14.5, letterSpacing: ".09em", textTransform: "uppercase", color: p.ink, flex: 1, minWidth: 0 }}>
        {title}
      </span>
      {right && <span style={{ fontSize: 12.5, color: p.soft, whiteSpace: "nowrap" }}>{right}</span>}
      {onToggle && (
        <button
          type="button"
          onClick={onToggle}
          aria-label={expanded ? "Thu nhỏ" : "Mở rộng toàn màn hình"}
          title={expanded ? "Thu nhỏ (Esc)" : "Mở rộng toàn màn hình"}
          style={{ background: "none", border: 0, padding: 4, cursor: "pointer", color: p.soft, display: "flex" }}
        >
          {expanded ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
        </button>
      )}
    </div>
  );
}

/** Ô số liệu nhỏ: nhãn màu + giá trị lớn + ghi chú. */
function Tile({ color, label, value, sub }: { color: string; label: string; value: string; sub?: string }) {
  const p = usePalette();
  return (
    <div
      style={{
        width: "100%",
        padding: "5px 8px",
        borderRadius: 9,
        background: p.dark ? "rgba(255,255,255,.045)" : "rgba(15,23,42,.045)",
        border: `1px solid ${p.hudBorder}`,
        borderLeft: `3px solid ${color}`,
        minWidth: 0,
        boxSizing: "border-box",
      }}
    >
      <div style={{ ...nowrap, fontSize: 10.5, fontWeight: 700, letterSpacing: ".08em", textTransform: "uppercase", color }}>{label}</div>
      <div style={{ ...nowrap, fontWeight: 800, fontSize: 14, lineHeight: 1.15, color: p.ink }}>{value}</div>
      {sub && <div style={{ ...nowrap, fontSize: 10.5, color: p.muted }}>{sub}</div>}
    </div>
  );
}

/** Cột ảnh bên cạnh bảng: ảnh máy, con số lớn và các ô số liệu. */
function Rail({ side, image, big, caption, children }: { side: "left" | "right"; image: string; big: string; caption: string; children: React.ReactNode }) {
  const p = usePalette();
  return (
    <div
      style={{
        flex: "none",
        width: "clamp(150px, 22%, 270px)",
        overflow: "hidden",
        minHeight: 0,
        padding: 10,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 6,
        [side === "left" ? "borderRight" : "borderLeft"]: `1px solid ${p.hudBorder}`,
        background: `radial-gradient(circle at 50% 28%, ${p.dark ? "rgba(124,92,255,.2)" : "rgba(98,80,214,.1)"} 0%, transparent 62%)`,
        boxSizing: "border-box",
      }}
    >
      <div style={{ flex: "1 1 0", minHeight: 44, maxHeight: 160, width: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <img
          src={image}
          alt=""
          draggable={false}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            userSelect: "none",
            borderRadius: 12,
            maskImage: "radial-gradient(ellipse 78% 78% at 50% 50%, #000 58%, transparent 100%)",
            WebkitMaskImage: "radial-gradient(ellipse 78% 78% at 50% 50%, #000 58%, transparent 100%)",
          }}
        />
      </div>
      <div style={{ textAlign: "center", lineHeight: 1 }}>
        <div style={{ fontWeight: 800, fontSize: "clamp(34px, 5.6vh, 64px)", lineHeight: 1, color: p.centerBig }}>{big}</div>
        {/* luôn chiếm 2 dòng để hai cột ảnh cao bằng nhau */}
        <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: ".1em", textTransform: "uppercase", color: p.muted, marginTop: 5, minHeight: "2.5em" }}>{caption}</div>
      </div>
      {/* cột hẹp thì các ô xếp dọc để số không bị cắt */}
      <div style={{ width: "100%", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(104px, 1fr))", flex: "none", gap: 5, minHeight: 60 }}>{children}</div>
    </div>
  );
}

// 2026-12-19 (chủ dự án: "Không cần chỗ xe đang chạy nhé. Quan trọng là sản lượng và số chuyến"): thêm cột Chuyến, bỏ chấm trạng thái
const EX_COLS = { narrow: "minmax(78px,1fr) minmax(64px,1.2fr) 40px 56px 74px 74px", wide: "minmax(96px,1fr) minmax(110px,1.4fr) 48px 64px 88px 88px minmax(36px,.7fr)" };
const VT_COLS = { narrow: "minmax(84px,1fr) 52px 60px 76px 76px", wide: "minmax(96px,1fr) 54px 70px 88px 88px minmax(36px,.9fr)" };
const ROW: React.CSSProperties = { display: "grid", alignItems: "center", columnGap: 10, padding: "4px 12px", fontSize: 13 };

const Num = ({ children, color, bold }: { children: React.ReactNode; color?: string; bold?: boolean }) => (
  <span style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", fontWeight: bold ? 800 : 500, color, whiteSpace: "nowrap" }}>{children}</span>
);
const Head = ({ children, right }: { children?: React.ReactNode; right?: boolean }) => (
  <span style={{ textAlign: right ? "right" : "left", whiteSpace: "nowrap" }}>{children}</span>
);

/** Thanh chồng: phần Đất + phần Than (+ phần khác) so với dòng lớn nhất trong bảng. */
function StackBar({ land, coal, total, max }: { land: number; coal: number; total: number; max: number }) {
  const p = usePalette();
  const w = max > 0 ? Math.max(0, Math.min(100, (total / max) * 100)) : 0;
  const known = land + coal;
  const seg = (v: number, color: string) => (total > 0 && v > 0 ? <div style={{ width: `${(v / total) * 100}%`, background: color }} /> : null);
  return (
    <div style={{ height: 8, borderRadius: 4, background: p.track, overflow: "hidden", boxShadow: "inset 0 1px 2px rgba(0,0,0,.35)" }}>
      <div style={{ width: `${w}%`, height: "100%", display: "flex", borderRadius: 4, overflow: "hidden", boxShadow: `0 0 8px ${p.accent}55` }}>
        {known > 0 ? (
          <>
            {seg(land, p.land)}
            {seg(coal, p.coal)}
            {seg(Math.max(0, total - known), p.accent)}
          </>
        ) : (
          <div style={{ width: "100%", background: p.accent, opacity: 0.8 }} />
        )}
      </div>
    </div>
  );
}

function Legend() {
  const p = usePalette();
  return (
    <span style={{ display: "inline-flex", gap: 10, alignItems: "center" }}>
      <span style={{ color: p.land, fontWeight: 700 }}>● Đất (m³)</span>
      <span style={{ color: p.coal, fontWeight: 700 }}>● Than (tấn)</span>
    </span>
  );
}

const ScrollBody = ({ children }: { children: React.ReactNode }) => (
  <div style={{ overflowY: "auto", overflowX: "hidden", flex: 1, minHeight: 0, minWidth: 0, paddingBottom: 4 }}>{children}</div>
);

const headRow = (p: Palette, cols: string): React.CSSProperties => ({
  ...ROW,
  gridTemplateColumns: cols,
  color: p.muted,
  fontSize: 11,
  fontWeight: 700,
  letterSpacing: ".05em",
  textTransform: "uppercase",
  position: "sticky",
  top: 0,
  zIndex: 1,
  background: p.headBg,
  borderBottom: `1px solid ${p.hudBorder}`,
});

/** Khối 1: có bao nhiêu máy xúc; mỗi máy xúc ở đâu, chở cho bao nhiêu xe vận tải, sản lượng Đất / Than. */
interface ExcavatorPanelProps {
  rows: BoardExcavator[];
  land: Output;
  coal: Output;
  trips: number;
}
const ExcavatorPanel = (props: ExcavatorPanelProps) => <Expandable render={(x) => <ExcavatorSlab {...props} {...x} />} />;
function ExcavatorSlab({ rows, land, coal, trips, expanded, onToggle }: ExcavatorPanelProps & ExpandProps) {
  const p = usePalette();
  const wide = useWide();
  const cols = wide ? EX_COLS.wide : EX_COLS.narrow;
  const max = Math.max(0, ...rows.map((e) => e.cubicMeter));
  const { selected, select } = useSelected(rows);
  return (
    <div style={slab(p)}>
      <SlabHeader title="Máy xúc" right={<Legend />} expanded={expanded} onToggle={onToggle} />
      <div style={{ display: "flex", flex: 1, minHeight: 0 }}>
        <div style={{ display: "flex", flex: expanded ? "1 1 0" : 1, minWidth: 0, minHeight: 0 }}>
          <Rail side="left" image={imgExcavator} big={String(rows.length)} caption={`máy xúc · ${fmt(trips, 0)} chuyến`}>
            <Tile color={p.land} label="Đất" value={landText(land)} sub={`${fmt(land.trips, 0)} chuyến`} />
            <Tile color={p.coal} label="Than" value={coalText(coal)} sub={`${fmt(coal.trips, 0)} chuyến`} />
          </Rail>
          <ScrollBody>
            <div style={headRow(p, cols)}>
              <Head>Máy xúc</Head>
              <Head>Xúc / Đổ</Head>
              <Head right>Số xe</Head>
              <Head right>Chuyến</Head>
              <Head right>Đất</Head>
              <Head right>Than</Head>
              {wide && <span />}
            </div>
            {rows.map((e) => (
              <HoverRow
                key={e.id}
                onClick={expanded ? () => select(e.id) : undefined}
                selected={!!expanded && selected?.id === e.id}
                style={{ ...ROW, gridTemplateColumns: cols, color: p.ink, borderBottom: `1px solid ${p.rowLine}` }}
              >
<span style={{ ...nowrap, fontWeight: 800 }} title={e.model || undefined}>
                    {e.code}
                    {e.model && <span style={{ fontWeight: 400, color: p.muted, marginLeft: 6, fontSize: 12 }}>{e.model}</span>}
                  </span>
                <span style={{ minWidth: 0, lineHeight: 1.25, fontSize: 12 }}>
                  {e.fromLocations.length > 0 && (
                    <div style={{ ...nowrap, color: p.soft }} title={e.fromLocations.join(", ")}>
                      Xúc: {e.fromLocations.join(", ")}
                    </div>
                  )}
                  <div style={{ ...nowrap, color: p.muted }} title={e.locations.join(", ") || undefined}>
                    Đổ: {e.locations.length ? e.locations.join(", ") : "—"}
                  </div>
                </span>
                <Num>{e.vehicleCount}</Num>
                <Num bold>{fmt(e.trips, 0)}</Num>
                <Num color={p.land} bold>
                  {landText(e.land)}
                </Num>
                <Num color={p.coal} bold>
                  {coalText(e.coal)}
                </Num>
                {wide && <StackBar land={e.land.cubicMeter} coal={e.coal.cubicMeter} total={e.cubicMeter} max={max} />}
              </HoverRow>
            ))}
          </ScrollBody>
        </div>
        {expanded && <DetailPane e={selected} />}
      </div>
    </div>
  );
}

/** Dòng có nền khi rê chuột (style inline không có :hover). */
function HoverRow({ children, style, onClick, selected }: { children: React.ReactNode; style: React.CSSProperties; onClick?: () => void; selected?: boolean }) {
  const p = usePalette();
  const [hover, setHover] = useState(false);
  return (
    <div
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{ ...style, cursor: onClick ? "pointer" : "default", background: hover || selected ? p.track : undefined }}
    >
      {children}
    </div>
  );
}

/** Khối 2: tổng số xe vận tải; mỗi chủng loại bao nhiêu xe, chở bao nhiêu Đất / Than. */
interface VehiclePanelProps {
  rows: VehicleTypeRow[];
  total: number;
  trips: number;
}
const VehiclePanel = (props: VehiclePanelProps) => <Expandable render={(x) => <VehicleSlab {...props} {...x} />} />;
function VehicleSlab({ rows, total, trips, expanded, onToggle }: VehiclePanelProps & ExpandProps) {
  const p = usePalette();
  const wide = useWide();
  const cols = wide ? VT_COLS.wide : VT_COLS.narrow;
  const max = Math.max(0, ...rows.map((r) => r.cubicMeter));
  return (
    <div style={slab(p)}>
      <SlabHeader title="Xe vận tải" right={<Legend />} expanded={expanded} onToggle={onToggle} />
      <div style={{ display: "flex", flex: 1, minHeight: 0 }}>
        <ScrollBody>
          <div style={headRow(p, cols)}>
            <Head>Chủng loại xe</Head>
            <Head right>Số xe</Head>
            <Head right>Chuyến</Head>
            <Head right>Đất</Head>
            <Head right>Than</Head>
            {wide && <span />}
          </div>
          {rows.map((r) => (
            <HoverRow key={r.model} style={{ ...ROW, padding: "8px 12px", fontSize: 14, gridTemplateColumns: cols, color: p.ink, borderBottom: `1px solid ${p.rowLine}` }}>
              <span style={{ ...nowrap, fontWeight: 800 }}>{r.model}</span>
              <Num>{r.count}</Num>
              <Num bold>{fmt(r.trips, 0)}</Num>
              <Num color={p.land} bold>
                {landText(r.land)}
              </Num>
              <Num color={p.coal} bold>
                {coalText(r.coal)}
              </Num>
              {wide && <StackBar land={r.land.cubicMeter} coal={r.coal.cubicMeter} total={r.cubicMeter} max={max} />}
            </HoverRow>
          ))}
        </ScrollBody>
        <Rail side="right" image={imgTruck} big={String(total)} caption="xe vận tải">
          {/* hai ô như cột máy xúc (Đất / Than) để hai ảnh máy xúc – xe tải cùng cỡ (chủ dự án 2026-12-19: "2 ảnh … bằng nhau") */}
          <Tile color={p.accent} label="Chuyến" value={fmt(trips, 0)} sub={`${rows.length} chủng loại`} />
          <Tile color={p.soft} label="Bình quân" value={`${fmt(total > 0 ? trips / total : 0, 1)} ch/xe`} sub={`${fmt(total, 0)} xe có chuyến`} />
        </Rail>
      </div>
    </div>
  );
}

/** Thẻ chi tiết một máy xúc: xúc ở đâu, đổ ở đâu, chở cho những xe nào, sản lượng Đất / Than. */
function ExcavatorCard({ e, full }: { e: BoardExcavator; full?: boolean }) {
  const p = usePalette();
  const short = (list: string[], n = 2) => (list.length > n ? `${list.slice(0, n).join(", ")} +${list.length - n}` : list.join(", "));
  const dump = short(e.locations);
  const dig = short(e.fromLocations);
  return (
    <div
      style={{
        ...hud(p),
        background: p.panelBg,
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        minWidth: 0,
        fontFamily: SANS,
        ...(full ? { flex: 1, minHeight: 0 } : { maxHeight: 340, boxShadow: `0 18px 40px rgba(0,0,0,.55), 0 0 0 1px ${p.cardBorder}` }),
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 10px", borderBottom: `2px solid ${p.accent}`, background: p.cardSolid, flex: "none" }}>
        <span style={{ fontWeight: 700, fontSize: 14, color: p.ink, whiteSpace: "nowrap" }}>
          {e.department?.code ? `${e.department.code} – ` : ""}
          {e.code}
        </span>
        <span title={[...e.fromLocations, ...e.locations].join(", ")} style={{ ...nowrap, fontSize: 12, color: p.soft, flex: 1, minWidth: 0 }}>
          {dig && <>Xúc: {dig}</>}
          {dig && dump && " "}
          {dump && <>→ Đổ: {dump}</>}
        </span>
        <span style={{ fontWeight: 700, fontSize: 13, color: p.accent, whiteSpace: "nowrap" }}>⇒ {e.vehicleCount} xe VT</span>
      </div>
      <div style={{ display: "flex", minHeight: 0, flex: 1 }}>
        <div style={{ flex: 1, minWidth: 0, overflowY: "auto", padding: "4px 0" }}>
          {e.vehicles.length === 0 && <div style={{ fontSize: 12.5, color: p.muted, padding: "8px 10px" }}>Ngày / ca này máy chưa có chuyến vận tải nào.</div>}
          {e.vehicles.map((v) => (
            <div key={v.id} style={{ display: "flex", alignItems: "center", gap: 6, padding: "2px 10px", fontSize: 12.5, color: p.ink }}>
              <span style={{ fontWeight: 700, minWidth: 44 }}>{v.code}</span>
              <span style={{ ...nowrap, color: p.soft, flex: 1, minWidth: 0 }}>
                {v.model}
                {v.department?.code ? ` – ${v.department.code}` : ""}
              </span>
              {v.trips > 0 && (
                <span style={{ color: p.muted, fontSize: 11, whiteSpace: "nowrap" }}>
                  {fmt(v.trips, 0)} chuyến · {fmt(v.cubicMeter, 0)} m³{v.coal.ton > 0 ? ` · ${fmt(v.coal.ton, 0)} tấn` : ""}
                </span>
              )}
            </div>
          ))}
        </div>
        <div
          style={{
            flex: "none",
            minWidth: 140,
            borderLeft: `1px solid ${p.hudBorder}`,
            padding: "8px 10px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            alignItems: "flex-end",
            gap: 2,
          }}
        >
          <div style={{ fontWeight: 700, fontSize: 24, lineHeight: 1.1, color: p.ink }}>
            {fmt(e.cubicMeter, 0)}
            <span style={{ fontSize: 13, marginLeft: 4, color: p.muted }}>m³</span>
          </div>
          {e.ton > 0 && (
            <div style={{ fontWeight: 700, fontSize: 14, color: p.ink }}>
              {fmt(e.ton, 0)} <span style={{ fontSize: 11, color: p.muted }}>tấn</span>
            </div>
          )}
          <div style={{ fontWeight: 700, fontSize: 12.5, color: p.land }}>Đất {landText(e.land)}</div>
          <div style={{ fontWeight: 700, fontSize: 12.5, color: p.coal }}>Than {coalText(e.coal)}</div>
          <div style={{ fontWeight: 800, fontSize: 15, color: p.accent }}>{fmt(e.trips, 0)} chuyến</div>
        </div>
      </div>
    </div>
  );
}

/** Khối 3: một đơn vị — bao nhiêu máy; rê chuột vào máy để xem máy đó chở cho những xe nào. */
const UnitPanel = (props: { group: UnitGroup }) => <Expandable render={(x) => <UnitSlab {...props} {...x} />} />;
function UnitSlab({ group, expanded, onToggle }: { group: UnitGroup } & ExpandProps) {
  const p = usePalette();
  const vehicles = new Set(group.excavators.flatMap((e) => e.vehicles.map((v) => v.id))).size;
  const trips = group.excavators.reduce((s, e) => s + e.trips, 0);
  const land = group.excavators.reduce((s, e) => s + e.land.cubicMeter, 0);
  const coalTon = group.excavators.reduce((s, e) => s + e.coal.ton, 0);
  const coalM3 = group.excavators.reduce((s, e) => s + e.coal.cubicMeter, 0);
  // dạng cây: công trường (CTKT1, CTKT2…) là nhánh, máy xúc là lá; khối chỉ có một công trường thì liệt kê thẳng
  const nodes = useMemo(() => subgroupByDepartment(group.excavators), [group.excavators]);
  const tree = nodes.length > 1;
  const [folded, setFolded] = useState<Set<string>>(() => new Set());
  const toggleNode = (key: string) =>
    setFolded((s) => {
      const n = new Set(s);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });
  const flat = useMemo(() => nodes.flatMap((n) => n.excavators), [nodes]);
  const { selected, select } = useSelected(flat);
  const machine = (e: BoardExcavator, nested: boolean) => {
    const row = (
      <HoverRow
        onClick={expanded ? () => select(e.id) : undefined}
        selected={!!expanded && selected?.id === e.id}
        style={{ display: "flex", alignItems: "center", gap: 7, padding: `4px 12px 4px ${nested ? 32 : 12}px`, fontSize: 13, color: p.ink, borderBottom: `1px solid ${p.rowLine}` }}
      >
        <span style={{ fontWeight: 800, whiteSpace: "nowrap" }}>
          {!nested && e.department?.code ? `${e.department.code} – ` : ""}
          {e.code}
        </span>
        <span style={{ ...nowrap, fontSize: 12, color: p.muted, flex: 1, minWidth: 0 }}>{e.model}</span>
        <span style={{ color: p.muted, fontSize: 12, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums", minWidth: 34, textAlign: "right" }} title="Số xe vận tải">{e.vehicleCount} xe</span>
        <span style={{ fontWeight: 700, color: p.accent, minWidth: 58, textAlign: "right", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{fmt(e.trips, 0)} ch</span>
        <span style={{ fontWeight: 800, color: p.land, minWidth: 72, textAlign: "right", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{landText(e.land)}</span>
        <span style={{ fontWeight: 800, color: p.coal, minWidth: 62, textAlign: "right", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{coalText(e.coal)}</span>
      </HoverRow>
    );
    // bình thường: rê chuột hiện thẻ chi tiết; toàn màn hình: bấm vào máy thì chi tiết hiện ở nửa phải
    return expanded ? (
      <React.Fragment key={e.id}>{row}</React.Fragment>
    ) : (
      <TooltipPrimitive.Root key={e.id} delayDuration={120}>
        <TooltipPrimitive.Trigger asChild>
          <div>{row}</div>
        </TooltipPrimitive.Trigger>
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content side="right" align="start" sideOffset={6} collisionPadding={8} style={{ zIndex: 1200 }}>
            <PaletteCtx.Provider value={p}>
              <div style={{ width: 480, maxWidth: "92vw" }}>
                <ExcavatorCard e={e} />
              </div>
            </PaletteCtx.Provider>
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    );
  };
  const list = (
    <ScrollBody>
      {tree
        ? nodes.map((n) => {
            const open = !folded.has(n.key);
            const nTrips = n.excavators.reduce((s, e) => s + e.trips, 0);
            const nVeh = new Set(n.excavators.flatMap((e) => e.vehicles.map((v) => v.id))).size;
            return (
              <React.Fragment key={n.key || "none"}>
                <div
                  onClick={() => toggleNode(n.key)}
                  role="button"
                  aria-expanded={open}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                    padding: "5px 8px",
                    fontSize: 13,
                    color: p.ink,
                    cursor: "pointer",
                    position: "sticky",
                    top: 0,
                    zIndex: 1,
                    background: p.nodeBg,
                    borderBottom: `1px solid ${p.hudBorder}`,
                  }}
                >
                  {open ? <ChevronDown size={18} color={p.accent} /> : <ChevronRight size={18} color={p.accent} />}
                  <span style={{ fontWeight: 800, whiteSpace: "nowrap" }}>{n.code}</span>
                  {n.name && n.name !== n.code ? <span style={{ ...nowrap, fontSize: 12, color: p.muted, flex: 1, minWidth: 0 }}>{n.name}</span> : <span style={{ flex: 1 }} />}
                  <span style={{ color: p.soft, fontSize: 12, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                    <b style={{ color: p.ink }}>{n.excavators.length}</b> máy · <b style={{ color: p.ink }}>{nVeh}</b> xe VT · <b style={{ color: p.accent }}>{fmt(nTrips, 0)}</b> chuyến
                  </span>
                  <span style={{ fontWeight: 800, color: p.ink, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums", minWidth: 66, textAlign: "right" }}>
                    {fmt(n.excavators.reduce((s, e) => s + e.cubicMeter, 0), 0)} m³
                  </span>
                </div>
                {open && n.excavators.map((e) => machine(e, true))}
              </React.Fragment>
            );
          })
        : group.excavators.map((e) => machine(e, false))}
    </ScrollBody>
  );
  return (
    <div style={slab(p)}>
      <SlabHeader
        title={group.label}
        expanded={expanded}
        onToggle={onToggle}
        right={
          <>
            <b style={{ color: p.ink }}>{group.excavators.length}</b> máy · <b style={{ color: p.ink }}>{vehicles}</b> xe VT ·{" "}
            <b style={{ color: p.accent }}>{fmt(trips, 0)}</b> chuyến
          </>
        }
      />
      <div style={{ display: "flex", gap: 16, padding: "4px 12px", fontSize: 12.5, fontWeight: 700, borderBottom: `1px solid ${p.hudBorder}` }}>
        <span style={{ color: p.land }}>Đất {fmt(land, 0)} m³</span>
        <span style={{ color: p.coal }}>Than {coalTon > 0 ? `${fmt(coalTon, 0)} tấn` : `${fmt(coalM3, 0)} m³`}</span>
      </div>
      {expanded ? (
        <div style={{ display: "flex", flex: 1, minHeight: 0 }}>
          <div style={{ flex: "1 1 0", minWidth: 0, minHeight: 0, display: "flex" }}>{list}</div>
          <DetailPane e={selected} />
        </div>
      ) : (
        <TooltipPrimitive.Provider delayDuration={120}>{list}</TooltipPrimitive.Provider>
      )}
    </div>
  );
}
