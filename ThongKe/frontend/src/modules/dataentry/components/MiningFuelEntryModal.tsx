import { useEffect, useMemo, useRef, useState } from "react";
import { Fuel, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ComboboxInput } from "@/components/ui/combobox-input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ColumnFillMenu } from "@/components/table/ColumnFillMenu";
import { RowCopyMenu } from "@/components/table/RowCopyMenu";
import { parseRowSpec } from "@/lib/rowCopy";
import { isFilled, pickSourceRow, useFocusedRow } from "@/lib/columnFill";
import { FlatColumnToggle, useHiddenColumns, visibleColumns, type ToggleCol } from "@/modules/dataentry/components/FlatColumnToggle";
import { FlatColResizer, FlatLayoutButton, FlatLayoutStyle, flatDensityClass, useFlatColumnWidths, useFlatRowDensity } from "@/modules/dataentry/components/FlatTableLayout";
import { useMasterData } from "@/modules/dataentry/hooks/useMasterData";
import { DraftBanner, useDraft } from "@/lib/useDraft";
import { saveExcavationFuel, type ExcavationFuelItem } from "@/modules/dataentry/services/excavationTripReportService";
import { FlatFilterButton, FlatFilterStatus, useFlatRowFilter } from "@/modules/dataentry/components/FlatRowFilter";
import { ERROR_FILTER_KEY, FlatErrorPanel, useFlatRowErrors } from "@/modules/dataentry/components/FlatRowErrors";
import { ColumnOrderReset, useFlatColumnOrder } from "@/modules/dataentry/components/FlatColumnOrder";
import { ModalFooterActions } from "@/modules/dataentry/components/ModalFooterActions";
import { useModalShortcuts } from "@/modules/dataentry/hooks/useModalShortcuts";
import type { RowErrors, RowProblem } from "@/modules/dataentry/shared/flatRowErrors";

/**
 * THÊM MỚI / CHỈNH SỬA BÁO NHIÊN LIỆU KHAI THÁC — báo RIÊNG, không qua form chuyến (2026-12-04, chủ dự án: "Nhiên liệu của khai thác sẽ
 * báo riêng nhé, dùng bảng hiện tại, thêm nút Thêm mới ở bảng nhiên liệu"). Mỗi dòng: Ngày + Ca + Máy xúc + NL tồn đầu / NL lĩnh / NL tồn
 * cuối; NL sử dụng = tồn đầu + lĩnh − tồn cuối. Máy chủ ghi vào phiếu máy xúc đã có (đã báo chuyến) hoặc tạo phiếu chỉ có nhiên liệu.
 *
 * 2026-12-22 (chủ dự án: "làm giống hẳn" bảng nhập chuyến): cùng khung hộp thoại, thanh công cụ (Thêm dòng (Enter), đưa thứ tự cột về
 * mặc định, ẩn/hiện cột, độ rộng/chiều cao), kéo tiêu đề đổi thứ tự cột (lưu theo tài khoản), khung lỗi từng dòng + tô đỏ ô lỗi + lọc
 * dòng lỗi, báo trùng dòng, phím tắt (Enter/F3 thêm dòng), nút Huỷ / Xác nhận như bảng nhập chuyến. Mũi tên + dán Excel: bộ chung
 * lib/gridKeyboard.
 */

interface Row {
  key: number;
  year: string;
  month: string;
  day: string;
  shift: string;
  excavator: string;
  begin: string;
  received: string;
  end: string;
  /** Chỉnh sửa: id phiếu đang giữ nhiên liệu của dòng — đổi Ngày / Ca / Máy xúc thì máy chủ chuyển nhiên liệu sang phiếu mới */
  reportId?: number;
}

/**
 * Cột của bảng (2026-12-09, chủ dự án: rà soát biểu Tạo mới phải đủ lọc cột / điền-chép cột & dòng / chỉnh độ rộng-chiều cao /
 * ẩn-hiện cột). `req` = cột bắt buộc, luôn hiện (không ẩn được). `fill` = có menu "⋯" điền cả cột; `copyTo` = chép cả cột sang
 * các cột cùng loại (chỉ 3 cột nhiên liệu — các cột còn lại mỗi cột một nguồn danh sách riêng nên chỉ "điền").
 */
type FuelCol = ToggleCol & { w: number; fill?: boolean; copyTo?: string[]; auto?: boolean };
const FUEL_KEYS = ["begin", "received", "end"];
const FUEL_COLS: FuelCol[] = [
  { key: "year", label: "Năm", w: 74, req: true, fill: true },
  { key: "month", label: "Tháng", w: 62, req: true, fill: true },
  { key: "day", label: "Ngày", w: 62, req: true, fill: true },
  { key: "shift", label: "Ca", w: 76, req: true, fill: true },
  { key: "excavator", label: "Máy xúc", w: 150, req: true, fill: true },
  { key: "begin", label: "NL tồn đầu (lít)", w: 110, fill: true, copyTo: FUEL_KEYS },
  { key: "received", label: "NL lĩnh (lít)", w: 100, fill: true, copyTo: FUEL_KEYS },
  { key: "end", label: "NL tồn cuối (lít)", w: 110, fill: true, copyTo: FUEL_KEYS },
  { key: "used", label: "NL sử dụng (lít)", w: 110, auto: true },
  { key: "unit", label: "ĐVQL máy", w: 130, auto: true },
];

const num = (s: string): number | null | "bad" => {
  const t = s.trim().replace(/\s/g, "").replace(",", ".");
  if (!t) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : "bad";
};

/** Một dòng đưa vào form khi CHỈNH SỬA (các ô chữ, như trên bảng). */
export type FuelFormInit = { year: string; month: string; day: string; shift: string; excavator: string; begin: string; received: string; end: string; reportId?: number };

export function MiningFuelEntryModal({ open, onClose, onSaved, initial }: { open: boolean; onClose: () => void; onSaved: () => void; /** có → chế độ Chỉnh sửa: sửa được mọi ô như bảng nhập chuyến (2026-12-22, chủ dự án: "bạn để mở ra cho tôi sửa") */ initial?: FuelFormInit[] }) {
  const editing = !!initial?.length;
  const md = useMasterData();
  const seq = useRef(1);
  const today = new Date();
  const blank = (prev?: Row): Row => ({
    key: seq.current++,
    year: prev?.year ?? String(today.getFullYear()),
    month: prev?.month ?? String(today.getMonth() + 1),
    day: prev?.day ?? String(today.getDate()),
    shift: prev?.shift ?? (md.shiftOptions[0]?.value ?? "1"),
    excavator: "",
    begin: "",
    received: "",
    end: "",
  });
  const [rows, setRows] = useState<Row[]>([]);
  const [saving, setSaving] = useState(false);
  const rowBlank = (r: Row) => [r.excavator, r.begin, r.received, r.end].every((v) => !v.trim());
  // Nháp bản nhập dở (lib/useDraft.tsx) — nút "Bản nháp" ở góc phải mở lại form này
  const draft = useDraft<Row[]>("mining-fuel-add", rows, open, (v) => v.every(rowBlank), { title: "Nhiên liệu Khai thác" }, (d) => d.length && setRows(d));
  const rowErrors = useFlatRowErrors();
  const rid = (r: Row) => String(r.key);

  useEffect(() => {
    if (open) {
      setRows(initial?.length ? initial.map((r) => ({ ...blank(), ...r })) : [blank()]);
      rowErrors.clear();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const excavatorOpts = md.excavatorCodeOptions;
  const set = (key: number, patch: Partial<Row>) => {
    rowErrors.clearRow(String(key));
    setRows((p) => p.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  };
  const addRow = () => setRows((p) => [...p, blank(p[p.length - 1])]);
  // ĐVQL máy = đơn vị quản lý MÁY XÚC đã chọn (tự điền, chỉ xem — như cột ĐVQL máy của bảng nhiên liệu)
  const unitOf = (r: Row) => {
    const d = md.excavatorOptions.find((o) => o.value === r.excavator.trim())?.rawData as { department?: { code?: string; name?: string } | null; departmentName?: string } | undefined;
    return d?.department?.code || d?.department?.name || d?.departmentName || "";
  };
  const used = (r: Row) => {
    const b = num(r.begin), g = num(r.received), e = num(r.end);
    if (b === "bad" || g === "bad" || e === "bad" || (b == null && g == null && e == null)) return "";
    return String(Math.round(((b ?? 0) + (g ?? 0) - (e ?? 0)) * 1000) / 1000);
  };

  // 2026-12-08 (chủ dự án: "thêm lọc như ở bảng vào trong các ô nhập liệu"): phễu lọc kiểu Excel ở tiêu đề cột — chỉ ẨN dòng,
  // Lưu vẫn lưu tất cả; Ca / Máy xúc lọc theo chữ hiển thị, NL sử dụng theo số đã tính; cột ẩn "Lỗi" cho nút Lọc dòng lỗi
  const wrapRef = useRef<HTMLDivElement>(null);
  const cellText = (r: Row, _i: number, key: string): string => {
    if (key === ERROR_FILTER_KEY) return rowErrors.filterValue(rid(r));
    const v = String(r[key as keyof Row] ?? "").trim();
    switch (key) {
      case "shift":
        return md.shiftOptions.find((o) => o.value === v)?.label ?? v;
      case "excavator":
        return excavatorOpts.find((o) => o.value === v)?.label ?? v;
      case "used":
        return used(r);
      case "unit":
        return unitOf(r);
      default:
        return v;
    }
  };
  const rowFilter = useFlatRowFilter(rows, cellText, (r) => rid(r));

  // ── Ẩn/hiện cột, độ rộng cột, chiều cao hàng (nhớ theo máy), THỨ TỰ CỘT (kéo tiêu đề, lưu theo tài khoản) — cùng bộ với bảng nhập chuyến
  const colOrder = useFlatColumnOrder("mining-fuel-entry", open, 1);
  const orderedCols = useMemo(() => colOrder.ordered(FUEL_COLS), [colOrder.saved]); // eslint-disable-line react-hooks/exhaustive-deps
  const orderedKeys = useMemo(() => orderedCols.map((c) => c.key), [orderedCols]);
  const [hiddenCols, setHiddenCols] = useHiddenColumns("tk.flatEntry.miningFuel.hiddenCols.v1");
  const cols = useMemo(() => visibleColumns(orderedCols, hiddenCols), [orderedCols, hiddenCols]);
  const colW = useFlatColumnWidths("tk.flatEntry.miningFuel.colWidths.v1");
  const [rowDensity, setRowDensity] = useFlatRowDensity("tk.flatEntry.miningFuel.rowDensity.v1");
  const ACTION_W = 70;
  const totalW = 44 + ACTION_W + cols.reduce((n, c) => n + colW.widthOf(c.key, c.w), 0);

  // ── Điền cả cột / sao chép cả cột (menu "⋯" ở tiêu đề — components/table/ColumnFillMenu, hàm thuần ở lib/columnFill) ──
  // Đang lọc thì chỉ tác động các dòng ĐANG HIỆN (giống các biểu Danh mục). Ô nguồn = ô đang đứng, không có thì dòng đầu có giá trị.
  const { focusedRow, onFocusCapture } = useFocusedRow();
  const colLabel = (key: string) => FUEL_COLS.find((c) => c.key === key)?.label ?? key;
  const fillColumn = (key: string) => {
    const get = (r: Row) => r[key as keyof Row] as string;
    const src = pickSourceRow(rows, focusedRow.current, (r) => !rowFilter.isHidden(r) && isFilled(get(r)));
    if (src < 0) return void toast.error(`Chưa có ô nào của cột "${colLabel(key)}" có giá trị để điền.`);
    const v = get(rows[src]);
    setRows((p) => p.map((r) => (rowFilter.isHidden(r) ? r : { ...r, [key]: v })));
    toast.success(`Đã điền cả cột "${colLabel(key)}" theo dòng ${src + 1}.`);
  };
  const copyColumn = (srcKey: string, dstKey: string) => {
    setRows((p) => p.map((r) => (rowFilter.isHidden(r) ? r : { ...r, [dstKey]: r[srcKey as keyof Row] })));
    toast.success(`Đã chép cột "${colLabel(srcKey)}" sang cột "${colLabel(dstKey)}".`);
  };
  /** Nhân đôi dòng: bản sao nằm ngay dưới, chép đủ nội dung (người dùng sửa tiếp máy xúc / số liệu). */
  const copyRow = (key: number) =>
    setRows((p) => {
      const i = p.findIndex((r) => r.key === key);
      if (i < 0) return p;
      const next = [...p];
      next.splice(i + 1, 0, { ...p[i], key: seq.current++, reportId: undefined }); // bản sao là dòng MỚI, không gắn phiếu cũ
      return next;
    });

  /** Sao chép NGANG (2026-12-10): chép nội dung MỘT dòng sang các dòng khác theo số dòng ("3", "3-5", "2,4,7"); số dòng vượt bảng thì tự thêm dòng. */
  const copyRowTo = (key: number, spec: string) => {
    const at = rows.findIndex((r) => r.key === key);
    if (at < 0) return;
    const parsed = parseRowSpec(spec, at + 1, 2000);
    if (!parsed.ok) return void toast.error(parsed.error);
    const max = Math.max(...parsed.targets);
    setRows((p) => {
      const next = p.map((r) => ({ ...r }));
      while (next.length < max) next.push(blank());
      const src = next[at];
      for (const n of parsed.targets) {
        const { key: _k, reportId: _id, ...keep } = src;
        Object.assign(next[n - 1], keep);
      }
      return next;
    });
    toast.success(`Đã chép dòng ${at + 1} sang ${parsed.targets.length} dòng.`);
  };
  const removeRow = (key: number) => setRows((p) => (p.length <= 1 ? [blank()] : p.filter((x) => x.key !== key)));

  const lookups = useMemo(() => {
    const shiftId = (v: string) => {
      const k = v.trim().toLowerCase().replace(/^ca\s+/, "");
      const o = md.shiftOptions.find((s) => s.value.toLowerCase() === k);
      return o ? Number((o.rawData as { id?: number })?.id) : undefined;
    };
    const excavatorId = (v: string) => {
      const k = v.trim().toLowerCase();
      const d = (md.rawExcavators as { id: number; code?: string; name?: string }[]).find(
        (x) => (x.code ?? "").toLowerCase() === k || (x.name ?? "").toLowerCase() === k,
      );
      return d?.id;
    };
    return { shiftId, excavatorId };
  }, [md.shiftOptions, md.rawExcavators]);

  /**
   * Kiểm TẤT CẢ các dòng đã nhập theo mẫu báo lỗi chung (FlatRowErrors): lỗi gắn đúng số dòng + cột để tô đỏ ô; ô bắt buộc để trống
   * (missing) chỉ báo khi bấm Xác nhận. Hai dòng cùng Ngày + Ca + Máy xúc = trùng (máy chủ chỉ giữ một số nhiên liệu cho một máy một ca).
   */
  const errorsOf = (list: Row[]): RowErrors[] => {
    const firstAt = new Map<string, number>();
    const out: RowErrors[] = [];
    rows.forEach((r, i) => {
      if (!list.includes(r)) return;
      const ps: RowProblem[] = [];
      const y = Number(r.year), m = Number(r.month), d = Number(r.day);
      const date = new Date(y, m - 1, d);
      const dateBlank = !r.year.trim() || !r.month.trim() || !r.day.trim();
      if (dateBlank) ps.push({ keys: ["year", "month", "day"].filter((k) => !String(r[k as keyof Row] ?? "").trim()), msg: "thiếu Ngày/Tháng/Năm", missing: true });
      else if (!y || !m || !d || date.getMonth() !== m - 1 || date.getDate() !== d) ps.push({ keys: ["year", "month", "day"], msg: "Ngày/Tháng/Năm không hợp lệ" });
      if (!r.shift.trim()) ps.push({ keys: ["shift"], msg: "thiếu Ca", missing: true });
      else if (!lookups.shiftId(r.shift)) ps.push({ keys: ["shift"], msg: `Ca "${r.shift}" không có trong danh mục` });
      if (!r.excavator.trim()) ps.push({ keys: ["excavator"], msg: "thiếu Máy xúc", missing: true });
      else if (!lookups.excavatorId(r.excavator)) ps.push({ keys: ["excavator"], msg: `Máy xúc "${r.excavator.trim()}" không có trong danh mục` });
      for (const k of FUEL_KEYS) {
        if (num(r[k as "begin"]) === "bad") ps.push({ keys: [k], msg: `${colLabel(k)}: phải là số` });
      }
      if (!dateBlank && r.shift.trim() && r.excavator.trim()) {
        const sig = `${y}-${m}-${d}|${r.shift.trim().toLowerCase()}|${r.excavator.trim().toLowerCase()}`;
        const prev = firstAt.get(sig);
        if (prev !== undefined) ps.push({ keys: ["day", "shift", "excavator"], msg: `trùng dòng ${prev + 1} (cùng Ngày, Ca, Máy xúc)` });
        else firstAt.set(sig, i);
      }
      if (ps.length) out.push({ id: rid(r), n: i + 1, where: r.excavator, problems: ps });
    });
    return out;
  };
  const filledRows = rows.filter((r) => !rowBlank(r));
  // kiểm trực tiếp khi đang nhập/dán: chỉ báo ô chưa nhận được (sai / không có trong danh mục, trùng) — ô trống chờ lúc Xác nhận
  const catalogsReady = md.shiftOptions.length > 0 && (md.rawExcavators?.length ?? 0) > 0;
  useEffect(() => {
    if (!open || !catalogsReady) return;
    const t = setTimeout(() => rowErrors.live(errorsOf(rows.filter((r) => !rowBlank(r)))), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, rows, catalogsReady]);

  const handleSave = async () => {
    const list = rows.filter((r) => !rowBlank(r));
    if (!list.length) return void toast.error("Chưa có dòng nào để lưu.");
    const errs = errorsOf(list);
    rowErrors.submit(errs);
    if (errs.length) {
      const e0 = errs[0];
      return void toast.error(
        errs.length === 1
          ? `Dòng ${e0.n}: ${e0.problems.map((p) => p.msg).join("; ")} — chưa lưu.`
          : `${errs.length} dòng có lỗi (dòng ${errs.slice(0, 5).map((e) => e.n).join(", ")}${errs.length > 5 ? ", …" : ""}) — chưa lưu. Xem danh sách lỗi phía trên bảng.`,
      );
    }
    const items: ExcavationFuelItem[] = list.map((r) => {
      const y = Number(r.year), m = Number(r.month), d = Number(r.day);
      const vals = [num(r.begin), num(r.received), num(r.end)];
      return {
        reportDate: `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
        shiftId: lookups.shiftId(r.shift)!,
        excavatorDeviceId: lookups.excavatorId(r.excavator)!,
        fuelBeginning: vals[0] as number | null,
        fuelReceived: vals[1] as number | null,
        fuelEnding: vals[2] as number | null,
        sourceReportId: r.reportId ?? null,
      };
    });
    setSaving(true);
    try {
      await saveExcavationFuel(items);
      toast.success(`Đã lưu ${items.length} dòng nhiên liệu.`);
      draft.clear();
      onSaved();
      onClose();
    } catch (e: unknown) {
      const res = (e as { response?: { data?: { message?: string } } }).response;
      // không có phản hồi / 502-503: thường là máy chủ đang khởi động lại sau cập nhật — chưa lưu gì, bấm lại là được
      toast.error(res?.data?.message ?? (!res || (res as { status?: number }).status === 502 || (res as { status?: number }).status === 503
        ? "Chưa lưu được: máy chủ đang khởi động lại (vừa cập nhật). Đợi ít giây rồi bấm Xác nhận lại — dữ liệu đã nhập vẫn còn."
        : "Lưu nhiên liệu thất bại."));
    } finally {
      setSaving(false);
    }
  };

  // Phím tắt như bảng nhập chuyến: Enter (không đứng trong ô) / F3 thêm dòng; F5 chỉ chặn tải lại trang
  useModalShortcuts({ isOpen: open, mode: editing ? "edit" : "add", onAddTrip: addRow, onSave: () => void handleSave(), noSaveAndNew: true, enterAddsRow: true, noSaveHotkey: true });

  /** Bấm một dòng trong khung lỗi → bỏ lọc nếu dòng đang ẩn, cuộn tới và đứng vào ô lỗi đầu tiên. */
  const jumpToRow = (id: string) => {
    const i = rows.findIndex((r) => rid(r) === id);
    if (i < 0) return;
    if (rowFilter.isHidden(rows[i])) rowFilter.clear();
    setTimeout(() => {
      const root = wrapRef.current;
      const td = root?.querySelector<HTMLElement>(`tr[data-row-id="${id}"] td[data-err]`) ?? root?.querySelector<HTMLElement>(`tr[data-row-id="${id}"] td`);
      td?.scrollIntoView({ block: "center", inline: "center" });
      td?.querySelector<HTMLElement>("input:not([type=checkbox]),select,button[role=combobox]")?.focus();
    }, 0);
  };

  const cell = "h-8 w-full rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-1.5 text-xs outline-none focus:border-blue-500";
  const bd = "border-r border-b border-gray-200 dark:border-gray-700";

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="w-[99vw] max-w-[99vw] sm:max-w-[99vw] h-[96vh] max-h-[96vh] flex flex-col p-0 bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 shadow-2xl rounded-xl overflow-hidden">
        <DialogHeader className="flex flex-row items-center justify-between pl-5 pr-32 py-3 border-b border-gray-200 dark:border-gray-800 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300">
              <Fuel className="w-5 h-5" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold">{editing ? "Chỉnh sửa báo nhiên liệu Khai thác" : "Tạo mới báo nhiên liệu Khai thác"}</DialogTitle>
              <p className="text-xs text-gray-500">
                Mỗi dòng một máy xúc trong một ca. Máy xúc đã báo chuyến trong ca đó thì nhiên liệu ghi vào phiếu đó; chưa có thì tạo phiếu riêng cho nhiên liệu. Các ô nhiên liệu không bắt buộc — có số nào nhập số đó. Cột xám là tự tính.
              </p>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 min-h-0 flex flex-col px-5 py-3 gap-2">
          {draft.pending && (
            <DraftBanner
              savedAt={draft.pending.savedAt}
              summary={`${draft.pending.data.filter((r) => !rowBlank(r)).length} dòng`}
              onRestore={() => {
                const d = draft.restore();
                if (d?.length) setRows(d);
              }}
              onDiscard={draft.discard}
            />
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="ml-2 text-xs font-bold text-blue-700 dark:text-blue-400 tracking-widest uppercase">Danh sách nhiên liệu ({filledRows.length} dòng đã nhập)</span>
              <FlatFilterStatus filter={rowFilter} total={rows.length} />
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={addRow} className="h-8 text-xs gap-1.5 border-blue-500 text-blue-700 hover:bg-blue-50 font-semibold">
                <Plus className="w-3.5 h-3.5" />
                Thêm dòng (Enter)
              </Button>
              <ColumnOrderReset show={colOrder.isCustom} onReset={colOrder.reset} />
              <FlatColumnToggle cols={orderedCols} hidden={hiddenCols} onChange={setHiddenCols} />
              <FlatLayoutButton density={rowDensity} onDensity={setRowDensity} colW={colW} columns={cols} />
            </div>
          </div>
          <FlatErrorPanel errors={rowErrors} errorFilter={rowFilter} onJump={jumpToRow} />

          <div ref={wrapRef} className="relative flex-1 min-h-0 flex flex-col">
            <div className="flex-1 min-h-0 overflow-auto border border-gray-200 dark:border-gray-700 rounded-lg">
              <FlatLayoutStyle />
              <table className={`border-collapse text-xs ${flatDensityClass(rowDensity)}`} style={{ width: "100%", minWidth: totalW }}>
                <thead className="sticky top-0 z-10">
                  <tr className="bg-blue-500 dark:bg-blue-500 text-white font-bold">
                    <th className={`${bd} px-1 py-2 text-center`} style={{ width: 44 }}>STT</th>
                    <th className={`${bd} px-1 py-2`} style={{ width: ACTION_W }} />
                    {cols.map((c) => (
                      <th
                        key={c.key}
                        {...colOrder.thProps(c.key, orderedKeys)}
                        title="Kéo tiêu đề sang trái/phải để đổi thứ tự cột (lưu theo tài khoản)"
                        className={`${bd} relative h-px px-1.5 py-1.5 text-left align-top [&_button]:text-white [&_button]:hover:bg-blue-600/50 ${c.auto ? "bg-blue-400 dark:bg-blue-400" : ""} ${colOrder.thClass(c.key)}`}
                        style={{ width: colW.widthOf(c.key, c.w) }}
                      >
                        <FlatColResizer colKey={c.key} width={colW.widthOf(c.key, c.w)} layout={colW} />
                        {/* nút luôn ở hàng đáy của tiêu đề (như bảng nhập chuyến) */}
                        <div className="flex h-full flex-col justify-between gap-1">
                          <span className="leading-tight">
                            {c.label}
                            {c.req && <span className="text-red-200"> *</span>}
                          </span>
                          <span className="flex h-5 items-center gap-1">
                            {c.fill && (
                              <ColumnFillMenu
                                label={c.label}
                                onFill={() => fillColumn(c.key)}
                                copyTargets={c.copyTo?.filter((k) => k !== c.key && cols.some((x) => x.key === k)).map((k) => ({ key: k, label: colLabel(k) }))}
                                onCopyTo={(k) => copyColumn(c.key, k)}
                              />
                            )}
                            <FlatFilterButton filter={rowFilter} colKey={c.key} title={c.label} container={wrapRef} />
                          </span>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody onFocusCapture={onFocusCapture}>
                  {rows.map((r, i) => {
                    if (rowFilter.isHidden(r, i)) return null;
                    const id = rid(r);
                    const stt = rowErrors.sttProps(id);
                    return (
                      <tr key={r.key} data-r={i} data-row-id={id} className="hover:bg-blue-50/40 dark:hover:bg-blue-950/20">
                        <td {...stt} className={`${bd} px-1 py-1 text-center ${stt.className}`}>{i + 1}</td>
                        {/* nút dòng ngay sau STT (như bảng nhập chuyến): nhân đôi / chép sang dòng khác + xoá dòng */}
                        <td className={`${bd} px-1 py-1`}>
                          <div className="flex items-center justify-center gap-1">
                            <RowCopyMenu rowNo={i + 1} onDuplicate={() => copyRow(r.key)} onCopyTo={(spec) => copyRowTo(r.key, spec)} />
                            <button type="button" title="Xoá dòng" onClick={() => removeRow(r.key)} className="p-1 rounded hover:bg-red-100 text-red-600">
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                        {cols.map((c) => {
                          const ep = rowErrors.cellProps(id, c.key);
                          const tdc = `${bd} px-1 py-1 ${ep.className}`;
                          switch (c.key) {
                            case "year":
                            case "month":
                            case "day":
                              return <td key={c.key} {...ep} className={tdc}><input className={cell} inputMode="numeric" value={r[c.key]} onChange={(e) => set(r.key, { [c.key]: e.target.value })} /></td>;
                            case "shift":
                              return (
                                <td key={c.key} {...ep} className={tdc}>
                                  <select className={cell} value={r.shift} onChange={(e) => set(r.key, { shift: e.target.value })}>
                                    {md.shiftOptions.map((o) => (
                                      <option key={o.value} value={o.value}>{o.label}</option>
                                    ))}
                                  </select>
                                </td>
                              );
                            case "excavator":
                              return <td key={c.key} {...ep} className={tdc}><ComboboxInput options={excavatorOpts} value={r.excavator} onChange={(v) => set(r.key, { excavator: v })} placeholder="Máy xúc" className="h-8 text-xs" /></td>;
                            case "begin":
                            case "received":
                            case "end":
                              return <td key={c.key} {...ep} className={tdc}><input className={`${cell} text-right`} inputMode="decimal" value={r[c.key]} onChange={(e) => set(r.key, { [c.key]: e.target.value })} /></td>;
                            case "unit":
                              return <td key={c.key} className={`${bd} px-1 py-1 bg-gray-100 font-semibold dark:bg-gray-800/60`}>{unitOf(r)}</td>;
                            default:
                              return <td key={c.key} className={`${bd} px-1 py-1 bg-gray-100 text-right font-semibold dark:bg-gray-800/60`}>{used(r)}</td>;
                          }
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <DialogFooter className="px-5 py-3 border-t border-gray-200 dark:border-gray-800 shrink-0 gap-2">
          <ModalFooterActions
            mode={editing ? "edit" : "add"}
            sessionsCount={filledRows.length}
            isSaving={saving}
            onCancel={onClose}
            onSaveAndNew={() => void handleSave()}
            onSave={() => void handleSave()}
            hideSaveAndNew
            saveLabel="Xác nhận"
            showSaveHotkey={false}
          />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
