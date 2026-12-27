import React, { useState, useMemo, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useDraftResume } from "@/lib/useDraft";
import { enteredByLabel, lockedReasonFor, rodaLabel } from "@/modules/dataentry/shared/constants";
import type { ApprovalStatus, MiningRecord } from "../types/thong-ke";
import {
  fetchExcavationReportById,
  fetchExcavationReportsByIds,
  fetchExcavationFuelReports,
  type PageResponse,
  mapReportResponseToDraft,
  fetchExcavationTripById,
  mapExcavationTripResponseToDraft,
  useBulkDeleteExcavationTripReportMutation,
  useBulkDeleteExcavationTripsMutation,
  importExcavationReports,
  exportExcavationReports,
  exportSelectedExcavationReports,
  type ExcavationReportResponse,
} from "@/modules/dataentry/services/excavationTripReportService";
import { useMiningDraftStore } from "@/modules/dataentry/store/useMiningDraftStore";
import { BatchEntryModal } from "@/modules/dataentry/components/BatchEntryModal.tsx";
import { MiningTripsDataTable } from "@/modules/dataentry/components/MiningTripsDataTable";
import { MiningFuelPanel, type MiningFuelPanelHandle } from "@/modules/dataentry/components/MiningFuelPanel";
import { EntryPageHeader } from "@/modules/dataentry/components/EntryPageHeader";
import { EntryActionBar } from "@/modules/dataentry/components/EntryActionBar";
import { EntryTabs, useEntryTab } from "@/modules/dataentry/quickproduction/EntryTabs";
import QuickProductionView from "@/modules/dataentry/quickproduction/QuickProductionView";
import { FilterResetButton } from "@/modules/dataentry/components/FilterResetButton";
import { useEntryPageLogic } from "@/modules/dataentry/hooks/useEntryPageLogic";
import { useMasterData } from "@/modules/dataentry/hooks/useMasterData";
import { useLiveQueryInvalidation } from "@/hooks/useLiveQueryInvalidation";
import { Input } from "@/components/ui/input";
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
import { DatePickerString } from "@/components/common/DatePickerString";
import { codeNameLabeler } from "@/modules/catalog/design/refLookup";
import { Search, Truck } from "lucide-react";
import { toast } from "sonner";
import { fullRange, MAX_LIST_DAYS } from "@/lib/utils";
import { useDebouncedValue, useServerGrid, type GridBase, type GridPage } from "@/modules/dataentry/shared/serverGrid";

export const MiningEntryPage: React.FC = () => {
  const [tab, setTab] = useEntryTab();
  const role = "ROLE_MINING";
  const shiftAnchorRef = useComboboxAnchor();
  const excavatorAnchorRef = useComboboxAnchor();

  // ── Filters state ────────────────────────────────────────────────────────
  // Mặc định = tháng hiện tại (trước đây cứng "2026-08-01".."2026-08-31" —
  // bản ghi nhập ở tháng khác "biến mất" khỏi danh sách mặc định, hiểu nhầm
  // thành lưu thất bại; sự cố thật ngày 2026-09-08). `useState` chỉ đọc giá
  // trị khởi tạo Ở LẦN RENDER ĐẦU, nên tháng không tự nhảy khi đồng hồ máy
  // khách sang ngày mới giữa phiên làm việc — người dùng tự đổi lại nếu cần
  // xem tháng khác.
  // 2026-12-01 (chủ dự án: "bộ lọc để hiện tất cả, không fix lọc thời gian theo tháng hiện tại"): mặc định TẤT CẢ (ô trống)
  // 2026-12-08 (chủ dự án: "Đổi như bảng lệnh. Đảm bảo luôn nhanh") THAY chốt trên: mặc định THÁNG HIỆN TẠI; ô trống = theo tháng của ô
  // còn lại; tối đa MAX_LIST_DAYS ngày một lần (máy chủ cũng chặn) — không còn tải toàn bộ lịch sử. Xem docs/PERFORMANCE_CONVENTIONS.md.
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const range = useMemo(() => fullRange(startDate, endDate), [startDate, endDate]);
  const [selectedShifts, setSelectedShifts] = useState<string[]>([]);
  const [selectedExcavators, setSelectedExcavators] = useState<string[]>([]);
  const [selectedPickupLocations, setSelectedPickupLocations] = useState<
    string[]
  >([]);
  const [selectedBenches, setSelectedBenches] = useState<string[]>([]);
  // 2026-11-30 (chủ dự án): thanh lọc = Thời gian, Ca, Máy xúc ("thay lọc số xe > máy xúc"), Tìm kiếm. Nơi chất tải /
  // Tầng xúc không còn trên thanh lọc (lọc theo cột ⋮ trên bảng); state giữ để xuất Excel không đổi.
  const [searchKeyword, setSearchKeyword] = useState("");

  const masterData = useMasterData();
  const {
    rawShifts = [],
    rawExcavators = [],
    // "Nơi chất tải" của Khai thác PHẢI dùng danh mục Pickup Point
    // (/api/pickup-points), KHÔNG PHẢI /api/locations — hai bảng tình cờ
    // trùng tên vài dòng (KX1..KX4) nhưng ID khác hẳn; backend xác thực
    // receivingLocationId qua pickupPointRepository (bug thật, vá 2026-09-08,
    // xem masterDataService.ts).
    rawPickupPoints = [],
  } = masterData;
  const excavatorFilterOptions = useMemo(
    () => Array.from(new Set(rawExcavators.map((e) => String(e.code || e.name || e.id)).filter(Boolean))).sort((a, b) => a.localeCompare(b, "vi", { numeric: true })),
    [rawExcavators],
  );
  // 2026-12-05 (chủ dự án: "combo box hiện mã-tên để chọn, sau khi chọn thì hiện mã"): danh sách "mã - tên", thẻ đã chọn hiện mã
  const excavatorLabel = useMemo(() => codeNameLabeler(rawExcavators), [rawExcavators]);

  // Map selected Shift names to Shift IDs for Backend API
  const shiftIds = useMemo(() => {
    if (selectedShifts.length === 0) return undefined;
    return rawShifts
      .filter((s) => {
        const rawName = String(s.name ?? "").trim();
        const cleanNum = rawName.replace(/^ca\s+/i, "").trim();
        return (
          selectedShifts.includes(rawName) ||
          selectedShifts.includes(cleanNum) ||
          selectedShifts.includes(`Ca ${cleanNum}`) ||
          selectedShifts.includes(String(s.id))
        );
      })
      .map((s) => s.id);
  }, [selectedShifts, rawShifts]);

  // Map selected Excavator codes/names to Device IDs for Backend API
  const excavatorIds = useMemo(() => {
    if (selectedExcavators.length === 0) return undefined;
    const ids: number[] = [];
    rawExcavators.forEach((e) => {
      if (
        (e.code && selectedExcavators.includes(e.code)) ||
        (e.name && selectedExcavators.includes(e.name))
      ) {
        ids.push(e.id);
      }
    });
    return ids.length > 0 ? ids : undefined;
  }, [selectedExcavators, rawExcavators]);

  // Map tên "Nơi chất tải" đã chọn sang Pickup Point ID cho Backend API
  const receivingLocationIds = useMemo(() => {
    if (selectedPickupLocations.length === 0) return undefined;
    const ids = rawPickupPoints
      .filter((l) => selectedPickupLocations.includes(String(l.name ?? "")))
      .map((l) => l.id);
    return ids.length > 0 ? ids : undefined;
  }, [selectedPickupLocations, rawPickupPoints]);

  // "Tầng xúc" là chuỗi tự do -> gửi thẳng giá trị
  const excavationFloors = useMemo(() => {
    return selectedBenches.length > 0 ? selectedBenches : undefined;
  }, [selectedBenches]);

  // ── Bảng PHÂN TRANG TẠI MÁY CHỦ (2026-12-08, chủ dự án: "Đổi như bảng lệnh. Đảm bảo luôn nhanh" → "Làm ngay") ─────────────
  // Trình duyệt chỉ tải ĐÚNG TRANG đang xem; lọc ⋮ theo cột, ô Tìm kiếm, sắp xếp, đếm tổng do máy chủ làm (TripGridService.java);
  // chữ từng ô cũng do máy chủ tính (`cells`). Trước đây tải cả khoảng ngày rồi lọc ở trình duyệt.
  const debouncedKeyword = useDebouncedValue(searchKeyword, 350);
  // Đang dùng bộ lọc của trang → bảng xếp SỚM → MUỘN (2026-12-05) — máy chủ xếp theo cờ này
  const pageFiltered =
    selectedShifts.length > 0 || selectedExcavators.length > 0 || selectedPickupLocations.length > 0 || selectedBenches.length > 0 || debouncedKeyword.trim() !== "";
  const gridBase = useMemo<GridBase>(
    () => ({
      fromDate: range.from,
      toDate: range.to,
      shiftIds,
      deviceIds: excavatorIds,
      receivingLocationIds,
      excavationFloors,
      q: debouncedKeyword,
      pageFiltered,
    }),
    [range.from, range.to, shiftIds, excavatorIds, receivingLocationIds, excavationFloors, debouncedKeyword, pageFiltered],
  );
  const tripGrid = useServerGrid<ExcavationReportResponse>({
    url: "/excavation-reports/grid/trips",
    valuesUrl: "/excavation-reports/grid/values",
    queryKey: ["excavationReports", "grid", "trips"],
    base: gridBase,
  });
  const refetch = () => tripGrid.query.refetch();
  // Đối chiếu yêu cầu chỉnh sửa (hoặc duyệt) 1 chuyến Khai thác thì trạng
  // thái ở đây phải tự cập nhật ngay — chủ dự án chốt 2026-09-10 (lượt 2),
  // trước đó chỉ áp cho màn Đối chiếu nên bên Khai thác phải tự tải lại
  // trang mới thấy yêu cầu sửa mới.
  useLiveQueryInvalidation([["excavationReports"]]);

  const bulkDeleteReportMutation = useBulkDeleteExcavationTripReportMutation();
  const bulkDeleteTripsMutation = useBulkDeleteExcavationTripsMutation();
  const { loadSessionsForEdit, initDrafts } = useMiningDraftStore();

  /** Dòng máy chủ → bản ghi bảng (giữ cách ghép cũ để Sửa / Xoá / Tải xuống dùng như trước) + chữ ô do máy chủ tính. */
  const tripRows = useMemo<MiningRecord[]>(() => {
    const page: GridPage<ExcavationReportResponse> | undefined = tripGrid.data;
    if (!page) return [];
    const reportById = new Map(page.reports.map((r) => [r.id, r]));
    const out: MiningRecord[] = [];
    for (const row of page.rows) {
      const report = row.reportId != null ? reportById.get(row.reportId) : undefined;
      const t = report?.trips?.find((x) => x.id === row.tripId);
      if (!report || !t) continue;
      out.push({ ...miningRecordOf(report, t, 0), id: row.id, canModify: row.canModify, cells: row.cells });
    }
    return out;
  }, [tripGrid.data]);

  const handleResetFilters = async () => {
    setStartDate("");
    setEndDate("");
    setSelectedShifts([]);
    setSelectedExcavators([]);
    setSelectedPickupLocations([]);
    setSelectedBenches([]);
    setSearchKeyword("");
    tripGrid.server.setColumnFilters([]);
    tripGrid.server.setSorting([]);
    await refetch();
    toast.info("Đã làm mới các bộ lọc!");
  };

  // Bộ lọc trạng thái dạng checkbox đã bỏ (2026-11-30) — giữ tham số cho bảng
  const [statusFilter, setStatusFilter] = useState<Set<ApprovalStatus>>(new Set());
  const statusCounts = { all: tripGrid.server.total, DRAFT: 0, APPROVED: 0, PENDING: 0, REVISION_REQUESTED: 0 };

  // ── Bảng BÁO NHIÊN LIỆU máy xúc (2026-12-15, chủ dự án: "hiện lại nhập nhiên liệu cho máy xúc", "nhập để dạng không bắt buộc") ──
  // MỖI PHIẾU MÁY XÚC MỘT DÒNG (kể cả phiếu chỉ có nhiên liệu). Lấy theo TRANG từ máy chủ (khoảng ngày bị chặn tối đa MAX_LIST_DAYS,
  // mới nhất trước, đã áp phạm vi dữ liệu) — không tải tất cả; quá FUEL_PAGE phiếu thì báo thu hẹp khoảng ngày.
  const fuelQuery = useQuery({
    queryKey: ["excavationReports", "fuel-list", range.from, range.to, shiftIds, excavatorIds],
    queryFn: async () => {
      const r = await fetchExcavationFuelReports({ fromDate: range.from, toDate: range.to, shiftIds, excavatorIds, page: 0, size: FUEL_PAGE });
      return r.data as PageResponse<ExcavationReportResponse>;
    },
    staleTime: 30_000,
    placeholderData: (prev) => prev,
  });
  const fuelRows = useMemo<MiningRecord[]>(() => {
    const kw = searchKeyword.trim().toLowerCase();
    return (fuelQuery.data?.content ?? [])
      .map((report): MiningRecord => {
        const d = new Date(report.reportDate);
        const ok = !isNaN(d.getTime());
        return {
          id: `fuel_${report.id}`,
          reportId: report.id,
          year: ok ? d.getFullYear() : undefined,
          month: ok ? d.getMonth() + 1 : undefined,
          day: ok ? d.getDate() : undefined,
          shift: report.shiftName || String(report.shiftId),
          mineCode: report.excavatorDeviceCode || report.excavatorDeviceName || String(report.excavatorDeviceId),
          excavatorManagementUnit: report.excavatorDeviceDepartmentName || "",
          initialFuel: report.fuelBeginning ?? undefined,
          receivedFuel: report.fuelReceived ?? undefined,
          finalFuel: report.fuelEnding ?? undefined,
          fuelConsumption: report.fuelUsed ?? (report.fuelBeginning ?? 0) + (report.fuelReceived ?? 0) - (report.fuelEnding ?? 0),
          departmentId: report.departmentId,
          departmentName: report.departmentName,
          createdAt: report.reportDate,
          // Người nhập NHIÊN LIỆU (khác người nhập chuyến — chủ dự án 2026-12-18)
          createdBy: enteredByLabel(report.fuelEnteredBySalaryCode, report.fuelEnteredByFullName),
          enteredBy: (() => {
            const t = (report.trips || []).find((x) => x.createdBySalaryCode || x.createdByFullName);
            return t ? enteredByLabel(t.createdBySalaryCode, t.createdByFullName) : "";
          })(),
        } as MiningRecord;
      })
      .filter((r) => !kw || `${r.mineCode} ${r.excavatorManagementUnit ?? ""}`.toLowerCase().includes(kw));
  }, [fuelQuery.data, searchKeyword]);
  const [fuelEntryOpen, setFuelEntryOpen] = useState(false);
  const fuelPanelRef = useRef<MiningFuelPanelHandle>(null);
  const [fuelSelCount, setFuelSelCount] = useState(0);

  // ── Common Entry Page Logic Hook
  const {
    isEntryModalOpen,
    entryModalMode,
    setIsEntryModalOpen,
    handleSaved,
    handleAddNew,
    handleEditSelected,
    handleEditRow,
    handleDeleteSelected,
    tripSelection,
    selectedCount,
    selectedTripRows,
    excel,
    ConfirmDialogComponent,
  } = useEntryPageLogic({
    title: "Khai thác",
    filePrefix: "bao-cao-khai-thac",
    startDate: range.from, // tải xuống theo đúng khoảng đang xem (không còn "tất cả")
    endDate: range.to,
    tripRows,
    fuelRows: [],
    fetchReportById: fetchExcavationReportById,
    fetchReportsByIds: fetchExcavationReportsByIds,
    mapReportResponseToDraft,
    fetchTripById: fetchExcavationTripById,
    mapTripResponseToDraft: mapExcavationTripResponseToDraft,
    bulkDeleteReport: bulkDeleteReportMutation.mutateAsync,
    bulkDeleteTrips: bulkDeleteTripsMutation.mutateAsync,
    refetch,
    importReports: importExcavationReports,
    exportReports: (params) =>
      exportExcavationReports({
        ...params,
        shiftIds,
        excavatorIds,
        receivingLocationIds,
        excavationFloors,
      }),
    exportSelectedReports: (params) => exportSelectedExcavationReports({ ...params, grid: tripGrid.req }), // hàng file = thứ tự bảng đang xem
    loadSessionsForEdit,
    initDrafts,
    deleteDialogTitle: "Xác nhận xóa bản ghi",
    deleteDialogDescription: (count) =>
      `Bạn có chắc chắn muốn xóa ${count} báo cáo đã chọn? Hành động này không thể hoàn tác.`,
  });
  // 2026-12-04: nút "Bản nháp" (góc phải) → mở lại form Tạo mới / nhiên liệu đang nhập dở
  useDraftResume((k) => k === "mining-flat-add", () => handleAddNew());
  useDraftResume((k) => k === "mining-fuel-add", () => setFuelEntryOpen(true));

  // 2026-11-30 (chủ dự án): BỎ nút "Báo chuyến" — lưu là vào Đối chiếu ngay, hai bên thấy số liệu của nhau ở trang Báo chuyến.

  // ════════════════════════════════════════════════════════════════════════
  // Chỉnh sửa / Xóa của bộ nút chung: tác động lên bảng đang chọn dòng (chọn ở cả hai bảng → bắt chọn một bảng cho khỏi nhầm)
  const sharedTarget = (verb: string): "trips" | "fuel" | null => {
    if (selectedCount > 0 && fuelSelCount > 0) {
      toast.error(`Đang chọn dòng ở cả hai bảng — chỉ chọn dòng ở một bảng rồi mới ${verb}.`);
      return null;
    }
    return fuelSelCount > 0 ? "fuel" : "trips"; // không chọn gì: để bảng báo chuyến báo "chưa chọn dòng" như cũ
  };
  const handleEditShared = () => {
    const t = sharedTarget("chỉnh sửa");
    if (t === "fuel") fuelPanelRef.current?.edit();
    else if (t === "trips") handleEditSelected();
  };
  const handleDeleteShared = () => {
    const t = sharedTarget("xóa");
    if (t === "fuel") fuelPanelRef.current?.remove();
    else if (t === "trips") handleDeleteSelected();
  };

  return (
    <div className="p-6 space-y-4 bg-slate-50/50 dark:bg-gray-950 min-h-screen">
      {/* ══ TOP HEADER BAR ═══════════════════════════════════════════════ */}
      <EntryPageHeader
        title="DANH SÁCH BÁO CHUYẾN CÔNG TRƯỜNG KHAI THÁC"
        subtitle="Quản lý và theo dõi danh sách chuyến xe xúc"
        onExport={excel.handleExportData}
        onAddNew={handleAddNew}
        onEdit={handleEditSelected}
        onDelete={handleDeleteSelected}
        lockedReason={lockedReasonFor(selectedTripRows, tripSelection.selectedIds)}
        selectedCount={selectedCount}
        isImporting={excel.isImporting}
        isExporting={excel.isExporting}
        hideActions
        // 2026-12-19 (chủ dự án: "cho hàng thêm mới lên trên cùng như các UI khác"): bộ nút chung của 2 bảng đặt ở đầu trang, ẩn khi xem Sản lượng.
        // Thêm mới / Tải lên / Tải xuống chọn bảng; Chỉnh sửa / Xóa theo bảng đang chọn dòng.
        actionsSlot={
          tab !== "bao-chuyen" ? undefined : (
            <EntryActionBar
              addActions={[
                { label: "Thêm mới báo chuyến", onClick: handleAddNew },
                { label: "Thêm mới báo nhiên liệu", onClick: () => setFuelEntryOpen(true) },
              ]}
              uploadActions={[
                { label: "Tải lên báo chuyến (Excel)", onClick: excel.triggerUpload },
                { label: "Tải lên báo nhiên liệu (Excel)", onClick: () => fuelPanelRef.current?.openUpload() },
              ]}
              exportActions={[
                { label: "Tải xuống báo chuyến (Danh sách đang chọn)", onClick: excel.handleExportData },
                { label: "Tải xuống báo chuyến (Tất cả)", onClick: excel.handleExportAll },
                { label: "Tải xuống báo nhiên liệu (Danh sách đang chọn)", onClick: () => fuelPanelRef.current?.download(false) },
                { label: "Tải xuống báo nhiên liệu (Tất cả)", onClick: () => fuelPanelRef.current?.download(true) },
              ]}
              onEdit={handleEditShared}
              onDelete={handleDeleteShared}
              selectedCount={selectedCount + fuelSelCount}
              isImporting={excel.isImporting}
              isExporting={excel.isExporting}
              lockedReason={selectedCount > 0 && fuelSelCount === 0 ? lockedReasonFor(selectedTripRows, tripSelection.selectedIds) : undefined}
              fileInputs={<input type="file" ref={excel.fileInputRef} accept=".xlsx,.xls" onChange={excel.handleDirectFileUpload} className="hidden" />}
            />
          )
        }
      />

      {/* 2026-12-06: 2 tab Báo chuyến | Sản lượng — Báo chuyến chỉ ẨN khi xem Sản lượng (giữ bộ lọc, vị trí cuộn) */}
      <EntryTabs value={tab} onChange={setTab} />
      {tab === "san-luong" && <QuickProductionView side="mining" />}
      {tab === "nhien-lieu" && <QuickProductionView key="fuel" side="miningFuel" />}
      <div className={tab !== "bao-chuyen" ? "hidden" : "space-y-6"}>

      {/* ══ FILTER BAR ═══════════════════════════════════════════════════ */}
      <div className="bg-white dark:bg-gray-900 p-4 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm">
        <div className="flex flex-wrap items-end gap-3 text-xs">
          {/* Thời gian bắt đầu */}
          <div className="flex flex-col gap-1">
            <span className="font-medium text-gray-600 dark:text-gray-400">
              Thời gian bắt đầu
            </span>
            <DatePickerString
              value={startDate}
              onChange={(v) => setStartDate(v)}
              className="w-36" placeholder="(Tất cả)" allowClear
            />
          </div>

          <span className="pb-2 text-gray-400 font-bold">-</span>

          {/* Thời gian kết thúc */}
          <div className="flex flex-col gap-1">
            <span className="font-medium text-gray-600 dark:text-gray-400">
              Thời gian kết thúc
            </span>
            <DatePickerString
              value={endDate}
              onChange={(v) => setEndDate(v)}
              className="w-36" placeholder="(Tất cả)" allowClear
            />
          </div>

          {/* Ca (Combobox Chọn nhiều) */}
          <div className="flex flex-col gap-1 min-w-[170px] max-w-[280px]">
            <span className="font-medium text-gray-600 dark:text-gray-400">
              Ca
            </span>
            <Combobox
              items={rawShifts.map((s) => s.name || String(s.id))}
              multiple
              value={selectedShifts}
              onValueChange={setSelectedShifts}
            >
              <ComboboxChips
                ref={shiftAnchorRef}
                className="min-h-9 bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 text-xs py-1"
              >
                <ComboboxValue placeholder="Tất cả ca">
                  {selectedShifts.map((item) => (
                    <ComboboxChip key={item} className="text-xs py-0.5">
                      {item}
                    </ComboboxChip>
                  ))}
                </ComboboxValue>
                <ComboboxChipsInput
                  placeholder={selectedShifts.length === 0 ? "Chọn ca..." : ""}
                  className="text-xs"
                />
              </ComboboxChips>
              <ComboboxContent
                anchor={shiftAnchorRef}
                sideOffset={4}
                align="start"
              >
                <ComboboxEmpty className="text-xs py-2 text-gray-400">
                  Không tìm thấy ca
                </ComboboxEmpty>
                <ComboboxList>
                  {(item) => (
                    <ComboboxItem
                      key={item}
                      value={item}
                      className="text-xs py-1.5"
                    >
                      {item}
                    </ComboboxItem>
                  )}
                </ComboboxList>
              </ComboboxContent>
            </Combobox>
          </div>

          {/* Máy xúc (Combobox Chọn nhiều) — 2026-11-30: thanh lọc Thời gian, Ca, Máy xúc, Tìm kiếm */}
          <div className="flex flex-col gap-1 min-w-[210px] max-w-[340px]">
            <span className="font-medium text-gray-600 dark:text-gray-400">
              Máy xúc
            </span>
            <Combobox
              items={excavatorFilterOptions}
              itemToStringLabel={excavatorLabel}
              multiple
              value={selectedExcavators}
              onValueChange={setSelectedExcavators}
            >
              <ComboboxChips
                ref={excavatorAnchorRef}
                className="min-h-9 bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 text-xs py-1"
              >
                <ComboboxValue placeholder="Tất cả máy xúc">
                  {selectedExcavators.map((item) => (
                    <ComboboxChip key={item} className="text-xs py-0.5">
                      {item}
                    </ComboboxChip>
                  ))}
                </ComboboxValue>
                <ComboboxChipsInput
                  placeholder={
                    selectedExcavators.length === 0 ? "Chọn máy xúc..." : ""
                  }
                  className="text-xs"
                />
              </ComboboxChips>
              <ComboboxContent
                anchor={excavatorAnchorRef}
                sideOffset={4}
                align="start"
              >
                <ComboboxEmpty className="text-xs py-2 text-gray-400">
                  Không tìm thấy máy xúc nào
                </ComboboxEmpty>
                <ComboboxList>
                  {(item: string) => (
                    <ComboboxItem
                      key={item}
                      value={item}
                      className="text-xs py-1.5"
                    >
                      {excavatorLabel(item)}
                    </ComboboxItem>
                  )}
                </ComboboxList>
              </ComboboxContent>
            </Combobox>
          </div>

          {/* Search Box */}
          <div className="flex-1 min-w-[220px] flex flex-col gap-1">
            <span className="font-medium text-transparent select-none">
              Tìm kiếm
            </span>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-gray-400" />
              <Input
                type="text"
                placeholder="Tìm kiếm"
                value={searchKeyword}
                onChange={(e) => setSearchKeyword(e.target.value)}
                className="h-9 text-xs pl-8 pr-3"
              />
            </div>
          </div>

          {/* Reset button */}
          <FilterResetButton onReset={handleResetFilters} />
          {range.clamped && (
            <span className="pb-2 text-amber-700 dark:text-amber-400">
              Mỗi lần xem tối đa {MAX_LIST_DAYS} ngày — đang hiện {range.from.split("-").reverse().join("/")} → {range.to.split("-").reverse().join("/")}
            </span>
          )}
        </div>
      </div>

      {/* ══ BẢNG: BẢNG BÁO CHUYẾN ══════════════════════════════════════ */}
      <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm overflow-hidden space-y-3 p-4">
        {/* Table Title */}
        <div className="flex items-center gap-2.5 text-sm font-bold text-gray-900 dark:text-gray-100">
          <Truck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          <span>BẢNG BÁO CHUYẾN</span>
        </div>

        {/* Table 1 Content using TanStack DataTable */}
        <MiningTripsDataTable
          data={tripRows}
          pageFiltered={pageFiltered}
          server={tripGrid.server}
          selection={tripSelection.store}
          onEditRow={handleEditRow}
          statusFilterValue={statusFilter}
          onStatusFilterChange={setStatusFilter}
          statusCounts={statusCounts}
        />
      </div>

      {/* ══ BẢNG: BẢNG BÁO NHIÊN LIỆU máy xúc (hiện lại 2026-12-15; đã bỏ 2026-12-04 rồi bật lại theo yêu cầu) ═════════════ */}
      <MiningFuelPanel
        ref={fuelPanelRef}
        onSelectedCountChange={setFuelSelCount}
        rows={fuelRows}
        total={fuelQuery.data?.totalElements ?? 0}
        pageSize={FUEL_PAGE}
        onChanged={() => { void fuelQuery.refetch(); void refetch(); }}
        addOpen={fuelEntryOpen}
        setAddOpen={setFuelEntryOpen}
      />
      </div>

      {/* Entry Modal */}
      <BatchEntryModal
        role={role}
        isOpen={isEntryModalOpen}
        mode={entryModalMode}
        onClose={() => setIsEntryModalOpen(false)}
        onSuccess={handleSaved}
      />

      {ConfirmDialogComponent}
    </div>
  );
};

/** Số phiếu nhiên liệu tải mỗi lần (mới nhất trước). */
const FUEL_PAGE = 300;

/** Một chuyến (phiếu + chuyến) → bản ghi bảng Khai thác — cách ghép giữ nguyên như trước (2026-12-08 tách ra cho bảng máy chủ). */
function miningRecordOf(
  report: ExcavationReportResponse,
  t: NonNullable<ExcavationReportResponse["trips"]>[number],
  tIdx: number,
): MiningRecord {
  const d = new Date(report.reportDate);
  const year = !isNaN(d.getTime()) ? d.getFullYear() : undefined;
  const m = !isNaN(d.getTime()) ? d.getMonth() + 1 : undefined;
  const day = !isNaN(d.getTime()) ? d.getDate() : undefined;
  return {
    id: t.id ? `trip_${t.id}` : `rep_${report.id}_trip_${tIdx}`,
    reportId: report.id,
    tripId: t.id,
    status: t.status || "PENDING",
    note: t.note,
    year,
    month: m,
    day: day,
    shift: report.shiftName || String(report.shiftId),
    mineCode:
      report.excavatorDeviceCode ||
      report.excavatorDeviceName ||
      String(report.excavatorDeviceId),
    excavationBench: report.excavationFloor || "",
    // 2026-11-30: phiếu mới không có Nơi chất tải / Số thẻ lương → để trống (trước đây hiện chữ "null")
    pickupLocation: report.receivingLocationName || "",
    classificationName: t.classificationName || "",
    excavationAreaName: t.excavationAreaCode || t.excavationAreaName || "",
    receivingPointName: t.receivingPointCode || t.receivingPointName || "",
    unloadingPointName: t.unloadingPointCode || t.unloadingPointName || "",
    // 2026-11-30 (chủ dự án: "ở bảng thì hiện mã"): mã để hiển thị trên bảng
    classificationCode: t.classificationCode || "",
    cargoTypeCode: t.cargoTypeCode || "",
    excavationAreaCode: t.excavationAreaCode || "",
    unloadingPointCode: t.unloadingPointCode || "",
    metrics: t.metrics ?? undefined,
    surveyFactor: t.surveyFactor ?? undefined,
    surveyFactorSoil: t.surveyFactorSoil ?? undefined,
    surveyFactorMud: t.surveyFactorMud ?? undefined,
    transportVehicleNo:
      t.vehicleCode ||
      t.vehicleName ||
      (t.vehicleId ? String(t.vehicleId) : "") ||
      report.vehicleCode ||
      report.vehicleName ||
      "",
    vehicleNo:
      t.vehicleCode ||
      t.vehicleName ||
      (t.vehicleId ? String(t.vehicleId) : "") ||
      report.vehicleCode ||
      report.vehicleName ||
      "",
    vehicleType:
      t.vehicleCategoryName || report.vehicleCategoryName || "",
    vehicleManagementUnit:
      t.vehicleDepartmentName || report.vehicleDepartmentName || "",
    excavatorManagementUnit: report.excavatorDeviceDepartmentName || "", // ĐVQL máy (2026-12-03)
    excavatorManagementUnitCode: report.excavatorDeviceDepartmentCode || "",
    deductionAmount: t.deductionAmount ?? null, // Trừ vơi (2026-12-05)
    tripCount: t.tripCount || 1,
    material: t.cargoTypeCode || t.cargoTypeName || String(t.cargoTypeId),
    loadStatus:
      t.loadLevelType === "OTHER"
        ? t.loadLevelCustomValue || "Khác"
        : t.loadLevelType === "RODA_2_3"
          ? rodaLabel(t.loadLevelCustomValue)
          : "Đủ tải",
    // nhiên liệu được phép để trống (null) — hiển thị trống, tính NL sử dụng coi trống là 0
    initialFuel: report.fuelBeginning ?? undefined,
    receivedFuel: report.fuelReceived ?? undefined,
    finalFuel: report.fuelEnding ?? undefined,
    fuelConsumption:
      report.fuelUsed ??
      (report.fuelBeginning ?? 0) + (report.fuelReceived ?? 0) - (report.fuelEnding ?? 0),
    operatorBadgeNo: report.employeeSalaryCode || "",
    operatorName: report.employeeFullName || "",
    operatorUnit: report.employeeDepartmentName || "",
    departmentId: report.departmentId,
    departmentName: report.departmentName,
    createdAt: report.reportDate,
    enteredBy: enteredByLabel(t.createdBySalaryCode, t.createdByFullName), // Người nhập chuyến (2026-12-03)
    canModify: t.canModify !== false,
  };
}
