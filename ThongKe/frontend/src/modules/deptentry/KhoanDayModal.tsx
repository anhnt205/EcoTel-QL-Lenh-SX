import React, { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, GripHorizontal, GripVertical, ListPlus, Loader2, MoreHorizontal, Plus, Trash2, Type, Hash } from "lucide-react";
import { FlatColResizer, useFlatColumnWidths } from "@/modules/dataentry/components/FlatTableLayout";
import { Button } from "@/components/ui/button";
import { ComboboxInput, type ComboboxOption } from "@/components/ui/combobox-input";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DatePickerString } from "@/components/common/DatePickerString";
import { useRowWindow } from "@/components/common/useRowWindow";
import { ModalFooterActions } from "@/modules/dataentry/components/ModalFooterActions";
import type { EntryConfig } from "./entryConfigs";
import { useDeptLookups } from "./deptSources";
import { bulkCreate, deleteEntries, entriesBetween, getSharedLayout, putSharedLayout, updateEntry } from "./deptEntryService";
import { BULK_BATCH, chunk, parseNumber, shiftIdOf, type DeptEntry, type DeptPayload } from "./entryLogic";
import { groupRank, groupTitles, parseClipboardGrid } from "./sheetLogic";
import { sameData } from "./coKhiMonth";
import {
  DAY_SHIFTS,
  DEFAULT_COLS,
  dayActive,
  newColKey,
  parseCols,
  type ColKind,
  type ColSpec,
  START_HINT,
  START_KEY,
  calcMachine,
  cellKey,
  dayPasteLines,
  daysBetween,
  dropCells,
  layoutFromDay,
  layoutId,
  loadDay,
  renameCells,
  shiftData,
  MAX_DAYS,
  type DayCells,
  type LayoutRow,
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
  /** khoá độ rộng (kéo mép tiêu đề) — cột theo mẫu dùng chung một khoá cho cả 3 ca để 3 khối luôn giống nhau */
  wKey: string;
  /** cột của mẫu cột (tiêu đề gõ được, kéo đổi chỗ, thêm / xoá) */
  spec?: ColSpec;
  input?: { shift: string; key: string; text?: boolean; output?: boolean };
  value?: (m: MachineCalc) => number | null;
  /** cột Nguyên nhân khác của ca này: dán vào thì đánh dấu ca có báo (xem calcShift) */
  mark?: { shift: string; key: string };
  /** tổng cột ở dòng Tổng / dòng nhóm */
  sum?: boolean;
}

const shiftOf = (m: MachineCalc, s: string): ShiftCalc => m.shifts[s as "1" | "2" | "3"];
/** tên mẫu cột lưu máy chủ (KhoanLayoutController) */
const COLS_NAME = "nang-suat-cols";
const specWidth = (c: ColSpec) => (c.kind === "other" ? 92 : c.kind === "text" ? 78 : c.label.length > 18 ? 74 : 66);

/**
 * 3 khối ca; ca của mỗi khối CHỌN ở tiêu đề (2026-12-16, chủ dự án: "Ca 1, 2, 3 để dạng chọn, không fix thế") — `blockShift[b]` = ca của
 * khối b. Số liệu theo ca thật (`input.shift`) nên đổi ca của khối thì số liệu đi theo ca. Cột của mỗi khối theo MẪU CỘT dùng chung
 * (2026-12-17, chủ dự án: tiêu đề "để dạng text nhập", "3 nhóm phải giống nhau") — xem ColSpec ở khoanDay.ts.
 */
function buildCols(blockShift: readonly string[], spec: ColSpec[]): Col[] {
  const per = (s: string, b: number): Col[] =>
    spec.map((sc): Col => {
      const base = { id: `${b}:${sc.key}`, group: `blk${b}`, label: sc.label.split("{ca}").join(s), w: specWidth(sc), wKey: `c:${sc.key}`, spec: sc };
      // Nguyên nhân khác: ca chưa nhập để trống, không vào tổng (2026-12-16: "đã nhập gì đâu sao đã có số rồi")
      if (sc.kind === "other") return { ...base, mark: { shift: s, key: sc.key }, value: (m) => (shiftOf(m, s).has ? shiftOf(m, s).other : null), sum: true };
      return { ...base, input: { shift: s, key: sc.key, text: sc.kind === "text", output: sc.kind === "output" }, sum: sc.kind !== "text" };
    });
  return [
    { id: "tt", label: "STT", w: 44, wKey: "tt" },
    // ⠿ kéo đổi thứ tự · ⋯ thêm dòng · 🗑 xoá — như biểu Theo dõi (2026-12-16, chủ dự án: "mỗi biểu m làm 1 kiểu thế")
    { id: "act", label: "", w: 84, wKey: "act" },
    { id: "name", label: "Số máy", w: 200, wKey: "name" }, // 2026-12-16: "Tên thiết bị > số máy"; chọn được như biểu sản lượng
    ...blockShift.flatMap(per),
    { id: "total", label: "TỔNG CỘNG (SL ngày)", w: 86, wKey: "total", value: (m) => m.output, sum: true },
    // cột cuối KHÔNG tiêu đề như file (2026-12-16: "cột cuối bỏ trống tiêu đề") — giá trị = giờ hoạt động (Giờ SP + di chuyển, 3 ca)
    { id: "work", label: "", w: 90, wKey: "work", value: (m) => m.work, sum: true },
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
  return c.input.output ? sc.output : (sc.hours[c.input.key] ?? null);
};

/** dòng bảng: ngày (nhiều ngày) / tiêu đề nhóm (gõ chữ, có cộng) / máy / cộng ngày; `li` = vị trí trong bố cục */
type Row =
  | { t: "day"; date: string }
  | { t: "group"; date: string; li: number; name: string; machines: string[] }
  | { t: "m"; date: string; li: number; machine: string; no: number }
  | { t: "dayTotal"; date: string };

const calcKey = (date: string, m: string) => `${date}#${m}`;

/**
 * Ô chọn số máy của một dòng: gõ để lọc, chỉ ĐỔI MÁY khi chọn đúng một máy trong danh mục (ComboboxInput báo onChange theo từng chữ
 * gõ — đổi máy theo từng chữ sẽ kéo số liệu sang máy "D", "DM"…). Rời ô khi chữ gõ chưa khớp máy nào → trả về máy cũ.
 * `commit` trả false (vd máy đã có ở dòng khác) → cũng trả về máy cũ.
 */
function MachinePick({ value, options, commit }: { value: string; options: ComboboxOption[]; commit: (m: string) => boolean }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const opts = useMemo(() => (value && !options.some((o) => o.value === value) ? [...options, { value, label: value }] : options), [options, value]);
  const take = (x: string) => {
    setText(x);
    if (x !== value && opts.some((o) => o.value === x) && !commit(x)) setText(value);
  };
  return (
    <div onBlur={() => setTimeout(() => setText((t) => (opts.some((o) => o.value === t) ? t : value)), 150)}>
      <ComboboxInput wideList options={opts} value={text} onChange={take} placeholder="Chọn số máy" hasError={!value} />
    </div>
  );
}

export function KhoanDayModal({
  config,
  onClose,
  onSuccess,
  initialDate,
  focusMachine,
  view = false,
}: {
  config: EntryConfig;
  onClose?: () => void;
  onSuccess?: () => void;
  /** "yyyy-mm-dd" — mở sẵn ngày này (Chỉnh sửa dòng đã tick) */
  initialDate?: string;
  focusMachine?: string;
  /**
   * CHỈ XEM, nằm trong trang (bảng xem ngày của tab Năng suất — 2026-12-17, chủ dự án: "Bảng view chi tiết báo cáo bạn để ngang như biểu
   * nhập"): cùng bảng 3 ca nằm ngang, không ô nhập / thao tác dòng; chỉ máy có số liệu (không đổ danh mục).
   */
  view?: boolean;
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

  const [blockShift, setBlockShift] = useState<string[]>(() => [...DAY_SHIFTS]);
  // ── mẫu cột dùng chung (máy chủ) — gõ tiêu đề / thêm / xoá / kéo đổi chỗ cột: cả 3 ca và mọi người cùng một mẫu ──────────
  const [spec, setSpecState] = useState<ColSpec[]>(DEFAULT_COLS);
  useEffect(() => {
    let alive = true;
    getSharedLayout(config.slug, COLS_NAME)
      .then((v) => alive && v && setSpecState(parseCols(v)))
      .catch(() => {}); // chưa có quyền / máy chủ cũ → mẫu mặc định
    return () => {
      alive = false;
    };
  }, [config.slug]);
  const specTimer = useRef<number | undefined>(undefined);
  const setSpec = (next: ColSpec[]) => {
    setSpecState(next);
    window.clearTimeout(specTimer.current);
    specTimer.current = window.setTimeout(() => {
      putSharedLayout(config.slug, COLS_NAME, JSON.stringify(next)).catch((err) =>
        toast.error(`Không lưu được mẫu cột: ${(err as { response?: { data?: { message?: string } } }).response?.data?.message ?? (err instanceof Error ? err.message : "lỗi máy chủ")}`),
      );
    }, 700);
  };
  const colHasData = (key: string) => Object.values(cells).some((dc) => Object.entries(dc).some(([k, v]) => k.endsWith(`|${key}`) && v.trim() !== ""));
  const renameCol = (c: Col, v: string) => {
    if (!c.spec || !c.input && !c.mark) return;
    const shift = c.input?.shift ?? c.mark!.shift;
    // tiêu đề Sản lượng mang số ca của khối → lưu dạng "{ca}" để 3 khối cùng một tiêu đề
    const label = c.spec.kind === "output" ? v.replace(new RegExp(`(Ca\\s*)${shift}(?!\\d)`, "gi"), "$1{ca}") : v;
    setSpec(spec.map((x) => (x.key === c.spec!.key ? { ...x, label } : x)));
  };
  const addCol = (afterKey: string, kind: ColKind) => {
    const at = spec.findIndex((x) => x.key === afterKey) + 1;
    setSpec([...spec.slice(0, at), { key: newColKey(spec), label: kind === "text" ? "Cột chữ mới" : "Cột số mới", kind }, ...spec.slice(at)]);
  };
  const removeCol = (key: string) => {
    const c = spec.find((x) => x.key === key);
    if (!c) return;
    if (c.kind === "other" || c.kind === "output") return void toast.error("Cột Nguyên nhân khác và cột Sản lượng ca là cột bắt buộc — không xoá được (đổi tên được).");
    const msg = colHasData(key)
      ? `Xoá cột "${c.label}" ở cả 3 ca? Cột này đang có số liệu — số đó không hiện nữa và bị bỏ khi lưu lại các ngày đang mở.`
      : `Xoá cột "${c.label}" ở cả 3 ca?`;
    if (!window.confirm(msg)) return;
    setSpec(spec.filter((x) => x.key !== key));
  };
  const dragCol = useRef<string | null>(null);
  const moveCol = (fromKey: string, toKey: string) => {
    if (fromKey === toKey) return;
    const next = [...spec];
    const [x] = next.splice(next.findIndex((c) => c.key === fromKey), 1);
    next.splice(next.findIndex((c) => c.key === toKey) + (spec.findIndex((c) => c.key === fromKey) < spec.findIndex((c) => c.key === toKey) ? 1 : 0), 0, x);
    setSpec(next);
  };
  const [colMenu, setColMenu] = useState<{ key: string; x: number; y: number } | null>(null);
  const colW = useFlatColumnWidths("tk.khoanDay.colWidths.v1");
  // xem: bỏ cột thao tác dòng
  const cols = useMemo(() => buildCols(blockShift, spec).filter((c) => !view || c.id !== "act"), [blockShift, spec, view]);
  const W = (c: Col) => colW.widthOf(c.wKey, c.w);
  /** chọn ca cho khối b — ca đó đang ở khối khác thì hai khối đổi chỗ (không trùng ca) */
  const pickShift = (b: number, s: string) =>
    setBlockShift((prev) => {
      const next = [...prev];
      const other = next.indexOf(s);
      if (other >= 0) next[other] = next[b];
      next[b] = s;
      return next;
    });
  // chủng loại theo danh mục thiết bị; máy không còn trong danh mục → chủng loại đã lưu trên bản ghi
  const savedType = useMemo(() => {
    const out = new Map<string, string>();
    for (const ld of loaded?.values() ?? [])
      for (const [k, e] of ld.entries) {
        const t = String(e.data?.machineType ?? "").trim();
        if (t) out.set(k.slice(0, k.lastIndexOf("|")).toLowerCase(), t);
      }
    return out;
  }, [loaded]);
  const groupOf = useMemo(() => (m: string) => derive.machineType?.get(m.toLowerCase()) ?? savedType.get(m.toLowerCase()) ?? "", [derive, savedType]);
  const drillOpts = useMemo(() => ctx.opts.drillName ?? [], [ctx.opts.drillName]);

  // ── bố cục dòng (2026-12-16, chủ dự án: "Số máy để động giống biểu sản lượng", "phần tiêu đề để dạng nhập text, có thể thêm xóa được"):
  // dòng tiêu đề nhóm gõ chữ + dòng máy chọn số máy; thêm / xoá được. Mở ngày đã lưu → bố cục đã lưu (rowNo + groupTitle trên bản ghi);
  // ngày mới → ĐỔ SẴN theo danh mục thiết bị, nhóm theo chủng loại như file. Một bố cục dùng chung cho mọi ngày đang chọn.
  // 2026-12-17, chủ dự án: "Chủng loại … để dạng không chỉnh sửa như bảng sản lượng khoan" → dòng chủng loại KHÔNG gõ nữa: bảng chỉ
  // gồm dòng máy, dòng "A. Máy khoan điện"… tự chèn khi chủng loại (danh mục thiết bị) đổi giữa hai máy liền nhau, như biểu Theo dõi.
  const defaultLayout = (extra: string[]): LayoutRow[] => {
    const list = [...drillOpts.map((o) => o.value), ...extra.filter((m) => !drillOpts.some((o) => o.value === m))];
    const groups = new Map<string, string[]>();
    for (const m of list) groups.set(groupOf(m), [...(groups.get(groupOf(m)) ?? []), m]);
    const order = [...groups.keys()].sort((a, b) => groupRank(a) - groupRank(b));
    return order.flatMap((g) => groups.get(g)!.map((m): LayoutRow => ({ k: "m", id: layoutId(), machine: m })));
  };
  /** chèn các máy vào sau máy cùng chủng loại cuối cùng (không có thì cuối bảng) */
  const insertByGroup = (base: LayoutRow[], add: string[]): LayoutRow[] => {
    const out = [...base];
    for (const m of add) {
      let at = -1;
      out.forEach((r, i) => r.k === "m" && r.machine && groupOf(r.machine) === groupOf(m) && (at = i));
      out.splice(at >= 0 ? at + 1 : out.length, 0, { k: "m", id: layoutId(), machine: m });
    }
    return out;
  };
  const [layout, setLayout] = useState<LayoutRow[] | null>(null);
  const layoutFor = useRef<unknown>(null);
  useEffect(() => {
    if (!loaded || !ready || layoutFor.current === loaded) return;
    layoutFor.current = loaded;
    const withData = [...new Set([...loaded.values()].flatMap((x) => x.machines))];
    const saved = [...loaded.values()].map(layoutFromDay).find(Boolean)?.filter((r) => r.k === "m");
    // xem: chỉ máy có số liệu; nhập: thêm cả máy danh mục chưa có số
    const extra = view ? withData : [...new Set([...withData, ...drillOpts.map((o) => o.value)])];
    if (saved) {
      // bố cục đã lưu chỉ biết máy CÓ số liệu → máy khác của danh mục chèn lại sau máy cùng chủng loại, không có thì cuối bảng
      const has = new Set(saved.flatMap((r) => (r.k === "m" ? [r.machine] : [])));
      setLayout(insertByGroup(saved, extra.filter((m) => !has.has(m))));
    } else if (view) setLayout(defaultLayout(withData).filter((r) => r.k === "m" && withData.includes(r.machine)));
    else setLayout(defaultLayout(withData));
    // bố cục dựng lại khi tải số liệu mới (đổi ngày / sau khi lưu), không dựng lại khi danh mục đổi
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, ready]);

  const machines = useMemo(() => (layout ?? []).flatMap((r) => (r.k === "m" && r.machine ? [r.machine] : [])), [layout]);
  /** danh sách chọn số máy: máy đã có dòng → ✓ "đã chọn", tô xanh (2026-12-17, chủ dự án: "những máy nào chọn rồi bạn hiển thị tick/bôi") */
  const pickOpts = useMemo(() => {
    const used = new Set(machines);
    return drillOpts.map((o) => ({ ...o, used: used.has(o.value) }));
  }, [drillOpts, machines]);

  /** chủng loại của từng dòng bố cục (dòng chưa chọn máy theo dòng trên) + tên nhóm "A. …" theo thứ tự xuất hiện */
  const { rowGroup, titles } = useMemo(() => {
    const lay = (layout ?? []).filter((r) => r.k === "m");
    let prev: string | null = null;
    const rg = lay.map((r) => (prev = r.k === "m" && r.machine ? groupOf(r.machine) : (prev ?? "")));
    return { rowGroup: rg, titles: groupTitles(rg) };
  }, [layout, groupOf]);

  const rows = useMemo(() => {
    const out: Row[] = [];
    const lay = layout ?? [];
    for (const date of days) {
      if (multi) out.push({ t: "day", date });
      let no = 0;
      lay.forEach((r, li) => {
        if (r.k !== "m") return;
        const g = rowGroup[li];
        if (li === 0 || rowGroup[li - 1] !== g) {
          const ms: string[] = [];
          for (let j = li; j < lay.length && rowGroup[j] === g; j++) {
            const x = lay[j];
            if (x.k === "m" && x.machine) ms.push(x.machine);
          }
          out.push({ t: "group", date, li: -1, name: titles.get(g) ?? g, machines: ms });
        }
        out.push({ t: "m", date, li, machine: r.machine, no: ++no });
      });
      if (multi) out.push({ t: "dayTotal", date });
    }
    return out;
  }, [layout, days, multi, rowGroup, titles]);

  /** ô đã gõ của một máy ở bất kỳ ngày nào */
  const hasCells = (m: string) => !!m && Object.values(cells).some((dc) => Object.entries(dc).some(([k, v]) => k.startsWith(`${m}|`) && v.trim() !== ""));
  const editLayout = (fn: (l: LayoutRow[]) => LayoutRow[]) => {
    setLayout((prev) => fn(prev ?? []));
    setDirty(true);
  };
  const dragLi = useRef<number | null>(null);
  const [menu, setMenu] = useState<{ li: number; x: number; y: number } | null>(null);
  const insertAt = (li: number, row: LayoutRow) => editLayout((l) => [...l.slice(0, li), row, ...l.slice(li)]);
  const removeRow = (li: number) => {
    const r = layout?.[li];
    if (!r) return;
    if (r.k === "m" && hasCells(r.machine) && !window.confirm(`Xoá dòng máy ${r.machine}? Số liệu đã nhập của máy này${multi ? " (mọi ngày đang chọn)" : ""} sẽ bị xoá khi Xác nhận.`)) return;
    if (r.k === "m" && r.machine) setCells((prev) => dropCells(prev, r.machine));
    editLayout((l) => l.filter((_, i) => i !== li));
  };
  const setMachine = (li: number, m: string): boolean => {
    const r = layout?.[li];
    if (!r || r.k !== "m" || !m) return false;
    if (r.machine === m) return true;
    if (layout!.some((x, i) => i !== li && x.k === "m" && x.machine === m)) {
      toast.error(`Máy ${m} đã có ở dòng khác — mỗi máy một dòng.`);
      return false;
    }
    if (r.machine) setCells((prev) => renameCells(prev, r.machine, m)); // số đã gõ của dòng đi theo máy mới
    editLayout((l) => l.map((x, i) => (i === li ? { ...x, machine: m } : x)));
    return true;
  };
  /** "Thêm tất cả máy khoan" như biểu Theo dõi: máy danh mục chưa có dòng → chèn sau máy cùng chủng loại */
  const addAllMachines = () => {
    const missing = drillOpts.map((o) => o.value).filter((m) => !machines.includes(m));
    if (!missing.length) return void toast.info("Đã có đủ máy khoan của danh mục.");
    editLayout((l) => insertByGroup(l, missing));
    toast.success(`Đã thêm ${missing.length} máy khoan.`);
  };

  const calc = useMemo(() => {
    const out = new Map<string, MachineCalc>();
    for (const d of days) {
      const active = dayActive(cells[d] ?? {}); // ngày đã có số → máy nghỉ vẫn Nguyên nhân khác = 8 như file
      for (const m of [...machines, ""]) out.set(calcKey(d, m), calcMachine(cells[d] ?? {}, m, active, spec)); // "" = dòng mới chưa chọn máy
    }
    return out;
  }, [days, machines, cells, spec]);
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
  const win = useRowWindow(rows.length, { estimate: 45, overscan: 20, threshold: 80 });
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
      if (!target || target.t !== "m" || !target.machine) return; // dòng chưa chọn máy: bỏ
      line.forEach((raw, dc) => {
        const c = cols[pos + dc];
        const v = raw.trim();
        // cột Nguyên nhân khác (tự tính): không lấy số, chỉ ghi nhận "ca này có báo" — máy nghỉ cả ca trong file = 8,0 vẫn hiện 8 như file
        if (c?.mark) return void puts.push([target.date, cellKey(target.machine, c.mark.shift, c.mark.key), v === "-" ? "" : v]);
        if (!c?.input) return;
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
    // chỉ kiểm ô số đang hiện (cột chữ / cột đã xoá khỏi mẫu không kiểm)
    const numKeys = new Set(spec.filter((x) => x.kind === "num" || x.kind === "output").map((x) => x.key));
    for (const d of days) {
      const bad = Object.entries(cells[d] ?? {}).find(([k, v]) => numKeys.has(k.slice(k.lastIndexOf("|") + 1)) && v.trim() !== "" && v.trim() !== "-" && parseNumber(v) === null);
      if (bad) return void toast.error(`Ngày ${vn(d)} — máy ${bad[0].split("|")[0]} ca ${bad[0].split("|")[1]}: "${bad[1]}" không phải số.`);
    }
    const creates: DeptPayload[] = [];
    const updates: [number, DeptPayload][] = [];
    const deletes: number[] = [];
    // vị trí lưu: số thứ tự dòng máy + tên chủng loại tự tính ("A. Máy khoan điện"…)
    const places = new Map<string, { rowNo: number; groupTitle: string }>();
    (layout ?? []).forEach((r, li) => r.k === "m" && r.machine && places.set(r.machine, { rowNo: places.size + 1, groupTitle: titles.get(rowGroup[li]) ?? "" }));
    for (const d of days) {
      const ld = loaded.get(d);
      // máy đã xoá khỏi bảng / đổi sang máy khác → xoá bản ghi cũ của máy đó
      for (const [k, e] of ld?.entries ?? []) if (!places.has(k.split("|")[0])) deletes.push(e.id);
      for (const m of machines) {
        const mc = calc.get(calcKey(d, m))!;
        for (const s of DAY_SHIFTS) {
          const data = shiftData(entryType, m, groupOf(m), mc.shifts[s], places.get(m), spec);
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
      onSuccess?.();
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
    if (ri >= 0) setTimeout(() => focusCell(ri, cols.findIndex((c) => c.input && !c.input.text)), 60);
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
  const totalWidth = cols.reduce((s, c) => s + W(c), 0);
  // cột cố định bên trái (STT, thao tác, Số máy) — cộng dồn theo các cột có mặt (bảng xem không có cột thao tác)
  const stickyLeft: Record<string, number> = {};
  {
    let x = 0;
    for (const c of cols) {
      if (c.group || !["tt", "act", "name"].includes(c.id)) break;
      stickyLeft[c.id] = x;
      x += W(c);
    }
  }
  const sticky = (c: Col, bg: string) => (c.id in stickyLeft ? { position: "sticky" as const, left: stickyLeft[c.id], zIndex: 2, background: bg } : undefined);

  /** ô thao tác của dòng — y như biểu Theo dõi: ⠿ kéo đổi thứ tự, ⋯ thêm dòng máy / tiêu đề bên dưới, 🗑 xoá */
  const rowActions = (li: number) => (
    <div className="flex items-center justify-center gap-1">
      <span
        draggable
        title="Kéo để đổi thứ tự"
        onDragStart={(e) => {
          dragLi.current = li;
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", String(li));
        }}
        onDragEnd={() => (dragLi.current = null)}
        className="inline-flex cursor-grab p-0.5 text-gray-400 hover:text-gray-700"
      >
        <GripVertical className="w-3.5 h-3.5" />
      </span>
      <button type="button" tabIndex={-1} title="Thêm dòng máy / dòng tiêu đề bên dưới…" onClick={(e) => {
          // toạ độ trong khung (DialogContent là gốc định vị của menu)
          const box = (e.currentTarget as HTMLElement).closest("[role=dialog]")!.getBoundingClientRect();
          setMenu({ li, x: e.clientX - box.left, y: e.clientY - box.top });
        }} className="p-1 rounded hover:bg-blue-100 text-blue-700">
        <MoreHorizontal className="w-4 h-4" />
      </button>
      <button type="button" tabIndex={-1} title="Xoá dòng" onClick={() => removeRow(li)} className="p-1 rounded hover:bg-red-100 text-red-600">
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    </div>
  );
  /** thả dòng đang kéo vào dòng li (bố cục chung mọi ngày) */
  const dropOn = (li: number) => (e: React.DragEvent) => {
    const from = dragLi.current;
    if (from === null || from === li) return;
    e.preventDefault();
    dragLi.current = null;
    editLayout((l) => {
      const next = [...l];
      const [x] = next.splice(from, 1);
      next.splice(li, 0, x);
      return next;
    });
  };
  const dragProps = (li: number) => ({ onDragOver: (e: React.DragEvent) => dragLi.current !== null && e.preventDefault(), onDrop: dropOn(li) });

  const sumRow = (key: React.Key, label: React.ReactNode, date: string | null, list: string[], bg: string, cls: string, title?: { li: number }) => (
    <tr key={key} data-row className={`${view ? "h-8" : "h-[45px]"} ${cls}`} {...(title ? dragProps(title.li) : {})}>
      {cols.map((c) => {
        if (c.id === "tt") return <td key={c.id} className={bd} style={sticky(c, bg)} />;
        if (c.id === "act") return <td key={c.id} className={`${bd} px-1`} style={sticky(c, bg)}>{title && rowActions(title.li)}</td>;
        if (c.id === "name") return <td key={c.id} className={`${bd} ${title ? "px-1 py-1" : "px-2"} text-xs whitespace-nowrap`} style={sticky(c, bg)}>{label}</td>;
        return (
          <td key={c.id} className={`${bd} px-2 text-right text-xs tabular-nums`} style={{ background: bg }}>
            {c.sum ? fmt(sumOf(c, date, list), false) : ""}
          </td>
        );
      })}
    </tr>
  );

  const renderMachine = (ri: number, date: string, li: number, m: string, no: number) => {
    const mc = calc.get(calcKey(date, m))!;
    const dc = cells[date] ?? {};
    return (
      <tr key={ri} data-ri={ri} data-row className={`${view ? "h-8" : "h-[45px]"} hover:bg-blue-50/40 dark:hover:bg-blue-950/30`} {...(view ? {} : dragProps(li))}>
        {cols.map((c, ci) => {
          if (c.id === "tt") return <td key={c.id} className={`${bd} px-1 text-xs text-center text-gray-500`} style={sticky(c, "#fff")}>{no}</td>;
          if (view) {
            // bảng xem: chữ thường, không ô nhập
            if (c.id === "name") return <td key={c.id} className={`${bd} px-2 text-xs whitespace-nowrap`} style={sticky(c, "#fff")}>{m}</td>;
            let txt = "";
            if (c.input?.text) txt = dc[cellKey(m, c.input.shift, c.input.key)] ?? "";
            else if (c.input) txt = fmt(colValue(c, mc));
            else txt = fmt(c.value?.(mc) ?? null, !c.group || !!c.mark);
            return (
              <td key={c.id} className={`${bd} px-2 text-xs tabular-nums ${c.input?.text ? "text-center" : "text-right"} ${c.group ? "" : "font-semibold"}`}>
                {txt}
              </td>
            );
          }
          if (c.id === "act") return <td key={c.id} className={`${bd} px-1`} style={sticky(c, "#fff")}>{rowActions(li)}</td>;
          if (c.id === "name")
            return (
              <td key={c.id} className={`${bd} px-1 py-1 text-xs`} style={sticky(c, "#fff")} title={m}>
                <MachinePick value={m} options={pickOpts} commit={(x) => setMachine(li, x)} />
              </td>
            );
          if (c.input && !m)
            return (
              <td key={c.id} className={`${bd} px-1 py-1`}>
                <div className="h-8 rounded border border-dashed border-gray-200 dark:border-gray-700" title="Chọn số máy trước" />
              </td>
            );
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
                {fmt(v, !c.group || !!c.mark)}
              </div>
            </td>
          );
        })}
      </tr>
    );
  };

  const renderRow = (r: Row, ri: number) => {
    if (r.t === "m") return renderMachine(ri, r.date, r.li, r.machine, r.no);
    // dòng chủng loại: chữ cố định theo danh mục (không sửa), như biểu Theo dõi
    if (r.t === "group") return sumRow(ri, r.name, r.date, r.machines, "#fffbeb", "font-bold");
    if (r.t === "dayTotal") return sumRow(ri, `Cộng ngày ${vn(r.date)}`, r.date, machines, "#eff6ff", "font-semibold");
    return (
      <tr key={ri} data-row className="h-[45px]">
        <td colSpan={cols.length} className={`${bd} px-2 text-xs font-bold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40`}>
          <span className="sticky left-2">Ngày {vn(r.date)}</span>
        </td>
      </tr>
    );
  };

  const loading = !loaded || !ready || !layout;
  const [y, mo, d] = from.split("-");
  // bảng (dùng chung cho biểu nhập và bảng xem)
  const gridEl = (
          <div ref={setWrap} data-grid-paste="off" className="flex-1 min-h-0 overflow-auto border border-gray-200 dark:border-gray-700 rounded-lg">
            {loading ? (
              <div className="h-full flex items-center justify-center gap-2 text-sm text-gray-500">
                <Loader2 className="w-4 h-4 animate-spin" /> Đang tải số liệu {multi ? `${vn(from)} – ${vn(to)}` : `ngày ${d}/${mo}/${y}`}…
              </div>
            ) : (
              <table className="border-separate border-spacing-0 text-xs" style={{ width: totalWidth, minWidth: "100%", tableLayout: "fixed" }}>
                <colgroup>
                  {cols.map((c) => (
                    <col key={c.id} style={{ width: W(c) }} />
                  ))}
                </colgroup>
                <thead className="sticky top-0 z-10">
                  <tr className="bg-gray-100 dark:bg-gray-900 text-gray-800 dark:text-gray-100 font-bold">
                    {segs.map((seg) =>
                      seg.group ? (
                        <th key={seg.cols[0].id} colSpan={seg.cols.length} className={`${bd} px-1.5 py-1 text-center`}>
                          {(() => {
                            const b = Number(seg.group!.slice(3));
                            return (
                              <select
                                className="h-7 rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-2 text-xs font-bold outline-none focus:border-blue-500 cursor-pointer"
                                value={blockShift[b]}
                                title="Chọn ca của khối cột này"
                                onChange={(e) => pickShift(b, e.target.value)}
                              >
                                {DAY_SHIFTS.map((s) => (
                                  <option key={s} value={s}>
                                    Ca {s}
                                  </option>
                                ))}
                              </select>
                            );
                          })()}
                        </th>
                      ) : (
                        <th key={seg.cols[0].id} rowSpan={2} className={`${bd} relative px-1.5 py-2 text-center leading-tight bg-gray-100 dark:bg-gray-900`} style={sticky(seg.cols[0], "#f3f4f6") ?? { position: "relative" }}>
                          {seg.cols[0].id !== "act" && <FlatColResizer colKey={seg.cols[0].wKey} width={W(seg.cols[0])} layout={colW} />}
                          {seg.cols[0].label}
                        </th>
                      ),
                    )}
                  </tr>
                  {/* tiêu đề cột của mỗi ca: GÕ ĐƯỢC (2026-12-17, chủ dự án: "đây mới là tiêu đề, bạn để dạng text nhập đi"), sửa ở ca nào cũng
                      đổi cả 3 ca ("3 nhóm phải giống nhau"); ⠿ kéo đổi chỗ cột, kéo mép phải đổi độ rộng ("Tất cả bảng biểu nhập đều kéo thả cột"),
                      ⋯ thêm cột / xoá cột */}
                  <tr className="bg-gray-100 dark:bg-gray-900 text-gray-800 dark:text-gray-100 font-bold">
                    {cols.filter((c) => c.group).map((c) => (
                      <th
                        key={c.id}
                        className={`${bd} relative px-1 py-1 text-center leading-tight align-top`}
                        onDragOver={(e) => dragCol.current !== null && e.preventDefault()}
                        onDrop={(e) => {
                          const from = dragCol.current;
                          dragCol.current = null;
                          if (from === null || !c.spec) return;
                          e.preventDefault();
                          moveCol(from, c.spec.key);
                        }}
                      >
                        <FlatColResizer colKey={c.wKey} width={W(c)} layout={colW} />
                        {view ? (
                          <span className="block">{c.label}</span>
                        ) : (
                        <>
                        <textarea
                          rows={5}
                          value={c.label}
                          title="Gõ để đổi tiêu đề cột (đổi cả 3 ca)"
                          onChange={(e) => renameCol(c, e.target.value)}
                          className="block w-full resize-none rounded bg-transparent px-0.5 text-center text-xs font-bold leading-tight outline-none hover:bg-white/70 focus:bg-white focus:ring-1 focus:ring-blue-400 dark:focus:bg-gray-950"
                        />
                        <span className="flex h-5 items-center justify-center gap-0.5 font-normal">
                          <span
                            draggable
                            title="Kéo để đổi chỗ cột (đổi cả 3 ca)"
                            onDragStart={(e) => {
                              dragCol.current = c.spec?.key ?? null;
                              e.dataTransfer.effectAllowed = "move";
                              e.dataTransfer.setData("text/plain", c.spec?.key ?? "");
                            }}
                            onDragEnd={() => (dragCol.current = null)}
                            className="inline-flex cursor-grab p-0.5 text-gray-400 hover:text-gray-700"
                          >
                            <GripHorizontal className="w-3.5 h-3.5" />
                          </span>
                          <button
                            type="button"
                            tabIndex={-1}
                            title="Thêm cột / xoá cột…"
                            onClick={(e) => {
                              const box = (e.currentTarget as HTMLElement).closest("[role=dialog]")!.getBoundingClientRect();
                              setColMenu({ key: c.spec!.key, x: e.clientX - box.left, y: e.clientY - box.top });
                            }}
                            className="inline-flex p-0.5 rounded hover:bg-blue-100 text-blue-700"
                          >
                            <MoreHorizontal className="w-4 h-4" />
                          </button>
                        </span>
                        </>
                        )}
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
  );
  if (view)
    return (
      <div className="flex max-h-[70vh] flex-col">{gridEl}</div>
    );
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
                Máy đổ sẵn theo danh mục, nhóm theo chủng loại (đổi máy, ⠿ kéo đổi thứ tự, ⋯ thêm dòng máy, 🗑 xoá dòng). Chọn ca ở tiêu đề mỗi khối cột. Nguyên nhân khác = 8 giờ − các cột giờ còn lại của ca. Ô nền xám là ô tự tính. Dán được cả khối copy từ file báo cáo.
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
              {/* lịch nổi TRÊN khung nhập (z-100): mặc định z-40 bị khung che → bấm ngày không được ("sao bạn disable", 2026-12-16) */}
              <DatePickerString className="w-36 h-8" popoverClassName="z-[200]" value={from} onChange={(v) => changeRange(v, to < v ? v : to)} />
              <span className="text-gray-400 font-bold">–</span>
              <DatePickerString className="w-36 h-8" popoverClassName="z-[200]" value={to} onChange={(v) => changeRange(from, v)} />
            </div>
            <span className="text-xs text-gray-500">Enter / ↓ / ↑ để xuống / lên dòng.</span>
            <div className="ml-auto flex items-center gap-2">
              {/* 2026-12-17, chủ dự án: "bỏ nút Thêm dòng máy" — thêm dòng ở ⋯ từng dòng */}
              <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 text-xs" onClick={addAllMachines} title="Thêm các máy khoan của danh mục chưa có dòng">
                <ListPlus className="w-3.5 h-3.5" /> Thêm tất cả máy khoan
              </Button>
            </div>
            {dirty && <span className="text-xs font-medium text-amber-700">Có thay đổi chưa lưu</span>}
          </div>

          {gridEl}
        </div>

        {menu && (
          <>
            <div className="absolute inset-0 z-[150]" onClick={() => setMenu(null)} />
            <div className="absolute z-[160] min-w-[210px] rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-1 text-xs shadow-xl" style={{ left: menu.x + 4, top: menu.y + 4 }}>
              {[
                { icon: <Plus className="w-3.5 h-3.5" />, label: "Thêm dòng máy bên dưới", row: (): LayoutRow => ({ k: "m", id: layoutId(), machine: "" }) },
              ].map((it) => (
                <button
                  key={it.label}
                  type="button"
                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-blue-50 dark:hover:bg-blue-950/40"
                  onClick={() => {
                    insertAt(menu.li + 1, it.row());
                    setMenu(null);
                  }}
                >
                  {it.icon} {it.label}
                </button>
              ))}
            </div>
          </>
        )}

        {colMenu && (
          <>
            <div className="absolute inset-0 z-[150]" onClick={() => setColMenu(null)} />
            <div className="absolute z-[160] min-w-[210px] rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-1 text-xs shadow-xl" style={{ left: colMenu.x + 4, top: colMenu.y + 4 }}>
              {[
                { icon: <Hash className="w-3.5 h-3.5" />, label: "Thêm cột số bên phải", run: () => addCol(colMenu.key, "num") },
                { icon: <Type className="w-3.5 h-3.5" />, label: "Thêm cột chữ bên phải", run: () => addCol(colMenu.key, "text") },
                { icon: <Trash2 className="w-3.5 h-3.5 text-red-600" />, label: "Xoá cột (cả 3 ca)", run: () => removeCol(colMenu.key) },
              ].map((it) => (
                <button
                  key={it.label}
                  type="button"
                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-blue-50 dark:hover:bg-blue-950/40"
                  onClick={() => {
                    setColMenu(null);
                    it.run();
                  }}
                >
                  {it.icon} {it.label}
                </button>
              ))}
              <div className="mt-1 border-t border-gray-100 dark:border-gray-800 px-2 pt-1 text-[11px] text-gray-500">
                Cột số nằm trước "Nguyên nhân khác" được trừ vào 8 giờ.
              </div>
            </div>
          </>
        )}

        <DialogFooter className="px-5 py-3 border-t border-gray-200 dark:border-gray-800 shrink-0">
          <ModalFooterActions mode="add" sessionsCount={1}isSaving={saving || loading} onCancel={close} onSaveAndNew={() => void save()} onSave={() => void save()} hideSaveAndNew saveLabel="Xác nhận" showSaveHotkey={false} />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
