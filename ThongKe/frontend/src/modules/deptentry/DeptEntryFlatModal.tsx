import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowRight, ClipboardCopy, ClipboardList, Copy, GripVertical, ListPlus, MoreHorizontal, Plus, Trash2 } from "lucide-react";
import NoticeIcon from "@/components/common/NoticeIcon";
import { DaySummaryTable } from "./DaySummaryTable";
import { applyCarry, allShiftRows, daySummary, hasEntered, monthRows, onlyShiftRows, applySheetPaste, parseClipboardGrid, positionalLines, readSheetPaste, groupTitles, latestSheet, machineRow, missingMachines, moveRow, sheetOrders, sheetRows, totalsOf, type SheetMachine } from "./sheetLogic";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ComboboxInput } from "@/components/ui/combobox-input";
import { MemoBlock } from "@/components/common/MemoBlock";
import { useRowWindow } from "@/components/common/useRowWindow";
import { DraftBanner, useDraft } from "@/lib/useDraft";
import { DatePickerString } from "@/components/common/DatePickerString";
import { ModalFooterActions } from "@/modules/dataentry/components/ModalFooterActions";
import { useModalShortcuts } from "@/modules/dataentry/hooks/useModalShortcuts";
import { FlatColumnToggle, useHiddenColumns, visibleColumns } from "@/modules/dataentry/components/FlatColumnToggle";
import { FlatFilterButton, FlatFilterStatus, useFlatRowFilter } from "@/modules/dataentry/components/FlatRowFilter";
import { ERROR_FILTER_KEY, FlatErrorPanel, useFlatRowErrors } from "@/modules/dataentry/components/FlatRowErrors";
import { FlatColResizer, FlatLayoutButton, FlatLayoutStyle, flatDensityClass, useFlatColumnWidths, useFlatRowDensity } from "@/modules/dataentry/components/FlatTableLayout";
import { flatCellText, pasteSlots } from "@/modules/dataentry/shared/flatRowFilter";
import { uniqProblems, type RowErrors } from "@/modules/dataentry/shared/flatRowErrors";
import { pasteColumnsFrom } from "@/modules/dataentry/shared/constants";
import { jobLabelData, variantFilter, type EntryConfig } from "./entryConfigs";
import { useDeptLookups } from "./deptSources";
import { MissingCatalogBar } from "./MissingCatalogBar";
import { bulkCreate, deriveRows, entriesBetween, recentEntries, updateEntry } from "./deptEntryService";
import {
  BULK_BATCH,
  asCopy,
  buildColumns,
  chunk,
  dateOfRow,
  defaultHiddenKeys,
  entryToRow,
  isBlankRow,
  isoToDMY,
  newRow,
  parseDateLoose,
  pastePatch,
  applyComputed,
  applyDerived,
  applyFormulas,
  formulaSig,
  hasFormula,
  headerSegments,
  deriveRequestOf,
  deriveSigOf,
  hasComputed,
  seedDerivedSeen,
  rowProblems,
  rowToPayload,
  shiftIdOf,
  type ColKind,
  type DeptCol,
  type DeptEntry,
  type DeptRow,
  type Opt,
} from "./entryLogic";

/**
 * BIỂU TẠO MỚI / CHỈNH SỬA / SAO CHÉP của Nhập liệu phân xưởng — MỘT biểu dùng chung cho mọi màn, cột theo cấu hình (entryConfigs.ts).
 * 2026-12-09, chủ dự án: "giống Nhập liệu Vận tải". Mô phỏng `TransportFlatEntryModal` với đủ bộ chức năng chuẩn của biểu Tạo mới:
 *  (A) phễu lọc ở từng cột (chỉ ẨN dòng, Lưu vẫn lưu tất cả) + "Lọc dòng lỗi";
 *  (B) menu ⋯ ở tiêu đề cột: điền cả cột / sao chép cả cột sang cột khác; menu ⋯ ở đầu dòng: nhân đôi dòng / chép sang dòng khác; xoá dòng;
 *  (C) kéo mép tiêu đề đổi độ rộng cột + chọn chiều cao hàng (Hiển thị bảng);
 *  (D) ẩn/hiện cột (cột bắt buộc không ẩn được; ẩn không xoá dữ liệu đã nhập);
 *  + dán nhiều ô / nhiều dòng từ Excel (Ctrl+V), kiểm từng dòng báo "Dòng N: …" + tô đỏ ô lỗi (FlatRowErrors), lưu NHÁP tự động
 *  (nút "Bản nháp" ở góc phải mở lại), phím tắt Enter (xuống dòng dưới / thêm dòng), chỉ dựng dòng đang thấy khi > 80 dòng.
 * Khác Vận tải: không gom phiếu, không cột tự tính, không kiểm trùng chuyến. Gửi: POST /bulk theo lô 200 (tạo mới / sao chép), PUT /{id} (sửa).
 * KHÔNG dùng lại bảng cột kéo-thả đổi thứ tự (FlatColumnOrder) — thứ tự cột theo cấu hình.
 */

interface Props {
  config: EntryConfig;
  mode: "add" | "edit";
  /** Sửa: các bản ghi đang sửa. Thêm mới + có `seed`: SAO CHÉP nội dung các bản ghi này thành dòng mới. */
  seed?: DeptEntry[] | null;
  onClose: () => void;
  /** đã lưu (một phần hoặc tất cả) → trang tải lại danh sách */
  onSuccess: () => void;
}

type Col = DeptCol & { opts?: Opt[] };
/** Giá trị riêng của lựa chọn "Tất cả các ca" ở ô Ca (cả bảng). */
const ALL_SHIFTS = "__all__";

/** Chạy `fn` cho từng phần tử, tối đa `n` việc cùng lúc. */
async function runPool<T>(list: T[], n: number, fn: (x: T) => Promise<void>) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, list.length) }, async () => {
      while (next < list.length) await fn(list[next++]);
    }),
  );
}

export const draftKeyOf = (slug: string) => `dept-flat-add:${slug}`;

export const DeptEntryFlatModal: React.FC<Props> = ({ config, mode, seed, onClose, onSuccess }) => {
  const isEdit = mode === "edit";
  const isCopy = !isEdit && !!seed?.length;
  const lookups = useDeptLookups(config, true);
  const { ctx, rawShifts, ready, derive } = lookups;

  const [rows, setRows] = useState<DeptRow[]>(() =>
    seed?.length
      ? seed
          .map((e) => (isEdit ? entryToRow(config, e) : asCopy(entryToRow(config, e))))
          .sort((a, b) => (config.sheet ? Number(a._order ?? 1e9) - Number(b._order ?? 1e9) : 0))
      : [newRow(config)],
  );
  // ── Màn BẢNG CA: danh sách máy (đúng thứ tự nhóm) ───────────────────────────────────────────────────────────
  const sheet = config.sheet;
  const machines = useMemo<SheetMachine[]>(
    () => (sheet ? (ctx.opts[sheet.machineField] ?? []).map((o) => ({ value: o.value, group: derive[sheet.groupField]?.get(o.value.toLowerCase()) ?? "" })) : []),
    [sheet, ctx, derive],
  );
  // Ô tự tính (so sánh %, NL ĐM, chênh lệch): tính lại khi đầu vào của dòng đổi; dòng đang Sửa giữ số đã lưu cho tới khi đổi
  const formulaSeen = useRef<Map<string, string> | null>(null);
  useEffect(() => {
    if (!ready || !hasFormula(config)) return;
    if (!formulaSeen.current) formulaSeen.current = new Map(rows.filter((r) => r._entryId).map((r) => [r._id, formulaSig(config, r)]));
    const seen = formulaSeen.current;
    let changed = false;
    const next = rows.map((r) => {
      const sig = formulaSig(config, r);
      if (seen.get(r._id) === sig) return r;
      seen.set(r._id, sig);
      const out = applyFormulas(config, r, ctx.factors);
      if (out !== r) changed = true;
      return out;
    });
    if (changed) setRows(next);
  }, [rows, ready, config, ctx]);
  // LẤY TỪ CA TRƯỚC (EntryField.carry — Cơ khí cầu đường: Tồn đầu ← Tồn cuối ca trước, Hệ số loại / HS cty ← ca trước): tải các bản ghi
  // đã lưu trong 30 ngày trước ngày của bảng, rồi điền ô còn trống cùng máy (dòng ca trước ngay trong bảng được ưu tiên)
  const hasCarry = useMemo(() => config.fields.some((f) => f.carry), [config]);
  const carrySpan = useMemo(() => {
    if (!hasCarry) return "";
    const ds = [...new Set(rows.map(dateOfRow).filter(Boolean))].sort();
    return ds.length ? `${ds[0]}|${ds[ds.length - 1]}` : "";
  }, [hasCarry, rows]);
  const [prior, setPrior] = useState<DeptEntry[] | null>(null);
  useEffect(() => {
    if (!carrySpan) return;
    const [from, to] = carrySpan.split("|");
    const start = new Date(`${from}T00:00:00`);
    start.setDate(start.getDate() - 30);
    const iso = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, "0")}-${String(start.getDate()).padStart(2, "0")}`;
    let live = true;
    void entriesBetween(config.slug, iso, to, variantFilter(config))
      .catch(() => [] as DeptEntry[])
      .then((list) => live && setPrior(list));
    return () => {
      live = false;
    };
  }, [carrySpan, config]);
  useEffect(() => {
    if (!hasCarry || !prior) return;
    // cập nhật theo bản MỚI NHẤT: hiệu ứng tính công thức cũng đặt lại bảng trong cùng nhịp — dựa vào `rows` cũ sẽ xoá mất số vừa tự
    // tính (đã gặp 2026-12-16: gõ tồn đầu + tồn cuối, ô Tiêu thụ trống vì bị ghi đè)
    if (applyCarry(config, rows, prior)) setRows((prev) => applyCarry(config, prev, prior) ?? prev);
  }, [hasCarry, prior, rows, config]);
  // TỰ ĐIỀN theo ô khác (EntryField.deriveFrom): chọn Vị trí → điền Nhóm kho / Tầng. Dòng có sẵn (Sửa / Sao chép / nháp mở lại) được ghi nhớ
  // trước nên không bị đè; mọi đường nhập (chọn, dán, điền cả cột, thêm dòng) đều đi qua đây vì xét theo thay đổi của ô nguồn.
  const derivedSeen = useRef<Map<string, string> | null>(null);
  useEffect(() => {
    if (!ready) return; // bảng tra chưa tải xong thì chưa tự điền / chưa ghi nhớ (tránh xoá nhầm ô suy luận)
    if (!derivedSeen.current) {
      derivedSeen.current = new Map();
      seedDerivedSeen(config, derivedSeen.current, rows);
      return;
    }
    const next = applyDerived(config, derive, derivedSeen.current, rows);
    if (!next) return;
    // chỉ đè đúng các ô vừa tự điền lên bản MỚI NHẤT (hiệu ứng công thức / lấy ca trước cũng đặt lại bảng trong cùng nhịp)
    const patch = new Map<string, DeptRow>();
    next.forEach((r, i) => {
      const old = rows[i];
      if (r === old) return;
      const p: DeptRow = {};
      for (const k of Object.keys(r)) if (r[k] !== old[k]) p[k] = r[k];
      patch.set(r._id, p);
    });
    setRows((prev) => prev.map((r) => (patch.has(r._id) ? { ...r, ...patch.get(r._id) } : r)));
  }, [rows, derive, config, ready]);
  // Ô MÁY CHỦ TÍNH (Mô hình, Tỷ trọng, Tổng m3, Tổng tấn — EntryField.computed): khi đầu vào của dòng đổi (ngày, chủng loại hàng, số xe, máy xúc,
  // khu vực xúc, số chuyến, trừ vơi) và ngừng gõ 400ms thì gọi máy chủ MỘT lần cho các dòng đổi. Dòng có sẵn (Sửa / Sao chép / nháp) được ghi nhớ
  // trước nên giữ nguyên giá trị đã lưu cho tới khi người dùng đổi đầu vào của dòng đó.
  const computedSeen = useRef<Map<string, string> | null>(null);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  useEffect(() => {
    if (!ready || !hasComputed(config)) return;
    if (!computedSeen.current) {
      computedSeen.current = new Map(rows.map((r) => [r._id, deriveSigOf(config, r)]));
      return;
    }
    const seen = computedSeen.current;
    const pending = rows.filter((r) => (seen.get(r._id) ?? "") !== deriveSigOf(config, r));
    if (!pending.length) return;
    const t = setTimeout(async () => {
      const batch = pending.map((r) => ({ id: r._id, sig: deriveSigOf(config, r), req: deriveRequestOf(r, config) }));
      batch.forEach((b) => seen.set(b.id, b.sig));
      try {
        const res = await deriveRows(config.slug, batch.map((b) => b.req));
        const byId = new Map(batch.map((b, i) => [b.id, { sig: b.sig, res: res[i] }]));
        // chỉ ghi cho dòng CHƯA đổi đầu vào kể từ lúc gửi (người dùng gõ tiếp thì lượt sau sẽ tính lại)
        setRows((prev) => prev.map((r) => {
          const hit = byId.get(r._id);
          return hit && deriveSigOf(config, r) === hit.sig ? applyComputed(config, r, hit.res) : r;
        }));
      } catch {
        batch.forEach((b) => seen.delete(b.id)); // lỗi mạng: lần đổi sau tính lại
        toast.error("Không tính được Mô hình / Tỷ trọng / Tổng — thử lại sau giây lát.");
      }
    }, 400);
    return () => clearTimeout(t);
  }, [rows, ready, config]);
  const [saving, setSaving] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  // Nháp bản nhập dở của TẠO MỚI (không áp cho Sửa / Sao chép): tự lưu khi ngừng gõ, mở lại thì hiện thanh Khôi phục / Bỏ nháp,
  // nút "Bản nháp" ở góc phải mở lại đúng biểu này; lưu thành công thì xoá nháp (lib/useDraft.tsx)
  const isBlank = useCallback((r: DeptRow) => !r._entryId && (isBlankRow(config, r) || (!!(config.sheet?.monthDays || config.sheet?.allShifts) && !hasEntered(config, r))), [config]);
  // bảng đổ sẵn máy mà chưa sửa gì thì chưa phải nháp (không ghi đè nháp cũ của người dùng)
  const prefillSig = useRef("");
  const sigOfRows = (v: DeptRow[]) => JSON.stringify(v.map(({ _id, ...rest }) => (void _id, rest)));
  const draft = useDraft<DeptRow[]>(
    isEdit || isCopy ? null : draftKeyOf(config.storeKey ?? config.slug),
    rows,
    !isEdit && !isCopy,
    (v) => v.every(isBlank) || sigOfRows(v) === prefillSig.current,
    { title: `Nhập liệu ${config.name}${config.variantLabel ? ` — ${config.variantLabel}` : ""}` },
    (d) => d.length && setRows(d),
  );

  // Tạo mới bảng ca: đổ sẵn máy theo bảng gần nhất (chưa có thì đủ máy trong danh mục), ngày hôm nay, Ca chọn sau
  const prefilled = useRef(false);
  useEffect(() => {
    if (!sheet || isEdit || isCopy || !ready || prefilled.current || !machines.length) return;
    prefilled.current = true;
    const today = new Date();
    const base = { year: String(today.getFullYear()), month: String(today.getMonth() + 1), day: String(today.getDate()) };
    void (sheet.monthDays ? Promise.resolve([] as DeptEntry[]) : recentEntries(config.slug, variantFilter(config)))
      .catch(() => [] as DeptEntry[])
      .then((list) => {
        let next = sheet.monthDays
          ? monthRows(config, [], machines, today.getFullYear(), today.getMonth() + 1, [])
          : sheetRows(config, latestSheet(list), machines, base, ctx.factors);
        // Khoan "Theo dõi": để sẵn đủ các ca của ngày — người dùng chỉ chọn ngày rồi dán
        if (sheet.allShifts && !sheet.monthDays && ctx.shifts.length > 1) next = allShiftRows(config, next, ctx.shifts.map((o) => o.value), ctx.factors);
        setRows((prev) => {
          if (!(prev.length === 1 && isBlankRow(config, prev[0]))) return prev; // người dùng đã nhập / đã mở nháp → giữ
          prefillSig.current = sigOfRows(next);
          return next;
        });
      });
  }, [sheet, isEdit, isCopy, ready, machines, config, ctx]);

  // Chỉnh sửa / Sao chép bảng đủ ca (Khoan): cũng đổ đủ các ca cùng danh sách máy như Tạo mới (2026-12-16, chủ dự án: "tôi bảo cái này
  // chọn Ngày thôi, còn đổ tự động 3 ca vào bảng nội dung như nhau mà"). Dòng cũ chưa có ca → xếp vào ca đầu (allShiftRows).
  const shiftsFilled = useRef(false);
  useEffect(() => {
    if (!sheet?.allShifts || sheet.monthDays || !(isEdit || isCopy) || !ready || shiftsFilled.current || ctx.shifts.length < 2) return;
    shiftsFilled.current = true;
    setRows((prev) => allShiftRows(config, prev, ctx.shifts.map((o) => o.value), ctx.factors));
  }, [sheet, isEdit, isCopy, ready, config, ctx]);

  /** Ngày / Ca áp cho CẢ BẢNG (bảng ca: một lần chọn cho mọi máy). */
  const setAllDate = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    if (y && m && d) setRows((prev) => prev.map((r) => ({ ...r, year: String(y), month: String(m), day: String(d) })));
  };
  /** Bảng tháng: các ca đang có trong bảng (chưa chọn ca → rỗng). */
  const shiftsOf = (list: DeptRow[]) => [...new Set(list.map((r) => r.shift).filter(Boolean))].sort();
  const ymOf = (list: DeptRow[]) => {
    const r = list.find((x) => x.year && x.month);
    const d = new Date();
    return { y: Number(r?.year) || d.getFullYear(), m: Number(r?.month) || d.getMonth() + 1 };
  };
  const setAllMonth = (ym: string) => {
    const [y, m] = ym.split("-").map(Number);
    if (!y || !m) return;
    setRows((prev) => monthRows(config, prev.map((r) => (hasEntered(config, r) || r._entryId ? r : { ...r, year: String(y), month: String(m) })), machines, y, m, shiftsOf(prev)));
  };
  const setAllShift = (v: string) => {
    if (!sheet) return setRows((prev) => prev.map((r) => ({ ...r, shift: v })));
    if (sheet.monthDays) {
      const { y, m } = ymOf(rows);
      if (v === ALL_SHIFTS) return setRows((prev) => monthRows(config, prev, machines, y, m, ctx.shifts.map((o) => o.value)));
      if (!v) return;
      if (shiftsOf(rows).length <= 1) return setRows((prev) => prev.map((r) => ({ ...r, shift: v })));
      const next = monthRows(config, rows, machines, y, m, [v]);
      const kept = next.filter((r) => r.shift !== v).length;
      if (kept) toast.warning(`Giữ lại ${kept} dòng ca khác đã có số liệu (cuối bảng).`);
      return setRows(next);
    }
    if (v === ALL_SHIFTS) return setRows((prev) => allShiftRows(config, prev, ctx.shifts.map((o) => o.value), ctx.factors));
    const several = new Set(rows.map((r) => r.shift).filter(Boolean)).size > 1;
    if (!several) return setRows((prev) => prev.map((r) => ({ ...r, shift: v })));
    if (!v) return;
    const next = onlyShiftRows(config, rows, v, ctx.factors);
    const kept = next.filter((r) => r.shift !== v).length;
    if (kept) toast.warning(`Giữ lại ${kept} dòng ca khác đã có số liệu.`);
    setRows(next);
  };
  const dragId = useRef<string | null>(null);

  // ── Cột ─────────────────────────────────────────────────────────────────────────────────────────────────────
  const allCols = useMemo<Col[]>(
    () => buildColumns(config).map((c) => ({ ...c, opts: c.kind === "combo" ? ctx.opts[c.key] : c.kind === "shift" ? ctx.shifts : undefined })),
    [config, ctx],
  );
  // Nút "Hiển thị cột": nhớ theo máy; cột bắt buộc luôn hiện; ẩn sẵn các trường `defaultHidden` của cấu hình
  const [hiddenCols, setHiddenCols] = useHiddenColumns(`tk.flatEntry.dept.${config.storeKey ?? config.slug}.hiddenCols.v1`, defaultHiddenKeys(config));
  const cols = useMemo(() => visibleColumns(allCols, hiddenCols), [allCols, hiddenCols]);
  const colByKey = useMemo(() => new Map(allCols.map((c) => [c.key, c])), [allCols]);
  // Độ rộng cột + chiều cao hàng (nhớ theo máy)
  const colW = useFlatColumnWidths(`tk.flatEntry.dept.${config.storeKey ?? config.slug}.colWidths.v1`);
  const [rowDensity, setRowDensity] = useFlatRowDensity(`tk.flatEntry.dept.${config.storeKey ?? config.slug}.rowDensity.v1`);
  const actionW = sheet ? 92 : 70;
  const totalW = 44 + actionW + cols.reduce((n, c) => n + colW.widthOf(c.key, c.w), 0);

  // ── Lọc theo cột (A) ────────────────────────────────────────────────────────────────────────────────────────
  const rowErrors = useFlatRowErrors();
  const rowFilter = useFlatRowFilter(rows, (r, _i, key) => {
    if (key === ERROR_FILTER_KEY) return rowErrors.filterValue(r._id);
    const c = colByKey.get(key);
    return c ? flatCellText(r, c, () => "") : "";
  });

  // ── Thao tác dòng (B) ───────────────────────────────────────────────────────────────────────────────────────
  const setCell = useCallback((id: string, key: string, v: string) => setRows((prev) => prev.map((r) => (r._id === id ? { ...r, [key]: v } : r))), []);
  /** dòng mới kế thừa Năm/Tháng/Ngày/Ca của dòng cuối cho đỡ phải chọn lại */
  const inherit = (last?: DeptRow): Partial<DeptRow> => (last ? { year: last.year, month: last.month, day: last.day, shift: last.shift } : {});
  const addRow = useCallback(() => {
    setRows((prev) => [...prev, newRow(config, inherit(prev[prev.length - 1]))]);
    setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: "smooth" }), 60);
  }, [config]);
  const copyRow = (id: string) =>
    setRows((prev) => {
      const i = prev.findIndex((r) => r._id === id);
      if (i < 0) return prev;
      const next = [...prev];
      next.splice(i + 1, 0, asCopy(prev[i])); // bản sao là dòng MỚI (không mang mã bản ghi)
      return next;
    });
  const addMissingMachines = () => {
    if (sheet?.monthDays) {
      const { y, m } = ymOf(rows);
      const next = monthRows(config, rows, machines, y, m, shiftsOf(rows));
      const added = next.length - rows.filter((r) => !isBlankRow(config, r)).length;
      setRows(next);
      return void toast.success(added > 0 ? `Đã đổ đủ ${machines.length} máy × ${new Date(y, m, 0).getDate()} ngày tháng ${m}/${y} (thêm ${added} dòng).` : "Bảng đã đủ máy và ngày trong tháng.");
    }
    const missing = missingMachines(config, rows, machines);
    const present = shiftsOf(rows);
    const keep = rows.filter((r) => !isBlank(r));
    let next = [...keep, ...missing.map((m) => machineRow(config, m, { ...inherit(rows[rows.length - 1]), ...(present.length > 1 ? { shift: present[0] } : {}) }))];
    // bảng nhiều ca: ca nào thiếu máy cũng thêm (mỗi ca đủ máy)
    if (present.length > 1) next = allShiftRows(config, next, present, ctx.factors);
    const added = next.length - keep.length;
    if (!added) return void toast.info("Bảng đã có đủ máy trong danh mục.");
    setRows(next);
    toast.success(`Đã thêm ${added} dòng máy còn thiếu.`);
  };
  const removeRow = (id: string) => setRows((prev) => (prev.length <= 1 ? [newRow(config)] : prev.filter((r) => r._id !== id)));

  const lastFocus = useRef<{ r: number; c: number } | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [sumOpen, setSumOpen] = useState(true); // bảng tổng hợp ngày (Khoan Theo dõi) mở / gập
  /** biểu có bảng tổng hợp ngày bên dưới (Khoan Theo dõi: 3 ca / ngày) */
  const twoTables = !!(sheet?.allShifts && !sheet.monthDays);
  // chỉ dựng dòng đang thấy khi bảng > 80 dòng (components/common/useRowWindow.ts)
  const shownIdx = useMemo(
    () => rows.map((r, i) => (rowFilter.isHidden(r) ? -1 : i)).filter((i) => i >= 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, rowFilter.active, rowFilter.hidden],
  );
  const win = useRowWindow(shownIdx.length);
  const revealRow = (i: number) => {
    const pos = shownIdx.indexOf(i);
    if (pos >= 0) win.ensureVisible(pos);
  };
  const revealRef = useRef(revealRow);
  revealRef.current = revealRow;

  /** Enter trong một ô → xuống ô CÙNG CỘT ở dòng dưới; đang ở dòng cuối thì tự THÊM DÒNG rồi đứng vào đó. */
  const focusDown = (r: number, c: number) => {
    const root = wrapRef.current;
    const tryFocus = (from: number, upto: number) => {
      for (let rr = from; rr < upto; rr++) {
        const td = root?.querySelector(`td[data-r="${rr}"][data-c="${c}"]`);
        if (!td && win.enabled && rows[rr] && !rowFilter.isHidden(rows[rr])) {
          revealRow(rr);
          setTimeout(() => tryFocus(rr, rr + 1), 50);
          return true;
        }
        const el = td?.querySelector<HTMLElement>("input:not([type=checkbox]),select");
        if (el) {
          el.focus();
          if (el instanceof HTMLInputElement) el.select();
          return true;
        }
      }
      return false;
    };
    if (tryFocus(r + 1, rows.length)) return;
    addRow();
    setTimeout(() => tryFocus(rows.length, rows.length + 1), 80);
  };
  const onCellKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    // ô chọn đang mở danh sách tự xử lý Enter và chặn nổi bọt
    if (e.key !== "Enter" || e.shiftKey || e.defaultPrevented) return;
    const t = e.target as HTMLElement;
    if (!/^(INPUT|SELECT)$/.test(t.tagName) || (t as HTMLInputElement).type === "checkbox") return;
    const td = t.closest("td[data-c]") as HTMLElement | null;
    if (!td) return;
    e.preventDefault();
    focusDown(Number(td.dataset.r), Number(td.dataset.c));
  };

  // colMenu/rowMenu = menu "⋯"; col/row = bước chọn cột/dòng đích khi sao chép
  const [pop, setPop] = useState<{ kind: "colMenu" | "col" | "rowMenu" | "row"; idx: number; x: number; y: number } | null>(null);
  const [popVal, setPopVal] = useState("");
  const openPop = (e: React.MouseEvent<HTMLElement>, kind: "colMenu" | "rowMenu", idx: number) => {
    const b = e.currentTarget.getBoundingClientRect();
    const w = wrapRef.current?.getBoundingClientRect();
    const x = Math.max(4, Math.min(b.left - (w?.left ?? 0), (w?.width ?? 600) - 300));
    setPopVal("");
    setPop({ kind, idx, x, y: b.bottom - (w?.top ?? 0) + 4 });
  };
  const hasVal = (r: DeptRow, c: Col) => c.kind === "check" || (r[c.key] ?? "").trim() !== "";
  /** Điền cả cột theo ô đang đứng (hoặc ô đầu tiên có giá trị); đang lọc: chỉ điền các dòng ĐANG HIỆN (như Excel). */
  const fillDown = (ci: number) => {
    const c = cols[ci];
    const f = lastFocus.current;
    const srcIdx = f && f.c === ci && rows[f.r] && !rowFilter.isHidden(rows[f.r]) ? f.r : rows.findIndex((r) => !rowFilter.isHidden(r) && hasVal(r, c));
    if (srcIdx < 0) return void toast.error("Chưa có ô nào của cột này có giá trị để điền.");
    if (c.derived) return void toast.error(`Cột "${c.label}" tự điền theo ô khác, không điền tay được.`);
    const v = rows[srcIdx][c.key] ?? "";
    setRows((prev) => prev.map((r) => (rowFilter.isHidden(r) ? r : { ...r, [c.key]: v })));
    toast.success(`Đã điền cả cột "${c.label}" theo dòng ${srcIdx + 1}${rowFilter.active ? " (các dòng đang hiện)" : ""}.`);
  };
  /** Cột nào chép sang được cột nào: cùng loại, hoặc cùng là ô chữ / số / chọn / ghi chú (chép nguyên giá trị). */
  const FREE: ColKind[] = ["text", "num", "combo", "note"];
  const compatible = (a: Col, b: Col) => a.kind === b.kind || (FREE.includes(a.kind) && FREE.includes(b.kind));
  const copyColumn = (srcCi: number, dstCi: number) => {
    const s = cols[srcCi];
    const d = cols[dstCi];
    if (!d) return;
    if (d.derived) return void toast.error(`Cột "${d.label}" tự điền theo ô khác, không chép vào được.`);
    setRows((prev) => prev.map((r) => (rowFilter.isHidden(r) ? r : { ...r, [d.key]: r[s.key] ?? "" })));
    toast.success(`Đã chép cột "${s.label}" sang cột "${d.label}"${rowFilter.active ? " (các dòng đang hiện)" : ""}.`);
    setPop(null);
  };
  /** Chép nội dung một dòng sang (các) dòng khác: "3", "3-5" hoặc "2,4,7". Số dòng vượt quá bảng thì tự thêm dòng. */
  const copyRowTo = (srcI: number, spec: string) => {
    const targets = new Set<number>();
    for (const t of spec.split(/[,;\s]+/).filter(Boolean)) {
      const m = /^(\d+)(?:-(\d+))?$/.exec(t);
      if (!m) return void toast.error(`"${t}" không hợp lệ. Nhập số dòng, vd 3 hoặc 3-5 hoặc 2,4.`);
      const a = Number(m[1]);
      const b = m[2] ? Number(m[2]) : a;
      for (let n = Math.min(a, b); n <= Math.max(a, b) && n <= 2000; n++) if (n >= 1 && n !== srcI + 1) targets.add(n);
    }
    if (targets.size === 0) return void toast.error("Chưa chọn dòng đích nào (khác dòng nguồn).");
    const max = Math.max(...targets);
    setRows((prev) => {
      const next = prev.map((r) => ({ ...r }));
      while (next.length < max) next.push(newRow(config, inherit(next[next.length - 1])));
      const src = next[srcI];
      const keep = Object.fromEntries(Object.entries(src).filter(([k]) => !k.startsWith("_"))); // không chép khoá nội bộ (mã dòng / mã bản ghi)
      for (const n of targets) Object.assign(next[n - 1], keep);
      return next;
    });
    toast.success(`Đã chép dòng ${srcI + 1} sang ${targets.size} dòng.`);
    setPop(null);
  };

  // ── DÁN thẳng vào bảng (Ctrl+V nhiều ô / nhiều dòng copy từ Excel) ─────────────────────────────────────────────
  // Điền từ ô đang đứng, tự THÊM DÒNG cho đủ số dòng dán; thứ tự cột dán = thứ tự cột ĐANG HIỆN. Bắt MỘT chỗ duy nhất (window, pha
  // capture) để cả dán thường lẫn "dán dạng văn bản thuần" đều đi cùng một đường, kể cả khi đứng ở ô gõ có danh sách gợi ý.
  const doPaste = (text: string, td: HTMLElement | null): boolean => {
    let grid = parseClipboardGrid(text);
    // Bảng ca: khối chép có tên máy → đổ theo TÊN MÁY, đứng ở ô nào cũng được
    const paste = sheet ? readSheetPaste(grid, machines, sheet.sideWidth) : null;
    if (sheet && paste) {
      const patch = (key: string, v: string): Partial<DeptRow> => {
        const c = colByKey.get(key);
        if (!c || c.derived) return {};
        return pastePatch(c, c.kind === "num" && v === "-" ? "0" : v, ctx, c.opts); // "-" = số 0 theo định dạng kế toán của Excel
      };
      setRows((prev) => applySheetPaste(config, prev, paste, patch, inherit(prev[prev.length - 1])));
      const shiftCount = new Set(paste.lines.map((l) => l.when?.shift).filter(Boolean)).size;
      toast.success(`Đã dán ${paste.lines.length} dòng máy theo số máy${shiftCount > 1 ? ` (${shiftCount} ca)` : ""}.`);
      if (paste.unknown.length) toast.error(`Máy không có trong danh mục (đã bỏ qua): ${paste.unknown.join(", ")}`);
      return true;
    }
    if (!td) return false;
    const r0 = Number(td.dataset.r);
    const c0 = Number(td.dataset.c);
    // bảng ca: khối rộng đúng từ Vị trí khoan → Giờ HĐ (hoặc → Nguyên nhân) thì tự đặt vào đúng cột, đứng ở ô nào cũng được
    const width = Math.max(...grid.map((l) => l.length));
    const sheetStart = sheet ? cols.findIndex((c) => c.key === sheet.machineField) + 1 : 0;
    const span = sheet ? cols.length - sheetStart : 0;
    const target = pasteColumnsFrom(cols, sheetStart > 0 && (width === span || width === span - 1) ? sheetStart : c0);
    const hidden = rowFilter.hidden;
    // bảng ca không tự đẻ thêm dòng (dòng không có máy): chỉ điền vào các dòng đang có
    if (sheet) {
      grid = positionalLines(
        grid,
        rows.slice(r0).filter((r) => !hidden.has(r._id)).map((r) => `${r.shift}|${r[sheet.groupField] ?? ""}`),
        target.map((c) => !!c.derived),
      );
      const room = pasteSlots(rows, r0, grid.length, hidden);
      if (room.extra > 0) {
        grid = grid.slice(0, grid.length - room.extra);
        toast.warning(`Khối dán dài hơn bảng ${room.extra} dòng — đã bỏ phần thừa. Chép cả cột Tên TB để khớp theo máy.`);
      }
    }
    setRows((prev) => {
      const next = prev.map((r) => ({ ...r }));
      // đang lọc: dán lần lượt vào các dòng ĐANG HIỆN (bỏ dòng bị ẩn), thiếu thì thêm dòng
      const slots = pasteSlots(prev, r0, grid.length, hidden);
      for (let k = 0; k < slots.extra; k++) next.push(newRow(config, inherit(next[next.length - 1])));
      grid.forEach((line, i) => {
        line.forEach((v, j) => {
          const c = target[j] as Col | undefined;
          if (c && !c.derived && v !== "") Object.assign(next[slots.indices[i]], pastePatch(c, v, ctx, c.opts));
        });
      });
      return next;
    });
    toast.success(`Đã dán ${grid.length} dòng vào bảng.`);
    return true;
  };
  const pasteRef = useRef(doPaste);
  pasteRef.current = doPaste;
  const sheetPasteRef = useRef(false);
  sheetPasteRef.current = !!sheet;
  useEffect(() => {
    const onDocPaste = (e: ClipboardEvent) => {
      const wrap = wrapRef.current;
      if (!wrap) return;
      const act = document.activeElement as HTMLElement | null;
      const src = act && wrap.contains(act) ? act : (e.target as HTMLElement | null);
      // bảng ca nhận cả khi con trỏ không đứng trong ô (dán theo tên máy) — miễn là đang ở trong biểu này
      const root = (sheetPasteRef.current ? wrap.closest('[role="dialog"]') : null) ?? wrap;
      if (!src || !root.contains(src)) return;
      const td = src.closest("td[data-c]") as HTMLElement | null;
      if (!td && !sheetPasteRef.current) return;
      const text = (e.clipboardData?.getData("text/plain") ?? "").replace(/\r/g, "").replace(/\n+$/, "");
      // một ô → để ô tự dán như thường; nhiều ô / nhiều dòng → điền qua doPaste
      if (!/[\t\n]/.test(text)) return;
      if (!pasteRef.current(text, td)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener("paste", onDocPaste, true);
    return () => window.removeEventListener("paste", onDocPaste, true);
  }, []);

  // ── Kiểm từng dòng ─────────────────────────────────────────────────────────────────────────────────────────
  const errorsOf = (filled: { r: DeptRow; n: number }[]): RowErrors[] =>
    filled.map(({ r, n }) => ({ id: r._id, n, where: "", problems: uniqProblems(rowProblems(config, r, ctx)) })).filter((e) => e.problems.length > 0);
  // kiểm ngay khi nhập (300 ms sau khi ngừng gõ): ô sai tô đỏ + khung lỗi trên bảng; chờ danh mục tải xong (chưa có thì mọi giá trị đều "không có trong danh mục")
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => rowErrors.live(errorsOf(rows.map((r, i) => ({ r, n: i + 1 })).filter(({ r }) => !isBlank(r)))), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, ready, ctx]);

  // ── Lưu ─────────────────────────────────────────────────────────────────────────────────────────────────────
  const handleSave = async () => {
    const filled = rows.map((r, i) => ({ r, n: i + 1 })).filter(({ r }) => !isBlank(r));
    if (filled.length === 0) return void toast.error("Chưa nhập dòng nào!");
    if (!ready) return void toast.error("Danh mục đang tải — thử lại sau giây lát.");
    const errs = errorsOf(filled);
    rowErrors.submit(errs); // báo đủ (kể cả ô thiếu)
    if (errs.length > 0)
      return void toast.error(
        errs.length === 1
          ? `Dòng ${errs[0].n}: ${errs[0].problems.map((p) => p.msg).join("; ")} — chưa lưu.`
          : `${errs.length} dòng có lỗi (dòng ${errs.slice(0, 5).map((e) => e.n).join(", ")}${errs.length > 5 ? ", …" : ""}) — chưa lưu. Xem danh sách lỗi phía trên bảng.`,
      );
    const orders = sheet ? sheetOrders(filled.map((x) => x.r), isEdit) : null;
    const payloadOf = (r: DeptRow) => {
      const p = rowToPayload(config, r, ctx, shiftIdOf(rawShifts, r.shift), !!r._entryId);
      Object.assign(p.data, jobLabelData(config, p.data)); // Cơ khí: tên cột giờ đã đổi / cột thêm (lbl_*) đi cùng số
      if (orders) p.data.sheetOrder = orders.get(r._id);
      return p;
    };
    const updates = filled.filter(({ r }) => r._entryId);
    const creates = filled.filter(({ r }) => !r._entryId);
    const done = new Set<string>();
    setSaving(true);
    try {
      // sửa: PUT từng bản ghi (tối đa 4 yêu cầu cùng lúc); tạo mới / sao chép: POST /bulk theo lô
      await runPool(updates, 4, async ({ r }) => {
        await updateEntry(config.slug, Number(r._entryId), payloadOf(r));
        done.add(r._id);
      });
      for (const part of chunk(creates, BULK_BATCH)) {
        await bulkCreate(config.slug, part.map(({ r }) => payloadOf(r)));
        part.forEach(({ r }) => done.add(r._id));
      }
      toast.success(
        `Đã lưu ${filled.length} dòng${updates.length && creates.length ? ` (sửa ${updates.length}, thêm ${creates.length})` : updates.length ? " (đã cập nhật)" : ""}.`,
      );
      draft.clear();
      onSuccess();
      onClose();
    } catch (err) {
      const msg = (err as { response?: { data?: { message?: string } } }).response?.data?.message ?? (err instanceof Error ? err.message : "Lỗi kết nối máy chủ API");
      if (done.size > 0) {
        // đã lưu một phần: bỏ các dòng đã lưu khỏi bảng để bấm lại không bị lưu trùng
        setRows((prev) => {
          const left = prev.filter((r) => !done.has(r._id));
          return left.length ? left : [newRow(config)];
        });
        onSuccess();
        toast.error(`Lưu thất bại sau ${done.size}/${filled.length} dòng — ${done.size} dòng đã lưu được bỏ khỏi bảng, các dòng còn lại chưa lưu: ${msg}`);
      } else toast.error(`${isEdit ? "Cập nhật" : "Tạo mới"} thất bại: ${msg}`);
    } finally {
      setSaving(false);
    }
  };
  const saveRef = useRef(handleSave);
  saveRef.current = handleSave;
  useModalShortcuts({ isOpen: true, mode, onAddTrip: addRow, onSave: () => saveRef.current(), noSaveAndNew: true, enterAddsRow: true, noSaveHotkey: true });

  // ── Hiển thị ô ─────────────────────────────────────────────────────────────────────────────────────────────
  const cell = "h-8 w-full rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-1.5 text-xs outline-none focus:border-blue-500";
  const yearOpts = useMemo(() => {
    const y = new Date().getFullYear();
    return Array.from({ length: 6 }, (_, i) => String(y - 3 + i));
  }, []);
  const renderCell = (r: DeptRow, c: Col) => {
    const v = r[c.key] ?? "";
    if (c.derived)
      return <input readOnly tabIndex={-1} title="Tự điền theo ô bên cạnh — không sửa tay" className={`${cell} cursor-not-allowed !border-gray-200 !bg-gray-100 text-gray-600 dark:!border-gray-700 dark:!bg-gray-800 dark:text-gray-400`} value={v} />;
    switch (c.kind) {
      case "year":
      case "month":
      case "day":
      case "shift":
        // ô GÕ có danh sách gợi ý (không dùng ô chọn: trình duyệt không cho DÁN vào ô chọn)
        return (
          <input
            className={`${cell} text-center`}
            list={`dept-dl-${c.kind}`}
            inputMode={c.kind === "shift" ? undefined : "numeric"}
            value={v}
            onChange={(e) => setCell(r._id, c.key, c.kind === "shift" ? e.target.value.replace(/^\s*ca\s+(?=\d)/i, "") : e.target.value)}
          />
        );
      case "combo":
        return <ComboboxInput wideList options={c.opts ?? []} value={v} onChange={(x) => setCell(r._id, c.key, x)} placeholder="" />;
      case "num":
        return <input className={`${cell} text-right`} inputMode="decimal" value={v} onChange={(e) => setCell(r._id, c.key, e.target.value)} />;
      case "check":
        return (
          <div className="flex justify-center">
            <input type="checkbox" className="h-4 w-4" checked={v === "1"} onChange={(e) => setCell(r._id, c.key, e.target.checked ? "1" : "")} />
          </div>
        );
      case "date":
        return (
          <input
            className={`${cell} text-center`}
            placeholder="dd/MM/yyyy"
            value={v}
            onChange={(e) => setCell(r._id, c.key, e.target.value)}
            onBlur={(e) => {
              const iso = parseDateLoose(e.target.value);
              if (iso && isoToDMY(iso) !== e.target.value) setCell(r._id, c.key, isoToDMY(iso)); // gõ 1/2/2026 → 01/02/2026
            }}
          />
        );
      default:
        return <input className={cell} value={v} onChange={(e) => setCell(r._id, c.key, e.target.value)} />;
    }
  };

  const filledCount = rows.filter((r) => !isBlank(r)).length;
  // tiêu đề hai tầng (Sản lượng, Nhiên liệu) — một ô tiêu đề cột lá dùng chung cho cả hai tầng
  const segments = headerSegments(cols);
  const grouped = segments.some((seg) => seg.group);
  const colHead = (c: Col, ci: number, rowSpan: number, label: string) => (
                      <th key={c.key} rowSpan={rowSpan} className={`${bd} relative h-px px-1.5 py-1.5 text-left align-top`} style={{ width: colW.widthOf(c.key, c.w) }}>
                        <FlatColResizer colKey={c.key} width={colW.widthOf(c.key, c.w)} layout={colW} />
                        {/* nút luôn ở hàng đáy của tiêu đề để phễu lọc thẳng hàng giữa các cột */}
                        <div className="flex h-full flex-col justify-between gap-1">
                          <span className="leading-tight">
                            {label}
                            {c.req && <span className="text-red-500"> *</span>}
                          </span>
                          <span className="flex h-5 items-center gap-1">
                            <button type="button" title="Điền cả cột / sao chép cột…" onClick={(e) => openPop(e, "colMenu", ci)} className="inline-flex p-0.5 rounded hover:bg-blue-100 text-blue-700 font-normal">
                              <MoreHorizontal className="w-4 h-4" />
                            </button>
                            <FlatFilterButton filter={rowFilter} colKey={c.key} title={c.label} container={wrapRef} />
                          </span>
                        </div>
                      </th>
  );
  const titles = sheet ? groupTitles(rows.map((r) => r[sheet.groupField] ?? "")) : null;
  // dòng trống (chưa nhập, không lưu) không vào tổng — vd Nguyên nhân khác tự tính 8 giờ ở máy chưa nhập
  const counted = sheet ? rows.filter((r) => !isBlank(r)) : rows;
  const totals = sheet ? totalsOf(counted, sheet.totals) : null;
  // dán cả ngày: nhiều ca trong một bảng → dòng nhóm ghi thêm Ca
  const shiftsInSheet = sheet ? new Set(rows.map((r) => r.shift).filter(Boolean)).size : 0;
  // bảng nhiều ca trong một ngày (Khoan "Theo dõi"): dòng Cộng sau mỗi ca, dòng cuối là TỔNG NGÀY
  const multiShift = !!sheet && !sheet.monthDays && shiftsInSheet > 1;
  const shiftTotals = multiShift ? new Map([...new Set(rows.map((r) => r.shift))].map((s) => [s, totalsOf(counted.filter((r) => r.shift === s), sheet.totals)])) : null;
  const noFactor = sheet?.factorSource && ready ? [...new Set(rows.map((r) => r[sheet.groupField] ?? "").filter((g) => g && !ctx.factors?.has(g.toLowerCase())))] : [];
  const bd = "border-r border-b border-gray-200 dark:border-gray-700";
  /** Bấm một dòng trong danh sách lỗi → cuộn tới dòng đó, đứng vào ô lỗi đầu tiên (đang bị lọc ẩn thì bỏ lọc trước). */
  const jumpToRow = (id: string) => {
    const i = rows.findIndex((r) => r._id === id);
    if (i < 0) return;
    const wasHidden = rowFilter.isHidden(rows[i]);
    if (wasHidden) rowFilter.clear();
    const focusTd = () => {
      const root = wrapRef.current;
      const td = root?.querySelector<HTMLElement>(`td[data-r="${i}"][data-err]`) ?? root?.querySelector<HTMLElement>(`td[data-r="${i}"]`);
      td?.scrollIntoView({ block: "center", inline: "center" });
      td?.querySelector<HTMLElement>("input:not([type=checkbox]),select")?.focus();
    };
    const go = () => {
      revealRef.current(i);
      setTimeout(focusTd, 60);
    };
    if (wasHidden) setTimeout(go, 30);
    else go();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="w-[99vw] max-w-[99vw] sm:max-w-[99vw] h-[96vh] max-h-[96vh] flex flex-col p-0 bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 shadow-2xl rounded-xl overflow-hidden">
        <DialogHeader className="flex flex-row items-center justify-between pl-5 pr-32 py-3 border-b border-gray-200 dark:border-gray-800 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300">
              <ClipboardList className="w-5 h-5" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold">
                {isEdit ? "Chỉnh sửa" : isCopy ? "Sao chép" : "Tạo mới"} nhập liệu {config.name.toLowerCase()}{config.variantLabel ? ` — ${config.variantLabel.toLowerCase()}` : ""}
              </DialogTitle>
              <p className="text-xs text-gray-500">Nhập nhiều dòng một lúc — mỗi dòng một bản ghi. Có thể dán nhiều ô / nhiều dòng từ Excel (Ctrl+V) vào bảng.</p>
            </div>
          </div>
        </DialogHeader>

        <div className={`flex-1 min-h-0 flex flex-col px-5 py-3 gap-2 ${twoTables ? "overflow-y-auto" : ""}`}>
          {draft.pending && (
            <DraftBanner
              savedAt={draft.pending.savedAt}
              summary={`${draft.pending.data.filter((r) => !isBlank(r)).length} dòng`}
              onRestore={() => {
                const d = draft.restore();
                if (d?.length) setRows(d);
              }}
              onDiscard={draft.discard}
            />
          )}
          <div className="flex items-center justify-between shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-blue-700 dark:text-blue-400 tracking-widest uppercase">Danh sách ({filledCount} dòng đã nhập)</span>
              <FlatFilterStatus filter={rowFilter} total={rows.length} />
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={addRow} className="h-8 text-xs gap-1.5 border-blue-500 text-blue-700 hover:bg-blue-50 font-semibold">
                <Plus className="w-3.5 h-3.5" />
                Thêm dòng (Enter)
              </Button>
              {sheet && (
                <Button variant="outline" size="sm" onClick={addMissingMachines} className="h-8 text-xs gap-1.5">
                  <ListPlus className="w-3.5 h-3.5" />
                  {sheet.monthDays ? "Đổ đủ" : "Thêm tất cả"} {sheet.machineWord}
                </Button>
              )}
              <FlatColumnToggle cols={allCols} hidden={hiddenCols} onChange={setHiddenCols} />
              <FlatLayoutButton density={rowDensity} onDensity={setRowDensity} colW={colW} columns={cols} />
            </div>
          </div>
          {sheet && (
            <div className="flex flex-wrap items-center gap-3 text-xs shrink-0">
              {sheet.monthDays ? (
                <label className="flex items-center gap-1.5 font-semibold">
                  Tháng (cả bảng)
                  <input
                    type="month"
                    className="h-8 rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-2"
                    value={(() => {
                      const { y, m } = ymOf(rows);
                      return `${y}-${String(m).padStart(2, "0")}`;
                    })()}
                    onChange={(e) => setAllMonth(e.target.value)}
                  />
                </label>
              ) : (
              // 2026-12-16, chủ dự án: "Ngày > Thời gian, lịch tiếng việt như format lịch đang có" — ô lịch chung DatePickerString (dd/MM/yyyy)
              <div className="flex items-center gap-1.5 font-semibold">
                Thời gian
                <DatePickerString
                  className="w-40 h-8"
                  popoverClassName="z-[200]" // lịch phải nổi TRÊN khung nhập (z-100) — z-40 mặc định bị khung che, bấm ngày không được
                  value={rows[0] ? `${rows[0].year}-${(rows[0].month || "").padStart(2, "0")}-${(rows[0].day || "").padStart(2, "0")}` : ""}
                  onChange={(v) => setAllDate(v)}
                />
              </div>
              )}
              {/* bảng đủ ca (Khoan): chỉ chọn Ngày, 3 ca tự đổ cùng danh sách máy — không có ô Ca (2026-12-16, chủ dự án) */}
              {!sheet.allShifts && (
              <label className="flex items-center gap-1.5 font-semibold">
                Ca (cả bảng)
                <select className="h-8 rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-2" value={shiftsInSheet > 1 ? (shiftsInSheet >= ctx.shifts.length && !isEdit ? ALL_SHIFTS : "") : (rows[0]?.shift ?? "")} onChange={(e) => setAllShift(e.target.value)}>
                  <option value="">{shiftsInSheet > 1 ? "— nhiều ca —" : "— chọn ca —"}</option>
                  {ctx.shifts.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                  {!isEdit && ctx.shifts.length > 1 && <option value={ALL_SHIFTS}>Tất cả ({ctx.shifts.length} ca)</option>}
                </select>
              </label>
              )}
              {noFactor.length > 0 && (
                <NoticeIcon label="Chủng loại máy chưa khai hệ số nhiên liệu">
                  Chưa khai «Hệ số định mức nhiên liệu» ở danh mục Chủng loại máy nên cột NL ĐM để trống: {noFactor.join(", ")}.
                </NoticeIcon>
              )}
              <span className="text-gray-500">
                {sheet.monthDays
                  ? "Mỗi máy đủ các ngày trong tháng (chọn Ca hoặc Tất cả 3 ca). Dòng chưa nhập số thì không lưu."
                  : "Kéo ⠿ để đổi thứ tự; bảng ca sau giữ đúng danh sách và thứ tự này."}
              </span>
            </div>
          )}
          {ready && <MissingCatalogBar config={config} rows={rows} opts={ctx.opts} />}
          <FlatErrorPanel errors={rowErrors} errorFilter={rowFilter} onJump={jumpToRow} />

          {/* bảng 2 tầng (Khoan Theo dõi): khung cuộn dọc, bảng nhập cao = vùng nhập trừ thanh công cụ (~5.5rem), bảng tổng hợp ở dưới */}
          <div ref={wrapRef} data-grid-paste="off" className={`relative flex flex-col ${twoTables ? "shrink-0 h-[calc(100%-5.5rem)] min-h-[320px]" : "flex-1 min-h-0"}`}>
            {/* gợi ý cho các ô Năm/Tháng/Ngày/Ca (ô gõ, dán được) */}
            <datalist id="dept-dl-year">{yearOpts.map((y) => <option key={y} value={y} />)}</datalist>
            <datalist id="dept-dl-month">{Array.from({ length: 12 }, (_, i) => <option key={i} value={String(i + 1)} />)}</datalist>
            <datalist id="dept-dl-day">{Array.from({ length: 31 }, (_, i) => <option key={i} value={String(i + 1)} />)}</datalist>
            <datalist id="dept-dl-shift">{ctx.shifts.map((o) => <option key={o.value} value={o.value} label={o.label} />)}</datalist>
            <div ref={win.scrollRef} className={`flex-1 min-h-0 overflow-auto border border-gray-200 dark:border-gray-700 rounded-lg`}>
              <FlatLayoutStyle />
              <table className={`border-collapse text-xs ${flatDensityClass(rowDensity)}`} style={{ width: "100%", minWidth: totalW }} /* phủ kín khung khi ít cột (2026-12-16); nhiều cột thì cuộn ngang */>
                <thead className="sticky top-0 z-10">
                  <tr className="bg-gray-100 dark:bg-gray-900 text-gray-800 dark:text-gray-100 font-bold">
                    <th rowSpan={grouped ? 2 : 1} className={`${bd} px-1 py-2 text-center`} style={{ width: 44 }}>
                      STT
                    </th>
                    <th rowSpan={grouped ? 2 : 1} className={`${bd} px-1 py-2`} style={{ width: actionW }} />
                    {segments.map((seg) =>
                      seg.group ? (
                        <th key={`grp_${seg.start}`} colSpan={seg.cols.length} className={`${bd} px-1.5 py-1 text-center`}>
                          {seg.group}
                        </th>
                      ) : (
                        colHead(seg.cols[0], seg.start, grouped ? 2 : 1, seg.cols[0].label)
                      ),
                    )}
                  </tr>
                  {grouped && (
                    <tr className="bg-gray-100 dark:bg-gray-900 text-gray-800 dark:text-gray-100 font-bold">
                      {segments.flatMap((seg) => (seg.group ? seg.cols.map((c, k) => colHead(c, seg.start + k, 1, c.short ?? c.label)) : []))}
                    </tr>
                  )}
                </thead>
                <tbody
                  ref={win.tbodyRef}
                  onKeyDown={onCellKeyDown}
                  onFocusCapture={(e) => {
                    const td = (e.target as HTMLElement).closest("td[data-c]") as HTMLElement | null;
                    if (td) lastFocus.current = { r: Number(td.dataset.r), c: Number(td.dataset.c) };
                  }}
                >
                  {/* CHỈ dựng dòng đang thấy (useRowWindow, > 80 dòng) + mỗi dòng GHI NHỚ — gõ một ô chỉ vẽ lại dòng đó.
                      deps: dữ liệu dòng, vị trí, cột (kèm danh mục), lỗi của dòng. */}
                  {win.padTop > 0 && (
                    <tr aria-hidden="true" style={{ height: win.padTop }}>
                      <td colSpan={cols.length + 2} style={{ padding: 0, border: 0 }} />
                    </tr>
                  )}
                  {shownIdx.slice(win.start, win.end).map((i) => {
                    const r = rows[i];
                    const group = sheet ? (r[sheet.groupField] ?? "") : "";
                    // bảng đổ đủ tháng xếp máy → ngày → ca: chỉ tách dòng tiêu đề khi đổi nhóm máy
                    const newGroup = !!sheet && (i === 0 || (rows[i - 1][sheet.groupField] ?? "") !== group || (!sheet.monthDays && rows[i - 1].shift !== r.shift));
                    return (
                      <React.Fragment key={r._id}>
                      {newGroup && (
                        <tr className="bg-amber-50/60 dark:bg-gray-900">
                          <td colSpan={cols.length + 2} className={`${bd} px-2 py-1 font-bold`}>
                            {shiftsInSheet > 1 && r.shift && !sheet?.monthDays ? `Ca ${r.shift} — ` : ""}
                            {titles?.get(group)}
                          </td>
                        </tr>
                      )}
                      <MemoBlock deps={[r, i, cols, rowErrors.sig(r._id)]}>
                        {() => (
                          <tr
                            data-row=""
                            className="hover:bg-blue-50/40 dark:hover:bg-blue-950/20"
                            onDragOver={sheet ? (e) => dragId.current && e.preventDefault() : undefined}
                            onDrop={
                              sheet
                                ? (e) => {
                                    e.preventDefault();
                                    const from = dragId.current;
                                    dragId.current = null;
                                    if (from) setRows((prev) => moveRow(prev, from, r._id));
                                  }
                                : undefined
                            }
                          >
                            <td {...rowErrors.sttProps(r._id)} className={`${bd} px-1 py-1 text-center ${rowErrors.sttProps(r._id).className}`}>
                              {i + 1}
                            </td>
                            <td className={`${bd} px-1 py-1`}>
                              <div className="flex items-center justify-center gap-1">
                                {sheet && (
                                  <span
                                    draggable
                                    title="Kéo để đổi thứ tự"
                                    onDragStart={(e) => {
                                      dragId.current = r._id;
                                      e.dataTransfer.effectAllowed = "move";
                                      e.dataTransfer.setData("text/plain", r._id);
                                    }}
                                    onDragEnd={() => (dragId.current = null)}
                                    className="inline-flex cursor-grab p-0.5 text-gray-400 hover:text-gray-700"
                                  >
                                    <GripVertical className="w-3.5 h-3.5" />
                                  </span>
                                )}
                                <button type="button" title="Nhân đôi dòng / chép sang dòng khác…" onClick={(e) => openPop(e, "rowMenu", i)} className="p-1 rounded hover:bg-blue-100 text-blue-700">
                                  <MoreHorizontal className="w-4 h-4" />
                                </button>
                                <button type="button" title="Xoá dòng" onClick={() => removeRow(r._id)} className="p-1 rounded hover:bg-red-100 text-red-600">
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                            {cols.map((c, ci) => {
                              const ep = rowErrors.cellProps(r._id, c.key);
                              return (
                                <td key={c.key} data-r={i} data-c={ci} {...ep} className={`${bd} px-1 py-1 ${ep.className}`}>
                                  {renderCell(r, c)}
                                </td>
                              );
                            })}
                          </tr>
                        )}
                      </MemoBlock>
                      {shiftTotals && r.shift && rows[i + 1]?.shift !== r.shift && (
                        <tr className="bg-blue-50 dark:bg-blue-950/40 font-semibold">
                          <td className={`${bd} px-1 py-1`} />
                          <td className={`${bd} px-1 py-1 text-center whitespace-nowrap`}>Cộng ca {r.shift}</td>
                          {cols.map((c) => (
                            <td key={c.key} className={`${bd} px-2 py-1 text-right tabular-nums`}>
                              {c.key in (shiftTotals.get(r.shift) ?? {}) ? shiftTotals.get(r.shift)![c.key].toLocaleString("vi-VN") : ""}
                            </td>
                          ))}
                        </tr>
                      )}
                      </React.Fragment>
                    );
                  })}
                  {win.padBottom > 0 && (
                    <tr aria-hidden="true" style={{ height: win.padBottom }}>
                      <td colSpan={cols.length + 2} style={{ padding: 0, border: 0 }} />
                    </tr>
                  )}
                </tbody>
                {totals && (
                  <tfoot className="sticky bottom-0 z-10">
                    <tr className="bg-gray-100 dark:bg-gray-900 font-bold">
                      <td className={`${bd} px-1 py-1.5`} />
                      <td className={`${bd} px-1 py-1.5 text-center whitespace-nowrap`}>{multiShift ? "TỔNG NGÀY" : "TỔNG"}</td>
                      {cols.map((c) => (
                        <td key={c.key} className={`${bd} px-2 py-1.5 text-right tabular-nums`}>
                          {c.key in totals ? totals[c.key].toLocaleString("vi-VN") : ""}
                        </td>
                      ))}
                    </tr>
                  </tfoot>
                )}
              </table>
              <div ref={bottomRef} />
            </div>


            {/* Hộp nhỏ: menu ⋯ của cột / dòng + chọn cột/dòng đích khi sao chép */}
            {pop && (
              <>
                <div className="absolute inset-0 z-20" onMouseDown={() => setPop(null)} />
                <div className="absolute z-30 w-72 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 p-3 shadow-xl text-xs" style={{ left: pop.x, top: pop.y }}>
                  {pop.kind === "colMenu" ? (
                    <div className="flex flex-col gap-1">
                      <button type="button" className="flex items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-blue-50 dark:hover:bg-blue-950/40" onClick={() => { fillDown(pop.idx); setPop(null); }}>
                        <ArrowDown className="w-3.5 h-3.5 text-blue-700" />
                        Điền cả cột theo ô đang chọn
                      </button>
                      <button type="button" className="flex items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-blue-50 dark:hover:bg-blue-950/40" onClick={() => { setPopVal(""); setPop({ ...pop, kind: "col" }); }}>
                        <ArrowRight className="w-3.5 h-3.5 text-blue-700" />
                        Sao chép cả cột sang cột khác…
                      </button>
                    </div>
                  ) : pop.kind === "rowMenu" ? (
                    <div className="flex flex-col gap-1">
                      <button type="button" className="flex items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-blue-50 dark:hover:bg-blue-950/40" onClick={() => { copyRow(rows[pop.idx]._id); setPop(null); }}>
                        <Copy className="w-3.5 h-3.5 text-blue-700" />
                        Nhân đôi dòng (thêm dòng mới bên dưới)
                      </button>
                      <button type="button" className="flex items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-blue-50 dark:hover:bg-blue-950/40" onClick={() => { setPopVal(""); setPop({ ...pop, kind: "row" }); }}>
                        <ClipboardCopy className="w-3.5 h-3.5 text-blue-700" />
                        Chép nội dung sang dòng khác…
                      </button>
                    </div>
                  ) : pop.kind === "col" ? (
                    <>
                      <div className="mb-2 font-semibold">Chép cả cột «{cols[pop.idx].label}» sang cột:</div>
                      <select className={cell} value={popVal} onChange={(e) => setPopVal(e.target.value)}>
                        <option value="">— chọn cột đích —</option>
                        {cols.map((c, ci) =>
                          ci !== pop.idx && !c.derived && compatible(cols[pop.idx], c) ? (
                            <option key={c.key} value={String(ci)}>
                              {c.label}
                            </option>
                          ) : null,
                        )}
                      </select>
                      <div className="mt-2 flex justify-end gap-2">
                        <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => setPop(null)}>
                          Huỷ
                        </Button>
                        <Button size="sm" className="h-7 text-xs bg-blue-600 text-white hover:bg-blue-700" disabled={popVal === ""} onClick={() => copyColumn(pop.idx, Number(popVal))}>
                          Sao chép
                        </Button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="mb-2 font-semibold">Chép dòng {pop.idx + 1} sang dòng số:</div>
                      <input autoFocus className={cell} placeholder="vd 3  hoặc  3-5  hoặc  2,4,7" value={popVal} onChange={(e) => setPopVal(e.target.value)} onKeyDown={(e) => e.key === "Enter" && copyRowTo(pop.idx, popVal)} />
                      <div className="mt-1 text-[11px] text-gray-500">Số dòng vượt quá bảng thì tự thêm dòng.</div>
                      <div className="mt-2 flex justify-end gap-2">
                        <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => setPop(null)}>
                          Huỷ
                        </Button>
                        <Button size="sm" className="h-7 text-xs bg-blue-600 text-white hover:bg-blue-700" disabled={!popVal.trim()} onClick={() => copyRowTo(pop.idx, popVal)}>
                          Sao chép
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Khoan "Theo dõi sản lượng": 2 bảng — bảng nhập ở trên, BẢNG TỔNG HỢP NGÀY (cộng các ca) ở dưới (2026-12-16, chủ dự án:
              "m để 2 bảng form nhập như này cho t"). Lần 3 (chủ dự án: "CHO FULL CHIỀU DÀI MÀN ĐI, BẢNG TỔNG HỢP CHO XUỐNG DƯỚI KÉO
              XUỐNG"): bảng nhập cao bằng cả vùng nhập của khung, bảng tổng hợp nằm dưới — cuộn khung xuống mới thấy; vẫn gập được. */}
          {twoTables && (
            <div className="shrink-0 flex flex-col pt-4 pb-1">
              <DaySummaryTable summary={daySummary(config, rows, (r) => !isBlank(r))} open={sumOpen} onToggle={() => setSumOpen((v) => !v)} />
            </div>
          )}
        </div>

        <DialogFooter className="px-5 py-3 border-t border-gray-200 dark:border-gray-800 shrink-0 gap-2">
          <ModalFooterActions mode={mode} sessionsCount={filledCount} isSaving={saving} onCancel={onClose} onSaveAndNew={() => void handleSave()} onSave={() => void handleSave()} hideSaveAndNew saveLabel="Xác nhận" showSaveHotkey={false} />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
