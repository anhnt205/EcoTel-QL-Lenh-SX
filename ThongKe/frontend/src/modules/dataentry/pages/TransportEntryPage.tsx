import React, { useState, useMemo } from "react";
import { useDraftResume } from "@/lib/useDraft";
import { enteredByLabel, lockedReasonFor, rodaLabel } from "@/modules/dataentry/shared/constants";
import type {
  ApprovalStatus,
  TransportRecord,
} from "@/modules/dataentry/types/thong-ke";
import {
  fetchTransportReportById,
  fetchTransportReportsByIds,
  mapReportResponseToDraft,
  fetchTransportTripById,
  mapTransportTripResponseToDraft,
  useBulkDeleteTransportReportMutation,
  useBulkClearTransportFuelMutation,
  useBulkDeleteTransportTripsMutation,
  importTransportReports,
  exportTransportReports,
  exportSelectedTransportReports,
  type TransportReportResponse,
} from "@/modules/dataentry/services/transportTripReportService";
import { useTransportDraftStore } from "@/modules/dataentry/store/useTransportDraftStore";
import { isOutsourcedTransport, transportApi, transportKey } from "@/modules/dataentry/shared/transportChannel";
import { BatchEntryModal } from "@/modules/dataentry/components/BatchEntryModal.tsx";
import { TransportTripsDataTable } from "@/modules/dataentry/components/TransportTripsDataTable";
import { TransportFuelDataTable } from "@/modules/dataentry/components/TransportFuelDataTable";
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
import { Search, Truck, Fuel } from "lucide-react";
import { toast } from "sonner";
import { fullRange, MAX_LIST_DAYS } from "@/lib/utils";
import { useDebouncedValue, useServerGrid, type GridBase, type GridPage } from "@/modules/dataentry/shared/serverGrid";

export const TransportEntryPage: React.FC = () => {
  const [entryTab, setTab] = useEntryTab();
  // Màn Thuê ngoài: chỉ nhập Báo chuyến (+ nhiên liệu theo phiếu) — không có tab Sản lượng / Nhiên liệu vì số chưa tính vào đâu (2026-12-28)
  const outsourced = isOutsourcedTransport();
  const tab = outsourced ? "bao-chuyen" : entryTab;
  const api = transportApi();
  const role = "ROLE_TRANSPORT";
  const shiftAnchorRef = useComboboxAnchor();
  const vehicleAnchorRef = useComboboxAnchor();

  // ── Main Top Filters ─────────────────────────────────────────────────────
  // Mặc định = tháng hiện tại (trước đây cứng "2026-08-01".."2026-08-31" —
  // bản ghi nhập ở tháng khác "biến mất" khỏi danh sách mặc định, hiểu nhầm
  // thành lưu thất bại — cùng lỗi vừa gặp thật ở màn Khai thác, 2026-09-08).
  // `useState` chỉ đọc giá trị khởi tạo ở lần render đầu, nên tháng không tự
  // nhảy khi đồng hồ máy khách sang ngày mới giữa phiên làm việc.
  // 2026-12-01 (chủ dự án: "bộ lọc để hiện tất cả, không fix lọc thời gian theo tháng hiện tại"): mặc định TẤT CẢ (ô trống)
  // 2026-12-08 (chủ dự án: "Đổi như bảng lệnh. Đảm bảo luôn nhanh") THAY chốt trên: mặc định THÁNG HIỆN TẠI; ô trống = theo tháng của ô
  // còn lại; tối đa MAX_LIST_DAYS ngày một lần (máy chủ cũng chặn) — không còn tải toàn bộ lịch sử. Xem docs/PERFORMANCE_CONVENTIONS.md.
  const [startDate, setStartDate] = useState(() => new URLSearchParams(window.location.search).get("from") ?? ""); // ?from=&to=&q= từ nút Sửa của Đối chiếu Vận tải ↔ Sàng tuyển
  const [endDate, setEndDate] = useState(() => new URLSearchParams(window.location.search).get("to") ?? "");
  const range = useMemo(() => fullRange(startDate, endDate), [startDate, endDate]);
  const [selectedShifts, setSelectedShifts] = useState<string[]>([]);
  const [selectedVehicles, setSelectedVehicles] = useState<string[]>([]);
  const [searchKeyword, setSearchKeyword] = useState(() => new URLSearchParams(window.location.search).get("q") ?? "");

  const masterData = useMasterData();
  const { rawShifts = [], rawVehicles = [] } = masterData;
  // 2026-12-05 (chủ dự án: "combo box hiện mã-tên để chọn, sau khi chọn thì hiện mã"): bộ lọc Số xe chọn theo MÃ xe (trước: tên),
  // danh sách hiện "mã - tên", thẻ đã chọn hiện mã. `deviceIds` khớp cả mã lẫn tên nên lọc không đổi.
  const vehicleFilterItems = useMemo(
    () => Array.from(new Set(rawVehicles.map((v) => String(v.code || v.name || v.id)).filter(Boolean))),
    [rawVehicles],
  );
  const vehicleLabel = useMemo(() => codeNameLabeler(rawVehicles), [rawVehicles]);

  const shiftIds = useMemo(() => {
    if (!selectedShifts.length) return;

    return rawShifts
        .filter(({ name, id }) => {
          const rawName = String(name ?? "").trim();
          const cleanNum = rawName.replace(/^ca\s+/i, "").trim();

          return [rawName, cleanNum, `Ca ${cleanNum}`, String(id)]
              .some((val) => selectedShifts.includes(val));
        })
        .map((s) => s.id);
  }, [selectedShifts, rawShifts]);

  const deviceIds = useMemo(() => {
    if (!selectedVehicles.length) return;

    const ids = rawVehicles
        .filter(({ code, vehicleNumber, name }) =>
            [code, vehicleNumber, name].some((val) =>
                val ? selectedVehicles.includes(val) : false
            )
        )
        .map((v) => v.id);

    return ids.length ? ids : undefined;
  }, [selectedVehicles, rawVehicles]);


  // ── Bảng PHÂN TRANG TẠI MÁY CHỦ (2026-12-08, chủ dự án: "Đổi như bảng lệnh. Đảm bảo luôn nhanh" → "Làm ngay") ─────────────
  // Trình duyệt chỉ tải ĐÚNG TRANG đang xem; lọc ⋮ theo cột, ô Tìm kiếm, sắp xếp, đếm tổng, gom bảng nhiên liệu đều do máy chủ làm
  // (TripGridService.java) — chữ từng ô cũng do máy chủ tính (`cells`). Trước đây tải cả khoảng ngày rồi lọc ở trình duyệt.
  const debouncedKeyword = useDebouncedValue(searchKeyword, 350);
  // Đang dùng bộ lọc của trang (ca, số xe, từ khoá) → 2 bảng xếp SỚM → MUỘN (2026-12-05) — máy chủ xếp theo cờ này
  const pageFiltered = selectedShifts.length > 0 || selectedVehicles.length > 0 || debouncedKeyword.trim() !== "";
  const gridBase = useMemo<GridBase>(
    () => ({ fromDate: range.from, toDate: range.to, shiftIds, deviceIds, q: debouncedKeyword, pageFiltered }),
    [range.from, range.to, shiftIds, deviceIds, debouncedKeyword, pageFiltered],
  );
  const tripGrid = useServerGrid<TransportReportResponse>({
    url: `${api}/grid/trips`,
    valuesUrl: `${api}/grid/values?table=trips`,
    queryKey: ["transportReports", "grid", "trips", api],
    base: gridBase,
  });
  const fuelGrid = useServerGrid<TransportReportResponse>({
    url: `${api}/grid/fuel`,
    valuesUrl: `${api}/grid/values?table=fuel`,
    queryKey: ["transportReports", "grid", "fuel", api],
    base: gridBase,
  });
  const refetch = () => Promise.all([tripGrid.query.refetch(), fuelGrid.query.refetch()]);
  // Đối chiếu yêu cầu chỉnh sửa (hoặc duyệt) 1 chuyến Vận tải thì trạng thái
  // ở đây phải tự cập nhật ngay — chủ dự án chốt 2026-09-10 (lượt 2), trước
  // đó chỉ áp cho màn Đối chiếu nên bên Vận tải phải tự tải lại trang mới
  // thấy yêu cầu sửa mới.
  useLiveQueryInvalidation([["transportReports"]]);

  const bulkDeleteReportMutation = useBulkDeleteTransportReportMutation();
  const clearFuelMutation = useBulkClearTransportFuelMutation();
  const bulkDeleteTripsMutation = useBulkDeleteTransportTripsMutation();
  const { loadSessionsForEdit } = useTransportDraftStore();

  /** Dòng máy chủ → bản ghi bảng (giữ cách ghép cũ để Sửa / Xoá / Tải xuống dùng như trước) + chữ ô do máy chủ tính. */
  const toRecords = (page: GridPage<TransportReportResponse> | undefined, fuel: boolean): TransportRecord[] => {
    if (!page) return [];
    const reportById = new Map(page.reports.map((r) => [r.id, r]));
    const out: TransportRecord[] = [];
    for (const row of page.rows) {
      const report = row.reportId != null ? reportById.get(row.reportId) : undefined;
      if (!report) continue;
      const trips = report.trips || [];
      const t = fuel ? trips[0] : trips.find((x) => x.id === row.tripId);
      if (!t) continue;
      out.push({ ...transportRecordOf(report, t, 0), id: row.id, canModify: row.canModify, cells: row.cells });
    }
    return out;
  };
  const tripRows = useMemo(() => toRecords(tripGrid.data, false), [tripGrid.data]);
  const fuelRows = useMemo(() => toRecords(fuelGrid.data, true), [fuelGrid.data]);

  const handleResetFilters = async () => {
    setStartDate("");
    setEndDate("");
    setSelectedShifts([]);
    setSelectedVehicles([]);
    setSearchKeyword("");
    tripGrid.server.setColumnFilters([]);
    tripGrid.server.setSorting([]);
    fuelGrid.server.setColumnFilters([]);
    fuelGrid.server.setSorting([]);
    await refetch();
    toast.info("Đã làm mới các bộ lọc!");
  };

  // Bộ lọc trạng thái dạng checkbox đã bỏ (2026-11-30) — giữ tham số cho bảng
  const [statusFilter, setStatusFilter] = useState<Set<ApprovalStatus>>(new Set());
  const statusCounts = { all: tripGrid.server.total, DRAFT: 0, APPROVED: 0, PENDING: 0, REVISION_REQUESTED: 0 };

  // ── Common Entry Page Logic Hook ──────────────────────────────────────────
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
    fuelSelection,
    selectedCount,
    selectedTripRows,
    excel,
    ConfirmDialogComponent,
  } = useEntryPageLogic({
    title: "Vận tải",
    filePrefix: "Bao-cao-van-tai",
    startDate: range.from, // tải xuống theo đúng khoảng đang xem (không còn "tất cả")
    endDate: range.to,
    tripRows,
    fuelRows,
    fetchReportById: fetchTransportReportById,
    fetchReportsByIds: fetchTransportReportsByIds,
    mapReportResponseToDraft,
    fetchTripById: fetchTransportTripById,
    mapTripResponseToDraft: mapTransportTripResponseToDraft,
    bulkDeleteReport: bulkDeleteReportMutation.mutateAsync,
    bulkDeleteTrips: bulkDeleteTripsMutation.mutateAsync,
    clearFuel: clearFuelMutation.mutateAsync, // Bảng báo nhiên liệu: Xoá chỉ xoá số nhiên liệu của xe (2026-12-22)
    refetch,
    importReports: importTransportReports,
    exportReports: (params) =>
      exportTransportReports({
        ...params,
        shiftIds,
        deviceIds,
      }),
    exportSelectedReports: (params) => exportSelectedTransportReports({ ...params, grid: tripGrid.req }), // hàng file = thứ tự bảng đang xem
    loadSessionsForEdit,
    deleteDialogTitle: "Xác nhận xóa báo cáo Vận tải",
    deleteDialogDescription: (count) =>
      `Bạn có chắc chắn muốn xóa ${count} báo cáo đã chọn? Hành động này không thể hoàn tác trên CSDL.`,
  });
  // 2026-12-04: nút "Bản nháp" (góc phải) → mở lại form Tạo mới đang nhập dở
  useDraftResume((k) => k === transportKey("transport-flat-add"), () => handleAddNew());

  // 2026-11-30 (chủ dự án): BỎ nút "Báo chuyến" — lưu là vào Đối chiếu ngay, hai bên thấy số liệu của nhau ở trang Báo chuyến.

  // ════════════════════════════════════════════════════════════════════════
  return (
    <div className="p-6 space-y-4 bg-slate-50/50 dark:bg-gray-950 min-h-screen">
      {/* ══ TOP HEADER BAR ═══════════════════════════════════════════════ */}
      <EntryPageHeader
        title={outsourced ? "DANH SÁCH BÁO CHUYẾN VẬN TẢI (THUÊ NGOÀI)" : "DANH SÁCH BÁO CHUYẾN PHÂN XƯỞNG VẬN TẢI (NỘI BỘ)"}
        fileInputRef={excel.fileInputRef}
        onFileInputChange={excel.handleDirectFileUpload}
        onUpload={excel.triggerUpload}
        onExport={excel.handleExportData}
        onExportAll={excel.handleExportAll}
        onAddNew={handleAddNew}
        onEdit={handleEditSelected}
        onDelete={handleDeleteSelected}
        lockedReason={lockedReasonFor(selectedTripRows, tripSelection.selectedIds)}
        selectedCount={selectedCount}
        isImporting={excel.isImporting}
        isExporting={excel.isExporting}
        hideActions={tab !== "bao-chuyen"}
      />

      {/* 2026-12-06: 2 tab Báo chuyến | Sản lượng — Báo chuyến chỉ ẨN khi xem Sản lượng (giữ bộ lọc, vị trí cuộn) */}
      {!outsourced && <EntryTabs value={tab} onChange={setTab} />}
      {tab === "san-luong" && <QuickProductionView side="transport" />}
      {tab === "nhien-lieu" && <QuickProductionView key="fuel" side="transportFuel" />}
      <div className={tab !== "bao-chuyen" ? "hidden" : "space-y-6"}>

      {/* ══ TOP FILTER BAR ═══════════════════════════════════════════════ */}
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

          {/* Số xe (Combobox Chọn nhiều) */}
          <div className="flex flex-col gap-1 min-w-[210px] max-w-[340px]">
            <span className="font-medium text-gray-600 dark:text-gray-400">
              Số xe
            </span>
            <Combobox
              items={vehicleFilterItems}
              itemToStringLabel={vehicleLabel}
              multiple
              value={selectedVehicles}
              onValueChange={setSelectedVehicles}
            >
              <ComboboxChips
                ref={vehicleAnchorRef}
                className="min-h-9 bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 text-xs py-1"
              >
                <ComboboxValue placeholder="Tất cả xe">
                  {selectedVehicles.map((item) => (
                    <ComboboxChip key={item} className="text-xs py-0.5">
                      {item}
                    </ComboboxChip>
                  ))}
                </ComboboxValue>
                <ComboboxChipsInput
                  placeholder={
                    selectedVehicles.length === 0 ? "Chọn số xe..." : ""
                  }
                  className="text-xs"
                />
              </ComboboxChips>
              <ComboboxContent
                anchor={vehicleAnchorRef}
                sideOffset={4}
                align="start"
              >
                <ComboboxEmpty className="text-xs py-2 text-gray-400">
                  Không tìm thấy xe nào
                </ComboboxEmpty>
                <ComboboxList>
                  {(item: string) => (
                    <ComboboxItem
                      key={item}
                      value={item}
                      className="text-xs py-1.5"
                    >
                      {vehicleLabel(item)}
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

        {/* Table 1 Content */}
        <TransportTripsDataTable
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

      {/* ══ BẢNG: BẢNG BÁO NHIÊN LIỆU ═════════════════════════════════ */}
      <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm overflow-hidden space-y-3 p-4">
        {/* Table Title */}
        <div className="flex items-center gap-2 text-sm font-bold text-gray-900 dark:text-gray-100">
          <Fuel className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          <span>BẢNG BÁO NHIÊN LIỆU</span>
        </div>

        {/* Table 2 Content */}
        <TransportFuelDataTable
          data={fuelRows}
          pageFiltered={pageFiltered}
          server={fuelGrid.server}
          selection={fuelSelection.store}
        />
      </div>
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

/** Một chuyến (phiếu + chuyến) → bản ghi bảng Vận tải — cách ghép giữ nguyên như trước (2026-12-08 tách ra cho bảng máy chủ). */
function transportRecordOf(
  report: TransportReportResponse,
  t: NonNullable<TransportReportResponse["trips"]>[number],
  tIdx: number,
): TransportRecord {
  const d = new Date(report.reportDate);
  const year = !isNaN(d.getTime()) ? d.getFullYear() : undefined;
  const month = !isNaN(d.getTime()) ? d.getMonth() + 1 : undefined;
  const day = !isNaN(d.getTime()) ? d.getDate() : undefined;
  const rawShift = String(report.shiftName || report.shiftId || "");
  const shiftStr = rawShift.replace(/^ca\s+/i, "").trim();

  const record: TransportRecord = {
    id: t.id ? `trip_${t.id}` : `rep_${report.id}_trip_${tIdx}`,
    reportId: report.id,
    tripId: t.id,
    status: t.status || "PENDING",
    note: t.note,
    year,
    month,
    day,
    shift: shiftStr,
    vehicleNo:
      report.vehicleCode ||
      report.vehicleName ||
      t.vehicleCode ||
      t.vehicleName ||
      "",
    // 2026-12-03 (chủ dự án: "cột chủng loại xe bạn phải lấy theo danh mục thiết bị"): không dùng nhóm thiết bị ("Xe")
    vehicleType: report.vehicleTypeName || report.vehicleMaterialName || "",
    // 2026-12-03 (chủ dự án: "Đơn vị QLTB là đơn vị quản lý máy, Đơn vị là đơn vị quản lý xe"; đổi tên "ĐVQL máy" / "ĐVQL xe"):
    // equipmentUnit = ĐVQL máy (đơn vị của MÁY XÚC của chuyến), operatorUnit = ĐVQL xe (đơn vị của XE)
    equipmentUnit: t.excavatorDepartmentName || "",
    operatorBadgeNo: report.employeeSalaryCode || "",
    operatorName: report.employeeFullName || "",
    operatorUnit: report.vehicleDepartmentCode || report.vehicleDepartmentName || "", // ĐVQL xe — bảng hiện mã
    departmentId: report.departmentId,
    departmentName: report.departmentName,
    isRainyDay: Boolean(t.rainyDay),
    vehicleShift: t.vehicleShift != null ? String(t.vehicleShift) : "",
    isTraineeVehicle: Boolean(t.supplementaryVehicle),
    averageLift: t.averageLift ?? null,
    ctnbDeviationCoefficient: t.ctnbDeviationCoefficient ?? null,
    enteredBy: enteredByLabel(t.createdBySalaryCode, t.createdByFullName),
    canModify: t.canModify !== false,
    weighedWeightTon: t.weighedWeightTon ?? null,
    provisionalModel: t.provisionalModel ?? null,
    provisionalDensity: t.provisionalDensity ?? null,
    wasteRockTon: t.wasteRockTon ?? null,
    initialFuel: report.fuelBeginning ?? 0,
    receivedFuel: report.fuelReceived ?? 0,
    finalFuel: report.fuelEnding ?? 0,
    fuelConsumption:
      report.fuelUsed ??
      Math.max(
        0,
        (report.fuelBeginning || 0) +
          (report.fuelReceived || 0) -
          (report.fuelEnding || 0),
      ),
    excavationArea: t.excavationAreaCode || t.excavationAreaName || "",
    excavatorEquipment: t.excavatorDeviceName || "",
    pickupLocation: t.loadingPointCode || t.loadingPointName || "",
    pickupBench: t.receivingFloor != null ? String(t.receivingFloor) : "",
    pickupBenchGroup:
      t.receivingFloorGroup != null ? t.receivingFloorGroup : "",
    unloadLocationName: t.unloadingPointCode || t.unloadingPointName || "",
    unloadBench: t.unloadingFloor || "",
    fullRouteDistance: t.totalRouteDistanceKm ?? 0,
    fullRouteElevate: t.totalRouteLiftM ?? 0,
    localSlopeDist: t.localSlopeDistanceKm ?? 0,
    localSlopeDegree: t.localSlopeM ?? 0,
    cargoType: t.cargoTypeCode || t.cargoTypeName || "",
    // mã chỉ để bảng hiển thị (2026-11-30)
    cargoTypeCode: t.cargoTypeCode || "",
    excavationAreaCode: t.excavationAreaCode || "",
    excavatorCode: t.excavatorDeviceCode || "",
    pickupLocationCode: t.loadingPointCode || "",
    unloadLocationCode: t.unloadingPointCode || "",
    cargoGroup: t.cargoGroupName || "",
    seamGroup: t.seamGroupName || "",
    deductionAmount: t.deductionAmount ?? null,
    tripCount: t.tripCount || 1,
    loadStatus:
      t.loadLevelType === "OTHER"
        ? `Khác${t.loadLevelCustomValue ? ` (${t.loadLevelCustomValue})` : ""}`
        : t.loadLevelType === "RODA_2_3"
          ? rodaLabel(t.loadLevelCustomValue)
          : "Đủ tải",
    createdBy: report.employeeFullName || report.employeeSalaryCode || "",
    createdAt: report.reportDate,
  };
  return record;
}
