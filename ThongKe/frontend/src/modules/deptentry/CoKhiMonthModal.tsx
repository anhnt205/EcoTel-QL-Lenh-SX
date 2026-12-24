import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalendarClock, ChevronDown, ClipboardList, GripVertical, Loader2, Plus, RotateCcw, Save, X, XCircle } from "lucide-react";
import { FlatColumnToggle, useHiddenColumns, type ToggleCol } from "@/modules/dataentry/components/FlatColumnToggle";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { MemoBlock } from "@/components/common/MemoBlock";
import { useRowWindow } from "@/components/common/useRowWindow";
import { fetchDepartments } from "@/modules/dataentry/services/masterDataService";
import { MonthPicker } from "@/modules/catalog/design/MonthInput";
import type { EntryConfig } from "./entryConfigs";
import { useDeptLookups } from "./deptSources";
import { bulkCreate, deleteEntries, entriesBetween, updateEntry } from "./deptEntryService";
import { BULK_BATCH, chunk, parseNumber, shiftIdOf, type DeptPayload } from "./entryLogic";
import { parseClipboardGrid } from "./sheetLogic";
import { daysInMonth } from "./khoanWorkbook";
import { DUY_TU_LABEL, GROUPS, MAX_DATA_KEYS, compareMachines, groupName, jobColsOf, newJobCol, pasteStart, sumLinesOf, type JobCol } from "./coKhiLogic";
import { DAY_NOTE, SHIFTS, calcMachine, fmtMonthNum, isFuelCol, dayKey, loadMonth, planMonthMove, sameData, shiftData, shiftKey, sumDays, type DayCalc, type Loaded, type MonthCells, type ShiftCalc, type Sums } from "./coKhiMonth";

/**
 * Cơ khí cầu đường — bảng NHẬP THEO THÁNG (2026-12-16, chủ dự án liệt kê cột theo sheet "Chi tiết giờ gạt"): mỗi máy 30/31 dòng ngày +
 * dòng CỘNG, cột chia Ca 1 / Ca 2 / Ca 3 / Cộng. Cột giờ theo ĐƠN VỊ (tiêu đề chọn từ danh mục Đơn vị) và theo CÔNG VIỆC (tiêu đề gõ
 * chữ) thêm được tuỳ ý. Công thức ở coKhiMonth.ts. Dán được một khối copy (theo thứ tự cột đang hiện trên bảng — cột tự tính bỏ qua).
 */

interface Col {
  id: string;
  /** nhãn nhóm (tầng 1) — không có = ô tiêu đề cao 2 tầng */
  group?: string;
  /** cột của nhóm giờ theo đơn vị / công việc (tiêu đề sửa được) */
  job?: JobCol;
  label: string;
  w: number;
  /** ô gõ: theo ca / theo ngày / tồn đầu ngày 1 / chữ theo ngày */
  input?: { key: string; shift?: string; scope: "shift" | "day" | "begin" | "text" };
  value?: (d: DayCalc) => number | null;
  /** giá trị gợi ý (chữ mờ) khi ô gõ để trống */
  hint?: (d: DayCalc) => number | null;
  total?: (t: Sums, isGrand: boolean) => number | null;
  sumCol?: boolean;
  /** cột soát: khác 0 thì tô đỏ */
  warn?: boolean;
}

const W = 46;

/** 4 cột Ca 1 / Ca 2 / Ca 3 / Cộng của một đại lượng */
function shiftCols(id: string, group: string, get: (c: ShiftCalc) => number | null, sumKey: string, input?: string, w = W, job?: JobCol): Col[] {
  return [
    ...SHIFTS.map((s) => ({
      id: `${id}${s}`,
      group,
      job,
      label: `CA${s}`,
      w,
      input: input ? { key: input, shift: s, scope: "shift" as const } : undefined,
      value: (d: DayCalc) => get(d.shifts[s]),
      // dòng CỘNG / TỔNG cộng cả từng cột ca như file (2026-12-17, chủ dự án: "bên dưới là tính tổng hết từng cột đó")
      total: (t: Sums) => t.byShift[`${sumKey}|${s}`] ?? null,
    })),
    { id: `${id}S`, group, job, label: "CỘNG", w: w + 4, sumCol: true, value: (d: DayCalc) => d.sum[sumKey] ?? null, total: (t: Sums) => t.sum[sumKey] ?? null },
  ];
}

/** Khoá ô CA HĐ (gõ / dán số 1 = ca có hoạt động) */
export const TICK_KEY = "caHd";

/**
 * Cột của bảng, đúng thứ tự + tiêu đề như file "Chi tiết giờ hoạt động máy gạt" (ảnh chủ dự án gửi 2026-12-16: TÊN MÁY | HỆ SỐ LOẠI |
 * NGÀY HĐ | CA HĐ CA1 CA2 CA3 CỘNG | LŨY KẾ | Giờ … | Khai thác 1 … | TỔNG GIỜ HĐ | PV đơn vị | NL TỒN ĐẦU | NHIÊN LIỆU LĨNH | …).
 */
function buildCols(jobs: readonly JobCol[]): Col[] {
  return [
    { id: "name", label: "TÊN MÁY", w: 86 },
    { id: "k", label: "HỆ SỐ LOẠI", w: 52, input: { key: "kFactor", scope: "day" }, value: (d) => (d.kTyped ? d.kFactor : null), hint: (d) => (d.kTyped ? null : d.kFactor) },
    { id: "day", label: "NGÀY HĐ", w: 40 },
    // CA HĐ: gõ / dán số 1 ở ca nào = máy hoạt động ca đó (2026-12-16, chủ dự án: "Ca hoạt động bạn để nhập số 1 đi, nhập số 1 ca nào thì
    // hiểu là hoạt động ca đó"); ô trống mà ca có giờ thì hiện số 1 mờ (tự tính có làm), gõ 0 để bỏ
    ...SHIFTS.map((s) => ({
      id: `ca${s}`,
      group: "CA HĐ",
      label: `CA${s}`,
      w: 38,
      input: { key: TICK_KEY, shift: s, scope: "shift" as const },
      value: (d: DayCalc) => d.shifts[s].caHd || null,
      hint: (d: DayCalc) => d.shifts[s].caHd || null,
      total: (t: Sums) => t.byShift[`caHd|${s}`] ?? null,
    })),
    { id: "caS", group: "CA HĐ", label: "CỘNG", w: 42, sumCol: true, value: (d) => d.sum.caHd ?? null, total: (t) => t.sum.caHd ?? null },
    { id: "cum", label: "LŨY KẾ", w: 44, value: (d) => d.caCum, total: (t) => t.sum.caHd ?? null },
    ...shiftCols("h", "Giờ", (c) => c.hours, "hours", "hours"),
    ...jobs.flatMap((j) => shiftCols(`j_${j.key}_`, j.key, (c) => c.jobs[j.key] ?? null, j.key, j.key, W, j)),
    ...shiftCols("dt", DUY_TU_LABEL, (c) => c.duyTu, "duyTu"),
    // TỔNG GIỜ HĐ = cột BJ của file: các cột việc + duy tu − Giờ (cột soát: đúng = 0 → để trống; khác 0 tô đỏ)
    { id: "tg", label: "TỔNG GIỜ HĐ", w: 56, sumCol: true, warn: true, value: (d) => d.sum.total ?? null, total: (t) => t.sum.total ?? null },
    // PV đơn vị khác: MỘT ô theo ngày như cột BK của file (trước chia 3 ca → dán file bị lệch cột)
    { id: "pv", label: "PV đơn vị khác", w: 60, input: { key: "pvOther", scope: "day" }, value: (d) => d.pv, total: (t) => t.sum.pv ?? null },
    ...SHIFTS.map((s) => ({
      id: `b${s}`,
      group: "NL TỒN ĐẦU",
      label: `CA${s}`,
      w: 56,
      input: s === "1" ? { key: "fuelBegin", shift: "1", scope: "begin" as const } : undefined,
      value: (d: DayCalc) => (s === "1" && d.day === 1 ? (d.beginTyped ? d.shifts["1"].begin : null) : d.shifts[s].begin),
      hint: s === "1" ? (d: DayCalc) => (d.beginTyped ? null : d.shifts["1"].begin) : undefined,
    })),
    ...shiftCols("li", "NHIÊN LIỆU LĨNH", (c) => c.issued, "issued", "fuelIssued", 56),
    ...shiftCols("dm", "NHIÊN LIỆU ĐỊNH MỨC", (c) => c.norm, "norm", undefined, 58),
    // tiêu đề 3 cột nhiên liệu theo chủ dự án 2026-12-22 ("HS công ty điều chỉnh, Nhiên liệu ĐM*HS", "NL tồn cuối > Nhiên liệu tồn cuối")
    { id: "co", label: "HS công ty điều chỉnh", w: 60, input: { key: "coFactor", scope: "day" }, value: (d) => (d.coTyped ? d.coFactor : null), hint: (d) => (d.coTyped ? null : d.coFactor) },
    { id: "dmhs", label: "Nhiên liệu ĐM*HS", w: 64, value: (d) => d.normAdj, total: (t) => t.normAdj },
    ...shiftCols("tt", "NHIÊN LIỆU TIÊU THỤ", (c) => c.used, "used", undefined, 56),
    ...SHIFTS.map((s) => ({
      id: `e${s}`,
      group: "NHIÊN LIỆU TỒN CUỐI",
      label: `CA${s}`,
      w: 58,
      input: { key: "fuelEnd", shift: s, scope: "shift" as const },
      value: (d: DayCalc) => (d.shifts[s].endTyped ? d.shifts[s].end : null),
      hint: (d: DayCalc) => (d.shifts[s].endTyped ? null : d.shifts[s].end),
      total: s === "3" ? (t: Sums) => t.lastEnd : undefined,
    })),
    { id: "ss", label: "So sánh", w: 60, value: (d) => d.diff, total: (t) => t.diff },
    { id: "sshs", label: "So sánh áp HS", w: 64, value: (d) => d.diffAdj, total: (t) => t.diffAdj },
    // chủ dự án: "Cột cuối để trống" — không tiêu đề, gõ chữ tuỳ ý (lưu theo ngày)
    { id: "note", label: "", w: 140, input: { key: DAY_NOTE, scope: "text" } },
  ];
}
/** cột cố định bên trái (vị trí tính theo độ rộng các cột cố định đang hiện) */
const STICKY_IDS = ["name", "k", "day"];
/** khoá ẩn cột = nhóm (CA HĐ, Giờ, từng đơn vị / công việc, NHIÊN LIỆU LĨNH…) hoặc id cột đơn */
const segKeyOf = (c: Col) => c.group ?? c.id;
/** luôn hiện: tên máy + ngày (bỏ đi thì không biết dòng nào) */
const LOCKED = new Set(["name", "day"]);
const WIDTH_KEY = "tk.cokhi.colWidths.v1";
const MIN_W = 28;
const HIDDEN_KEY = "tk.cokhi.hiddenMachines";
/** Thứ tự máy do người dùng kéo thả (trong từng nhóm) — nhớ theo máy tính này. */
const ORDER_KEY = "tk.cokhi.machineOrder";

// số nhiên liệu hiện làm tròn số nguyên (2026-12-24) — xem isFuelCol / fmtMonthNum (coKhiMonth.ts)
const fmt = (n: number | null | undefined, zero = false, id = "") => fmtMonthNum(n, isFuelCol(id), zero);
const pad2 = (n: number) => String(n).padStart(2, "0");
const thisMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
};
const cellKeyOf = (c: Col, day: number) => (c.input!.scope === "day" || c.input!.scope === "text" ? dayKey(day, c.input!.key) : shiftKey(day, c.input!.shift!, c.input!.key));

type Row = { t: "group"; name: string } | { t: "day"; machine: string; day: number } | { t: "sum"; machine: string };

export function CoKhiMonthModal({
  config,
  onClose,
  onSuccess,
  initialMonth,
  focusMachine,
  focusDay,
  view,
  reloadKey,
}: {
  config: EntryConfig;
  onClose?: () => void;
  onSuccess?: () => void;
  /** chỉ xem (bảng trên trang danh sách): cùng mẫu biểu nhập, không ô nhập, chỉ máy có số liệu; nút Sửa mở biểu nhập tháng đó */
  view?: { onEdit: (ym: string, machine?: string) => void };
  /** đổi giá trị → tải lại số liệu (sau khi biểu nhập lưu) */
  reloadKey?: unknown;
  /** "yyyy-mm" — mở sẵn tháng này (Chỉnh sửa dòng đã tick) */
  initialMonth?: string;
  /** cuộn tới máy này khi mở */
  focusMachine?: string;
  /** ngày trong tháng của dòng cần tới */
  focusDay?: number;
}) {
  const { ctx, rawShifts, ready } = useDeptLookups(config);
  const deptQ = useQuery({ queryKey: ["masterData", "departments"], queryFn: fetchDepartments, staleTime: 5 * 60_000 });
  const units = useMemo(
    () => (deptQ.data ?? []).filter((d) => d.code).map((d) => ({ code: String(d.code).trim(), name: d.name ?? "" })),
    [deptQ.data],
  );
  const [ym, setYm] = useState(() => initialMonth || thisMonth());
  const year = Number(ym.slice(0, 4));
  const month = Number(ym.slice(5, 7));
  const days = daysInMonth(year, month);

  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [cells, setCells] = useState<Record<string, MonthCells>>({});
  const [jobs, setJobs] = useState<JobCol[]>([]);
  const [duyTuLabel, setDuyTuLabel] = useState(DUY_TU_LABEL);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reload, setReload] = useState(0);
  // chuyển số liệu sang tháng khác (planMonthMove): số mang theo chờ tháng đích tải xong; bản ghi tháng cũ xoá khi Xác nhận
  const pendingMove = useRef<{ target: string; carried: Record<string, MonthCells>; jobs: JobCol[]; from: string; ids: number[] } | null>(null);
  const [movedFrom, setMovedFrom] = useState<{ from: string; ids: number[] } | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);
  const [moving, setMoving] = useState(false);
  const [pickOpen, setPickOpen] = useState(false);
  const [pickSearch, setPickSearch] = useState("");
  // 2026-12-18 (chủ dự án: "thêm nút để tôi bỏ máy đi"): máy đã bỏ khỏi bảng nhập — nhớ theo máy tính này; máy nào lại có số liệu
  // thì tự hiện lại (không bao giờ ẩn số liệu đã lưu)
  const [hidden, setHidden] = useState<string[]>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? "[]");
      return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
    } catch {
      return [];
    }
  });
  const [order, setOrder] = useState<string[]>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(ORDER_KEY) ?? "[]");
      return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
    } catch {
      return [];
    }
  });
  const [dragM, setDragM] = useState<string | null>(null);
  const saveHidden = (next: string[]) => {
    setHidden(next);
    try {
      localStorage.setItem(HIDDEN_KEY, JSON.stringify(next));
    } catch {
      /* không lưu được thì chỉ nhớ trong phiên này */
    }
  };

  // tải tháng trước (lấy hệ số / tồn cuối đầu tháng, tên cột) + tháng đang nhập
  useEffect(() => {
    let alive = true;
    setLoaded(null);
    const prev = new Date(year, month - 2, 1);
    entriesBetween(config.slug, `${prev.getFullYear()}-${pad2(prev.getMonth() + 1)}-01`, `${ym}-${pad2(days)}`)
      .then((list) => {
        if (!alive) return;
        const l = loadMonth(ym, days, list);
        setLoaded(l);
        setJobs(l.jobs);
        setDuyTuLabel(l.duyTuLabel);
        const mv = pendingMove.current;
        pendingMove.current = null;
        if (mv && mv.target === ym) {
          // số mang từ tháng cũ sang: đè lên ô tháng này (đã kiểm không trùng máy / ngày), chờ Xác nhận
          const next = { ...l.cells };
          for (const [m, c] of Object.entries(mv.carried)) next[m] = { ...(next[m] ?? {}), ...c };
          setCells(next);
          // cột đơn vị / công việc của tháng cũ mà tháng này chưa có → thêm vào (không thì số của cột đó không hiện, không lưu)
          setJobs([...l.jobs, ...mv.jobs.filter((j) => !l.jobs.some((x) => x.key === j.key))]);
          setMovedFrom({ from: mv.from, ids: mv.ids });
          setDirty(true);
        } else {
          setCells(l.cells);
          setMovedFrom(null);
          setDirty(false);
        }
      })
      .catch((err) => alive && toast.error(`Không tải được số liệu tháng: ${err instanceof Error ? err.message : "lỗi máy chủ"}`));
    return () => {
      alive = false;
    };
  }, [config.slug, ym, year, month, days, reload, reloadKey]);

  const cols = useMemo(() => buildCols(jobs), [jobs]);
  // ── ẩn cột / kéo độ rộng cột (2026-12-22, chủ dự án: "Thêm nút điều chỉnh kích thước/ ẩn cột nhé") — nhớ theo máy tính này.
  // Ẩn theo NHÓM cột (CA1…CỘNG của một đại lượng ẩn cùng nhau). Cột ẩn vẫn được ĐẾM khi dán từ file (dán theo `cols` đầy đủ) → không lệch.
  const [hiddenSegs, setHiddenSegs] = useHiddenColumns("tk.cokhi.hiddenCols.v1");
  const [colWidths, setColWidths] = useState<Record<string, number>>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(WIDTH_KEY) ?? "{}");
      return v && typeof v === "object" ? v : {};
    } catch {
      return {};
    }
  });
  const saveWidths = (next: Record<string, number>) => {
    setColWidths(next);
    try {
      localStorage.setItem(WIDTH_KEY, JSON.stringify(next));
    } catch {
      /* không lưu được thì vẫn dùng trong phiên */
    }
  };
  const widthOf = (c: Col) => colWidths[c.id] ?? c.w;
  // 2026-12-22 (chủ dự án: "bỏ cột trống này đi … nó có số liệu gì đâu", "đếm theo các cột đang hiển thị thôi"): đã xoá cột trống sau Gạt duy tu;
  // dán từ Excel đếm cột theo các cột ĐANG HIỆN (`shown`)
  const isShown = (c: Col) => !hiddenSegs.has(segKeyOf(c)) || LOCKED.has(segKeyOf(c));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const shown = useMemo(() => cols.filter(isShown), [cols, hiddenSegs]);
  const ciOf = useMemo(() => new Map(cols.map((c, i) => [c.id, i])), [cols]);
  const stickyLeft = useMemo(() => {
    const out: Record<string, number> = {};
    let x = 0;
    for (const c of shown) {
      if (!STICKY_IDS.includes(c.id)) break;
      out[c.id] = x;
      x += colWidths[c.id] ?? c.w;
    }
    return out;
  }, [shown, colWidths]);
  const stickyKey = JSON.stringify(stickyLeft);
  const startResize = (c: Col, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const x0 = e.clientX;
    const w0 = widthOf(c);
    let last = w0;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    const move = (ev: MouseEvent) => {
      last = Math.max(MIN_W, Math.min(600, Math.round(w0 + ev.clientX - x0)));
      setColWidths((p) => ({ ...p, [c.id]: last }));
    };
    const up = () => {
      document.removeEventListener("mousemove", move);
      document.removeEventListener("mouseup", up);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      setColWidths((p) => {
        const next = { ...p, [c.id]: last };
        try {
          localStorage.setItem(WIDTH_KEY, JSON.stringify(next));
        } catch {
          /* bỏ qua */
        }
        return next;
      });
    };
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", up);
  };
  const resizer = (c: Col) => (
    <span
      role="separator"
      aria-orientation="vertical"
      title="Kéo để đổi độ rộng cột — nhấp đúp để về độ rộng mặc định"
      onMouseDown={(e) => startResize(c, e)}
      onDoubleClick={(e) => {
        e.stopPropagation();
        const next = { ...colWidths };
        delete next[c.id];
        saveWidths(next);
      }}
      className="absolute right-0 top-0 z-10 h-full w-1.5 cursor-col-resize hover:bg-white/50"
    />
  );

  // máy: danh mục (đã xếp như file) + máy có số liệu nhưng không còn trong danh mục
  const allMachines = useMemo(() => {
    const list = (ctx.opts.machine ?? []).map((o) => o.value);
    const extra = Object.keys(cells).filter((m) => !list.includes(m));
    const base = [...list, ...extra].sort(compareMachines);
    if (!order.length) return base;
    // thứ tự kéo thả chỉ đổi vị trí TRONG nhóm (nhóm giữ nguyên thứ tự như file); máy chưa có trong thứ tự đã lưu xếp sau, theo thứ tự cũ
    const pos = new Map(order.map((m, i) => [m, i]));
    const baseIdx = new Map(base.map((m, i) => [m, i]));
    const key = (m: string) => pos.get(m) ?? 1e6 + (baseIdx.get(m) ?? 0);
    return [...base].sort((a, b) => (groupName(a) === groupName(b) ? key(a) - key(b) : (baseIdx.get(a) ?? 0) - (baseIdx.get(b) ?? 0)));
  }, [ctx.opts.machine, cells, order]);
  const hasData = useCallback((m: string) => Object.values(cells[m] ?? {}).some((v) => v.trim() !== ""), [cells]);
  const machines = useMemo(
    () =>
      // bảng xem: chỉ máy có số liệu trong tháng; bảng nhập: bỏ máy đã "Bỏ máy" (trừ khi máy đó có số liệu)
      view ? allMachines.filter(hasData) : allMachines.filter((m) => !hidden.includes(m) || hasData(m)),
    [allMachines, hasData, hidden, view],
  );
  /** Kéo máy `from` thả vào vị trí máy `to` (cùng nhóm) — lưu thứ tự cả danh sách. */
  const moveMachine = (from: string, to: string) => {
    if (from === to || groupName(from) !== groupName(to)) return;
    const next = allMachines.filter((m) => m !== from);
    next.splice(next.indexOf(to) + (allMachines.indexOf(from) < allMachines.indexOf(to) ? 1 : 0), 0, from);
    setOrder(next);
    try {
      localStorage.setItem(ORDER_KEY, JSON.stringify(next));
    } catch {
      /* không lưu được thì chỉ nhớ trong phiên này */
    }
  };
  const hiddenCount = allMachines.filter((m) => hidden.includes(m) && !hasData(m)).length;
  /** Bỏ máy khỏi bảng nhập. Máy đang có số liệu tháng này → xoá các số đó (khi bấm Xác nhận). */
  const removeMachine = (m: string) => {
    if (hasData(m)) {
      if (!window.confirm(`Máy ${m} đang có số liệu tháng ${month}/${year}. Bỏ máy sẽ XOÁ các số đó khi bấm Xác nhận. Tiếp tục?`)) return;
      setCells((prev) => ({ ...prev, [m]: {} }));
      setDirty(true);
    }
    if (!hidden.includes(m)) saveHidden([...hidden, m]);
  };

  const rows = useMemo(() => {
    const out: Row[] = [];
    let g = "";
    for (const m of machines) {
      const name = groupName(m);
      if (name !== g) {
        g = name;
        const idx = (GROUPS as readonly string[]).indexOf(name);
        out.push({ t: "group", name: `${String.fromCharCode(65 + (idx < 0 ? GROUPS.length : idx))}. ${name}` });
      }
      for (let day = 1; day <= days; day++) out.push({ t: "day", machine: m, day });
      out.push({ t: "sum", machine: m });
    }
    return out;
  }, [machines, days]);

  // tính theo máy, nhớ theo đối tượng ô của máy (gõ một ô chỉ tính lại máy đó)
  const cache = useRef(new WeakMap<MonthCells, { days: number; loaded: Loaded | null; jobs: JobCol[]; calc: DayCalc[]; sums: Sums }>());
  const EMPTY = useRef<Record<string, MonthCells>>({});
  const calcOf = useCallback(
    (m: string) => {
      const c = cells[m] ?? (EMPTY.current[m] ??= {});
      const hit = cache.current.get(c);
      if (hit && hit.days === days && hit.loaded === loaded && hit.jobs === jobs) return hit;
      const calc = calcMachine(m, days, c, loaded?.prior[m], jobs);
      const v = { days, loaded, jobs, calc, sums: sumDays(calc) };
      cache.current.set(c, v);
      return v;
    },
    [cells, days, loaded, jobs],
  );
  // TỔNG CỘNG: tồn cuối CA3 = cộng tồn cuối cuối cùng của từng máy (file: LOOKUP ô cuối từng máy)
  const grand = useMemo(() => {
    const g = sumDays(machines.flatMap((m) => calcOf(m).calc));
    g.lastEnd = machines.reduce<number | null>((s, m) => { const e = calcOf(m).sums.lastEnd; return e === null ? s : (s ?? 0) + e; }, null);
    return g;
  }, [machines, calcOf]);

  const setCell = (m: string, key: string, v: string) => {
    setCells((prev) => ({ ...prev, [m]: { ...prev[m], [key]: v } }));
    setDirty(true);
  };

  // ── cột đơn vị / công việc: thêm, đổi tên, bỏ ──────────────────────────────────────────────────────────────────
  const addJob = (kind: "unit" | "work") => {
    setJobs((prev) => {
      const col = newJobCol(kind, kind === "unit" ? "" : "Công việc mới", prev.map((j) => j.key));
      // cột đơn vị thêm ở cuối nhóm đơn vị, cột công việc ở cuối nhóm công việc
      const at = kind === "unit" ? prev.filter((j) => j.kind === "unit").length : prev.length;
      return [...prev.slice(0, at), col, ...prev.slice(at)];
    });
    setDirty(true);
  };
  const renameJob = (key: string, label: string) => {
    setJobs((prev) => prev.map((j) => (j.key === key ? { ...j, label } : j)));
    setDirty(true);
  };
  const removeJob = (j: JobCol) => {
    const suffix = `.${j.key}`;
    const used = Object.values(cells).some((c) => Object.entries(c).some(([k, v]) => k.endsWith(suffix) && v.trim() !== ""));
    if (used && !window.confirm(`Cột "${j.label || "(chưa chọn)"}" đang có số liệu tháng này. Bỏ cột sẽ xoá các số đó khi Lưu. Tiếp tục?`)) return;
    setJobs((prev) => prev.filter((x) => x.key !== j.key));
    if (used)
      setCells((prev) => Object.fromEntries(Object.entries(prev).map(([m, c]) => [m, Object.fromEntries(Object.entries(c).filter(([k]) => !k.endsWith(suffix)))])));
    setDirty(true);
  };

  const win = useRowWindow(rows.length, { estimate: 41, overscan: 20, threshold: 60 });
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const { scrollRef } = win;
  const setWrap = useCallback(
    (el: HTMLDivElement | null) => {
      wrapRef.current = el;
      scrollRef(el);
    },
    [scrollRef],
  );

  // ── bàn phím: Enter / ↓ / ↑ sang cùng cột dòng ngày kế ──────────────────────────────────────────────────────
  const focusCell = (ri: number, ci: number) => {
    win.ensureVisible(ri);
    setTimeout(() => wrapRef.current?.querySelector<HTMLInputElement>(`tr[data-ri="${ri}"] input[data-ci="${ci}"]`)?.focus(), 40);
  };
  const onKey = (e: React.KeyboardEvent<HTMLInputElement>, ri: number, ci: number) => {
    // bàn phím lưới chung (lib/gridKeyboard.ts) đã nhảy ô thì thôi — chỉ lo khi dòng đích chưa được dựng (bảng ảo hoá)
    if (e.nativeEvent.defaultPrevented) return;
    const dir = e.key === "Enter" || e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    for (let r = ri + dir; r >= 0 && r < rows.length; r += dir) if (rows[r].t === "day") return focusCell(r, ci);
  };

  // ── dán khối (chuột phải → Dán hoặc Ctrl+V): xếp theo thứ tự cột đang hiện, dòng theo dòng máy-ngày + dòng Cộng ──
  const onPaste = (e: React.ClipboardEvent<HTMLInputElement>, ri: number, col: Col) => {
    const grid = parseClipboardGrid(e.clipboardData.getData("text/plain"));
    if (grid.length <= 1 && (grid[0]?.length ?? 0) <= 1) return; // một ô: dán bình thường
    e.preventDefault();
    const dataRows = rows.map((r, i) => [r, i] as const).filter(([r]) => r.t !== "group");
    const start = dataRows.findIndex(([, i]) => i === ri);
    // Dán cả dòng file (có TÊN MÁY | HỆ SỐ | NGÀY HĐ ở đầu): đếm cột từ cột TÊN MÁY và đưa mỗi dòng vào đúng máy / ngày ghi trên dòng đó,
    // bỏ dòng tiêu đề nhóm / dòng cộng của file (2026-12-16, chủ dự án: "khi copy paste vào thì bạn đếm hàng cột để nhận đúng dữ liệu nhé,
    // người dùng sẽ copy cả cột cộng vào hoặc cột pm tự tính"). Dán từ giữa dòng: đếm cột từ ô đang đứng (cột tự tính vẫn chiếm chỗ, bỏ qua).
    const known = new Set(machines);
    const byName = grid.some((line) => known.has((line[0] ?? "").trim()));
    // 2026-12-22 (chủ dự án: "đếm theo các cột đang hiển thị thôi"): cột đếm khi dán = các cột ĐANG HIỆN trên bảng (cột đã ẩn không chiếm chỗ)
    // dán từ giữa dòng mà khối copy BẮT ĐẦU ở cột tự tính (không bấm vào được) → tự lùi điểm bắt đầu cho khớp (pasteStart, 2026-12-22)
    const here = shown.indexOf(col);
    const pos = byName ? 0 : pasteStart(grid, shown, here, parseNumber);
    // Cả dòng file mà bảng đang có cột thêm (không có trong file): đếm cột theo mẫu chuẩn của file (11 cột đơn vị / công việc có sẵn)
    // để không lệch — trừ khi dòng dán dài hơn mẫu file (file cũng đã thêm cột đó) (2026-12-17, chủ dự án: "copy paste cả như thế này, lấy đúng cột")
    const std = jobColsOf({}, []).map((p) => jobs.find((j) => j.key === p.key) ?? p);
    const stdCols = std.length !== jobs.length || std.some((j, i) => j.key !== jobs[i]?.key) ? buildCols(std).filter(isShown) : shown;
    const widest = Math.max(...grid.map((l) => l.length));
    const layout = byName && stdCols !== shown && widest <= stdCols.length ? stdCols : shown;
    const dayAt = layout.findIndex((c) => c.id === "day");
    // Dán từ giữa dòng (không có tên máy) mà khối có DÒNG CỘNG cuối mỗi máy (2026-12-22, chủ dự án: "tôi cop cả hàng cộng ở cuối mỗi máy, bạn
    // tự động nhảy qua cho tôi nhé"): bỏ dòng cộng, dòng sau nó sang NGÀY 1 của máy kế tiếp trên bảng (file 31 dòng / máy mà tháng 30 ngày,
    // hay bảng đã bỏ bớt máy, vẫn không lệch). Dòng thừa quá số ngày của tháng thì bỏ.
    const sumLines = byName ? new Set<number>() : sumLinesOf(grid, parseNumber);
    const seq: (Row | undefined)[] = [];
    if (sumLines.size) {
      const order = [...new Set(rows.flatMap((r) => (r.t === "day" ? [r.machine] : [])))];
      const first = rows[ri];
      let mi = first?.t === "day" ? order.indexOf(first.machine) : -1;
      let day = first?.t === "day" ? first.day : 0;
      grid.forEach((_, i) => {
        if (sumLines.has(i)) {
          seq.push(undefined);
          mi++;
          day = 1;
          return;
        }
        const m = order[mi];
        seq.push(m && day >= 1 && day <= days ? rows.find((r) => r.t === "day" && r.machine === m && r.day === day) : undefined);
        day++;
      });
    }
    const puts: [string, string, string][] = [];
    grid.forEach((line, dr) => {
      let target: Row | undefined;
      if (byName) {
        const m = (line[0] ?? "").trim();
        const day = Number((line[dayAt] ?? "").trim());
        if (!known.has(m) || !Number.isInteger(day)) return;
        target = rows.find((r) => r.t === "day" && r.machine === m && r.day === day);
      } else target = sumLines.size ? seq[dr] : dataRows[start + dr]?.[0];
      if (!target || target.t !== "day") return;
      const tg = target;
      line.forEach((raw, dc) => {
        const c = layout[pos + dc];
        if (!c?.input || (c.input.scope === "begin" && tg.day !== 1)) return;
        const v = raw.trim();
        puts.push([tg.machine, cellKeyOf(c, tg.day), v === "-" ? "" : v]);
      });
    });
    const n = puts.length;
    setCells((prev) => {
      const next = { ...prev };
      const touched = new Set<string>();
      for (const [m, key, v] of puts) {
        if (!touched.has(m)) {
          next[m] = { ...next[m] };
          touched.add(m);
        }
        next[m][key] = v;
      }
      return next;
    });
    setDirty(true);
    toast.success(`Đã dán ${grid.length} dòng (${n} ô nhập; cột tự tính bỏ qua${byName ? "; xếp theo tên máy + ngày trên từng dòng" : ""}${layout !== shown ? "; đếm cột theo mẫu file, cột thêm không nhận" : ""}${!byName && pos !== here ? `; khối copy bắt đầu từ cột tự tính "${[shown[pos].group, shown[pos].label].filter(Boolean).join(" ")}" — đã tự căn cột` : ""}${sumLines.size ? `; bỏ qua ${sumLines.size} dòng cộng, dòng sau mỗi dòng cộng sang máy kế tiếp` : ""}).`);
  };

  // ── lưu: mỗi máy / ngày / ca có số liệu = một bản ghi; ca hết số liệu thì xoá bản ghi cũ ─────────────────────
  const save = async () => {
    if (!loaded) return;
    const unnamed = jobs.find((j) => !j.label.trim() && Object.values(cells).some((c) => Object.entries(c).some(([k, v]) => k.endsWith(`.${j.key}`) && v.trim() !== "")));
    if (unnamed) return void toast.error(unnamed.kind === "unit" ? "Có cột đơn vị đã nhập giờ nhưng chưa chọn đơn vị — chọn đơn vị ở tiêu đề cột." : "Có cột công việc đã nhập giờ nhưng chưa có tên — gõ tên ở tiêu đề cột.");
    const creates: DeptPayload[] = [];
    const updates: [number, DeptPayload][] = [];
    const deletes: number[] = [];
    for (const m of allMachines) { // cả máy đã bỏ: ô đã xoá → bản ghi cũ bị xoá
      const { calc } = calcOf(m);
      for (const d of calc)
        for (const s of SHIFTS) {
          const data = shiftData(m, groupName(m), d, s, jobs, duyTuLabel);
          if (data && Object.keys(data).length > MAX_DATA_KEYS)
            return void toast.error(`Máy ${m} ngày ${d.day} ca ${s} có quá nhiều cột có số (mỗi ca tối đa ${MAX_DATA_KEYS} ô lưu) — bỏ bớt cột thêm không dùng.`);
          const old = loaded.entries.get(`${m}|${d.day}|${s}`);
          const payload: DeptPayload = { reportDate: `${ym}-${pad2(d.day)}`, shiftId: shiftIdOf(rawShifts, s), data: data ?? {} };
          if (data && old) {
            if (sameData(old.data, data)) continue;
            for (const k of Object.keys(old.data ?? {})) if (!(k in data)) data[k] = null; // xoá giá trị cũ
            updates.push([old.id, { ...payload, note: old.note ?? "" }]);
          } else if (data) creates.push(payload);
          else if (old) deletes.push(old.id);
        }
    }
    if (!creates.length && !updates.length && !deletes.length && !movedFrom?.ids.length) {
      toast.info("Không có thay đổi để lưu.");
      onClose?.(); // Xác nhận xong là đóng cửa sổ (2026-12-17)
      return;
    }
    if (creates.some((p) => p.shiftId === undefined)) return void toast.error("Chưa tải được danh mục Ca — thử lại sau giây lát.");
    setSaving(true);
    const id = toast.loading("Đang lưu…");
    try {
      for (const part of chunk(creates, BULK_BATCH)) await bulkCreate(config.slug, part);
      for (const part of chunk(updates, 8)) await Promise.all(part.map(([eid, p]) => updateEntry(config.slug, eid, p)));
      if (deletes.length) await deleteEntries(config.slug, deletes);
      // chuyển tháng: ghi xong tháng mới rồi mới xoá bản ghi tháng cũ (lỗi giữa chừng thì tháng cũ vẫn còn, không mất số)
      const fromYm = movedFrom?.from;
      if (movedFrom?.ids.length) await deleteEntries(config.slug, movedFrom.ids);
      setMovedFrom(null);
      toast.success(
        `Đã lưu tháng ${month}/${year}: thêm ${creates.length}, sửa ${updates.length}, xoá ${deletes.length} bản ghi (mỗi bản ghi = một máy / ngày / ca)${fromYm ? `; đã xoá ${movedFrom!.ids.length} bản ghi ở tháng ${Number(fromYm.slice(5, 7))}/${fromYm.slice(0, 4)}` : ""}.`,
        { id, duration: 6000 },
      );
      setReload((x) => x + 1);
      onSuccess?.();
      onClose?.(); // Xác nhận xong là đóng cửa sổ (2026-12-17, chủ dự án: "ấn Xác nhận thì đóng cửa sổ vào")
    } catch (err) {
      toast.error(`Lỗi khi lưu: ${(err as { response?: { data?: { message?: string } } }).response?.data?.message ?? (err instanceof Error ? err.message : "lỗi máy chủ")}`, { id });
      setReload((x) => x + 1);
    } finally {
      setSaving(false);
    }
  };

  const close = () => {
    if (dirty && !window.confirm("Số liệu vừa nhập chưa lưu. Đóng và bỏ các thay đổi?")) return;
    onClose?.();
  };
  const changeMonth = (v: string) => {
    if (!v || v === ym) return;
    if (dirty && !window.confirm("Số liệu vừa nhập chưa lưu. Chuyển tháng và bỏ các thay đổi?")) return;
    setYm(v);
  };
  /** Đổi tháng CỦA SỐ LIỆU: mang toàn bộ số đang có trên bảng sang tháng `target` (nhập nhầm tháng). */
  const moveToMonth = async (target: string) => {
    setMoveOpen(false);
    if (!target || target === ym || !loaded) return;
    const [ty, tm] = target.split("-").map(Number);
    const tDays = daysInMonth(ty, tm);
    setMoving(true);
    try {
      const prev = new Date(ty, tm - 2, 1);
      const tLoaded = loadMonth(target, tDays, await entriesBetween(config.slug, `${prev.getFullYear()}-${pad2(prev.getMonth() + 1)}-01`, `${target}-${pad2(tDays)}`));
      const plan = planMonthMove(cells, (m) => calcOf(m).calc, tLoaded, tDays);
      const n = Object.keys(plan.carried).length;
      if (!n) return void toast.info(`Tháng ${month}/${year} chưa có số liệu để chuyển.`);
      const list = (xs: string[]) => xs.slice(0, 6).join(", ") + (xs.length > 6 ? ` … (${xs.length} chỗ)` : "");
      if (plan.overflow.length) return void toast.error(`Tháng ${tm}/${ty} chỉ có ${tDays} ngày — có số ở ${list(plan.overflow)}. Xoá số các ngày đó rồi chuyển lại.`, { duration: 8000 });
      if (plan.clash.length) return void toast.error(`Tháng ${tm}/${ty} đã có số trùng máy / ngày: ${list(plan.clash)}. Không chuyển để tránh trùng dữ liệu — sửa hoặc xoá số đó ở tháng ${tm}/${ty} trước.`, { duration: 10000 });
      if (!window.confirm(`Chuyển số liệu của ${n} máy từ tháng ${month}/${year} sang tháng ${tm}/${ty}?\n\nBấm Xác nhận ở cuối bảng để lưu: số được ghi vào tháng ${tm}/${ty} và XOÁ khỏi tháng ${month}/${year}. Bấm Hủy thì không đổi gì.`)) return;
      pendingMove.current = { target, carried: plan.carried, jobs, from: ym, ids: [...loaded.entries.values()].map((e) => e.id) };
      setYm(target);
    } catch (err) {
      toast.error(`Không kiểm tra được tháng ${tm}/${ty}: ${err instanceof Error ? err.message : "lỗi máy chủ"}`);
    } finally {
      setMoving(false);
    }
  };
  const jumpTo = (m: string, day = 1) => {
    const i = rows.findIndex((r) => r.t === "day" && r.machine === m && r.day === day);
    if (i >= 0) focusCell(i, cols.findIndex((c) => c.id === "h1"));
  };
  // Chỉnh sửa từ dòng đã tick → tới máy đó khi bảng dựng xong
  const focused = useRef(false);
  useEffect(() => {
    if (focused.current || !focusMachine || !loaded || !rows.length) return;
    focused.current = true;
    jumpTo(focusMachine, Math.min(Math.max(focusDay ?? 1, 1), days));
    // chỉ một lần khi mở
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, rows.length, focusMachine]);

  // ── giao diện ──────────────────────────────────────────────────────────────────────────────────────────────
  const bd = "border-r border-b border-gray-200 dark:border-gray-700";
  const stickyStyle = (c: Col, bg?: string) => (c.id in stickyLeft ? { position: "sticky" as const, left: stickyLeft[c.id], zIndex: 2, ...(bg ? { background: bg } : {}) } : undefined);
  const segs: { group?: string; job?: JobCol; cols: Col[] }[] = [];
  for (const c of shown) {
    const last = segs[segs.length - 1];
    if (c.group && last?.group === c.group) last.cols.push(c);
    else segs.push({ group: c.group, job: c.job, cols: [c] });
  }
  const totalWidth = shown.reduce((s, c) => s + widthOf(c), 0);
  // danh sách cho nút "Hiển thị cột": mỗi nhóm cột một dòng (theo mọi cột, kể cả đang ẩn)
  const toggleCols: ToggleCol[] = [];
  for (const c of cols) {
    const key = segKeyOf(c);
    if (toggleCols.some((t) => t.key === key)) continue;
    const label = c.job
      ? c.job.label || (c.job.kind === "unit" ? "(đơn vị chưa chọn)" : "(công việc chưa đặt tên)")
      : c.id === "dt1"
        ? duyTuLabel || DUY_TU_LABEL
        : c.group ?? (c.label || "Cột ghi chú (cuối)");
    toggleCols.push({ key, label, req: LOCKED.has(key) });
  }  const unitOptions = (current: string) => (units.some((u) => u.code === current) || !current ? units : [{ code: current, name: "" }, ...units]);
  /** đơn vị đã có cột trong bảng (đánh dấu ✓ trong ô chọn, như các bảng khác) */
  const usedUnits = new Set(jobs.filter((j) => j.kind === "unit" && j.label).map((j) => j.label));
  /** máy đã có số liệu trong tháng (đánh dấu ✓ ở ô Số máy) */
  const machinesWithData = new Set(machines.filter((m) => Object.values(cells[m] ?? {}).some((v) => v.trim() !== "")));

  const groupHeader = (seg: { group?: string; job?: JobCol; cols: Col[] }) => {
    const j = seg.job;
    if (view) {
      const label = j ? (j.kind === "unit" ? units.find((u) => u.code === j.label) ? `${j.label} — ${units.find((u) => u.code === j.label)!.name}` : j.label : j.label) : seg.cols[0].id === "dt1" ? duyTuLabel : seg.group;
      return <span className="line-clamp-2" title={label}>{label}</span>;
    }
    if (!j && seg.cols[0].id === "dt1")
      return (
        <input
          className={`w-full h-6 rounded border px-1 text-[11px] font-semibold text-center text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-900 ${duyTuLabel.trim() ? "border-blue-200" : "border-amber-400"}`}
          value={duyTuLabel}
          placeholder={DUY_TU_LABEL}
          title={`${duyTuLabel} (giờ tự tính = Giờ − các cột đơn vị / công việc khác)`}
          onChange={(e) => {
            setDuyTuLabel(e.target.value);
            setDirty(true);
          }}
        />
      );
    if (!j) return <span className="line-clamp-2">{seg.group}</span>;
    const remove = !j.preset && (
      <button type="button" className="shrink-0 rounded p-0.5 text-gray-400 hover:bg-red-100 hover:text-red-600" title="Bỏ cột này" onClick={() => removeJob(j)}>
        <X className="w-3 h-3" />
      </button>
    );
    return (
      <div className="flex items-center gap-0.5">
        {j.kind === "unit" ? (
          <select
            className={`min-w-0 flex-1 h-6 rounded border px-0.5 text-[11px] font-semibold bg-white dark:bg-gray-900 ${j.label ? "border-blue-200 text-gray-900 dark:text-gray-100" : "border-amber-400 text-amber-700"}`}
            value={j.label}
            title={units.find((u) => u.code === j.label)?.name || "Chọn đơn vị"}
            onChange={(e) => renameJob(j.key, e.target.value)}
          >
            {!j.label && <option value="">— chọn đơn vị —</option>}
            {unitOptions(j.label).map((u) => (
              <option key={u.code} value={u.code}>
                {u.code !== j.label && usedUnits.has(u.code) ? "✓ " : ""}
                {u.code}
                {u.name ? ` — ${u.name}` : ""}
                {u.code !== j.label && usedUnits.has(u.code) ? " (đã có cột)" : ""}
              </option>
            ))}
          </select>
        ) : (
          <input
            className={`min-w-0 flex-1 h-6 rounded border px-1 text-[11px] font-semibold text-center text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-900 ${j.label.trim() ? "border-blue-200" : "border-amber-400"}`}
            value={j.label}
            placeholder="Tên công việc"
            title={j.label}
            onChange={(e) => renameJob(j.key, e.target.value)}
          />
        )}
        {remove}
      </div>
    );
  };

  const renderDay = (ri: number, m: string, d: DayCalc) => (
    <tr key={ri} data-row data-ri={ri} className="hover:bg-blue-50/50 dark:hover:bg-blue-950/30">
      {shown.map((c) => {
        const ci = ciOf.get(c.id)!; // chỉ số theo đủ cột (bàn phím ↑/↓ tìm ô theo data-ci)
        const sticky = stickyStyle(c);
        if (c.id === "name")
          return (
            <td key={c.id} className={`${bd} px-1 text-xs bg-white dark:bg-gray-950`} style={sticky}>
              {m}
              {!view && d.day === 1 && <RemoveMachineButton m={m} onClick={() => removeMachine(m)} />}
            </td>
          );
        if (c.id === "day") return <td key={c.id} className={`${bd} px-1 text-xs text-center bg-white dark:bg-gray-950`} style={sticky}>{d.day}</td>;
        const editable = c.input && (c.input.scope !== "begin" || d.day === 1);
        if (editable && view) {
          // bảng xem: số đã nhập (chữ đậm thường) / số tự lấy từ ngày, ca trước (chữ xám) — như biểu nhập nhưng không có ô nhập
          const raw = cells[m]?.[cellKeyOf(c, d.day)] ?? "";
          const text = c.input!.scope === "text";
          return (
            <td key={c.id} className={`${bd} px-1.5 py-1 h-[41px] ${text ? "text-left truncate" : "text-right tabular-nums"} text-xs ${c.id === "k" ? "bg-white dark:bg-gray-950" : ""} ${raw ? "" : "text-gray-400"}`} style={sticky} title={text ? raw : undefined}>
              {raw ? (isFuelCol(c.id) && !text && parseNumber(raw) !== null ? fmt(parseNumber(raw), true, c.id) : raw) : c.hint ? fmt(c.hint(d), false, c.id) : ""}
            </td>
          );
        }
        if (editable) {
          const key = cellKeyOf(c, d.day);
          const raw = cells[m]?.[key] ?? "";
          const text = c.input!.scope === "text";
          const bad = !text && raw.trim() !== "" && raw.trim() !== "-" && parseNumber(raw) === null;
          return (
            <td key={c.id} className={`${bd} px-1 py-1 ${c.id === "k" ? "bg-white dark:bg-gray-950" : ""}`} style={sticky}>
              <input
                data-ci={ci}
                inputMode={text ? undefined : "decimal"}
                className={`h-8 w-full rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-1.5 ${text ? "text-left" : "text-right"} text-xs outline-none focus:border-blue-500 placeholder:text-gray-400 ${bad ? "text-red-600 bg-red-50" : ""}`}
                value={raw}
                placeholder={c.hint ? fmt(c.hint(d), true, c.id) : ""}
                title={c.hint && !raw ? "Tự lấy từ ngày / ca trước — gõ số khác nếu thay đổi" : undefined}
                onChange={(e) => setCell(m, key, e.target.value)}
                onKeyDown={(e) => onKey(e, ri, ci)}
                onPaste={(e) => onPaste(e, ri, c)}
              />
            </td>
          );
        }
        const v = c.value?.(d);
        const neg = (c.id.startsWith("dt") && v !== null && v !== undefined && v < 0) || (!!c.warn && !!v);
        return (
          <td
            key={c.id}
            className={`${bd} px-1 text-right text-xs tabular-nums ${c.sumCol ? "bg-sky-100 dark:bg-sky-950/50 font-semibold" : "bg-gray-50 dark:bg-gray-900"} ${neg ? "text-red-600 font-semibold" : ""}`}
            title={c.warn && v ? "Cột soát như file: các cột việc + duy tu − Giờ phải = 0 (ca có giờ công việc nhưng chưa nhập Giờ)" : neg ? "Giờ theo đơn vị / công việc vượt quá Giờ của ca" : undefined}
          >
            {fmt(v, false, c.id)}
          </td>
        );
      })}
    </tr>
  );

  const renderSum = (key: React.Key, label: string, t: Sums, isGrand: boolean, machine?: string) => (
    // chữ đậm màu: dòng TỔNG CỘNG nằm trong <thead> (chữ trắng) mà nền dòng tổng là màu nhạt → trắng trên xám, không đọc được (2026-12-22)
    <tr key={key} data-row className={`h-[41px] text-gray-900 ${isGrand ? "font-bold" : "font-semibold"}`}>
      {shown.map((c) => {
        const bg = c.sumCol ? (isGrand ? "#bae6fd" : "#dbeafe") : isGrand ? "#f3f4f6" : "#eff6ff";
        if (c.id === "name") return <td key={c.id} className={`${bd} px-1 text-xs whitespace-nowrap`} style={stickyStyle(c, bg) ?? { background: bg }}>{label}{!view && machine && <RemoveMachineButton m={machine} onClick={() => removeMachine(machine)} />}</td>;
        return (
          <td key={c.id} className={`${bd} px-1 text-right text-xs tabular-nums ${c.warn && c.total?.(t, isGrand) ? "text-red-600" : ""}`} style={stickyStyle(c, bg) ?? { background: bg }}>
            {fmt(c.total?.(t, isGrand), false, c.id)}
          </td>
        );
      })}
    </tr>
  );

  const loading = !loaded || !ready;
  const shell = (children: React.ReactNode) =>
    view ? (
      <div className="h-[calc(100vh-260px)] min-h-[420px] flex flex-col">{children}</div>
    ) : (
      <Dialog open onOpenChange={(o) => !o && close()}>
        <DialogContent className="w-[99vw] max-w-[99vw] sm:max-w-[99vw] h-[96vh] max-h-[96vh] flex flex-col p-0 bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 shadow-2xl rounded-xl overflow-hidden">
          {children}
        </DialogContent>
      </Dialog>
    );
  return shell(
    <>
        {!view && (
        <DialogHeader className="flex flex-row items-center justify-between pl-5 pr-32 py-3 border-b border-gray-200 dark:border-gray-800 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300">
              <ClipboardList className="w-5 h-5" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold">Nhập liệu cơ khí cầu đường — chi tiết giờ hoạt động máy gạt tháng {month}/{year}</DialogTitle>
              <p className="text-xs text-gray-500">
                Mỗi máy một dòng / ngày (tự đổ đủ {days} ngày). CA HĐ: gõ / dán số 1 ở ca có hoạt động (số 1 mờ = tự tính vì ca có giờ, gõ 0 để bỏ). Ô chữ mờ là số tự lấy từ ngày / ca trước — chỉ gõ khi khác. Ô nền xám / xanh là ô tự tính.
              </p>
            </div>
          </div>
        </DialogHeader>
        )}

        <div className={`flex-1 min-h-0 flex flex-col gap-2 ${view ? "" : "px-5 py-3"}`}>
          {!view && ( // bảng xem: bỏ cả dòng tiêu đề / Tháng / Số máy / Sửa tháng (2026-12-17, chủ dự án: "bỏ cả dòng này đi") — sửa bằng tick tháng + Chỉnh sửa
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="text-xs font-bold text-blue-700 dark:text-blue-400 tracking-widest uppercase">
              Chi tiết giờ hoạt động máy gạt ({machinesWithData.size} máy đã có số)
            </span>
            <label className="flex items-center gap-2 font-medium">
              Tháng
              <MonthPicker value={ym} onChange={changeMonth} />
            </label>
            {/* 2026-12-22 (chủ dự án: "tôi muốn chỉnh về tháng 11 không được, cái này nhập nhầm tháng"): đổi tháng CỦA SỐ LIỆU (không trùng số đã có) */}
            {movedFrom ? (
              <span className="rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800">
                Số chuyển từ tháng {Number(movedFrom.from.slice(5, 7))}/{movedFrom.from.slice(0, 4)} — bấm Xác nhận để lưu vào tháng {month}/{year} và xoá ở tháng cũ
              </span>
            ) : moveOpen ? (
              <span className="flex items-center gap-2 rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-xs">
                Chuyển số sang
                <MonthPicker value={ym} onChange={(v) => void moveToMonth(v)} />
                <button type="button" className="text-gray-500 hover:text-gray-800" onClick={() => setMoveOpen(false)} title="Thôi">
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            ) : (
              <Button type="button" variant="outline" size="sm" className="h-8 gap-1 text-xs" disabled={loading || moving || !machinesWithData.size && !dirty} onClick={() => setMoveOpen(true)} title="Nhập nhầm tháng: chuyển toàn bộ số đang có trên bảng sang tháng khác (không được trùng số đã có ở tháng đó)">
                {moving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CalendarClock className="h-3.5 w-3.5" />} Chuyển sang tháng khác
              </Button>
            )}
            {/* 2026-12-18 (chủ dự án: "chọn máy tùy thích, chủ động bỏ bớt máy… thêm nút tick ở combo box chọn máy"): ô Số máy có TICK từng máy —
                tick = máy hiện trong bảng nhập, bỏ tick = bỏ máy (máy đã có số hỏi trước khi xoá); bấm TÊN máy = nhảy tới máy đó */}
            <div className="flex items-center gap-2">
              Số máy
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setPickOpen((o) => !o)}
                  disabled={loading}
                  className="flex h-9 w-56 items-center justify-between gap-2 rounded-md border border-gray-300 bg-white px-2 text-xs dark:border-gray-700 dark:bg-gray-900"
                >
                  <span className="truncate">— chọn máy — ({machines.length}/{allMachines.length} máy hiện)</span>
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
                </button>
                {pickOpen && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setPickOpen(false)} />
                    <div className="absolute left-0 top-10 z-50 w-80 max-h-[60vh] overflow-auto rounded-lg border border-gray-200 bg-white p-2 shadow-xl dark:border-gray-700 dark:bg-gray-900">
                      <input
                        autoFocus
                        value={pickSearch}
                        onChange={(e) => setPickSearch(e.target.value)}
                        placeholder="Tìm máy…"
                        className="mb-2 h-8 w-full rounded border border-gray-300 px-2 text-xs dark:border-gray-700 dark:bg-gray-950"
                      />
                      <div className="mb-2 flex flex-wrap gap-1.5">
                        <button type="button" className="rounded border border-gray-300 px-2 py-1 text-[11px] hover:bg-gray-50 dark:hover:bg-gray-800" onClick={() => saveHidden(hidden.filter((m) => !allMachines.includes(m)))}>
                          Chọn tất cả
                        </button>
                      </div>
                      {allMachines.map((m, i) => {
                        const g = groupName(m);
                        const shown = machines.includes(m);
                        if (pickSearch.trim() && !m.toLowerCase().includes(pickSearch.trim().toLowerCase())) return null;
                        return (
                          <React.Fragment key={m}>
                            {!pickSearch.trim() && (i === 0 || groupName(allMachines[i - 1]) !== g) && <div className="mt-1 px-1 text-[11px] font-bold text-gray-500">{g}</div>}
                            <div
                              className={`flex items-center gap-2 rounded px-1 py-0.5 text-xs hover:bg-blue-50 dark:hover:bg-gray-800 ${dragM && dragM !== m && groupName(dragM) === g ? "outline-dashed outline-1 outline-blue-300" : ""}`}
                              onDragOver={(e) => dragM && groupName(dragM) === g && e.preventDefault()}
                              onDrop={(e) => {
                                e.preventDefault();
                                if (dragM) moveMachine(dragM, m);
                                setDragM(null);
                              }}
                            >
                              {!pickSearch.trim() && (
                                <span
                                  draggable
                                  onDragStart={(e) => {
                                    e.dataTransfer.effectAllowed = "move";
                                    e.dataTransfer.setData("text/plain", m);
                                    setDragM(m);
                                  }}
                                  onDragEnd={() => setDragM(null)}
                                  title="Kéo để đổi vị trí máy (trong cùng nhóm)"
                                  className="shrink-0 cursor-grab text-gray-400 hover:text-gray-600"
                                >
                                  <GripVertical className="h-3.5 w-3.5" />
                                </span>
                              )}
                              <input
                                type="checkbox"
                                checked={shown}
                                aria-label={`Hiện máy ${m}`}
                                onChange={() => (shown ? removeMachine(m) : saveHidden(hidden.filter((x) => x !== m)))}
                                className="h-4 w-4 shrink-0 cursor-pointer accent-blue-600"
                              />
                              <button
                                type="button"
                                disabled={!shown}
                                title={shown ? "Nhảy tới máy này" : "Tick để hiện máy này"}
                                onClick={() => {
                                  setPickOpen(false);
                                  jumpTo(m);
                                }}
                                className={`min-w-0 flex-1 truncate text-left ${shown ? "hover:underline" : "text-gray-400"}`}
                              >
                                {m}
                              </button>
                              {hasData(m) && <span className="shrink-0 text-[10px] text-emerald-600">đã có số</span>}
                            </div>
                          </React.Fragment>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            </div>
            <Button type="button" variant="outline" size="sm" className="h-8 gap-1 text-xs" onClick={() => addJob("unit")} disabled={loading}>
              <Plus className="w-3.5 h-3.5" /> Thêm đơn vị
            </Button>
            <Button type="button" variant="outline" size="sm" className="h-8 gap-1 text-xs" onClick={() => addJob("work")} disabled={loading}>
              <Plus className="w-3.5 h-3.5" /> Thêm công việc
            </Button>
            {/* ẩn / hiện cột theo nhóm + về độ rộng mặc định (kéo mép phải tiêu đề cột để đổi độ rộng) */}
            <FlatColumnToggle cols={toggleCols} hidden={hiddenSegs} onChange={setHiddenSegs} />
            {Object.keys(colWidths).length > 0 && (
              <Button type="button" variant="outline" size="sm" className="h-8 gap-1 text-xs" onClick={() => saveWidths({})} title="Bỏ các độ rộng đã kéo, về độ rộng mặc định của mọi cột">
                <RotateCcw className="w-3.5 h-3.5" /> Độ rộng mặc định
              </Button>
            )}
            {hiddenCount > 0 && (
              <Button type="button" variant="outline" size="sm" className="h-8 gap-1 text-xs" onClick={() => saveHidden(hidden.filter((m) => !allMachines.includes(m)))} title="Hiện lại các máy đã bấm ✕ bỏ khỏi bảng">
                Hiện lại {hiddenCount} máy đã bỏ
              </Button>
            )}
            <span className="text-xs text-gray-500">{machines.length} máy × {days} ngày. Enter / ↓ / ↑ để xuống / lên dòng. Bấm ✕ cạnh tên máy để bỏ máy.</span>
            {dirty && <span className="text-xs font-medium text-amber-700">Có thay đổi chưa lưu</span>}
          </div>
          )}

          {/* data-grid-paste="off": bảng tự xếp chữ dán theo cột (bộ dán chung chỉ điền tuần tự các ô nhập) */}
          <div ref={setWrap} data-grid-paste="off" className="flex-1 min-h-0 overflow-auto border border-gray-300 dark:border-gray-700 rounded-lg">
            {loading ? (
              <div className="h-full flex items-center justify-center gap-2 text-sm text-gray-500">
                <Loader2 className="w-4 h-4 animate-spin" /> Đang tải số liệu tháng {month}/{year}…
              </div>
            ) : view && !machines.length ? (
              <div className="h-full flex items-center justify-center text-sm text-gray-500">Tháng {month}/{year} chưa có số liệu — chọn tháng khác hoặc bấm Thêm mới.</div>
            ) : (
              <table className="border-separate border-spacing-0 text-xs" style={{ width: totalWidth, minWidth: "100%", tableLayout: "fixed" }}>
                <colgroup>
                  {shown.map((c) => (
                    <col key={c.id} style={{ width: widthOf(c) }} />
                  ))}
                </colgroup>
                <thead className="sticky top-0 z-10 bg-blue-500 dark:bg-blue-500 text-xs text-white font-bold">
                  <tr>
                    {segs.map((seg) =>
                      seg.group ? (
                        <th key={seg.cols[0].id} colSpan={seg.cols.length} className={`${bd} px-1.5 py-1.5 text-center font-bold leading-tight bg-blue-500 dark:bg-blue-500 text-white`} title={seg.job ? undefined : seg.group}>
                          {groupHeader(seg)}
                        </th>
                      ) : (
                        <th key={seg.cols[0].id} rowSpan={2} className={`${bd} relative px-1.5 py-1.5 text-center font-bold leading-tight bg-blue-500 dark:bg-blue-500 text-white`} style={stickyStyle(seg.cols[0], "#3b82f6") /* 2026-12-22 ("màu tiêu đề khó nhìn thế"): nền xanh như các ô tiêu đề khác — trước là xám nhạt + chữ trắng */}>
                          {seg.cols[0].label}
                          {resizer(seg.cols[0])}
                        </th>
                      ),
                    )}
                  </tr>
                  <tr>
                    {shown.filter((c) => c.group).map((c) => (
                      <th key={c.id} className={`${bd} relative px-0.5 py-1 text-center font-bold ${c.sumCol ? "bg-blue-400 dark:bg-blue-400 text-white" : "bg-blue-500 dark:bg-blue-500 text-white"}`}>
                        {c.label}
                        {resizer(c)}
                      </th>
                    ))}
                  </tr>
                  {renderSum("grand", "TỔNG CỘNG", grand, true)}
                </thead>
                <tbody ref={win.tbodyRef}>
                  {win.padTop > 0 && (
                    <tr aria-hidden="true" style={{ height: win.padTop }}>
                      <td colSpan={shown.length} />
                    </tr>
                  )}
                  {rows.slice(win.start, win.end).map((r, k) => {
                    const ri = win.start + k;
                    if (r.t === "group")
                      return (
                        <tr key={ri} data-row>
                          <td colSpan={shown.length} className={`${bd} h-[41px] px-2 py-0 text-xs font-bold bg-amber-50 dark:bg-gray-900`}>
                            <span className="sticky left-2">{r.name}</span>
                          </td>
                        </tr>
                      );
                    const { calc, sums } = calcOf(r.machine);
                    if (r.t === "sum")
                      return (
                        <MemoBlock key={ri} deps={[sums, ri, shown, stickyKey]}>
                          {() => renderSum(ri, `Cộng ${r.machine}`, sums, false, r.machine)}
                        </MemoBlock>
                      );
                    const d = calc[r.day - 1];
                    return (
                      <MemoBlock key={ri} deps={[d, cells[r.machine], ri, shown, stickyKey]}>
                        {() => renderDay(ri, r.machine, d)}
                      </MemoBlock>
                    );
                  })}
                  {win.padBottom > 0 && (
                    <tr aria-hidden="true" style={{ height: win.padBottom }}>
                      <td colSpan={shown.length} />
                    </tr>
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {!view && (
        <DialogFooter className="px-5 py-3 border-t border-gray-200 dark:border-gray-800 shrink-0 flex items-center gap-2">
          <Button variant="outline" className="h-9 text-sm px-4 gap-1.5 border-gray-300 text-gray-600 hover:bg-gray-100" onClick={close} disabled={saving}>
            <XCircle className="w-4 h-4" /> Hủy
          </Button>
          <Button className="h-9 text-sm px-6 gap-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold shadow-md" onClick={() => void save()} disabled={saving || loading}>
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Xác nhận
          </Button>
        </DialogFooter>
        )}
    </>,
  );
}

/** Nút ✕ nhỏ cạnh tên máy: bỏ máy khỏi bảng nhập. */
function RemoveMachineButton({ m, onClick }: { m: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={`Bỏ máy ${m} khỏi bảng`}
      aria-label={`Bỏ máy ${m}`}
      className="ml-1 inline-flex align-middle rounded p-0.5 text-gray-400 hover:bg-red-100 hover:text-red-600"
    >
      <X className="w-3 h-3" />
    </button>
  );
}
