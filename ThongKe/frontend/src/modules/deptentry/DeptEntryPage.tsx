import React, { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ClipboardList, Copy, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from "@/components/ui/combobox";
import { useConfirmDialog } from "@/components/ui/confirm-dialog";
import { DatePickerString } from "@/components/common/DatePickerString";
import { createSelectionStore, useSelectedIds } from "@/components/table/rowSelection";
import { fullRange, MAX_LIST_DAYS } from "@/lib/utils";
import { useDraftResume } from "@/lib/useDraft";
import { useLiveQueryInvalidation } from "@/hooks/useLiveQueryInvalidation";
import { EntryPageHeader } from "@/modules/dataentry/components/EntryPageHeader";
import { FilterResetButton } from "@/modules/dataentry/components/FilterResetButton";
import { fetchShifts } from "@/modules/dataentry/services/masterDataService";
import { useDebouncedValue, useServerGrid, type GridBase } from "@/modules/dataentry/shared/serverGrid";
import { variantConfigOf, variantFilter, withJobCols, type EntryConfig } from "./entryConfigs";
import { jobColsOfEntries } from "./coKhiLogic";
import { DeptEntryTable } from "./DeptEntryTable";
import { MonthExportDialog } from "./MonthExportDialog";
import QuickProductionView from "@/modules/dataentry/quickproduction/QuickProductionView";
import { DeptEntryFlatModal, draftKeyOf } from "./DeptEntryFlatModal";
import { loadDeptLookups } from "./deptSources";
import { KhoanDayModal } from "./KhoanDayModal";
import { CoKhiMonthModal } from "./CoKhiMonthModal";
import { CoKhiProductionView } from "./CoKhiProductionView";
import { SheetProductionView } from "./SheetProductionView";
import { DaySheetView } from "./DaySheetView";
import { MonthSheetView } from "./MonthSheetView";
import { deleteEntries, entriesBetween, entryIdOfRow, exportDeptExcel, exportKhoanMonth, getEntry, importDeptExcel } from "./deptEntryService";
import { shiftOptionsOf, type DeptEntry } from "./entryLogic";

/**
 * Trang NHẬP LIỆU PHÂN XƯỞNG dùng chung (Sàng tuyển tiêu thụ / Khoan / Cơ khí cầu đường…) — 2026-12-09, chủ dự án: "giống Nhập liệu
 * Vận tải". Bố cục như TransportEntryPage rút gọn: thanh tiêu đề (Thêm mới, Chỉnh sửa, Xoá, Tải lên/Tải xuống Excel), thanh lọc
 * (Thời gian bắt đầu/kết thúc, Ca nhiều lựa chọn, Tìm kiếm, làm mới bộ lọc) và MỘT bảng phân trang tại máy chủ. KHÔNG có bảng nhiên
 * liệu, tab Sản lượng, đối chiếu. Cột / trường theo `config` (entryConfigs.ts).
 */

const EMPTY: never[] = [];
/** Tab thêm cuối của Sàng tuyển tiêu thụ (2026-12-10): Sản lượng nhanh cùng mẫu Vận tải (lọc từng trường, gom theo, bấm số xem dòng nhập). */
const PRODUCTION_TAB = "Sản lượng";
const MAIN_TAB = "Nhập liệu";
const PRODUCTION_SLUGS = new Set(["sang-tuyen", "khoan", "co-khi"]);
const MAX_EDIT = 500;

interface ModalState {
  mode: "add" | "edit";
  seed: DeptEntry[] | null;
  /** đổi mỗi lần mở → dựng biểu mới */
  nonce: number;
  /** cấu hình biểu (Cơ khí: kèm cột giờ thêm của trang) */
  config: EntryConfig;
}

/**
 * Màn nhiều LOẠI NHẬP (vd Sàng tuyển tiêu thụ) = mỗi loại một TAB (2026-12-09, chủ dự án: "tách thành 2 tab, không để cột loại nhập"):
 * thân trang dựng lại theo tab (khoá = loại) nên bộ lọc / chọn dòng / cột của mỗi tab độc lập; máy chủ lọc theo `data.entryType`.
 */
export const DeptEntryPage: React.FC<{ config: EntryConfig }> = ({ config: baseConfig }) => {
  const variants = baseConfig.variants;
  // 2026-12-18: tab "Sản lượng" cũng có ở Khoan và Cơ khí cầu đường (bảng tổng hợp tháng) — màn không chia loại nhập có thêm tab "Nhập liệu"
  const hasProduction = PRODUCTION_SLUGS.has(baseConfig.slug);
  const [tab, setTab] = useState(() => variants?.[0]?.label ?? MAIN_TAB);
  // "Thêm mới" mở thẳng biểu của TAB ĐANG XEM (2026-12-16, chủ dự án: "khi tôi chọn tab và ấn thêm mới thì không cần pop up hỏi nữa")
  // nút "Bản nháp" của loại khác → chuyển sang tab đó (thân trang của tab sẽ tự mở lại biểu nháp)
  const resumeTab = useRef<string | null>(null);
  useDraftResume(
    (k) => {
      const hit = variants?.find((v) => k === draftKeyOf(variantConfigOf(baseConfig, v.label).storeKey ?? baseConfig.slug));
      if (hit) resumeTab.current = hit.label;
      return !!hit;
    },
    () => {
      if (resumeTab.current) setTab(resumeTab.current);
    },
  );
  if (!variants?.length && !hasProduction) return <DeptEntryBody config={baseConfig} />;
  const onProduction = hasProduction && tab === PRODUCTION_TAB;
  const config = variants?.length ? variantConfigOf(baseConfig, onProduction ? variants[0].label : tab) : baseConfig;
  const tabs = (
    <div className="flex items-center gap-1 border-b border-gray-200 dark:border-gray-800">
      {!variants?.length && (
        <button
          type="button"
          onClick={() => setTab(MAIN_TAB)}
          className={`px-4 py-2 text-sm font-semibold border-b-2 -mb-px transition-colors ${
            !onProduction ? "border-blue-600 text-blue-700 dark:text-blue-400" : "border-transparent text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"
          }`}
        >
          {MAIN_TAB}
        </button>
      )}
      {(variants ?? []).map((v) => (
        <button
          key={v.id}
          type="button"
          onClick={() => setTab(v.label)}
          className={`px-4 py-2 text-sm font-semibold border-b-2 -mb-px transition-colors ${
            !onProduction && v.label === config.variantLabel
              ? "border-blue-600 text-blue-700 dark:text-blue-400"
              : "border-transparent text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"
          }`}
        >
          {v.label}
        </button>
      ))}
      {hasProduction && (
        <button
          type="button"
          onClick={() => setTab(PRODUCTION_TAB)}
          className={`px-4 py-2 text-sm font-semibold border-b-2 -mb-px transition-colors ${
            onProduction ? "border-blue-600 text-blue-700 dark:text-blue-400" : "border-transparent text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"
          }`}
        >
          {PRODUCTION_TAB}
        </button>
      )}
    </div>
  );
  if (onProduction) {
    return (
      <div className="p-6 space-y-4 bg-slate-50/50 dark:bg-gray-950 min-h-screen">
        <h1 className="text-xl font-bold text-gray-900 dark:text-gray-100">{baseConfig.title}</h1>
        {tabs}
        {baseConfig.slug === "sang-tuyen" ? <QuickProductionView side="sangTuyen" /> : baseConfig.slug === "khoan" ? <SheetProductionView config={baseConfig} /> : <CoKhiProductionView />}
      </div>
    );
  }
  return (
    <DeptEntryBody
      key={config.variantLabel}
      config={config}
      tabs={tabs}
    />
  );
};

const DeptEntryBody: React.FC<{
  config: EntryConfig;
  tabs?: React.ReactNode;
}> = ({ config, tabs }) => {
  const qc = useQueryClient();
  const shiftAnchorRef = useComboboxAnchor();
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();

  // ── Bộ lọc trên cùng ──────────────────────────────────────────────────────────────────────────────────────────
  // Mặc định THÁNG HIỆN TẠI; ô trống = theo tháng của ô còn lại; tối đa MAX_LIST_DAYS ngày một lần (máy chủ cũng chặn) — không tải
  // toàn bộ lịch sử (docs/PERFORMANCE_CONVENTIONS.md mục 10).
  const [startDate, setStartDate] = useState(() => new URLSearchParams(window.location.search).get("from") ?? ""); // ?from=&to=&q= từ nút Sửa của Đối chiếu Vận tải ↔ Sàng tuyển
  const [endDate, setEndDate] = useState(() => new URLSearchParams(window.location.search).get("to") ?? "");
  const range = useMemo(() => fullRange(startDate, endDate), [startDate, endDate]);
  const [selectedShifts, setSelectedShifts] = useState<string[]>([]);
  const [searchKeyword, setSearchKeyword] = useState(() => new URLSearchParams(window.location.search).get("q") ?? "");
  const debouncedKeyword = useDebouncedValue(searchKeyword, 350);

  const shiftsQ = useQuery({ queryKey: ["masterData", "shifts"], queryFn: fetchShifts, staleTime: 5 * 60_000 });
  const rawShifts = shiftsQ.data ?? EMPTY;
  const shiftOpts = useMemo(() => shiftOptionsOf(rawShifts), [rawShifts]);
  const shiftIds = useMemo(() => {
    if (!selectedShifts.length) return undefined;
    const labels = new Set(selectedShifts);
    const values = new Set(shiftOpts.filter((o) => labels.has(o.label)).map((o) => o.value));
    const ids = rawShifts.filter((s) => values.has(String(s.name ?? "").replace(/^ca\s*/i, "").trim())).map((s) => s.id);
    return ids.length ? ids : undefined;
  }, [selectedShifts, shiftOpts, rawShifts]);

  // ── Bảng PHÂN TRANG TẠI MÁY CHỦ ───────────────────────────────────────────────────────────────────────────────
  const pageFiltered = selectedShifts.length > 0 || debouncedKeyword.trim() !== "";
  const gridBase = useMemo<GridBase>(
    () => ({ fromDate: range.from, toDate: range.to, shiftIds, q: debouncedKeyword, pageFiltered }),
    [range.from, range.to, shiftIds, debouncedKeyword, pageFiltered],
  );
  const fixedFilters = useMemo(() => variantFilter(config), [config]);
  const grid = useServerGrid<DeptEntry>({
    url: `/dept-entries/${config.slug}/grid`,
    valuesUrl: `/dept-entries/${config.slug}/grid/values`,
    queryKey: ["deptEntries", config.slug, config.variantLabel ?? "", "grid"],
    base: gridBase,
    fixedFilters: fixedFilters,
  });
  const rows = grid.data?.rows ?? EMPTY;
  // Cơ khí cầu đường: cột giờ THÊM (đơn vị / công việc) + tên cột đã đổi của các dòng đang xem → hiện ở bảng danh sách,
  // file Tải xuống, và dùng để đọc file Tải lên. Chỉ dựng lại cột khi bộ cột / tên cột đổi (không phải mỗi lần tải trang).
  const pageJobs = useMemo(() => (config.monthGrid ? jobColsOfEntries(rows.map((r) => r.cells)) : null), [config.monthGrid, rows]);
  const jobSig = pageJobs?.map((j) => `${j.key}=${j.label}`).join("|") ?? "";
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const listConfig = useMemo(() => (pageJobs ? withJobCols(config, pageJobs) : config), [config, jobSig]);
  // tín hiệu realtime (máy chủ báo có thay đổi) → tải lại trang đang xem, gộp tín hiệu (hook tự chờ yên 1,5 s)
  useLiveQueryInvalidation([["deptEntries"]]);

  // ── Chọn dòng (kho ngoài — chọn không vẽ lại bảng) ────────────────────────────────────────────────────────────
  const [selection] = useState(createSelectionStore);
  const selectedIds = useSelectedIds(selection);
  // đổi khoảng ngày thì bỏ tick — dòng ngoài khoảng không còn thấy mà vẫn bị Sửa / Xoá
  const rangeRef = useRef(`${range.from}|${range.to}`);
  useEffect(() => {
    const sig = `${range.from}|${range.to}`;
    if (rangeRef.current === sig) return;
    rangeRef.current = sig;
    selection.clear();
  }, [range.from, range.to, selection]);

  // ── Biểu Tạo mới / Sửa / Sao chép ─────────────────────────────────────────────────────────────────────────────
  const [modal, setModal] = useState<ModalState | null>(null);
  const nonce = useRef(0);
  // Cơ khí: biểu mang theo cột giờ THÊM + tên cột đã đổi của trang đang xem (listConfig) — sửa dòng có cột thêm không mất số; chụp lúc mở
  const openModal = (mode: "add" | "edit", seed: DeptEntry[] | null = null) => setModal({ mode, seed, nonce: ++nonce.current, config: listConfig });
  // bảng ca nhiều ca / ngày (Khoan): trang mặc định XEM THEO TỪNG NGÀY (chủ dự án: "ở bảng view thì bạn hiện dạng danh sách cho từng ngày")
  const [byDay, setByDay] = useState(!!config.sheet?.allShifts || !!config.monthModal);
  /** tăng sau mỗi lần lưu bảng tháng → bảng xem theo tháng tải lại */
  const [monthViewKey, setMonthViewKey] = useState(0);
  const [monthOpen, setMonthOpen] = useState<{ ym?: string; machine?: string; day?: number } | null>(null);
  const [dayOpen, setDayOpen] = useState<{ date?: string; machine?: string } | null>(null);
  /** biểu Tạo mới của tab đang xem: bảng ngày (Khoan năng suất) / biểu thường */
  const openAdd = () => (config.monthModal ? setMonthOpen({}) : config.dayGrid ? setDayOpen({}) : openModal("add"));
  const handleAddNew = openAdd;
  // nút "Bản nháp" (góc phải) → mở lại biểu Tạo mới đang nhập dở của tab này
  useDraftResume((k) => k === draftKeyOf(config.storeKey ?? config.slug), () => openModal("add"));

  /** Khoan "Sản lượng ngày": các ngày đang tick ở danh sách ngày — Chỉnh sửa / Sao chép / Xóa làm trên cả ngày */
  const [pickedDays, setPickedDays] = useState<string[]>([]);
  /** Cơ khí "Sản lượng tháng": các tháng ("yyyy-mm") đang tick ở danh sách Năm / Tháng */
  const [pickedMonths, setPickedMonths] = useState<string[]>([]);
  const dayMode = byDay && !!config.sheet?.allShifts && !config.monthModal;
  /** Cơ khí "Bảng tháng": không có dòng để tick — Sửa / Sao chép / Xóa làm trong bảng tháng (nút «Sửa tháng»), không qua thanh nút trên cùng */
  const monthView = byDay && !!config.monthModal;
  /** Chỉnh sửa / Sao chép: mở biểu của tháng mới nhất trong các tháng tick */
  const openPickedMonth = () => {
    if (!pickedMonths.length) return void toast.warning("Vui lòng tick tháng cần chỉnh sửa!");
    const last = [...pickedMonths].sort()[pickedMonths.length - 1];
    if (pickedMonths.length > 1) toast.info(`Đang chọn ${pickedMonths.length} tháng — mở tháng ${last.slice(5, 7)}/${last.slice(0, 4)} (mới nhất) trước.`);
    setMonthOpen({ ym: last });
  };
  /** Xóa các tháng đang tick (mọi bản ghi của tháng đó trong tab này) */
  const deletePickedMonths = async () => {
    if (!pickedMonths.length) return void toast.warning("Vui lòng tick ít nhất 1 tháng để xóa!");
    let ids: number[];
    try {
      const lists = await Promise.all(
        pickedMonths.map((m) => {
          const lastDay = new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0).getDate();
          return entriesBetween(config.slug, `${m}-01`, `${m}-${String(lastDay).padStart(2, "0")}`, variantFilter(config));
        }),
      );
      ids = lists.flat().map((e) => e.id);
    } catch (err) {
      return void toast.error(`Không tải được số liệu tháng: ${err instanceof Error ? err.message : "lỗi máy chủ"}`);
    }
    if (!ids.length) return void toast.warning("Các tháng đã chọn không còn bản ghi.");
    const names = [...pickedMonths].sort().map((m) => `${m.slice(5, 7)}/${m.slice(0, 4)}`);
    const ok = await confirm({
      title: `Xác nhận xóa nhập liệu ${config.name}`,
      description: `Xóa toàn bộ ${ids.length} bản ghi của ${names.length} tháng: ${names.join(", ")}? Hành động này không thể hoàn tác trên CSDL.`,
      confirmText: "Xóa bản ghi",
      cancelText: "Hủy bỏ",
      variant: "destructive",
    });
    if (!ok) return;
    const toastId = toast.loading("Đang xóa…");
    try {
      await deleteEntries(config.slug, ids);
      toast.success(`Đã xóa ${ids.length} bản ghi của ${names.length} tháng.`, { id: toastId });
      setPickedMonths([]);
      setMonthViewKey((k) => k + 1);
      void qc.invalidateQueries({ queryKey: ["deptEntries", config.slug] });
    } catch (err) {
      const msg = (err as { response?: { data?: { message?: string } } }).response?.data?.message ?? (err instanceof Error ? err.message : "Lỗi khi xóa");
      toast.error(`Xóa thất bại: ${msg}`, { id: toastId });
    }
  };
  const loadPickedDays = async (days: string[]): Promise<DeptEntry[]> => {
    const lists = await Promise.all(days.map((d) => entriesBetween(config.slug, d, d, variantFilter(config))));
    return lists.flat();
  };
  /** Chỉnh sửa / Sao chép một ngày (biểu bảng ca chỉ có một Ngày cho cả bảng) */
  const openPickedDay = async (mode: "add" | "edit") => {
    if (!pickedDays.length) return void toast.warning("Vui lòng tick ngày cần " + (mode === "edit" ? "chỉnh sửa" : "sao chép") + "!");
    const first = [...pickedDays].sort()[pickedDays.length - 1];
    if (pickedDays.length > 1) toast.info(`Đang chọn ${pickedDays.length} ngày — mở ngày ${first.split("-").reverse().join("/")} (mới nhất) trước.`);
    // Năng suất khoan: bảng ngày 3 ca nằm ngang tự tải số của ngày đó
    if (config.dayGrid) return void setDayOpen({ date: first });
    try {
      const list = await loadPickedDays([first]);
      if (!list.length) return void toast.warning("Ngày này không còn bản ghi.");
      openModal(mode, list);
    } catch (err) {
      toast.error(`Không tải được số liệu ngày: ${err instanceof Error ? err.message : "lỗi máy chủ"}`);
    }
  };

  /** Các bản ghi đang tick: dòng ở trang đang xem lấy từ `reports` (mới nhất), dòng ở trang khác tải theo mã. */
  const loadSelected = async (): Promise<DeptEntry[] | null> => {
    const ids = [...selectedIds].map(entryIdOfRow).filter((n) => Number.isFinite(n) && n > 0);
    if (ids.length === 0) {
      toast.warning("Vui lòng chọn bản ghi!");
      return null;
    }
    if (ids.length > MAX_EDIT) {
      toast.warning(`Mỗi lần chỉ chọn tối đa ${MAX_EDIT} bản ghi để chỉnh sửa / sao chép (đang chọn ${ids.length}).`);
      return null;
    }
    const onPage = new Map((grid.data?.reports ?? []).map((r) => [r.id, r]));
    const missing = ids.filter((id) => !onPage.has(id));
    const toastId = missing.length > 5 ? toast.loading(`Đang tải ${ids.length} bản ghi…`) : undefined;
    try {
      const fetched = new Map<number, DeptEntry>();
      await Promise.all(missing.map(async (id) => void fetched.set(id, await getEntry(config.slug, id))));
      return ids.map((id) => onPage.get(id) ?? fetched.get(id)).filter((e): e is DeptEntry => !!e);
    } catch (err) {
      toast.error(`Không tải được bản ghi: ${(err as { response?: { data?: { message?: string } } }).response?.data?.message ?? (err instanceof Error ? err.message : "Lỗi máy chủ")}`);
      return null;
    } finally {
      if (toastId !== undefined) toast.dismiss(toastId);
    }
  };
  /** bảng ngày (Khoan năng suất): Chỉnh sửa / Sao chép mở bảng của ngày sớm nhất trong các dòng tick, tới máy đó */
  /** bảng tháng (Cơ khí): Chỉnh sửa / Sao chép mở bảng tháng của dòng tick sớm nhất, tới máy / ngày đó — sửa thẳng trên bảng */
  const openMonthOf = (list: DeptEntry[]) => {
    const first = [...list].sort((a, b) => (a.reportDate < b.reportDate ? -1 : 1))[0];
    const months = new Set(list.map((e) => e.reportDate.slice(0, 7)));
    if (months.size > 1) toast.info(`Các dòng đã chọn thuộc ${months.size} tháng — mở tháng ${first.reportDate.slice(5, 7)}/${first.reportDate.slice(0, 4)} trước.`);
    setMonthOpen({ ym: first.reportDate.slice(0, 7), machine: String(first.data?.machine ?? "") || undefined, day: Number(first.reportDate.slice(8, 10)) });
  };
  const openDayOf = (list: DeptEntry[]) => {
    const first = [...list].sort((a, b) => (a.reportDate < b.reportDate ? -1 : 1))[0];
    const days = new Set(list.map((e) => e.reportDate.slice(0, 10)));
    if (days.size > 1) toast.info(`Các dòng đã chọn thuộc ${days.size} ngày — mở ngày ${first.reportDate.slice(0, 10).split("-").reverse().join("/")} trước.`);
    setDayOpen({ date: first.reportDate.slice(0, 10), machine: String(first.data?.drillName ?? "") || undefined });
  };
  // đổi tab / đổi chế độ xem: bỏ các ngày đã tick
  useEffect(() => {
    setPickedDays([]);
    setPickedMonths([]);
  }, [config, byDay]);
  /** Xóa các ngày đang tick (mọi bản ghi của ngày đó trong tab này) */
  const deletePickedDays = async () => {
    if (!pickedDays.length) return void toast.warning("Vui lòng tick ít nhất 1 ngày để xóa!");
    let ids: number[];
    try {
      ids = (await loadPickedDays(pickedDays)).map((e) => e.id);
    } catch (err) {
      return void toast.error(`Không tải được số liệu ngày: ${err instanceof Error ? err.message : "lỗi máy chủ"}`);
    }
    if (!ids.length) return void toast.warning("Các ngày đã chọn không còn bản ghi.");
    const days = [...pickedDays].sort().map((d) => d.split("-").reverse().join("/"));
    const ok = await confirm({
      title: `Xác nhận xóa nhập liệu ${config.name}${config.variantLabel ? ` — ${config.variantLabel.toLowerCase()}` : ""}`,
      description: `Xóa toàn bộ ${ids.length} bản ghi của ${days.length} ngày: ${days.slice(0, 6).join(", ")}${days.length > 6 ? "…" : ""}? Hành động này không thể hoàn tác trên CSDL.`,
      confirmText: "Xóa bản ghi",
      cancelText: "Hủy bỏ",
      variant: "destructive",
    });
    if (!ok) return;
    const toastId = toast.loading("Đang xóa…");
    try {
      await deleteEntries(config.slug, ids);
      toast.success(`Đã xóa ${ids.length} bản ghi của ${days.length} ngày.`, { id: toastId });
      setPickedDays([]);
      void qc.invalidateQueries({ queryKey: ["deptEntries", config.slug] });
    } catch (err) {
      const msg = (err as { response?: { data?: { message?: string } } }).response?.data?.message ?? (err instanceof Error ? err.message : "Lỗi khi xóa");
      toast.error(`Xóa thất bại: ${msg}`, { id: toastId });
    }
  };

  const handleEdit = async () => {
    if (dayMode) return void openPickedDay("edit");
    if (monthView) return openPickedMonth();
    const list = await loadSelected();
    if (!list?.length) return;
    if (config.monthModal) openMonthOf(list);
    else if (config.dayGrid) openDayOf(list);
    else openModal("edit", list);
  };
  const handleCopy = async () => {
    if (dayMode) return void openPickedDay("add");
    if (monthView) return openPickedMonth();
    const list = await loadSelected();
    if (!list?.length) return;
    if (config.monthModal) openMonthOf(list);
    else if (config.dayGrid) openDayOf(list);
    else openModal("add", list);
  };

  const handleDelete = async () => {
    if (dayMode) return void deletePickedDays();
    if (monthView) return void deletePickedMonths();
    const ids = [...selectedIds].map(entryIdOfRow).filter((n) => Number.isFinite(n) && n > 0);
    if (ids.length === 0) return void toast.warning("Vui lòng chọn ít nhất 1 dòng để xóa!");
    const ok = await confirm({
      title: `Xác nhận xóa nhập liệu ${config.name}`,
      description: `Bạn có chắc chắn muốn xóa ${ids.length} bản ghi đã chọn? Hành động này không thể hoàn tác trên CSDL.`,
      confirmText: "Xóa bản ghi",
      cancelText: "Hủy bỏ",
      variant: "destructive",
    });
    if (!ok) return;
    const toastId = toast.loading("Đang xóa các bản ghi đã chọn...");
    try {
      await deleteEntries(config.slug, ids);
      selection.clear();
      toast.success(`Đã xóa ${ids.length} bản ghi.`, { id: toastId });
      await grid.query.refetch();
    } catch (err) {
      const msg = (err as { response?: { data?: { message?: string } } }).response?.data?.message ?? (err instanceof Error ? err.message : "Lỗi khi xóa");
      toast.error(`Xóa thất bại: ${msg}`, { id: toastId });
    }
  };

  const handleSaved = () => {
    if (modal?.mode === "edit") selection.clear(); // sửa xong: bỏ tick (bản ghi có thể đã đổi)
    // cả bảng danh sách lẫn màn xem theo ngày của trang này
    void qc.invalidateQueries({ queryKey: ["deptEntries", config.slug] });
  };

  // ── Excel ─────────────────────────────────────────────────────────────────────────────────────────────────────
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const [pickMonth, setPickMonth] = useState(false);
  const handleExportMonth = async (year: number, month: number) => {
    setPickMonth(false);
    setIsExporting(true);
    const toastId = toast.loading(`Đang tạo file tháng ${month}/${year}…`);
    try {
      const count = await exportKhoanMonth(config, year, month, await loadDeptLookups(qc, config));
      toast.success(`Đã tải file tháng ${month}/${year}: mỗi ngày một sheet, có sẵn ${count.toLocaleString("vi-VN")} dòng đã nhập.`, { id: toastId, duration: 5000 });
    } catch (err) {
      toast.error(`Lỗi khi xuất file Excel: ${(err as { response?: { data?: { message?: string } } }).response?.data?.message ?? (err instanceof Error ? err.message : "Lỗi máy chủ")}`, { id: toastId });
    } finally {
      setIsExporting(false);
    }
  };

  const runExport = async (all: boolean) => {
    // bảng ca: hỏi tải tháng nào rồi tải file mỗi ngày một sheet
    if (config.sheet?.monthBook) return setPickMonth(true);
    // Danh sách đang chọn: tick dòng → chỉ tải các dòng đó; không tick → file trống chỉ có tiêu đề cột.
    // Tất cả (2026-12-19): mọi dòng khớp bộ lọc của bảng, không giới hạn trang đang xem.
    const ids = all ? [] : [...selectedIds].map(entryIdOfRow).filter((n) => Number.isFinite(n) && n > 0);
    setIsExporting(true);
    const toastId = toast.loading(all ? "Đang xuất tất cả dòng theo bộ lọc ra file Excel…" : ids.length > 0 ? `Đang xuất ${ids.length} dòng đã chọn ra file Excel…` : "Đang tạo file Excel trống…");
    try {
      const lookups = await loadDeptLookups(qc, config);
      const name = all ? `${config.filePrefix}_tat-ca-theo-bo-loc.xlsx` : ids.length > 0 ? `${config.filePrefix}_da-chon-${ids.length}-dong.xlsx` : `${config.filePrefix}_mau-trong.xlsx`;
      const res = await exportDeptExcel(listConfig, grid.req, lookups, name, ids, all);
      toast.success(
        all
          ? `Đã xuất ${res.count.toLocaleString("vi-VN")} dòng theo bộ lọc ra file Excel.`
          : ids.length === 0
            ? "Chưa chọn dòng nào nên đã tải file trống (chỉ có tiêu đề cột) — tick dòng, hoặc dùng \"Tải xuống (Tất cả)\"."
            : `Đã xuất ${res.count.toLocaleString("vi-VN")} dòng đã chọn ra file Excel.`,
        { id: toastId, duration: 5000 },
      );
    } catch (err) {
      toast.error(`Lỗi khi xuất file Excel: ${(err as { response?: { data?: { message?: string } } }).response?.data?.message ?? (err instanceof Error ? err.message : "Lỗi máy chủ")}`, { id: toastId });
    } finally {
      setIsExporting(false);
    }
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // cho phép chọn lại cùng file
    if (!file) return;
    if (!/\.xlsx?$/i.test(file.name)) return void toast.error("Vui lòng chọn file Excel (.xlsx hoặc .xls)");
    setIsImporting(true);
    const toastId = toast.loading(`Đang đọc file "${file.name}"…`);
    try {
      const lookups = await loadDeptLookups(qc, config);
      const res = await importDeptExcel(listConfig, file, lookups, (done, total) => toast.loading(`Đang lưu ${done}/${total} dòng…`, { id: toastId }));
      if (res.errors.length) {
        const shown = res.errors.slice(0, 8).join("\n") + (res.errors.length > 8 ? `\n… và ${res.errors.length - 8} lỗi khác` : "");
        const saved = res.created + (res.updated ?? 0);
        const head = saved > 0 ? `Đã lưu ${saved} dòng (thêm ${res.created}, cập nhật ${res.updated ?? 0}) nhưng có lỗi` : `File có ${res.errors.length} dòng lỗi — chưa lưu dòng nào`;
        toast.error(`${head}:\n${shown}`, { id: toastId, duration: 20000, style: { whiteSpace: "pre-line" } });
      } else {
        toast.success(`File "${file.name}": thêm ${res.created} dòng, cập nhật ${res.updated ?? 0} dòng.`, { id: toastId, duration: 6000 });
      }
      if (res.created + (res.updated ?? 0) > 0) {
        selection.clear();
        await grid.query.refetch();
      }
    } catch (err) {
      toast.error(`Lỗi khi nạp file Excel: ${(err as { response?: { data?: { message?: string } } }).response?.data?.message ?? (err instanceof Error ? err.message : "Lỗi máy chủ")}`, { id: toastId });
    } finally {
      setIsImporting(false);
    }
  };

  const handleResetFilters = async () => {
    setStartDate("");
    setEndDate("");
    setSelectedShifts([]);
    setSearchKeyword("");
    grid.server.setColumnFilters([]);
    grid.server.setSorting([]);
    await grid.query.refetch();
    toast.info("Đã làm mới các bộ lọc!");
  };

  return (
    <div className="p-6 space-y-4 bg-slate-50/50 dark:bg-gray-950 min-h-screen">
      <EntryPageHeader
        title={config.title}
        fileInputRef={fileInputRef}
        onFileInputChange={handleUploadFile}
        onUpload={() => fileInputRef.current?.click()}
        onExport={() => void runExport(false)}
        onExportAll={() => void runExport(true)}
        onAddNew={handleAddNew}
        onEdit={handleEdit}
        onDelete={handleDelete}
        selectedCount={dayMode ? pickedDays.length : selectedIds.size}
        isImporting={isImporting}
        isExporting={isExporting}
      />
      {tabs}

      {(config.sheet?.allShifts || config.monthModal) && (
        <div className="flex items-center gap-1 text-xs">
          <span className="text-gray-500 mr-1">Xem:</span>
          {([[true, config.monthModal ? "Sản lượng tháng" : "Sản lượng ngày"], [false, "Danh sách"]] as const).map(([v, label]) => (
            <Button key={label} variant={byDay === v ? "default" : "outline"} size="sm" className="h-7 text-xs" onClick={() => setByDay(v)}>
              {label}
            </Button>
          ))}
        </div>
      )}
      {byDay ? (
        <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm p-4">
          {config.monthModal ? (
            // danh sách Năm / Tháng có số liệu: tick → Chỉnh sửa / Xóa ở đầu trang, bấm mắt mới đổ bảng tháng (cùng mẫu biểu nhập, chỉ đọc) xuống
            // (2026-12-17, chủ dự án: "Bạn để dạng Năm/Tháng như này giúp tôi nhé")
            <MonthSheetView key={config.storeKey ?? config.slug} config={config} reloadKey={monthViewKey} onSelectMonths={setPickedMonths} onEdit={(ym, machine) => setMonthOpen({ ym, machine })} />
          ) : (
            <DaySheetView key={config.storeKey ?? config.slug} config={config} onEditDay={(list) => openModal("edit", list)} onSelectDays={setPickedDays} />
          )}
        </div>
      ) : (
      <>
      {/* ══ THANH LỌC ═════════════════════════════════════════════════════════════════════════════════════════ */}
      <div className="bg-white dark:bg-gray-900 p-4 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm">
        <div className="flex flex-wrap items-end gap-3 text-xs">
          <div className="flex flex-col gap-1">
            <span className="font-medium text-gray-600 dark:text-gray-400">Thời gian bắt đầu</span>
            <DatePickerString value={startDate} onChange={(v) => setStartDate(v)} className="w-36" placeholder="(Tất cả)" allowClear />
          </div>
          <span className="pb-2 text-gray-400 font-bold">-</span>
          <div className="flex flex-col gap-1">
            <span className="font-medium text-gray-600 dark:text-gray-400">Thời gian kết thúc</span>
            <DatePickerString value={endDate} onChange={(v) => setEndDate(v)} className="w-36" placeholder="(Tất cả)" allowClear />
          </div>

          {/* Ca (chọn nhiều) */}
          <div className="flex flex-col gap-1 min-w-[170px] max-w-[280px]">
            <span className="font-medium text-gray-600 dark:text-gray-400">Ca</span>
            <Combobox items={shiftOpts.map((o) => o.label)} multiple value={selectedShifts} onValueChange={setSelectedShifts}>
              <ComboboxChips ref={shiftAnchorRef} className="min-h-9 bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 text-xs py-1">
                <ComboboxValue placeholder="Tất cả ca">
                  {selectedShifts.map((item) => (
                    <ComboboxChip key={item} className="text-xs py-0.5">
                      {item}
                    </ComboboxChip>
                  ))}
                </ComboboxValue>
                <ComboboxChipsInput placeholder={selectedShifts.length === 0 ? "Chọn ca..." : ""} className="text-xs" />
              </ComboboxChips>
              <ComboboxContent anchor={shiftAnchorRef} sideOffset={4} align="start">
                <ComboboxEmpty className="text-xs py-2 text-gray-400">Không tìm thấy ca</ComboboxEmpty>
                <ComboboxList>
                  {(item: string) => (
                    <ComboboxItem key={item} value={item} className="text-xs py-1.5">
                      {item}
                    </ComboboxItem>
                  )}
                </ComboboxList>
              </ComboboxContent>
            </Combobox>
          </div>

          {/* Tìm kiếm (chờ 350 ms sau khi ngừng gõ rồi mới hỏi máy chủ) */}
          <div className="flex-1 min-w-[220px] flex flex-col gap-1">
            <span className="font-medium text-transparent select-none">Tìm kiếm</span>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-gray-400" />
              <Input type="text" placeholder="Tìm kiếm" value={searchKeyword} onChange={(e) => setSearchKeyword(e.target.value)} className="h-9 text-xs pl-8 pr-3" />
            </div>
          </div>

          <FilterResetButton onReset={handleResetFilters} />
          {range.clamped && (
            <span className="pb-2 text-amber-700 dark:text-amber-400">
              Mỗi lần xem tối đa {MAX_LIST_DAYS} ngày — đang hiện {range.from.split("-").reverse().join("/")} → {range.to.split("-").reverse().join("/")}
            </span>
          )}
        </div>
      </div>

      {/* ══ BẢNG ═════════════════════════════════════════════════════════════════════════════════════════════ */}
      <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm overflow-hidden space-y-3 p-4">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 text-sm font-bold text-gray-900 dark:text-gray-100">
            <ClipboardList className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>{config.tableTitle}</span>
          </div>
          <Button variant="outline" size="sm" onClick={handleCopy} disabled={selectedIds.size === 0} title="Sao chép các dòng đang chọn thành dòng mới (mở biểu Tạo mới có sẵn nội dung)" className="h-8 text-xs gap-1.5 border-gray-300 text-blue-700 hover:bg-blue-50 font-bold">
            <Copy className="w-3.5 h-3.5" />
            Sao chép
          </Button>
        </div>
        <DeptEntryTable config={listConfig} data={rows} selection={selection} server={grid.server} />
      </div>
      </>
      )}

      {monthOpen && (
        <CoKhiMonthModal config={config} initialMonth={monthOpen.ym} focusMachine={monthOpen.machine} focusDay={monthOpen.day} onClose={() => setMonthOpen(null)}
          onSuccess={() => {
            void qc.invalidateQueries({ queryKey: ["deptEntries", config.slug] });
            setMonthViewKey((k) => k + 1);
          }}
        />
      )}
      {dayOpen && (
        <KhoanDayModal config={config} initialDate={dayOpen.date} focusMachine={dayOpen.machine} onClose={() => setDayOpen(null)} onSuccess={() => void grid.query.refetch()} />
      )}
      {modal && <DeptEntryFlatModal key={modal.nonce} config={modal.config} mode={modal.mode} seed={modal.seed} onClose={() => setModal(null)} onSuccess={handleSaved} />}
      {pickMonth && <MonthExportDialog title={config.name} initial={startDate} onClose={() => setPickMonth(false)} onConfirm={handleExportMonth} />}
      {ConfirmDialogComponent}
    </div>
  );
};

export default DeptEntryPage;
