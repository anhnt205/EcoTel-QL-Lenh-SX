import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { MemoBlock } from "@/components/common/MemoBlock";
import { useRowWindow } from "@/components/common/useRowWindow";
import type { EntryConfig } from "./entryConfigs";
import { useDeptLookups } from "./deptSources";
import { bulkCreate, deleteEntries, entriesBetween, updateEntry } from "./deptEntryService";
import { BULK_BATCH, chunk, parseNumber, shiftIdOf, type DeptPayload } from "./entryLogic";
import { parseClipboardGrid } from "./sheetLogic";
import { daysInMonth } from "./khoanWorkbook";
import { GROUPS, JOB_KEYS, compareMachines, groupName } from "./coKhiLogic";
import { SHIFTS, calcMachine, dayKey, loadMonth, sameData, shiftData, shiftKey, sumDays, type DayCalc, type Loaded, type MonthCells, type ShiftCalc } from "./coKhiMonth";

/**
 * Cơ khí cầu đường — bảng NHẬP THEO THÁNG giống sheet "Chi tiết giờ gạt" (2026-12-16): mỗi máy 30/31 dòng ngày + dòng CỘNG, cột
 * chia CA1 / CA2 / CA3 / CỘNG, máy chia nhóm và xếp như file. Công thức ở coKhiMonth.ts. Dán được một khối copy từ file Excel
 * (cùng thứ tự cột, kể cả các cột công thức — cột công thức bỏ qua).
 */

type Sums = ReturnType<typeof sumDays>;
interface Col {
  id: string;
  /** nhãn nhóm (tầng 1) — không có = ô tiêu đề cao 2 tầng */
  group?: string;
  label: string;
  w: number;
  /** ô gõ: theo ca / theo ngày / tồn đầu ngày 1 */
  input?: { key: string; shift?: string; scope: "shift" | "day" | "begin" };
  value?: (d: DayCalc) => number | null;
  /** giá trị gợi ý (chữ mờ) khi ô gõ để trống */
  hint?: (d: DayCalc) => number | null;
  total?: (t: Sums, isGrand: boolean) => number | null;
  sumCol?: boolean;
}

const JOB_LABELS: Record<string, string> = {
  kt1: "Khai thác 1",
  kt2: "Khai thác 2",
  kt3: "Khai thác 3",
  sttt: "STTT số 1",
  khoan: "KHOAN",
  pcmb: "Phòng chống mưa bão",
  suaChua: "Sửa chữa",
  diChuyen: "Di chuyển",
  baiThai: "Bãi Thải",
  coiCap: "Cơi, cạp đầu đường, mở đường, làm đường, đổ đất",
  dvKhac: "Đơn vị khác",
};
const W = 46;

/** 4 cột CA1 / CA2 / CA3 / CỘNG của một đại lượng */
function shiftCols(id: string, group: string, get: (c: ShiftCalc) => number | null, sumKey: string, input?: string): Col[] {
  return [
    ...SHIFTS.map((s) => ({
      id: `${id}${s}`,
      group,
      label: `CA${s}`,
      w: W,
      input: input ? { key: input, shift: s, scope: "shift" as const } : undefined,
      value: (d: DayCalc) => get(d.shifts[s]),
    })),
    { id: `${id}S`, group, label: "CỘNG", w: W + 4, sumCol: true, value: (d: DayCalc) => d.sum[sumKey], total: (t: Sums) => t.sum[sumKey] },
  ];
}

/** Cột đúng thứ tự file A…CG (null = cột ẩn / cột kiểm tra của file — chỉ giữ chỗ khi dán). Cột A, C (tên máy, ngày) vẽ riêng. */
const FILE_COLS: (Col | null)[] = [
  { id: "name", label: "TÊN MÁY", w: 74 },
  { id: "k", label: "HỆ SỐ LOẠI", w: 52, input: { key: "kFactor", scope: "day" }, value: (d) => (d.kTyped ? d.kFactor : null), hint: (d) => (d.kTyped ? null : d.kFactor) },
  { id: "day", label: "NGÀY HĐ", w: 40 },
  ...shiftCols("ca", "CA HĐ", (c) => c.caHd, "caHd"),
  { id: "lk", label: "LŨY KẾ", w: 44, value: (d) => d.sum.caHd, total: (t) => t.sum.caHd },
  ...shiftCols("h", "Giờ", (c) => c.hours, "hours", "hours"),
  ...JOB_KEYS.flatMap((j) => shiftCols(j, JOB_LABELS[j], (c) => c.jobs[j], j, j)),
  ...shiftCols("dt", "Gạt duy tu, sửa chữa đường, nền đường", (c) => c.duyTu, "duyTu"),
  null, // BI (ẩn trong file)
  null, // BJ "TỔNG GIỜ HĐ" — cột kiểm tra của file, luôn 0
  { id: "pv", label: "PV đơn vị khác", w: 52, input: { key: "pvOther", scope: "day" }, value: (d) => d.pvOther, total: (t) => t.pvOther },
  ...SHIFTS.map((s) => ({
    id: `b${s}`,
    group: "NL TỒN ĐẦU",
    label: `CA ${s}`,
    w: 56,
    input: s === "1" ? { key: "fuelBegin", shift: "1", scope: "begin" as const } : undefined,
    value: (d: DayCalc) => (s === "1" && d.day === 1 ? (d.beginTyped ? d.shifts["1"].begin : null) : d.shifts[s].begin),
    hint: s === "1" ? (d: DayCalc) => (d.beginTyped ? null : d.shifts["1"].begin) : undefined,
  })),
  ...shiftCols("li", "NHIÊN LIỆU LĨNH", (c) => c.issued, "issued", "fuelIssued").map((c) => ({ ...c, w: 56 })),
  ...shiftCols("dm", "NHIÊN LIỆU ĐỊNH MỨC", (c) => c.norm, "norm").map((c) => ({ ...c, w: 58 })),
  { id: "co", label: "Hệ số cty điều chỉnh", w: 54, input: { key: "coFactor", scope: "day" }, value: (d) => (d.coTyped ? d.coFactor : null), hint: (d) => (d.coTyped ? null : d.coFactor) },
  { id: "dmhs", label: "NHIÊN LIỆU ĐM × HS", w: 64, value: (d) => d.normAdj, total: (t) => t.normAdj },
  ...shiftCols("tt", "NHIÊN LIỆU TIÊU THỤ", (c) => c.used, "used").map((c) => ({ ...c, w: 56 })),
  ...SHIFTS.map((s) => ({
    id: `e${s}`,
    group: "TỒN CUỐI",
    label: `CA ${s}`,
    w: 58,
    input: { key: "fuelEnd", shift: s, scope: "shift" as const },
    value: (d: DayCalc) => (d.shifts[s].endTyped ? d.shifts[s].end : null),
    hint: (d: DayCalc) => (d.shifts[s].endTyped ? null : d.shifts[s].end),
    total: s === "3" ? (t: Sums, grand: boolean) => (grand ? null : t.lastEnd) : undefined,
  })),
  { id: "ss", label: "SO SÁNH", w: 60, value: (d) => d.diff, total: (t) => t.diff },
  { id: "sshs", label: "SO SÁNH ÁP H/S", w: 64, value: (d) => d.diffAdj, total: (t) => t.diffAdj },
];
const COLS = FILE_COLS.filter((c): c is Col => c !== null);
const STICKY: Record<string, number> = { name: 0, k: 74, day: 126 };

const fmt = (n: number | null | undefined, zero = false) =>
  n === null || n === undefined || (!zero && n === 0) ? "" : n.toLocaleString("vi-VN", { maximumFractionDigits: 2 });
const pad2 = (n: number) => String(n).padStart(2, "0");
const thisMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
};
const cellKeyOf = (c: Col, day: number) => (c.input!.scope === "day" ? dayKey(day, c.input!.key) : shiftKey(day, c.input!.shift!, c.input!.key));

type Row = { t: "group"; name: string } | { t: "day"; machine: string; day: number } | { t: "sum"; machine: string };

export function CoKhiMonthModal({ config, onClose, onSuccess }: { config: EntryConfig; onClose: () => void; onSuccess: () => void }) {
  const { ctx, rawShifts, ready } = useDeptLookups(config);
  const [ym, setYm] = useState(thisMonth);
  const year = Number(ym.slice(0, 4));
  const month = Number(ym.slice(5, 7));
  const days = daysInMonth(year, month);

  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [cells, setCells] = useState<Record<string, MonthCells>>({});
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reload, setReload] = useState(0);

  // tải tháng trước (lấy hệ số / tồn cuối đầu tháng) + tháng đang nhập
  useEffect(() => {
    let alive = true;
    setLoaded(null);
    const prev = new Date(year, month - 2, 1);
    entriesBetween(config.slug, `${prev.getFullYear()}-${pad2(prev.getMonth() + 1)}-01`, `${ym}-${pad2(days)}`)
      .then((list) => {
        if (!alive) return;
        const l = loadMonth(ym, days, list);
        setLoaded(l);
        setCells(l.cells);
        setDirty(false);
      })
      .catch((err) => alive && toast.error(`Không tải được số liệu tháng: ${err instanceof Error ? err.message : "lỗi máy chủ"}`));
    return () => {
      alive = false;
    };
  }, [config.slug, ym, year, month, days, reload]);

  // máy: danh mục (đã xếp như file) + máy có số liệu nhưng không còn trong danh mục
  const machines = useMemo(() => {
    const list = (ctx.opts.machine ?? []).map((o) => o.value);
    const extra = Object.keys(cells).filter((m) => !list.includes(m));
    return [...list, ...extra].sort(compareMachines);
  }, [ctx.opts.machine, cells]);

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
  const cache = useRef(new WeakMap<MonthCells, { days: number; loaded: Loaded | null; calc: DayCalc[]; sums: Sums }>());
  const EMPTY = useRef<Record<string, MonthCells>>({});
  const calcOf = useCallback(
    (m: string) => {
      const c = cells[m] ?? (EMPTY.current[m] ??= {});
      const hit = cache.current.get(c);
      if (hit && hit.days === days && hit.loaded === loaded) return hit;
      const calc = calcMachine(m, days, c, loaded?.prior[m]);
      const v = { days, loaded, calc, sums: sumDays(calc) };
      cache.current.set(c, v);
      return v;
    },
    [cells, days, loaded],
  );
  const grand = useMemo(() => sumDays(machines.flatMap((m) => calcOf(m).calc)), [machines, calcOf]);

  const setCell = (m: string, key: string, v: string) => {
    setCells((prev) => ({ ...prev, [m]: { ...prev[m], [key]: v } }));
    setDirty(true);
  };

  const win = useRowWindow(rows.length, { estimate: 29, overscan: 20, threshold: 60 });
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

  // ── dán khối từ Excel (chuột phải → Dán hoặc Ctrl+V): xếp theo vị trí cột của file, dòng theo dòng máy-ngày + dòng CỘNG ──
  const onPaste = (e: React.ClipboardEvent<HTMLInputElement>, ri: number, col: Col) => {
    const grid = parseClipboardGrid(e.clipboardData.getData("text/plain"));
    if (grid.length <= 1 && (grid[0]?.length ?? 0) <= 1) return; // một ô: dán bình thường
    e.preventDefault();
    const pos = FILE_COLS.indexOf(col);
    const fileRows = rows.map((r, i) => [r, i] as const).filter(([r]) => r.t !== "group");
    const start = fileRows.findIndex(([, i]) => i === ri);
    const puts: [string, string, string][] = [];
    grid.forEach((line, dr) => {
      const target = fileRows[start + dr]?.[0];
      if (!target || target.t !== "day") return;
      line.forEach((raw, dc) => {
        const c = FILE_COLS[pos + dc];
        if (!c?.input || (c.input.scope === "begin" && target.day !== 1)) return;
        const v = raw.trim();
        puts.push([target.machine, cellKeyOf(c, target.day), v === "-" ? "" : v]);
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
    toast.success(`Đã dán ${grid.length} dòng (${n} ô nhập; cột công thức bỏ qua).`);
  };

  // ── lưu: mỗi máy / ngày / ca có số liệu = một bản ghi; ca hết số liệu thì xoá bản ghi cũ ─────────────────────
  const save = async () => {
    if (!loaded) return;
    const creates: DeptPayload[] = [];
    const updates: [number, DeptPayload][] = [];
    const deletes: number[] = [];
    for (const m of machines) {
      const { calc } = calcOf(m);
      for (const d of calc)
        for (const s of SHIFTS) {
          const data = shiftData(m, groupName(m), d, s);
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
    if (!creates.length && !updates.length && !deletes.length) return void toast.info("Không có thay đổi để lưu.");
    if (creates.some((p) => p.shiftId === undefined)) return void toast.error("Chưa tải được danh mục Ca — thử lại sau giây lát.");
    setSaving(true);
    const id = toast.loading("Đang lưu…");
    try {
      for (const part of chunk(creates, BULK_BATCH)) await bulkCreate(config.slug, part);
      for (const part of chunk(updates, 8)) await Promise.all(part.map(([eid, p]) => updateEntry(config.slug, eid, p)));
      if (deletes.length) await deleteEntries(config.slug, deletes);
      toast.success(`Đã lưu tháng ${month}/${year}: thêm ${creates.length}, sửa ${updates.length}, xoá ${deletes.length} bản ghi (mỗi bản ghi = một máy / ngày / ca).`, { id, duration: 6000 });
      setReload((x) => x + 1);
      onSuccess();
    } catch (err) {
      toast.error(`Lỗi khi lưu: ${(err as { response?: { data?: { message?: string } } }).response?.data?.message ?? (err instanceof Error ? err.message : "lỗi máy chủ")}`, { id });
      setReload((x) => x + 1);
    } finally {
      setSaving(false);
    }
  };

  const close = () => {
    if (dirty && !window.confirm("Số liệu vừa nhập chưa lưu. Đóng và bỏ các thay đổi?")) return;
    onClose();
  };
  const changeMonth = (v: string) => {
    if (!v || v === ym) return;
    if (dirty && !window.confirm("Số liệu vừa nhập chưa lưu. Chuyển tháng và bỏ các thay đổi?")) return;
    setYm(v);
  };
  const jumpTo = (m: string) => {
    const i = rows.findIndex((r) => r.t === "day" && r.machine === m);
    if (i >= 0) focusCell(i, COLS.findIndex((c) => c.id === "h1"));
  };

  // ── giao diện ──────────────────────────────────────────────────────────────────────────────────────────────
  const bd = "border-r border-b border-gray-300 dark:border-gray-700";
  const stickyStyle = (c: Col, bg?: string) => (c.id in STICKY ? { position: "sticky" as const, left: STICKY[c.id], zIndex: 2, ...(bg ? { background: bg } : {}) } : undefined);
  const segs: { group?: string; cols: Col[] }[] = [];
  for (const c of COLS) {
    const last = segs[segs.length - 1];
    if (c.group && last?.group === c.group) last.cols.push(c);
    else segs.push({ group: c.group, cols: [c] });
  }
  const totalWidth = COLS.reduce((s, c) => s + c.w, 0);

  const renderDay = (ri: number, m: string, d: DayCalc) => (
    <tr key={ri} data-row data-ri={ri} className="hover:bg-blue-50/50 dark:hover:bg-blue-950/30">
      {COLS.map((c, ci) => {
        const sticky = stickyStyle(c);
        if (c.id === "name") return <td key={c.id} className={`${bd} px-1 text-xs bg-white dark:bg-gray-950`} style={sticky}>{m}</td>;
        if (c.id === "day") return <td key={c.id} className={`${bd} px-1 text-xs text-center bg-white dark:bg-gray-950`} style={sticky}>{d.day}</td>;
        const editable = c.input && (c.input.scope !== "begin" || d.day === 1);
        if (editable) {
          const key = cellKeyOf(c, d.day);
          const raw = cells[m]?.[key] ?? "";
          const bad = raw.trim() !== "" && raw.trim() !== "-" && parseNumber(raw) === null;
          return (
            <td key={c.id} className={`${bd} p-0 ${c.id === "k" ? "bg-white dark:bg-gray-950" : ""}`} style={sticky}>
              <input
                data-ci={ci}
                inputMode="decimal"
                className={`w-full h-7 px-1 text-right text-xs bg-transparent outline-none focus:bg-yellow-50 dark:focus:bg-yellow-950 focus:ring-1 focus:ring-blue-500 placeholder:text-gray-400 ${bad ? "text-red-600 bg-red-50" : ""}`}
                value={raw}
                placeholder={c.hint ? fmt(c.hint(d), true) : ""}
                title={c.hint && !raw ? "Tự lấy từ ngày / ca trước — gõ số khác nếu thay đổi" : undefined}
                onChange={(e) => setCell(m, key, e.target.value)}
                onKeyDown={(e) => onKey(e, ri, ci)}
                onPaste={(e) => onPaste(e, ri, c)}
              />
            </td>
          );
        }
        return (
          <td key={c.id} className={`${bd} px-1 text-right text-xs tabular-nums ${c.sumCol ? "bg-green-50 dark:bg-green-950/40 font-medium" : "bg-gray-50 dark:bg-gray-900"}`}>
            {fmt(c.value?.(d))}
          </td>
        );
      })}
    </tr>
  );

  const renderSum = (key: React.Key, label: string, t: Sums, isGrand: boolean, extra = "") => (
    <tr key={key} data-row className={`h-[29px] font-semibold ${extra}`}>
      {COLS.map((c) => {
        const bg = isGrand ? "#dbeafe" : "#fef9c3";
        if (c.id === "name") return <td key={c.id} colSpan={1} className={`${bd} px-1 text-xs`} style={stickyStyle(c, bg) ?? { background: bg }}>{label}</td>;
        return (
          <td key={c.id} className={`${bd} px-1 text-right text-xs tabular-nums`} style={stickyStyle(c, bg) ?? { background: bg }}>
            {fmt(c.total?.(t, isGrand))}
          </td>
        );
      })}
    </tr>
  );

  const loading = !loaded || !ready;
  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      <DialogContent className="w-[99vw] max-w-[99vw] sm:max-w-[99vw] h-[96vh] max-h-[96vh] flex flex-col p-0 bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 shadow-2xl rounded-xl overflow-hidden">
        <DialogHeader className="flex flex-row items-center justify-between pl-5 pr-32 py-3 border-b border-gray-200 dark:border-gray-800 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300">
              <CalendarDays className="w-5 h-5" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold">Chi tiết giờ hoạt động máy gạt — tháng {month}/{year}</DialogTitle>
              <p className="text-xs text-gray-500">
                Như sheet "Chi tiết giờ gạt": mỗi máy một dòng / ngày. Ô chữ mờ là số tự lấy từ ngày / ca trước — chỉ gõ khi khác. Dán được cả khối copy từ file Excel.
              </p>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 min-h-0 flex flex-col px-5 py-3 gap-2">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label className="flex items-center gap-2 font-medium">
              Tháng
              <input type="month" className="h-8 rounded-md border border-gray-300 px-2" value={ym} onChange={(e) => changeMonth(e.target.value)} />
            </label>
            <label className="flex items-center gap-2">
              Đến máy
              <select className="h-8 rounded-md border border-gray-300 px-2" value="" onChange={(e) => e.target.value && jumpTo(e.target.value)}>
                <option value="">— chọn máy —</option>
                {machines.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
            <span className="text-xs text-gray-500">{machines.length} máy × {days} ngày. Enter / ↓ / ↑ để xuống / lên dòng.</span>
            {dirty && <span className="text-xs font-medium text-amber-700">Có thay đổi chưa lưu</span>}
          </div>

          {/* data-grid-paste="off": bảng tự xếp chữ dán theo cột của file Excel (bộ dán chung chỉ điền tuần tự các ô nhập) */}
          <div ref={setWrap} data-grid-paste="off" className="flex-1 min-h-0 overflow-auto border border-gray-300 dark:border-gray-700 rounded-lg">
            {loading ? (
              <div className="h-full flex items-center justify-center gap-2 text-sm text-gray-500">
                <Loader2 className="w-4 h-4 animate-spin" /> Đang tải số liệu tháng {month}/{year}…
              </div>
            ) : (
              <table className="border-separate border-spacing-0 text-xs" style={{ width: totalWidth, tableLayout: "fixed" }}>
                <colgroup>
                  {COLS.map((c) => (
                    <col key={c.id} style={{ width: c.w }} />
                  ))}
                </colgroup>
                <thead className="sticky top-0 z-10 bg-blue-50 dark:bg-blue-950 text-[11px] text-blue-900 dark:text-blue-100">
                  <tr>
                    {segs.map((seg) =>
                      seg.group ? (
                        <th key={seg.cols[0].id} colSpan={seg.cols.length} className={`${bd} px-1 py-1 text-center font-semibold leading-tight bg-blue-50 dark:bg-blue-950`} title={seg.group}>
                          <span className="line-clamp-2">{seg.group}</span>
                        </th>
                      ) : (
                        <th key={seg.cols[0].id} rowSpan={2} className={`${bd} px-1 py-1 text-center font-semibold leading-tight bg-blue-50 dark:bg-blue-950`} style={stickyStyle(seg.cols[0], "#eff6ff")}>
                          {seg.cols[0].label}
                        </th>
                      ),
                    )}
                  </tr>
                  <tr>
                    {COLS.filter((c) => c.group).map((c) => (
                      <th key={c.id} className={`${bd} px-0.5 py-0.5 text-center font-medium ${c.sumCol ? "bg-green-100 dark:bg-green-900" : "bg-blue-50 dark:bg-blue-950"}`}>
                        {c.label}
                      </th>
                    ))}
                  </tr>
                  {renderSum("grand", "TỔNG CỘNG", grand, true)}
                </thead>
                <tbody ref={win.tbodyRef}>
                  {win.padTop > 0 && (
                    <tr aria-hidden="true" style={{ height: win.padTop }}>
                      <td colSpan={COLS.length} />
                    </tr>
                  )}
                  {rows.slice(win.start, win.end).map((r, k) => {
                    const ri = win.start + k;
                    if (r.t === "group")
                      return (
                        <tr key={ri} data-row>
                          <td colSpan={COLS.length} className={`${bd} h-[29px] px-2 py-0 text-xs font-bold text-blue-800 dark:text-blue-200 bg-blue-100/70 dark:bg-blue-900/50`}>
                            <span className="sticky left-2">{r.name}</span>
                          </td>
                        </tr>
                      );
                    const { calc, sums } = calcOf(r.machine);
                    if (r.t === "sum")
                      return (
                        <MemoBlock key={ri} deps={[sums, ri]}>
                          {() => renderSum(ri, `CỘNG ${r.machine}`, sums, false)}
                        </MemoBlock>
                      );
                    const d = calc[r.day - 1];
                    return (
                      <MemoBlock key={ri} deps={[d, cells[r.machine], ri]}>
                        {() => renderDay(ri, r.machine, d)}
                      </MemoBlock>
                    );
                  })}
                  {win.padBottom > 0 && (
                    <tr aria-hidden="true" style={{ height: win.padBottom }}>
                      <td colSpan={COLS.length} />
                    </tr>
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>

        <DialogFooter className="px-5 py-3 border-t border-gray-200 dark:border-gray-800 shrink-0 flex items-center gap-2">
          <Button variant="outline" onClick={close} disabled={saving}>
            Đóng
          </Button>
          <Button onClick={() => void save()} disabled={saving || loading}>
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null} Lưu tháng {month}/{year}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
