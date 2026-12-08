import React, { useState, useMemo } from "react";
import { useDraftResume } from "@/lib/useDraft";
import { enteredByLabel, lockedReasonFor, rodaLabel, sortTripsDayDescEntryAsc } from "@/modules/dataentry/shared/constants";
import type { ApprovalStatus, MiningRecord } from "../types/thong-ke";
import {
  useExcavationReportsQuery,
  fetchExcavationReportById,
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
import { EntryPageHeader } from "@/modules/dataentry/components/EntryPageHeader";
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
import { boundedRange, currentMonthRange, MAX_LIST_DAYS } from "@/lib/utils";
import { rowSearchText } from "@/components/table/rowSearchText";
import { getMiningTripsColumns } from "@/modules/dataentry/columns/miningTripsColumns";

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
  const [startDate, setStartDate] = useState(() => currentMonthRange().from);
  const [endDate, setEndDate] = useState(() => currentMonthRange().to);
  const range = useMemo(() => boundedRange(startDate, endDate), [startDate, endDate]);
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

  // ── Query Backend API ───────────────────────────────────────────────────
  const { data: apiResponse, refetch } = useExcavationReportsQuery({
    fromDate: range.from,
    toDate: range.to,
    shiftIds,
    excavatorIds,
    receivingLocationIds,
    excavationFloors,
  });
  // Đối chiếu yêu cầu chỉnh sửa (hoặc duyệt) 1 chuyến Khai thác thì trạng
  // thái ở đây phải tự cập nhật ngay — chủ dự án chốt 2026-09-10 (lượt 2),
  // trước đó chỉ áp cho màn Đối chiếu nên bên Khai thác phải tự tải lại
  // trang mới thấy yêu cầu sửa mới.
  useLiveQueryInvalidation([["excavationReports"]]);

  const bulkDeleteReportMutation = useBulkDeleteExcavationTripReportMutation();
  const bulkDeleteTripsMutation = useBulkDeleteExcavationTripsMutation();
  const { loadSessionsForEdit, initDrafts } = useMiningDraftStore();

  const reportsList = useMemo<ExcavationReportResponse[]>(() => {
    const raw = apiResponse?.data;
    if (!raw) return [];
    if (Array.isArray(raw)) return raw;
    return raw.content || [];
  }, [apiResponse]);

  // Convert ExcavationReportResponse items to MiningRecord format for table display
  const records = useMemo<MiningRecord[]>(() => {
    if (!reportsList || reportsList.length === 0) return [];
    const list: MiningRecord[] = [];
    reportsList.forEach((report) => {
      const d = new Date(report.reportDate);
      const year = !isNaN(d.getTime()) ? d.getFullYear() : undefined;
      const m = !isNaN(d.getTime()) ? d.getMonth() + 1 : undefined;
      const day = !isNaN(d.getTime()) ? d.getDate() : undefined;
      (report.trips || []).forEach((t, tIdx) => {
        list.push({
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
          excavationAreaName: t.excavationAreaName || "",
          receivingPointName: t.receivingPointCode || t.receivingPointName || "",
          unloadingPointName: t.unloadingPointName || "",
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
          material: t.cargoTypeName || String(t.cargoTypeId),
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
        });
      });
    });
    return list;
  }, [reportsList]);


  // Cột của bảng chuyến Khai thác — chỉ để lấy chữ hiển thị cho ô tìm kiếm
  const searchColumns = useMemo(() => {
    const noop = () => {};
    return getMiningTripsColumns(new Set(), noop, noop, noop);
  }, []);

  // ── Filtered Records ─────────────────────────────────────────────────────
  const filteredRecords = useMemo(() => {
    // Ca, Máy xúc, Nơi chất tải, Tầng xúc đều đã lọc ở Backend — chỉ còn lọc
    // theo khoảng ngày (an toàn) và tìm kiếm từ khoá ở client.
    return records.filter((r) => {
      // Date filter
      if (r.month && r.day) {
        const rYear = r.year || new Date().getFullYear();
        const rDateStr = `${rYear}-${String(r.month).padStart(2, "0")}-${String(r.day).padStart(2, "0")}`;
        if (startDate && rDateStr < startDate) return false;
        if (endDate && rDateStr > endDate) return false;
      }

      // Tìm kiếm: theo MỌI cột của bảng chuyến (2026-12-05: "ô tìm kiếm nào cũng cho tìm theo các trường ở bảng nhé"), cộng
      // các trường cũ (thẻ lương, nhân viên, đơn vị) để không mất kết quả trước đây vẫn tìm được
      if (searchKeyword.trim()) {
        const kw = searchKeyword.trim().toLowerCase();
        const extra = [r.operatorBadgeNo, r.operatorName, r.operatorUnit].join(" | ").toLowerCase();
        if (!rowSearchText(searchColumns, r).includes(kw) && !extra.includes(kw)) return false;
      }

      return true;
    });
  }, [
    records,
    startDate,
    endDate,
    searchKeyword,
    searchColumns,
  ]);
  // Reset filters
  const handleResetFilters = async () => {
    setStartDate(currentMonthRange().from);
    setEndDate(currentMonthRange().to);
    setSelectedShifts([]);
    setSelectedExcavators([]);
    setSelectedPickupLocations([]);
    setSelectedBenches([]);
    setSearchKeyword("");
    await refetch();
    toast.info("Đã làm mới các bộ lọc!");
  };

  // ── Table 1 Data: Báo chuyến ──────────────────────────────────────────────
  // 2026-12-04 (chủ dự án: "nhập liệu thứ tự như thế này thì ở bảng view giữ nguyên như thế" → chọn "Ngày mới trước, trong ngày theo
  // thứ tự nhập"): ngày giảm dần; cùng ngày theo mã chuyến tăng dần (= thứ tự lưu, đúng thứ tự dòng lúc nhập). Trước đây theo phiếu
  // mới nhất trước nên các dòng bị đảo.
  const tripRows = useMemo(() => sortTripsDayDescEntryAsc(filteredRecords), [filteredRecords]);
  // Đang dùng bộ lọc của trang → bảng xếp SỚM → MUỘN (2026-12-05: "để mới nhất lên nhé, khi lọc thì xếp thứ tự từ sớm đến muộn").
  // Khoảng ngày không tính là lọc (luôn có). Lọc theo cột ở tiêu đề bảng: xem useFilteredOrder.
  const pageFiltered =
    selectedShifts.length > 0 || selectedExcavators.length > 0 || selectedPickupLocations.length > 0 || selectedBenches.length > 0 || searchKeyword.trim() !== "";

  // Bộ lọc trạng thái dạng checkbox (Tất cả/Đã gửi/Chờ duyệt/Cần sửa) — chỉ
  // lọc phần HIỂN THỊ của Bảng báo chuyến, không đụng gì tới selection
  // (tripSelection vẫn giữ nguyên toàn bộ tripRows như trước). Set rỗng =
  // đang xem "Tất cả".
  const [statusFilter, setStatusFilter] = useState<Set<ApprovalStatus>>(
    new Set(),
  );
  const displayedTripRows = useMemo(() => {
    if (statusFilter.size === 0) return tripRows;
    return tripRows.filter((r) =>
      statusFilter.has((r.status || "PENDING") as ApprovalStatus),
    );
  }, [tripRows, statusFilter]);

  // Đếm theo trạng thái từ TOÀN BỘ tripRows (không phải displayedTripRows đã
  // lọc) — để số đếm cạnh mỗi nhãn luôn ổn định, không co lại khi đang lọc.
  const statusCounts = useMemo(() => {
    const counts = { all: tripRows.length, DRAFT: 0, APPROVED: 0, PENDING: 0, REVISION_REQUESTED: 0 };
    tripRows.forEach((r) => {
      const status = (r.status || "PENDING") as ApprovalStatus;
      counts[status] = (counts[status] ?? 0) + 1;
    });
    return counts;
  }, [tripRows]);

  // 2026-12-04 (chủ dự án: "bỏ bảng nhiên liệu của nhập liệu khai thác"): BỎ bảng Báo nhiên liệu → không còn dòng nhiên liệu để chọn.
  const fuelRows = useMemo<MiningRecord[]>(() => [], []);

  // ── Common Entry Page Logic Hook
  const {
    isEntryModalOpen,
    entryModalMode,
    setIsEntryModalOpen,
    handleAddNew,
    handleEditSelected,
    handleEditRow,
    handleDeleteSelected,
    tripSelection,
    selectedCount,
    excel,
    ConfirmDialogComponent,
  } = useEntryPageLogic({
    title: "Khai thác",
    filePrefix: "bao-cao-khai-thac",
    startDate: range.from, // tải xuống theo đúng khoảng đang xem (không còn "tất cả")
    endDate: range.to,
    tripRows,
    fuelRows,
    fetchReportById: fetchExcavationReportById,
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
    exportSelectedReports: exportSelectedExcavationReports,
    loadSessionsForEdit,
    initDrafts,
    deleteDialogTitle: "Xác nhận xóa bản ghi",
    deleteDialogDescription: (count) =>
      `Bạn có chắc chắn muốn xóa ${count} báo cáo đã chọn? Hành động này không thể hoàn tác.`,
  });
  // 2026-12-04: nút "Bản nháp" (góc phải) → mở lại form Tạo mới / nhiên liệu đang nhập dở
  useDraftResume((k) => k === "mining-flat-add", () => handleAddNew());

  // 2026-11-30 (chủ dự án): BỎ nút "Báo chuyến" — lưu là vào Đối chiếu ngay, hai bên thấy số liệu của nhau ở trang Báo chuyến.

  // ════════════════════════════════════════════════════════════════════════
  return (
    <div className="p-6 space-y-4 bg-slate-50/50 dark:bg-gray-950 min-h-screen">
      {/* ══ TOP HEADER BAR ═══════════════════════════════════════════════ */}
      <EntryPageHeader
        title="DANH SÁCH BÁO CHUYẾN CÔNG TRƯỜNG KHAI THÁC"
        subtitle="Quản lý và theo dõi danh sách chuyến xe xúc"
        fileInputRef={excel.fileInputRef}
        onFileInputChange={excel.handleDirectFileUpload}
        onUpload={excel.triggerUpload}
        onExport={excel.handleExportData}
        onAddNew={handleAddNew}
        onEdit={handleEditSelected}
        onDelete={handleDeleteSelected}
        lockedReason={lockedReasonFor(tripRows, tripSelection.selectedIds)}
        selectedCount={selectedCount}
        isImporting={excel.isImporting}
        isExporting={excel.isExporting}
        hideActions={tab === "san-luong"}
      />

      {/* 2026-12-06: 2 tab Báo chuyến | Sản lượng — Báo chuyến chỉ ẨN khi xem Sản lượng (giữ bộ lọc, vị trí cuộn) */}
      <EntryTabs value={tab} onChange={setTab} />
      {tab === "san-luong" && <QuickProductionView side="mining" />}
      <div className={tab === "san-luong" ? "hidden" : "space-y-6"}>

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
              className="w-36"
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
              className="w-36"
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
          data={displayedTripRows}
          pageFiltered={pageFiltered}
          selectedIds={tripSelection.selectedIds}
          onToggleSelectAll={tripSelection.toggleSelectAll}
          onToggleSelectRow={tripSelection.toggleSelect}
          onEditRow={handleEditRow}
          statusFilterValue={statusFilter}
          onStatusFilterChange={setStatusFilter}
          statusCounts={statusCounts}
        />
      </div>

      {/* 2026-12-04 (chủ dự án: "bỏ bảng nhiên liệu của nhập liệu khai thác"): BỎ "BẢNG BÁO NHIÊN LIỆU" + nút Thêm mới nhiên liệu
          (#396). Dữ liệu nhiên liệu đã lưu trên phiếu KHÔNG bị xoá; MiningFuelDataTable / MiningFuelEntryModal giữ lại file, chỉ
          không dùng — muốn bật lại thì gắn lại ở đây. */}
      </div>

      {/* Entry Modal */}
      <BatchEntryModal
        role={role}
        isOpen={isEntryModalOpen}
        mode={entryModalMode}
        onClose={() => setIsEntryModalOpen(false)}
        onSuccess={() => {
          refetch();
          setIsEntryModalOpen(false);
        }}
      />

      {ConfirmDialogComponent}
    </div>
  );
};
