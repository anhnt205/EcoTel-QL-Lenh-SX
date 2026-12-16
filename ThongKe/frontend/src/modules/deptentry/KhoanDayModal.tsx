import React, { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { DatePickerString } from "@/components/common/DatePickerString";
import type { EntryConfig } from "./entryConfigs";
import { useDeptLookups } from "./deptSources";
import { bulkCreate, deleteEntries, entriesBetween, updateEntry } from "./deptEntryService";
import { BULK_BATCH, chunk, parseNumber, shiftIdOf, type DeptPayload } from "./entryLogic";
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
  loadDay,
  shiftData,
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

function buildCols(date: string): Col[] {
  const [y, mo, d] = date.split("-");
  const per = (s: string): Col[] => {
    const group = `Ca ${s} ngày ${d} tháng ${mo} năm ${y}`;
    return [
      { id: `${s}st`, group, label: "Thời gian bắt đầu hoạt động", w: 70, input: { shift: s, key: START_KEY, text: true } },
      { id: `${s}rp`, group, label: "Sửa chữa (giờ)", w: 54, input: { shift: s, key: "repairHours" }, sum: true },
      { id: `${s}pd`, group, label: "Giờ sản phẩm", w: 54, input: { shift: s, key: "productHours" }, sum: true },
      { id: `${s}mv`, group, label: "Di chuyển (giờ)", w: 54, input: { shift: s, key: "moveHours" }, sum: true },
      { id: `${s}po`, group, label: "Mất điện, chờ đấu điện (giờ)", w: 62, input: { shift: s, key: "powerOutHours" }, sum: true },
      { id: `${s}pw`, group, label: "Chờ điện (giờ)", w: 54, input: { shift: s, key: "powerWaitHours" }, sum: true },
      { id: `${s}ot`, group, label: "Nguyên nhân khác (chờ nước, gạt nền, ăn cơm) (giờ)", w: 76, value: (m) => shiftOf(m, s).other, sum: true },
      { id: `${s}sl`, group, label: `Sản lượng ca${s} (mks)`, w: 62, input: { shift: s, key: OUTPUT_KEY }, sum: true },
    ];
  };
  return [
    { id: "tt", label: "TT", w: 34 },
    { id: "name", label: "Số máy", w: 150 }, // 2026-12-16: "Tên thiết bị > số máy"
    ...DAY_SHIFTS.flatMap(per),
    { id: "total", label: "TỔNG CỘNG (SL ngày)", w: 74, value: (m) => m.output, sum: true },
    { id: "work", label: "Giờ hoạt động (SP + di chuyển)", w: 74, value: (m) => m.work, sum: true },
  ];
}

const fmt = (n: number | null | undefined, zero = true) => (n === null || n === undefined || (!zero && n === 0) ? "" : n.toLocaleString("vi-VN", { maximumFractionDigits: 2 }));
const pad2 = (n: number) => String(n).padStart(2, "0");
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
};
/** giá trị một cột của một máy (ô gõ: số đã gõ; ô tự tính: theo công thức) — dùng cộng dòng Tổng */
const colValue = (c: Col, m: MachineCalc): number | null => {
  if (c.value) return c.value(m);
  if (!c.input || c.input.text) return null;
  const sc = shiftOf(m, c.input.shift);
  return c.input.key === OUTPUT_KEY ? sc.output : sc.hours[c.input.key as (typeof HOUR_KEYS)[number]];
};

type Row = { t: "group"; name: string; machines: string[] } | { t: "m"; machine: string; no: number };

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
  const [date, setDate] = useState(() => initialDate || today());
  const [loaded, setLoaded] = useState<LoadedDay | null>(null);
  const [cells, setCells] = useState<DayCells>({});
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let alive = true;
    setLoaded(null);
    entriesBetween(config.slug, date, date, { entryType: [entryType] })
      .then((list) => {
        if (!alive) return;
        const l = loadDay(list, entryType);
        setLoaded(l);
        setCells(l.cells);
        setDirty(false);
      })
      .catch((err) => alive && toast.error(`Không tải được số liệu ngày: ${err instanceof Error ? err.message : "lỗi máy chủ"}`));
    return () => {
      alive = false;
    };
  }, [config.slug, date, entryType, reload]);

  const cols = useMemo(() => buildCols(date), [date]);
  const groupOf = useMemo(() => (m: string) => derive.machineType?.get(m.toLowerCase()) ?? "", [derive]);

  // máy: ĐỔ SẴN theo danh mục thiết bị (đã xếp theo chủng loại như file) + máy đã có số liệu nhưng không còn trong danh mục
  const machines = useMemo(() => {
    const list = (ctx.opts.drillName ?? []).map((o) => o.value);
    const extra = (loaded?.machines ?? []).filter((m) => !list.includes(m));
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
    let no = 0;
    for (const g of order) {
      out.push({ t: "group", name: titles.get(g) ?? g, machines: groups.get(g)! });
      for (const m of groups.get(g)!) out.push({ t: "m", machine: m, no: ++no });
    }
    return out;
  }, [machines, groupOf]);

  const calc = useMemo(() => new Map(machines.map((m) => [m, calcMachine(cells, m)])), [machines, cells]);
  const sumOf = (c: Col, list: string[]) => {
    let any = false;
    let s = 0;
    for (const m of list) {
      const v = colValue(c, calc.get(m)!);
      if (v === null) continue;
      any = true;
      s += v;
    }
    return any ? Math.round(s * 100) / 100 : null;
  };

  const setCell = (key: string, v: string) => {
    setCells((prev) => ({ ...prev, [key]: v }));
    setDirty(true);
  };

  // ── bàn phím: Enter / ↓ / ↑ sang cùng cột máy kế ─────────────────────────────────────────────────────────────
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const focusCell = (ri: number, ci: number) => wrapRef.current?.querySelector<HTMLInputElement>(`tr[data-ri="${ri}"] input[data-ci="${ci}"]`)?.focus();
  const onKey = (e: React.KeyboardEvent<HTMLInputElement>, ri: number, ci: number) => {
    if (e.nativeEvent.defaultPrevented) return;
    const dir = e.key === "Enter" || e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    for (let r = ri + dir; r >= 0 && r < rows.length; r += dir) if (rows[r].t === "m") return focusCell(r, ci);
  };

  // ── dán khối từ file (cột đúng thứ tự file; dòng theo dòng máy, bỏ qua dòng nhóm) ──────────────────────────────
  const onPaste = (e: React.ClipboardEvent<HTMLInputElement>, ri: number, col: Col) => {
    const grid = parseClipboardGrid(e.clipboardData.getData("text/plain"));
    if (grid.length <= 1 && (grid[0]?.length ?? 0) <= 1) return; // một ô: dán bình thường
    e.preventDefault();
    const pos = cols.indexOf(col);
    const machineRows = rows.map((r, i) => [r, i] as const).filter(([r]) => r.t === "m");
    const start = machineRows.findIndex(([, i]) => i === ri);
    const puts: [string, string][] = [];
    grid.forEach((line, dr) => {
      const target = machineRows[start + dr]?.[0];
      if (!target || target.t !== "m") return;
      line.forEach((raw, dc) => {
        const c = cols[pos + dc];
        if (!c?.input) return;
        const v = raw.trim();
        puts.push([cellKey(target.machine, c.input.shift, c.input.key), v === "-" ? "" : v]);
      });
    });
    setCells((prev) => {
      const next = { ...prev };
      for (const [k, v] of puts) next[k] = v;
      return next;
    });
    setDirty(true);
    toast.success(`Đã dán ${grid.length} dòng (${puts.length} ô nhập; cột tự tính bỏ qua).`);
  };

  // ── lưu: mỗi máy / ca có số liệu = một bản ghi; ca hết số liệu thì xoá bản ghi cũ ────────────────────────────
  const save = async () => {
    if (!loaded) return;
    const bad = Object.entries(cells).find(([k, v]) => !k.endsWith(`|${START_KEY}`) && v.trim() !== "" && parseNumber(v) === null);
    if (bad) return void toast.error(`Máy ${bad[0].split("|")[0]} ca ${bad[0].split("|")[1]}: "${bad[1]}" không phải số.`);
    const creates: DeptPayload[] = [];
    const updates: [number, DeptPayload][] = [];
    const deletes: number[] = [];
    for (const m of machines) {
      const mc = calc.get(m)!;
      for (const s of DAY_SHIFTS) {
        const data = shiftData(entryType, m, groupOf(m), mc.shifts[s]);
        const old = loaded.entries.get(`${m}|${s}`);
        const payload: DeptPayload = { reportDate: date, shiftId: shiftIdOf(rawShifts, s), data: data ?? {} };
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
      toast.success(`Đã lưu ngày ${date.split("-").reverse().join("/")}: thêm ${creates.length}, sửa ${updates.length}, xoá ${deletes.length} bản ghi (mỗi bản ghi = một máy / ca).`, { id, duration: 6000 });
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
  const changeDate = (v: string) => {
    if (!v || v === date) return;
    if (dirty && !window.confirm("Số liệu vừa nhập chưa lưu. Chuyển ngày và bỏ các thay đổi?")) return;
    setDate(v);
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

  // ── giao diện ──────────────────────────────────────────────────────────────────────────────────────────────
  const bd = "border-r border-b border-gray-300 dark:border-gray-700";
  const segs: { group?: string; cols: Col[] }[] = [];
  for (const c of cols) {
    const last = segs[segs.length - 1];
    if (c.group && last?.group === c.group) last.cols.push(c);
    else segs.push({ group: c.group, cols: [c] });
  }
  const totalWidth = cols.reduce((s, c) => s + c.w, 0);
  const sticky = (c: Col, bg: string) => (c.id === "tt" ? { position: "sticky" as const, left: 0, zIndex: 2, background: bg } : c.id === "name" ? { position: "sticky" as const, left: 34, zIndex: 2, background: bg } : undefined);

  const sumRow = (key: React.Key, label: string, list: string[], bg: string, bold = true) => (
    <tr key={key} className={bold ? "font-semibold" : "font-medium"}>
      {cols.map((c) => {
        if (c.id === "tt") return <td key={c.id} className={bd} style={sticky(c, bg) ?? { background: bg }} />;
        if (c.id === "name") return <td key={c.id} className={`${bd} px-1 text-xs whitespace-nowrap`} style={sticky(c, bg)}>{label}</td>;
        return (
          <td key={c.id} className={`${bd} px-1 text-right text-xs tabular-nums`} style={{ background: bg }}>
            {c.sum ? fmt(sumOf(c, list), false) : ""}
          </td>
        );
      })}
    </tr>
  );

  const renderMachine = (ri: number, m: string, no: number) => {
    const mc = calc.get(m)!;
    return (
      <tr key={ri} data-ri={ri} className="hover:bg-blue-50/50 dark:hover:bg-blue-950/30">
        {cols.map((c, ci) => {
          if (c.id === "tt") return <td key={c.id} className={`${bd} px-1 text-xs text-center`} style={sticky(c, "#fff")}>{no}</td>;
          if (c.id === "name") return <td key={c.id} className={`${bd} px-1 text-xs truncate`} style={sticky(c, "#fff")} title={m}>{m}</td>;
          if (c.input) {
            const key = cellKey(m, c.input.shift, c.input.key);
            const raw = cells[key] ?? "";
            const isBad = !c.input.text && raw.trim() !== "" && raw.trim() !== "-" && parseNumber(raw) === null;
            return (
              <td key={c.id} className={`${bd} p-0`}>
                <input
                  data-ci={ci}
                  inputMode={c.input.text ? undefined : "decimal"}
                  className={`w-full h-7 px-1 ${c.input.text ? "text-center" : "text-right"} text-xs bg-transparent outline-none focus:bg-yellow-50 dark:focus:bg-yellow-950 focus:ring-1 focus:ring-blue-500 placeholder:text-gray-300 ${isBad ? "text-red-600 bg-red-50" : ""}`}
                  value={raw}
                  placeholder={c.input.key === START_KEY ? START_HINT[c.input.shift as "1" | "2" | "3"] : ""}
                  onChange={(e) => setCell(key, e.target.value)}
                  onKeyDown={(e) => onKey(e, ri, ci)}
                  onPaste={(e) => onPaste(e, ri, c)}
                />
              </td>
            );
          }
          const v = c.value?.(mc) ?? null;
          const neg = v !== null && v < 0;
          return (
            <td
              key={c.id}
              className={`${bd} px-1 text-right text-xs tabular-nums ${c.group ? "bg-gray-50 dark:bg-gray-900" : "bg-green-50 dark:bg-green-950/40 font-medium"} ${neg ? "text-red-600 font-semibold" : ""}`}
              title={neg ? "Các cột giờ của ca cộng lại quá 8 giờ" : undefined}
            >
              {fmt(v, !c.group || c.id.endsWith("ot"))}
            </td>
          );
        })}
      </tr>
    );
  };

  const loading = !loaded || !ready;
  const [y, mo, d] = date.split("-");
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
                Chi tiết báo cáo năng suất sử dụng khoan ngày {d} tháng {mo} năm {y}
              </DialogTitle>
              <p className="text-xs text-gray-500">
                Máy đổ sẵn theo danh mục thiết bị. Nguyên nhân khác = 8 giờ − các cột giờ còn lại của ca. Ô nền xám / xanh là ô tự tính. Dán được cả khối copy từ file báo cáo.
              </p>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 min-h-0 flex flex-col px-5 py-3 gap-2">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <div className="flex items-center gap-2 font-medium">
              Thời gian
              {/* 2026-12-16, chủ dự án: "Ngày > thời gian", "lịch tiếng việt cho tôi" — ô lịch chung (dd/MM/yyyy) */}
              <DatePickerString className="w-40 h-8" value={date} onChange={(v) => v && changeDate(v)} />
            </div>
            <span className="text-xs text-gray-500">{machines.length} máy. Enter / ↓ / ↑ để xuống / lên dòng.</span>
            {dirty && <span className="text-xs font-medium text-amber-700">Có thay đổi chưa lưu</span>}
          </div>

          <div ref={wrapRef} data-grid-paste="off" className="flex-1 min-h-0 overflow-auto border border-gray-300 dark:border-gray-700 rounded-lg">
            {loading ? (
              <div className="h-full flex items-center justify-center gap-2 text-sm text-gray-500">
                <Loader2 className="w-4 h-4 animate-spin" /> Đang tải số liệu ngày {d}/{mo}/{y}…
              </div>
            ) : (
              <table className="border-separate border-spacing-0 text-xs" style={{ width: totalWidth, minWidth: "100%", tableLayout: "fixed" }}>
                <colgroup>
                  {cols.map((c) => (
                    <col key={c.id} style={{ width: c.w }} />
                  ))}
                </colgroup>
                <thead className="sticky top-0 z-10 bg-blue-50 dark:bg-blue-950 text-[11px] text-blue-900 dark:text-blue-100">
                  <tr>
                    {segs.map((seg) =>
                      seg.group ? (
                        <th key={seg.cols[0].id} colSpan={seg.cols.length} className={`${bd} px-1 py-1 text-center font-semibold bg-blue-50 dark:bg-blue-950`}>
                          {seg.group}
                        </th>
                      ) : (
                        <th key={seg.cols[0].id} rowSpan={2} className={`${bd} px-1 py-1 text-center font-semibold leading-tight bg-blue-50 dark:bg-blue-950`} style={sticky(seg.cols[0], "#eff6ff")}>
                          {seg.cols[0].label}
                        </th>
                      ),
                    )}
                  </tr>
                  <tr>
                    {cols.filter((c) => c.group).map((c) => (
                      <th key={c.id} className={`${bd} px-0.5 py-0.5 text-center font-medium leading-tight ${c.input ? "bg-blue-50 dark:bg-blue-950" : "bg-gray-100 dark:bg-gray-800"}`}>
                        {c.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, ri) =>
                    r.t === "group" ? sumRow(ri, r.name, r.machines, "#dbeafe") : renderMachine(ri, r.machine, r.no),
                  )}
                  {sumRow("grand", "Tổng", machines, "#fef9c3")}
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
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null} Lưu ngày {d}/{mo}/{y}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
