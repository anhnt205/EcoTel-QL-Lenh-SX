import React, { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DatePickerString } from "@/components/common/DatePickerString";
import { useRowWindow } from "@/components/common/useRowWindow";
import { ModalFooterActions } from "@/modules/dataentry/components/ModalFooterActions";
import type { EntryConfig } from "./entryConfigs";
import { useDeptLookups } from "./deptSources";
import { bulkCreate, deleteEntries, entriesBetween, updateEntry } from "./deptEntryService";
import { BULK_BATCH, chunk, parseNumber, shiftIdOf, type DeptEntry, type DeptPayload } from "./entryLogic";
import { groupRank, groupTitles, parseClipboardGrid } from "./sheetLogic";
import { sameData } from "./coKhiMonth";
import {
  DAY_SHIFTS,
  HOUR_KEYS,
  OUTPUT_KEY,
  START_HINT,
  START_KEY,
  calcMachine,
  cellKey,
  dayPasteLines,
  daysBetween,
  loadDay,
  shiftData,
  MAX_DAYS,
  type DayCells,
  type LoadedDay,
  type MachineCalc,
  type ShiftCalc,
} from "./khoanDay";

/**
 * Công trường Khoan — bảng NHẬP THEO NGÀY "Chi tiết báo cáo năng suất sử dụng khoan" (2026-12-16, theo file "báo cáo năng suất ngày
 * T12" của chủ dự án): máy ĐỔ SẴN theo danh mục thiết bị (nhóm theo chủng loại máy như file), mỗi máy một dòng, Ca 1 / Ca 2 / Ca 3 nằm
 * cạnh nhau (8 cột mỗi ca, đúng thứ tự file), rồi Tổng cộng (SL ngày) và Giờ hoạt động. Dán được khối copy từ file (chuột phải → Dán):
 * cột theo đúng thứ tự file — cột tự tính (Nguyên nhân khác, Tổng) bỏ qua. Công thức ở khoanDay.ts.
 *
 * 2026-12-16 (lần 3), chủ dự án: "chỉ cần hiện Ca 1, Ca 2, Ca 3", "Thời gian cho chọn nhiều ngày", "format biểu nhập như format sản
 * lượng khoan" → tiêu đề nhóm cột chỉ "Ca n"; Thời gian chọn TỪ – ĐẾN ngày (≤ MAX_DAYS ngày), mỗi ngày một khối (dòng "Ngày …", các
 * nhóm máy, dòng Cộng ngày); ô / màu / chữ theo mẫu chung của biểu nhập (DeptEntryFlatModal).
 */

interface Col {
  id: string;
  /** tầng 1 (Ca …) — không có = ô tiêu đề cao 2 tầng */
  group?: string;
  label: string;
  w: number;
  input?: { shift: string; key: string; text?: boolean };
  value?: (m: MachineCalc) => number | null;
  /** tổng cột ở dòng Tổng / dòng nhóm */
  sum?: boolean;
}

const shiftOf = (m: MachineCalc, s: string): ShiftCalc => m.shifts[s as "1" | "2" | "3"];

function buildCols(): Col[] {
  const per = (s: string): Col[] => {
    const group = `Ca ${s}`;
    return [
      { id: `${s}st`, group, label: "Thời gian bắt đầu hoạt động", w: 78, input: { shift: s, key: START_KEY, text: true } },
      { id: `${s}rp`, group, label: "Sửa chữa (giờ)", w: 66, input: { shift: s, key: "repairHours" }, sum: true },
      { id: `${s}pd`, group, label: "Giờ sản phẩm", w: 66, input: { shift: s, key: "productHours" }, sum: true },
      { id: `${s}mv`, group, label: "Di chuyển (giờ)", w: 66, input: { shift: s, key: "moveHours" }, sum: true },
      { id: `${s}po`, group, label: "Mất điện, chờ đấu điện (giờ)", w: 74, input: { shift: s, key: "powerOutHours" }, sum: true },
      { id: `${s}pw`, group, label: "Chờ điện (giờ)", w: 66, input: { shift: s, key: "powerWaitHours" }, sum: true },
      { id: `${s}ot`, group, label: "Nguyên nhân khác (chờ nước, gạt nền, ăn cơm) (giờ)", w: 92, value: (m) => (shiftOf(m, s).has ? shiftOf(m, s).other : null), sum: true }, // ca chưa nhập: để trống, không vào tổng (2026-12-16: "đã nhập gì đâu sao đã có số rồi")
      { id: `${s}sl`, group, label: `Sản lượng Ca ${s} (MKS)`, /* 2026-12-16: "Sản lượng ca1 (mks) > Sản lượng Ca 1 (MKS)" */ w: 74, input: { shift: s, key: OUTPUT_KEY }, sum: true },
    ];
  };
  return [
    { id: "tt", label: "STT", w: 44 },
    { id: "name", label: "Số máy", w: 160 }, // 2026-12-16: "Tên thiết bị > số máy"
    ...DAY_SHIFTS.flatMap(per),
    { id: "total", label: "TỔNG CỘNG (SL ngày)", w: 86, value: (m) => m.output, sum: true },
    // cột cuối KHÔNG tiêu đề như file (2026-12-16: "cột cuối bỏ trống tiêu đề") — giá trị = giờ hoạt động (Giờ SP + di chuyển, 3 ca)
    { id: "work", label: "", w: 90, value: (m) => m.work, sum: true },
  ];
}

const fmt = (n: number | null | undefined, zero = true) => (n === null || n === undefined || (!zero && n === 0) ? "" : n.toLocaleString("vi-VN", { maximumFractionDigits: 2 }));
const pad2 = (n: number) => String(n).padStart(2, "0");
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
};
const vn = (iso: string) => iso.split("-").reverse().join("/");
/** giá trị một cột của một máy (ô gõ: số đã gõ; ô tự tính: theo công thức) — dùng cộng dòng Tổng */
const colValue = (c: Col, m: MachineCalc): number | null => {
  if (c.value) return c.value(m);
  if (!c.input || c.input.text) return null;
  const sc = shiftOf(m, c.input.shift);
  return c.input.key === OUTPUT_KEY ? sc.output : sc.hours[c.input.key as (typeof HOUR_KEYS)[number]];
};

/** dòng bảng: ngày (nhiều ngày) / nhóm máy (có cộng) / máy / cộng ngày */
type Row =
  | { t: "day"; date: string }
  | { t: "group"; date: string; name: string; machines: string[] }
  | { t: "m"; date: string; machine: string; no: number }
  | { t: "dayTotal"; date: string };

const calcKey = (date: string, m: string) => `${date}#${m}`;

export function KhoanDayModal({
  config,
  onClose,
  onSuccess,
  initialDate,
  focusMachine,
}: {
  config: EntryConfig;
  onClose: () => void;
  onSuccess: () => void;
  /** "yyyy-mm-dd" — mở sẵn ngày này (Chỉnh sửa dòng đã tick) */
  initialDate?: string;
  focusMachine?: string;
}) {
  const { ctx, rawShifts, ready, derive } = useDeptLookups(config);
  const entryType = config.variantLabel ?? "";
  const [from, setFrom] = useState(() => initialDate || today());
  const [to, setTo] = useState(() => initialDate || today());
  const days = useMemo(() => daysBetween(from, to).slice(0, MAX_DAYS), [from, to]);
  const multi = days.length > 1;
  const [loaded, setLoaded] = useState<Map<string, LoadedDay> | null>(null);
  /** ô đã gõ theo ngày */
  const [cells, setCells] = useState<Record<string, DayCells>>({});
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let alive = true;
    setLoaded(null);
    entriesBetween(config.slug, from, to, { entryType: [entryType] })
      .then((list) => {
        if (!alive) return;
        const byDay = new Map<string, DeptEntry[]>();
        for (const e of list) {
          const d = e.reportDate.slice(0, 10);
          byDay.set(d, [...(byDay.get(d) ?? []), e]);
        }
        const l = new Map(daysBetween(from, to).slice(0, MAX_DAYS).map((d) => [d, loadDay(byDay.get(d) ?? [], entryType)]));
        setLoaded(l);
        setCells(Object.fromEntries([...l].map(([d, x]) => [d, x.cells])));
        setDirty(false);
      })
      .catch((err) => alive && toast.error(`Không tải được số liệu: ${err instanceof Error ? err.message : "lỗi máy chủ"}`));
    return () => {
      alive = false;
    };
  }, [config.slug, from, to, entryType, reload]);

  const cols = useMemo(() => buildCols(), []);
  const groupOf = useMemo(() => (m: string) => derive.machineType?.get(m.toLowerCase()) ?? "", [derive]);

  // máy: ĐỔ SẴN theo danh mục thiết bị (đã xếp theo chủng loại như file) + máy đã có số liệu nhưng không còn trong danh mục
  const machines = useMemo(() => {
    const list = (ctx.opts.drillName ?? []).map((o) => o.value);
    const extra = [...new Set([...(loaded?.values() ?? [])].flatMap((x) => x.machines))].filter((m) => !list.includes(m));
    return [...list, ...extra];
  }, [ctx.opts.drillName, loaded]);

  const rows = useMemo(() => {
    const groups = new Map<string, string[]>();
    for (const m of machines) {
      const g = groupOf(m);
      groups.set(g, [...(groups.get(g) ?? []), m]);
    }
    const order = [...groups.keys()].sort((a, b) => groupRank(a) - groupRank(b));
    const titles = groupTitles(order);
    const out: Row[] = [];
    for (const date of days) {
      if (multi) out.push({ t: "day", date });
      let no = 0;
      for (const g of order) {
        out.push({ t: "group", date, name: titles.get(g) ?? g, machines: groups.get(g)! });
        for (const m of groups.get(g)!) out.push({ t: "m", date, machine: m, no: ++no });
      }
      if (multi) out.push({ t: "dayTotal", date });
    }
    return out;
  }, [machines, groupOf, days, multi]);

  const calc = useMemo(() => {
    const out = new Map<string, MachineCalc>();
    for (const d of days) for (const m of machines) out.set(calcKey(d, m), calcMachine(cells[d] ?? {}, m));
    return out;
  }, [days, machines, cells]);
  const sumOf = (c: Col, date: string | null, list: string[]) => {
    let any = false;
    let s = 0;
    for (const d of date ? [date] : days)
      for (const m of list) {
        const v = colValue(c, calc.get(calcKey(d, m))!);
        if (v === null) continue;
        any = true;
        s += v;
      }
    return any ? Math.round(s * 100) / 100 : null;
  };

  const setCell = (date: string, key: string, v: string) => {
    setCells((prev) => ({ ...prev, [date]: { ...prev[date], [key]: v } }));
    setDirty(true);
  };

  // ── cuộn: chỉ dựng dòng đang thấy khi nhiều ngày (mỗi ngày ~30 dòng × 27 cột) ──────────────────────────────────
  const win = useRowWindow(rows.length, { estimate: 41, overscan: 20, threshold: 80 });
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const setWrap = (el: HTMLDivElement | null) => {
    wrapRef.current = el;
    win.scrollRef(el);
  };

  // ── bàn phím: Enter / ↓ / ↑ sang cùng cột máy kế ─────────────────────────────────────────────────────────────
  const focusCell = (ri: number, ci: number) => {
    win.ensureVisible(ri);
    setTimeout(() => wrapRef.current?.querySelector<HTMLInputElement>(`tr[data-ri="${ri}"] input[data-ci="${ci}"]`)?.focus(), 0);
  };
  const onKey = (e: React.KeyboardEvent<HTMLInputElement>, ri: number, ci: number) => {
    if (e.nativeEvent.defaultPrevented) return;
    const dir = e.key === "Enter" || e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    for (let r = ri + dir; r >= 0 && r < rows.length; r += dir) if (rows[r].t === "m") return focusCell(r, ci);
  };

  // ── dán khối từ file (cột đúng thứ tự file; dòng theo dòng máy, bỏ qua dòng nhóm / ngày) ──────────────────────
  const onPaste = (e: React.ClipboardEvent<HTMLInputElement>, ri: number, col: Col) => {
    const grid = parseClipboardGrid(e.clipboardData.getData("text/plain"));
    if (grid.length <= 1 && (grid[0]?.length ?? 0) <= 1) return; // một ô: dán bình thường
    e.preventDefault();
    const pos = cols.indexOf(col);
    // khối dán chỉ đổ vào NGÀY đang dán (file mỗi ngày một sheet); dòng nhóm / dòng trống của file bỏ qua (dayPasteLines)
    const date = (rows[ri] as { date: string }).date;
    const machineRows = rows.map((r, i) => [r, i] as const).filter(([r]) => r.t === "m" && r.date === date);
    const start = machineRows.findIndex(([, i]) => i === ri);
    const { lines, droppedCols, skipped } = dayPasteLines(grid);
    const puts: [string, string, string][] = [];
    lines.forEach((line, dr) => {
      const target = machineRows[start + dr]?.[0];
      if (!target || target.t !== "m") return;
      line.forEach((raw, dc) => {
        const c = cols[pos + dc];
        if (!c?.input) return;
        const v = raw.trim();
        puts.push([target.date, cellKey(target.machine, c.input.shift, c.input.key), v === "-" ? "" : v]);
      });
    });
    setCells((prev) => {
      const next = { ...prev };
      for (const [d, k, v] of puts) next[d] = { ...next[d], [k]: v };
      return next;
    });
    setDirty(true);
    const room = machineRows.length - start;
    const extra = Math.max(0, lines.length - room);
    const notes = [skipped ? `bỏ ${skipped} dòng nhóm / dòng trống` : "", droppedCols ? `bỏ ${droppedCols} cột TT / tên máy` : "", "cột tự tính bỏ qua"].filter(Boolean).join("; ");
    toast.success(`Đã dán ${Math.min(lines.length, room)} dòng máy ngày ${vn(date)} (${puts.length} ô; ${notes}).`, { duration: 6000 });
    if (extra) toast.warning(`Khối dán có ${lines.length} dòng máy nhưng từ máy đang chọn tới cuối ngày chỉ có ${room} máy — ${extra} dòng cuối không dán. Kiểm tra lại ô bắt đầu / danh mục máy.`, { duration: 8000 });
  };

  // ── lưu: mỗi máy / ca / ngày có số liệu = một bản ghi; ca hết số liệu thì xoá bản ghi cũ ────────────────────
  const save = async () => {
    if (!loaded) return;
    for (const d of days) {
      const bad = Object.entries(cells[d] ?? {}).find(([k, v]) => !k.endsWith(`|${START_KEY}`) && v.trim() !== "" && parseNumber(v) === null);
      if (bad) return void toast.error(`Ngày ${vn(d)} — máy ${bad[0].split("|")[0]} ca ${bad[0].split("|")[1]}: "${bad[1]}" không phải số.`);
    }
    const creates: DeptPayload[] = [];
    const updates: [number, DeptPayload][] = [];
    const deletes: number[] = [];
    for (const d of days) {
      const ld = loaded.get(d);
      for (const m of machines) {
        const mc = calc.get(calcKey(d, m))!;
        for (const s of DAY_SHIFTS) {
          const data = shiftData(entryType, m, groupOf(m), mc.shifts[s]);
          const old = ld?.entries.get(`${m}|${s}`);
          const payload: DeptPayload = { reportDate: d, shiftId: shiftIdOf(rawShifts, s), data: data ?? {} };
          if (data && old) {
            if (sameData(old.data, data)) continue;
            for (const k of Object.keys(old.data ?? {})) if (!(k in data)) data[k] = null; // xoá giá trị cũ
            updates.push([old.id, { ...payload, note: old.note ?? "" }]);
          } else if (data) creates.push(payload);
          else if (old) deletes.push(old.id);
        }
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
      toast.success(`Đã lưu ${multi ? `${days.length} ngày ${vn(from)} – ${vn(to)}` : `ngày ${vn(from)}`}: thêm ${creates.length}, sửa ${updates.length}, xoá ${deletes.length} bản ghi (mỗi bản ghi = một máy / ca).`, { id, duration: 6000 });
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
  /** đổi khoảng ngày: đến ≥ từ, tối đa MAX_DAYS ngày */
  const changeRange = (f: string, t: string) => {
    if (!f || !t || (f === from && t === to)) return;
    if (dirty && !window.confirm("Số liệu vừa nhập chưa lưu. Đổi thời gian và bỏ các thay đổi?")) return;
    let nt = t < f ? f : t;
    const span = daysBetween(f, nt);
    if (span.length > MAX_DAYS) {
      nt = span[MAX_DAYS - 1];
      toast.info(`Mỗi lần nhập tối đa ${MAX_DAYS} ngày — đến ngày ${vn(nt)}.`);
    }
    setFrom(f);
    setTo(nt);
  };
  // Chỉnh sửa từ dòng đã tick → tới máy đó khi bảng dựng xong
  const focused = useRef(false);
  useEffect(() => {
    if (focused.current || !focusMachine || !loaded || !rows.length) return;
    focused.current = true;
    const ri = rows.findIndex((r) => r.t === "m" && r.machine === focusMachine);
    if (ri >= 0) setTimeout(() => focusCell(ri, cols.findIndex((c) => c.id === "1pd")), 60);
    // chỉ một lần khi mở
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, rows.length, focusMachine]);

  // ── giao diện (mẫu chung biểu nhập: tiêu đề xám đậm, ô nhập viền bo, dòng nhóm vàng nhạt, dòng cộng xanh nhạt, TỔNG xám) ───
  const bd = "border-r border-b border-gray-200 dark:border-gray-700";
  const cellCls = "h-8 w-full rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-1.5 text-xs outline-none focus:border-blue-500";
  const segs: { group?: string; cols: Col[] }[] = [];
  for (const c of cols) {
    const last = segs[segs.length - 1];
    if (c.group && last?.group === c.group) last.cols.push(c);
    else segs.push({ group: c.group, cols: [c] });
  }
  const totalWidth = cols.reduce((s, c) => s + c.w, 0);
  const sticky = (c: Col, bg: string) => (c.id === "tt" ? { position: "sticky" as const, left: 0, zIndex: 2, background: bg } : c.id === "name" ? { position: "sticky" as const, left: cols[0].w, zIndex: 2, background: bg } : undefined);

  const sumRow = (key: React.Key, label: string, date: string | null, list: string[], bg: string, cls: string) => (
    <tr key={key} data-row className={`h-[41px] ${cls}`}>
      {cols.map((c) => {
        if (c.id === "tt") return <td key={c.id} className={bd} style={sticky(c, bg) ?? { background: bg }} />;
        if (c.id === "name") return <td key={c.id} className={`${bd} px-2 text-xs whitespace-nowrap`} style={sticky(c, bg)}>{label}</td>;
        return (
          <td key={c.id} className={`${bd} px-2 text-right text-xs tabular-nums`} style={{ background: bg }}>
            {c.sum ? fmt(sumOf(c, date, list), false) : ""}
          </td>
        );
      })}
    </tr>
  );

  const renderMachine = (ri: number, date: string, m: string, no: number) => {
    const mc = calc.get(calcKey(date, m))!;
    const dc = cells[date] ?? {};
    return (
      <tr key={ri} data-ri={ri} data-row className="h-[41px] hover:bg-blue-50/40 dark:hover:bg-blue-950/30">
        {cols.map((c, ci) => {
          if (c.id === "tt") return <td key={c.id} className={`${bd} px-1 text-xs text-center text-gray-500`} style={sticky(c, "#fff")}>{no}</td>;
          if (c.id === "name") return <td key={c.id} className={`${bd} px-2 text-xs truncate`} style={sticky(c, "#fff")} title={m}>{m}</td>;
          if (c.input) {
            const key = cellKey(m, c.input.shift, c.input.key);
            const raw = dc[key] ?? "";
            const isBad = !c.input.text && raw.trim() !== "" && raw.trim() !== "-" && parseNumber(raw) === null;
            return (
              <td key={c.id} className={`${bd} px-1 py-1`}>
                <input
                  data-ci={ci}
                  inputMode={c.input.text ? undefined : "decimal"}
                  className={`${cellCls} ${c.input.text ? "text-center" : "text-right"} placeholder:text-gray-300 ${isBad ? "!border-red-500 text-red-600 bg-red-50" : ""}`}
                  value={raw}
                  placeholder={c.input.key === START_KEY ? START_HINT[c.input.shift as "1" | "2" | "3"] : ""}
                  onChange={(e) => setCell(date, key, e.target.value)}
                  onKeyDown={(e) => onKey(e, ri, ci)}
                  onPaste={(e) => onPaste(e, ri, c)}
                />
              </td>
            );
          }
          const v = c.value?.(mc) ?? null;
          const neg = v !== null && v < 0;
          return (
            <td key={c.id} className={`${bd} px-1 py-1`} title={neg ? "Các cột giờ của ca cộng lại quá 8 giờ" : "Ô tự tính"}>
              <div className={`h-8 flex items-center justify-end rounded border border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-800 px-1.5 text-xs tabular-nums ${c.group ? "text-gray-600" : "font-semibold text-gray-800"} ${neg ? "!text-red-600 font-semibold" : ""}`}>
                {fmt(v, !c.group || c.id.endsWith("ot"))}
              </div>
            </td>
          );
        })}
      </tr>
    );
  };

  const renderRow = (r: Row, ri: number) => {
    if (r.t === "m") return renderMachine(ri, r.date, r.machine, r.no);
    if (r.t === "group") return sumRow(ri, r.name, r.date, r.machines, "#fffbeb", "font-bold");
    if (r.t === "dayTotal") return sumRow(ri, `Cộng ngày ${vn(r.date)}`, r.date, machines, "#eff6ff", "font-semibold");
    return (
      <tr key={ri} data-row className="h-[41px]">
        <td colSpan={cols.length} className={`${bd} px-2 text-xs font-bold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40`}>
          <span className="sticky left-2">Ngày {vn(r.date)}</span>
        </td>
      </tr>
    );
  };

  const loading = !loaded || !ready;
  const [y, mo, d] = from.split("-");
  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      <DialogContent className="w-[99vw] max-w-[99vw] sm:max-w-[99vw] h-[96vh] max-h-[96vh] flex flex-col p-0 bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 shadow-2xl rounded-xl overflow-hidden">
        <DialogHeader className="flex flex-row items-center justify-between pl-5 pr-32 py-3 border-b border-gray-200 dark:border-gray-800 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300">
              <CalendarDays className="w-5 h-5" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold">
                Chi tiết báo cáo năng suất sử dụng khoan {multi ? `từ ngày ${vn(from)} đến ngày ${vn(to)}` : `ngày ${d} tháng ${mo} năm ${y}`}
              </DialogTitle>
              <p className="text-xs text-gray-500">
                Máy đổ sẵn theo danh mục thiết bị. Nguyên nhân khác = 8 giờ − các cột giờ còn lại của ca. Ô nền xám là ô tự tính. Dán được cả khối copy từ file báo cáo.
              </p>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 min-h-0 flex flex-col px-5 py-3 gap-2">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="text-xs font-bold text-blue-700 dark:text-blue-400 tracking-widest uppercase">
              Danh sách ({machines.length} máy{multi ? ` × ${days.length} ngày` : ""})
            </span>
            {/* 2026-12-16, chủ dự án: "Ngày > thời gian", "lịch tiếng việt", "Thời gian cho chọn nhiều ngày" — từ / đến ngày, lịch chung */}
            <div className="flex items-center gap-1.5 font-semibold">
              Thời gian
              <DatePickerString className="w-36 h-8" value={from} onChange={(v) => changeRange(v, to < v ? v : to)} />
              <span className="text-gray-400 font-bold">–</span>
              <DatePickerString className="w-36 h-8" value={to} onChange={(v) => changeRange(from, v)} />
            </div>
            <span className="text-xs text-gray-500">Enter / ↓ / ↑ để xuống / lên dòng.</span>
            {dirty && <span className="text-xs font-medium text-amber-700">Có thay đổi chưa lưu</span>}
          </div>

          <div ref={setWrap} data-grid-paste="off" className="flex-1 min-h-0 overflow-auto border border-gray-200 dark:border-gray-700 rounded-lg">
            {loading ? (
              <div className="h-full flex items-center justify-center gap-2 text-sm text-gray-500">
                <Loader2 className="w-4 h-4 animate-spin" /> Đang tải số liệu {multi ? `${vn(from)} – ${vn(to)}` : `ngày ${d}/${mo}/${y}`}…
              </div>
            ) : (
              <table className="border-separate border-spacing-0 text-xs" style={{ width: totalWidth, minWidth: "100%", tableLayout: "fixed" }}>
                <colgroup>
                  {cols.map((c) => (
                    <col key={c.id} style={{ width: c.w }} />
                  ))}
                </colgroup>
                <thead className="sticky top-0 z-10">
                  <tr className="bg-gray-100 dark:bg-gray-900 text-gray-800 dark:text-gray-100 font-bold">
                    {segs.map((seg) =>
                      seg.group ? (
                        <th key={seg.cols[0].id} colSpan={seg.cols.length} className={`${bd} px-1.5 py-1 text-center`}>
                          {seg.group}
                        </th>
                      ) : (
                        <th key={seg.cols[0].id} rowSpan={2} className={`${bd} px-1.5 py-2 text-center leading-tight bg-gray-100 dark:bg-gray-900`} style={sticky(seg.cols[0], "#f3f4f6")}>
                          {seg.cols[0].label}
                        </th>
                      ),
                    )}
                  </tr>
                  <tr className="bg-gray-100 dark:bg-gray-900 text-gray-800 dark:text-gray-100 font-bold">
                    {cols.filter((c) => c.group).map((c) => (
                      <th key={c.id} className={`${bd} px-1 py-1 text-center leading-tight`}>
                        {c.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody ref={win.tbodyRef}>
                  {win.padTop > 0 && (
                    <tr aria-hidden="true" style={{ height: win.padTop }}>
                      <td colSpan={cols.length} style={{ padding: 0, border: 0 }} />
                    </tr>
                  )}
                  {rows.slice(win.start, win.end).map((r, k) => renderRow(r, win.start + k))}
                  {win.padBottom > 0 && (
                    <tr aria-hidden="true" style={{ height: win.padBottom }}>
                      <td colSpan={cols.length} style={{ padding: 0, border: 0 }} />
                    </tr>
                  )}
                </tbody>
                <tfoot className="sticky bottom-0 z-10">{sumRow("grand", multi ? `TỔNG ${days.length} NGÀY` : "TỔNG", null, machines, "#f3f4f6", "font-bold")}</tfoot>
              </table>
            )}
          </div>
        </div>

        <DialogFooter className="px-5 py-3 border-t border-gray-200 dark:border-gray-800 shrink-0">
          <ModalFooterActions mode="add" sessionsCount={1}isSaving={saving || loading} onCancel={close} onSaveAndNew={() => void save()} onSave={() => void save()} hideSaveAndNew saveLabel="Xác nhận" showSaveHotkey={false} />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
