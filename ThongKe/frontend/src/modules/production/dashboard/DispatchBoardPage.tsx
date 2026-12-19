import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Maximize2, Minimize2, Moon, RefreshCw, Sun } from "lucide-react";
import { DatePickerString } from "@/components/common/DatePickerString";
import { productionService } from "../productionService";
import {
  coalText,
  fmt,
  landText,
  plainText,
  productionDay,
  searchText,
  shiftIsoDay,
  sumOutputs,
  type BoardCarrier,
  type BoardData,
  type BoardExcavator,
  type BoardPanels,
  type BoardStt,
  type BoardWork,
  type Output,
} from "./boardMath";
import imgExcavator from "@/assets/dashboard/board/may-xuc.png";
import imgTruck from "@/assets/dashboard/board/xe-tai.png";

/**
 * BẢNG ĐIỀU HÀNH — tab thứ hai của Dashboard (2026-12-19, chủ dự án: "Lên cho tôi bảng điều hành này ở dashboard (thêm tab)
 * giống bên lệnh. Tuy nhiên dữ liệu thì lấy đúng ở thống kê." → "lấy theo dữ liệu Nhập liệu"). Năm khối, mỗi khối lấy từ Nhập liệu
 * của chính nó (DispatchBoardService):
 *  - Công trường khai thác (Nhập liệu Khai thác, theo đầu máy xúc): Máy xúc, Tầng xúc, Số xe, Số chuyến, Đất, Than.
 *  - Phân xưởng vận tải (Nhập liệu Vận tải, theo đầu xe): Số xe, Nhận / Dỡ, Số chuyến, Đất, Than.
 *  - Sàng tuyển tiêu thụ (Nhập liệu Sàng tuyển, theo máy xúc): Máy xúc, Đất, Than.
 *  - Cơ khí cầu đường, Công trường khoan (Nhập liệu của đơn vị, theo máy): giờ hoạt động / mét khoan.
 * Thanh lọc: Từ ngày – Đến ngày (+ Hôm nay / Tất cả), Ca 1–3, Đơn vị, Tìm kiếm. Tự làm mới mỗi phút.
 * Màu + khung theo tab Dashboard ("Nền giống dashboard"); không có trạng thái "đang chạy" (chủ dự án: chỉ cần sản lượng và số chuyến).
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

const MAX_DAYS = 93; // giới hạn của máy chủ cho một lần xem (DateRangeGuard.MAX_LIST_DAYS)
const SHIFT_OPTIONS: [string, string][] = [["", "Tất cả"], ["1", "Ca 1"], ["2", "Ca 2"], ["3", "Ca 3"]]; // chọn đúng 1 trong 4
const EMPTY: BoardPanels = { mining: [], carriers: [], sangTuyen: [], coKhi: [], khoan: [] };

const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
const byCodeNat = (a: string, b: string) => a.localeCompare(b, "vi", { numeric: true });
// đơn vị không có thiết bị trong danh sách chuyến: nhận diện theo mã (STTT / CKCĐ / CTK)
const isSttUnit = (u: string) => plainText(u).includes("sttt");
const isCoKhiUnit = (u: string) => /ckc|co khi/.test(plainText(u));
const isKhoanUnit = (u: string) => /^ctk(?!t)|khoan/.test(plainText(u));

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

  const [from, setFromRaw] = useState(() => productionDay());
  const [to, setToRaw] = useState(() => productionDay());
  // Thống kê nhập SAU ca nên hôm nay thường chưa có chuyến: lần mở đầu tiên tự nhảy tới ngày gần nhất có số liệu (một lần;
  // người dùng tự chọn ngày thì không nhảy nữa)
  const autoJump = useRef(true);
  const [jumpedFrom, setJumpedFrom] = useState<string | null>(null);
  const setRange = (f: string, t: string) => {
    autoJump.current = false;
    setJumpedFrom(null);
    setFromRaw(f);
    setToRaw(t);
  };
  const [shift, setShift] = useState(""); // "" = Tất cả ca
  const shifts = useMemo(() => (shift ? [shift] : []), [shift]);
  const [q, setQ] = useState("");
  const [unit, setUnit] = useState("");
  const [machineQ, setMachineQ] = useState(""); // lọc theo Số máy (máy xúc / máy khoan / máy cơ khí)
  const [vehicleQ, setVehicleQ] = useState(""); // lọc theo Số xe vận tải
  const span = from && to ? daysBetween(from, to) + 1 : 0;
  const rangeError = !from || !to ? "Chọn Từ ngày và Đến ngày." : span < 1 ? "Từ ngày phải trước hoặc bằng Đến ngày." : span > MAX_DAYS ? `Chỉ xem tối đa ${MAX_DAYS} ngày một lần.` : null;
  const board = useQuery<BoardData>({
    queryKey: ["dispatch-board", from, to, shifts.join(",")],
    queryFn: () => productionService.dispatchBoard(from, to, shifts),
    enabled: !rangeError,
    refetchInterval: REFRESH_MS,
    refetchIntervalInBackground: false,
    placeholderData: (prev) => prev,
    retry: 1,
  });
  const data = board.data;
  React.useEffect(() => {
    if (!autoJump.current || !data || data.date !== from || (data.toDate ?? data.date) !== to) return;
    autoJump.current = false;
    if (data.latestDate && data.latestDate !== to) {
      setJumpedFrom(from);
      setFromRaw(data.latestDate);
      setToRaw(data.latestDate);
    }
  }, [data, from, to]);

  const panels = data?.panels ?? EMPTY;
  const unitOptions = useMemo(() => {
    const set = new Set<string>();
    panels.mining.forEach((e) => e.department?.code && set.add(e.department.code));
    panels.carriers.forEach((c) => c.department?.code && set.add(c.department.code));
    const has = (re: (u: string) => boolean) => [...set].some(re);
    if (!has(isSttUnit)) set.add("STTT");
    if (!has(isCoKhiUnit)) set.add("CKCĐ");
    if (!has(isKhoanUnit)) set.add("CTK");
    return [...set].sort(byCodeNat);
  }, [panels]);

  const needle = q.trim().toLowerCase();
  const textOk = (...parts: (string | null | undefined)[]) => !needle || parts.filter(Boolean).join(" ").toLowerCase().includes(needle);
  const deptOk = (code?: string | null) => !unit || code === unit;
  const mQ = machineQ.trim().toLowerCase();
  const vQ = vehicleQ.trim().toLowerCase();
  const machineOk = (code?: string | null) => !mQ || (code ?? "").toLowerCase().includes(mQ);
  const mining = useMemo(
    () =>
      panels.mining.filter(
        (e) => deptOk(e.department?.code) && machineOk(e.code) && (!vQ || e.vehicles.some((v) => v.code.toLowerCase().includes(vQ))) && (!needle || searchText(e).includes(needle)),
      ),
    [panels, unit, needle, mQ, vQ], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const carriers = useMemo(
    () =>
      panels.carriers.filter((c) => deptOk(c.department?.code) && (!vQ || c.code.toLowerCase().includes(vQ)) && textOk(c.code, c.model, c.department?.code, ...c.fromPoints, ...c.toPoints)),
    [panels, unit, needle, vQ], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const showStt = !unit || isSttUnit(unit);
  const showCoKhi = !unit || isCoKhiUnit(unit);
  const showKhoan = !unit || isKhoanUnit(unit);
  const stt = showStt && !vQ ? panels.sangTuyen.filter((r) => machineOk(r.excavator) && textOk(r.excavator)) : [];
  const coKhi = showCoKhi && !vQ ? panels.coKhi.filter((r) => machineOk(r.machine) && textOk(r.machine, r.group)) : [];
  const khoan = showKhoan && !vQ ? panels.khoan.filter((r) => machineOk(r.machine) && textOk(r.machine, r.group)) : [];
  const machineOptions = useMemo(
    () => [...new Set([...panels.mining.map((e) => e.code), ...panels.sangTuyen.map((r) => r.excavator), ...panels.coKhi.map((r) => r.machine), ...panels.khoan.map((r) => r.machine)])].sort(byCodeNat),
    [panels],
  );
  const vehicleOptions = useMemo(() => [...new Set(panels.carriers.map((c) => c.code))].sort(byCodeNat), [panels]);
  // TỔNG của bộ lọc đang chọn (khoảng ngày · ca · đơn vị): máy xúc theo Khai thác; xe, chuyến, Đất, Than theo Vận tải
  const vt = useMemo(() => sumOutputs(carriers), [carriers]);
  const hasData = panels.mining.length + panels.carriers.length + panels.sangTuyen.length + panels.coKhi.length + panels.khoan.length > 0;
  const today = productionDay();
  const isToday = from === today && to === today;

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
          <div style={{ ...control, padding: "0 8px", gap: 4 }}>
            <button type="button" style={iconBtn} onClick={() => setRange(shiftIsoDay(from, -1), shiftIsoDay(to, -1))} aria-label="Lùi một ngày">
              <ChevronLeft size={16} />
            </button>
            <span style={{ fontSize: 12, color: p.muted }}>Từ</span>
            <DatePickerString value={from} onChange={(v) => setRange(v, v > to ? v : to)} className={pickerCls} />
            <span style={{ fontSize: 12, color: p.muted }}>đến</span>
            <DatePickerString value={to} onChange={(v) => setRange(v < from ? v : from, v)} className={pickerCls} />
            <button type="button" style={iconBtn} onClick={() => setRange(shiftIsoDay(from, 1), shiftIsoDay(to, 1))} aria-label="Tiến một ngày">
              <ChevronRight size={16} />
            </button>
          </div>
          <button type="button" style={quick(isToday)} onClick={() => setRange(today, today)}>
            Hôm nay
          </button>
          <div style={{ display: "flex", gap: 4 }} role="radiogroup" aria-label="Ca">
            {SHIFT_OPTIONS.map(([id, label]) => (
              <button key={id || "all"} type="button" role="radio" aria-checked={shift === id} style={shiftChip(id)} onClick={() => setShift(id)}>
                {label}
              </button>
            ))}
          </div>
          <select
            value={unit}
            onChange={(ev) => setUnit(ev.target.value)}
            aria-label="Đơn vị"
            style={{ ...control, padding: "0 8px", minWidth: 150, colorScheme: p.dark ? "dark" : "light" }}
          >
            <option value="">Tất cả đơn vị</option>
            {unitOptions.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <input
            list="board-machines"
            placeholder="Số máy"
            value={machineQ}
            onChange={(ev) => setMachineQ(ev.target.value)}
            aria-label="Lọc theo số máy"
            style={{ ...control, padding: "0 10px", width: 110, outline: "none" }}
          />
          <datalist id="board-machines">
            {machineOptions.map((o) => (
              <option key={o} value={o} />
            ))}
          </datalist>
          <input
            list="board-vehicles"
            placeholder="Số xe"
            value={vehicleQ}
            onChange={(ev) => setVehicleQ(ev.target.value)}
            aria-label="Lọc theo số xe"
            style={{ ...control, padding: "0 10px", width: 100, outline: "none" }}
          />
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
          {/* các ô TỔNG + nút: một cụm, dồn phải, không tách dòng giữa chừng */}
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginLeft: "auto", flexWrap: "nowrap" }}>
            {chip("Máy xúc", String(mining.length), undefined, "Số máy xúc có chuyến trong Nhập liệu Khai thác")}
            {chip("Vận tải", String(carriers.length), undefined, "Số xe có chuyến trong Nhập liệu Vận tải")}
            {chip("Chuyến", fmt(vt.trips, 0), undefined, "Tổng số chuyến Nhập liệu Vận tải")}
            {chip("Đất", `${fmt(vt.land.cubicMeter, 0)} m³ · ${fmt(vt.land.ton, 0)} tấn`, p.land, "Lũy kế Đất theo Nhập liệu Vận tải (cả khoảng ngày đang chọn)")}
            {chip("Than", `${fmt(vt.coal.cubicMeter, 0)} m³ · ${fmt(vt.coal.ton, 0)} tấn`, p.coal, "Lũy kế Than theo Nhập liệu Vận tải (cả khoảng ngày đang chọn)")}
            <button
              type="button"
              onClick={() => board.refetch()}
              disabled={board.isFetching || !!rangeError}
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

        {rangeError && <div style={{ fontSize: 12.5, color: p.warn, flex: "none", paddingLeft: 4 }}>{rangeError}</div>}
        {jumpedFrom && (
          <div style={{ fontSize: 12.5, color: p.accent, flex: "none", paddingLeft: 4 }}>
            Ngày {dmy(jumpedFrom)} chưa có chuyến nào được nhập — đang xem ngày gần nhất có số liệu ({dmy(to)}).
          </div>
        )}
        {data && (data.noExcavatorTrips > 0 || data.failedTrips > 0) && (
          <div style={{ fontSize: 12, color: p.muted, flex: "none", paddingLeft: 4 }}>
            Nguồn: Nhập liệu của từng đơn vị (Vận tải / Khai thác đã báo, chưa cần duyệt).
            {data.failedTrips > 0 && <> {fmt(data.failedTrips, 0)} dòng chuyến Vận tải chưa tính được m³ / tấn (thiếu danh mục) — sản lượng để 0.</>}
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
          {data && !hasData && (
            <div style={{ fontSize: 13, color: p.muted, padding: 16 }}>
              {from === to ? `Ngày ${dmy(from)}` : `Từ ${dmy(from)} đến ${dmy(to)}`} chưa có số liệu Nhập liệu nào{shifts.length ? ` ở ${shifts.map((s) => `Ca ${s}`).join(", ")}` : ""}.
            </div>
          )}
          {data && hasData && (
            <>
              {/* Hàng trên: Công trường khai thác | Phân xưởng vận tải — cùng rộng, cùng cao */}
              <div style={{ flex: "1.45 1 0", minHeight: 250, display: "grid", gap: 12, gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }}>
                <Expandable render={(x) => <MiningSlab rows={mining} {...x} />} />
                <Expandable render={(x) => <CarrierSlab rows={carriers} {...x} />} />
              </div>
              {/* Hàng dưới: Sàng tuyển tiêu thụ | Cơ khí cầu đường | Công trường khoan */}
              {(showStt || showCoKhi || showKhoan) && (
                <div
                  style={{
                    flex: "1 1 0",
                    minHeight: 190,
                    display: "grid",
                    gap: 12,
                    gridTemplateColumns: `repeat(${[showStt, showCoKhi, showKhoan].filter(Boolean).length}, minmax(0, 1fr))`,
                  }}
                >
                  {showStt && <Expandable render={(x) => <SttSlab rows={stt} latest={panels.latestEntry?.SANG_TUYEN} {...x} />} />}
                  {showCoKhi && <Expandable render={(x) => <WorkSlab title="Cơ khí cầu đường" rows={coKhi} khoan={false} latest={panels.latestEntry?.CO_KHI} {...x} />} />}
                  {showKhoan && <Expandable render={(x) => <WorkSlab title="Công trường khoan" rows={khoan} khoan latest={panels.latestEntry?.KHOAN} {...x} />} />}
                </div>
              )}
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
const Num = ({ children, color, bold }: { children: React.ReactNode; color?: string; bold?: boolean }) => (
  <span style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", fontWeight: bold ? 800 : 500, color, whiteSpace: "nowrap" }}>{children}</span>
);
const Head = ({ children, right }: { children?: React.ReactNode; right?: boolean }) => (
  <span style={{ textAlign: right ? "right" : "left", whiteSpace: "nowrap" }}>{children}</span>
);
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

const ROW: React.CSSProperties = { display: "grid", alignItems: "center", columnGap: 10, padding: "4px 12px", fontSize: 13 };

/** Một khối dạng bảng: tiêu đề, (cột ảnh), bảng cuộn trong khung + dòng TỔNG dính đáy, (chi tiết khi mở toàn màn hình). */
interface GridSlabProps extends ExpandProps {
  title: string;
  summary?: React.ReactNode;
  legend?: boolean;
  cols: string;
  heads: string[];
  rightFrom: number; // các cột từ vị trí này trở đi canh phải (số liệu)
  rows: { key: string; id?: string; cells: React.ReactNode[] }[];
  total: React.ReactNode[];
  empty: string;
  railLeft?: React.ReactNode;
  railRight?: React.ReactNode;
  detail?: React.ReactNode;
  selectedId?: string;
  onSelect?: (id: string) => void;
}
function GridSlab(props: GridSlabProps) {
  const p = usePalette();
  const { title, summary, legend, cols, heads, rightFrom, rows, total, empty, railLeft, railRight, detail, selectedId, onSelect, expanded, onToggle } = props;
  return (
    <div style={slab(p)}>
      <SlabHeader title={title} right={legend ? <Legend /> : summary} expanded={expanded} onToggle={onToggle} />
      <div style={{ display: "flex", flex: 1, minHeight: 0 }}>
        <div style={{ display: "flex", flex: detail ? "1 1 0" : 1, minWidth: 0, minHeight: 0 }}>
          {railLeft}
          <ScrollBody>
            <div style={headRow(p, cols)}>
              {heads.map((h, i) => (
                <Head key={h + i} right={i >= rightFrom}>
                  {h}
                </Head>
              ))}
            </div>
            {rows.length === 0 && <div style={{ fontSize: 12.5, color: p.muted, padding: "10px 12px" }}>{empty}</div>}
            {rows.map((r) => (
              <HoverRow
                key={r.key}
                onClick={onSelect && r.id ? () => onSelect(r.id as string) : undefined}
                selected={!!detail && !!r.id && selectedId === r.id}
                style={{ ...ROW, gridTemplateColumns: cols, color: p.ink, borderBottom: `1px solid ${p.rowLine}` }}
              >
                {r.cells}
              </HoverRow>
            ))}
            {rows.length > 0 && (
              <div
                style={{
                  ...ROW,
                  gridTemplateColumns: cols,
                  position: "sticky",
                  bottom: 0,
                  background: p.headBg,
                  borderTop: `2px solid ${p.accent}`,
                  fontWeight: 800,
                  color: p.ink,
                }}
              >
                {total}
              </div>
            )}
          </ScrollBody>
          {railRight}
        </div>
        {detail}
      </div>
    </div>
  );
}

const Txt = ({ children, bold, muted, title }: { children: React.ReactNode; bold?: boolean; muted?: boolean; title?: string }) => {
  const p = usePalette();
  return (
    <span title={title} style={{ ...nowrap, minWidth: 0, fontWeight: bold ? 800 : 500, color: muted ? p.muted : undefined }}>
      {children}
    </span>
  );
};

/** Số m³ / tấn: trống thì "—". */
const q = (v: number, d = 0) => (v > 0 ? fmt(v, d) : "—");

/** Bốn ô số Đất (m³, tấn) · Than (m³, tấn) của một dòng — Nhập liệu Khai thác / Vận tải đều có cả m³ lẫn tấn (2026-12-19). */
function kindCells(land: Output, coal: Output, p: Palette, tag: string): React.ReactNode[] {
  return [
    <Num key={`${tag}lm`} color={p.land} bold>
      {q(land.cubicMeter)}
    </Num>,
    <Num key={`${tag}lt`} color={p.land}>
      {q(land.ton)}
    </Num>,
    <Num key={`${tag}cm`} color={p.coal}>
      {q(coal.cubicMeter)}
    </Num>,
    <Num key={`${tag}ct`} color={p.coal} bold>
      {q(coal.ton)}
    </Num>,
  ];
}
const KIND_HEADS = ["Đất m³", "Đất tấn", "Than m³", "Than tấn"];
const KIND_COLS = "repeat(4, 74px)";

/** Công trường khai thác (Nhập liệu Khai thác, theo đầu máy xúc): Số máy, Tầng xúc, Số xe, Số chuyến, Đất / Than (m³ và tấn). */
function MiningSlab({ rows, expanded, onToggle }: { rows: BoardExcavator[] } & ExpandProps) {
  const p = usePalette();
  const { selected, select } = useSelected(rows);
  const s = sumOutputs(rows);
  const vehicles = new Set(rows.flatMap((e) => e.vehicles.map((v) => v.id))).size;
  return (
    <GridSlab
      title="Công trường khai thác"
      expanded={expanded}
      onToggle={onToggle}
      summary={<>Lũy kế <b>{rows.length}</b> máy · <b>{fmt(s.trips, 0)}</b> chuyến</>}
      cols={`minmax(84px,1.1fr) minmax(54px,.9fr) 48px 78px ${KIND_COLS}`}
      heads={["Số máy", "Tầng xúc", "Số xe", "Số chuyến", ...KIND_HEADS]}
      rightFrom={2}
      empty="Không có máy xúc nào có chuyến trong Nhập liệu Khai thác ở bộ lọc này."
      rows={rows.map((e) => ({
        key: e.id,
        id: e.id,
        cells: [
          <span key="m" style={{ ...nowrap, fontWeight: 800 }} title={e.model || undefined}>
            {e.code}
            {e.model && <span style={{ fontWeight: 400, color: p.muted, marginLeft: 6, fontSize: 12 }}>{e.model}</span>}
          </span>,
          <Txt key="f" muted title={(e.floors ?? []).join(", ")}>
            {(e.floors ?? []).length ? (e.floors ?? []).join(", ") : "—"}
          </Txt>,
          <Num key="v">{e.vehicleCount}</Num>,
          <Num key="t" bold>
            {fmt(e.trips, 0)}
          </Num>,
          ...kindCells(e.land, e.coal, p, "e"),
        ],
      }))}
      total={[
        <span key="a">Lũy kế · {rows.length} máy</span>,
        <span key="b" />,
        <Num key="v" bold>
          {vehicles}
        </Num>,
        <Num key="t" bold>
          {fmt(s.trips, 0)}
        </Num>,
        ...kindCells(s.land, s.coal, p, "s"),
      ]}
      railLeft={
        <Rail side="left" image={imgExcavator} big={String(rows.length)} caption={`máy xúc · ${fmt(s.trips, 0)} chuyến`}>
          <Tile color={p.land} label="Đất" value={`${fmt(s.land.cubicMeter, 0)} m³`} sub={`${fmt(s.land.ton, 0)} tấn · ${fmt(s.land.trips, 0)} ch`} />
          <Tile color={p.coal} label="Than" value={`${fmt(s.coal.ton, 0)} tấn`} sub={`${fmt(s.coal.cubicMeter, 0)} m³ · ${fmt(s.coal.trips, 0)} ch`} />
        </Rail>
      }
      detail={expanded ? <DetailPane e={selected} /> : undefined}
      selectedId={selected?.id}
      onSelect={expanded ? select : undefined}
    />
  );
}

/** Phân xưởng vận tải (Nhập liệu Vận tải, theo đầu xe): Số xe, Nhận / Dỡ, Số chuyến, Đất / Than (m³ và tấn). */
function CarrierSlab({ rows, expanded, onToggle }: { rows: BoardCarrier[] } & ExpandProps) {
  const p = usePalette();
  const s = sumOutputs(rows);
  return (
    <GridSlab
      title="Phân xưởng vận tải"
      expanded={expanded}
      onToggle={onToggle}
      summary={<>Lũy kế <b>{rows.length}</b> xe · <b>{fmt(s.trips, 0)}</b> chuyến</>}
      cols={`minmax(84px,1fr) minmax(100px,1.6fr) 78px ${KIND_COLS}`}
      heads={["Số xe", "Nhận / Dỡ", "Số chuyến", ...KIND_HEADS]}
      rightFrom={2}
      empty="Không có xe nào có chuyến trong Nhập liệu Vận tải ở bộ lọc này."
      rows={rows.map((c) => ({
        key: c.id,
        cells: [
          <span key="x" style={{ ...nowrap, fontWeight: 800 }} title={[c.model, c.department?.code].filter(Boolean).join(" – ") || undefined}>
            {c.code}
            {c.model && <span style={{ fontWeight: 400, color: p.muted, marginLeft: 6, fontSize: 12 }}>{c.model}</span>}
          </span>,
          <span key="n" style={{ minWidth: 0, lineHeight: 1.25, fontSize: 12 }}>
            <div style={{ ...nowrap, color: p.soft }} title={c.fromPoints.join(", ")}>
              Nhận: {c.fromPoints.length ? c.fromPoints.join(", ") : "—"}
            </div>
            <div style={{ ...nowrap, color: p.muted }} title={c.toPoints.join(", ")}>
              Dỡ: {c.toPoints.length ? c.toPoints.join(", ") : "—"}
            </div>
          </span>,
          <Num key="t" bold>
            {fmt(c.trips, 0)}
          </Num>,
          ...kindCells(c.land, c.coal, p, "c"),
        ],
      }))}
      total={[
        <span key="a">Lũy kế · {rows.length} xe</span>,
        <span key="b" />,
        <Num key="t" bold>
          {fmt(s.trips, 0)}
        </Num>,
        ...kindCells(s.land, s.coal, p, "s"),
      ]}
      railRight={
        <Rail side="right" image={imgTruck} big={String(rows.length)} caption="xe vận tải">
          <Tile color={p.land} label="Đất" value={`${fmt(s.land.cubicMeter, 0)} m³`} sub={`${fmt(s.land.ton, 0)} tấn · ${fmt(s.land.trips, 0)} ch`} />
          <Tile color={p.coal} label="Than" value={`${fmt(s.coal.ton, 0)} tấn`} sub={`${fmt(s.coal.cubicMeter, 0)} m³ · ${fmt(s.coal.trips, 0)} ch`} />
        </Rail>
      }
    />
  );
}

/** Thông báo khối trống: nếu đơn vị có Nhập liệu ở ngày khác thì nói rõ ngày gần nhất. */
function emptyNote(label: string, latest?: string) {
  return latest ? `Chưa có dòng Nhập liệu ${label} trong khoảng này — nhập gần nhất ngày ${dmy(latest)}.` : `Chưa có dòng nào trong Nhập liệu ${label} ở bộ lọc này.`;
}

/** Sàng tuyển tiêu thụ (Nhập liệu Sàng tuyển, theo máy xúc): Máy xúc, Đất, Than. */
function SttSlab({ rows, latest, expanded, onToggle }: { rows: BoardStt[]; latest?: string } & ExpandProps) {
  const p = usePalette();
  const m3 = rows.reduce((a, r) => a + r.cubicMeter, 0);
  const ton = rows.reduce((a, r) => a + r.ton, 0);
  const trips = rows.reduce((a, r) => a + r.trips, 0);
  return (
    <GridSlab
      title="Sàng tuyển tiêu thụ"
      expanded={expanded}
      onToggle={onToggle}
      summary={<>Lũy kế <b>{rows.length}</b> máy xúc · <b>{fmt(trips, 0)}</b> chuyến</>}
      cols="minmax(90px,1.4fr) minmax(80px,1fr) minmax(80px,1fr)"
      heads={["Máy xúc", "Đất m³", "Than tấn"]}
      rightFrom={1}
      empty={emptyNote("Sàng tuyển tiêu thụ", latest)}
      rows={rows.map((r) => ({
        key: r.excavator,
        cells: [
          <Txt key="m" bold title={r.excavator}>
            {r.excavator}
          </Txt>,
          <Num key="l" color={p.land} bold>
            {q(r.cubicMeter)}
          </Num>,
          <Num key="c" color={p.coal} bold>
            {q(r.ton)}
          </Num>,
        ],
      }))}
      total={[
        <span key="a">Lũy kế · {rows.length} máy</span>,
        <Num key="l" color={p.land} bold>
          {fmt(m3, 0)}
        </Num>,
        <Num key="c" color={p.coal} bold>
          {fmt(ton, 0)}
        </Num>,
      ]}
    />
  );
}

/**
 * Cơ khí cầu đường (Số máy, Giờ hoạt động, Nhiên liệu tiêu thụ) / Công trường khoan (Số máy, Vị trí khoan, Sản lượng, Nhiên liệu TH)
 * — Nhập liệu của đơn vị, theo máy (chủ dự án 2026-12-19).
 */
function WorkSlab({ title, rows, khoan, latest, expanded, onToggle }: { title: string; rows: BoardWork[]; khoan: boolean; latest?: string } & ExpandProps) {
  const p = usePalette();
  const hours = rows.reduce((a, r) => a + r.hours, 0);
  const mks = rows.reduce((a, r) => a + r.meters, 0);
  const fuel = rows.reduce((a, r) => a + r.fuel, 0);
  return (
    <GridSlab
      title={title}
      expanded={expanded}
      onToggle={onToggle}
      summary={
        <>
          Lũy kế <b>{rows.length}</b> máy
          {khoan ? <> · <b>{fmt(mks, 0)}</b> mks</> : <> · <b>{fmt(hours, 1)}</b> giờ</>}
        </>
      }
      cols={khoan ? "minmax(90px,1.2fr) minmax(70px,1fr) minmax(70px,.8fr) minmax(70px,.8fr)" : "minmax(100px,1.4fr) minmax(70px,1fr) minmax(70px,1fr)"}
      heads={khoan ? ["Số máy", "Vị trí khoan", "Sản lượng (mks)", "Nhiên liệu TH (lít)"] : ["Số máy", "Giờ HĐ", "Nhiên liệu tiêu thụ (lít)"]}
      rightFrom={khoan ? 2 : 1}
      empty={emptyNote(title, latest)}
      rows={rows.map((r) => ({
        key: r.machine,
        cells: [
          <span key="m" style={{ ...nowrap, fontWeight: 800 }} title={r.group || undefined}>
            {r.machine}
            {r.group && <span style={{ fontWeight: 400, color: p.muted, marginLeft: 6, fontSize: 12 }}>{r.group}</span>}
          </span>,
          ...(khoan
            ? [
                <Txt key="v" muted title={r.place}>
                  {r.place || "—"}
                </Txt>,
                <Num key="s" color={p.accent} bold>
                  {q(r.meters)}
                </Num>,
              ]
            : [
                <Num key="h" bold>
                  {q(r.hours, 1)}
                </Num>,
              ]),
          <Num key="f" bold>
            {q(r.fuel)}
          </Num>,
        ],
      }))}
      total={[
        <span key="a">Lũy kế · {rows.length} máy</span>,
        ...(khoan
          ? [
              <span key="v" />,
              <Num key="s" color={p.accent} bold>
                {fmt(mks, 0)}
              </Num>,
            ]
          : [
              <Num key="h" bold>
                {fmt(hours, 1)}
              </Num>,
            ]),
        <Num key="f" bold>
          {fmt(fuel, 0)}
        </Num>,
      ]}
    />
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
