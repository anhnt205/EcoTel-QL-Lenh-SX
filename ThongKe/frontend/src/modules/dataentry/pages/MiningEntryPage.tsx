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
  type ExcavationReportResponse,
} from "@/modules/dataentry/services/excavationTripReportService";
import { useMiningDraftStore } from "@/modules/dataentry/store/useMiningDraftStore";
import { BatchEntryModal } from "@/modules/dataentry/components/BatchEntryModal.tsx";
import { MiningTripsDataTable } from "@/modules/dataentry/components/MiningTripsDataTable";
import { MiningFuelDataTable } from "@/modules/dataentry/components/MiningFuelDataTable";
import { EntryPageHeader } from "@/modules/dataentry/components/EntryPageHeader";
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
import { Search, Truck, Fuel, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MiningFuelEntryModal } from "@/modules/dataentry/components/MiningFuelEntryModal";
import { toast } from "sonner";
import { apiFromDate, apiToDate } from "@/lib/utils";

export const MiningEntryPage: React.FC = () => {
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
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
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
    fromDate: apiFromDate(startDate),
    toDate: apiToDate(endDate),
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

      // Keyword search (vehicle, excavator, badge, operator name)
      if (searchKeyword.trim()) {
        const kw = searchKeyword.toLowerCase();
        const vehicle = (r.transportVehicleNo || "").toLowerCase();
        const excavator = (r.mineCode || "").toLowerCase();
        const badge = (r.operatorBadgeNo || "").toLowerCase();
        const name = (r.operatorName || "").toLowerCase();
        const unit = (r.operatorUnit || "").toLowerCase();
        if (
          !vehicle.includes(kw) &&
          !excavator.includes(kw) &&
          !badge.includes(kw) &&
          !name.includes(kw) &&
          !unit.includes(kw)
        ) {
          return false;
        }
      }

      return true;
    });
  }, [
    records,
    startDate,
    endDate,
    searchKeyword,
  ]);
  // Reset filters
  const handleResetFilters = async () => {
    setStartDate("");
    setEndDate("");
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

  // ── Table 2 Data: Báo nhiên liệu ──────────────────────────────────────────
  // 2026-12-04 (chủ dự án: "Nhiên liệu của khai thác sẽ báo riêng nhé"): MỖI PHIẾU MÁY XÚC MỘT DÒNG, kể cả phiếu chỉ có nhiên liệu
  // (chưa báo chuyến) — trước đây dựng từ chuyến nên phiếu không có chuyến không hiện.
  const fuelRows = useMemo<MiningRecord[]>(() => {
    const kw = searchKeyword.trim().toLowerCase();
    return reportsList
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
          operatorBadgeNo: report.employeeSalaryCode || "",
          operatorName: report.employeeFullName || "",
          operatorUnit: report.employeeDepartmentName || "",
          departmentId: report.departmentId,
          departmentName: report.departmentName,
          createdAt: report.reportDate,
          enteredBy: (() => {
            const t = (report.trips || []).find((x) => x.createdBySalaryCode || x.createdByFullName);
            return t ? enteredByLabel(t.createdBySalaryCode, t.createdByFullName) : "";
          })(),
        } as MiningRecord;
      })
      .filter((r) => {
        if (r.month && r.day) {
          const ds = `${r.year}-${String(r.month).padStart(2, "0")}-${String(r.day).padStart(2, "0")}`;
          if (startDate && ds < startDate) return false;
          if (endDate && ds > endDate) return false;
        }
        if (kw) {
          const hay = `${r.mineCode} ${r.operatorBadgeNo} ${r.operatorName} ${r.operatorUnit}`.toLowerCase();
          if (!hay.includes(kw)) return false;
        }
        return true;
      });
  }, [reportsList, startDate, endDate, searchKeyword]);
  const [fuelEntryOpen, setFuelEntryOpen] = useState(false);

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
    fuelSelection,
    selectedCount,
    excel,
    ConfirmDialogComponent,
  } = useEntryPageLogic({
    title: "Khai thác",
    filePrefix: "bao-cao-khai-thac",
    startDate,
    endDate,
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
  return (
    <div className="p-6 space-y-6 bg-slate-50/50 dark:bg-gray-950 min-h-screen">
      {/* ══ TOP HEADER BAR ═══════════════════════════════════════════════ */}
      <EntryPageHeader
        title="DANH SÁCH BÁO CHUYẾN CÔNG TRƯỜNG KHAI THÁC"
        subtitle="Quản lý và theo dõi danh sách chuyến xe xúc và nhiên liệu"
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
      />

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

          {/* Search Box */}
          <div className="flex-1 min-w-[220px] flex flex-col gap-1">
            <span className="font-medium text-transparent select-none">
              Tìm kiếm
            </span>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-gray-400" />
              <Input
                type="text"
                placeholder="Tìm kiếm máy xúc, số xe, người vận hành..."
                value={searchKeyword}
                onChange={(e) => setSearchKeyword(e.target.value)}
                className="h-9 text-xs pl-8 pr-3"
              />
            </div>
          </div>

          {/* Reset button */}
          <FilterResetButton onReset={handleResetFilters} />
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
          selectedIds={tripSelection.selectedIds}
          onToggleSelectAll={tripSelection.toggleSelectAll}
          onToggleSelectRow={tripSelection.toggleSelect}
          onEditRow={handleEditRow}
          statusFilterValue={statusFilter}
          onStatusFilterChange={setStatusFilter}
          statusCounts={statusCounts}
        />
      </div>

      {/* ══ BẢNG: BẢNG BÁO NHIÊN LIỆU ═════════════════════════════════ */}
      <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm overflow-hidden space-y-3 p-4">
        {/* Table Title */}
        <div className="flex items-center gap-2 text-sm font-bold text-gray-900 dark:text-gray-100">
          <Fuel className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          <span>BẢNG BÁO NHIÊN LIỆU</span>
          {/* 2026-12-04: nhiên liệu Khai thác báo RIÊNG */}
          <Button size="sm" onClick={() => setFuelEntryOpen(true)} className="ml-auto h-8 gap-1.5 bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700">
            <Plus className="h-4 w-4" /> Thêm mới
          </Button>
        </div>

        {/* Table 2 Content using TanStack DataTable */}
        <MiningFuelDataTable
          data={fuelRows}
          selectedIds={fuelSelection.selectedIds}
          onToggleSelectAll={fuelSelection.toggleSelectAll}
          onToggleSelectRow={fuelSelection.toggleSelect}
        />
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

      <MiningFuelEntryModal open={fuelEntryOpen} onClose={() => setFuelEntryOpen(false)} onSaved={() => refetch()} />

      {ConfirmDialogComponent}
    </div>
  );
};
