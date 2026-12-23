import axiosInstance from '@/lib/axios';
import { enteredByLabel, rodaLabel } from '@/modules/dataentry/shared/constants';
import { API } from '@/constants/api-endpoint';
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import type {
  DashboardResponse,
  FuelFilters,
  FuelReconciliationResponse,
  ProductionFilters,
  ProductionReconciliationResponse,
} from '@/modules/reconciliation/types/reconciliation.types';
import type {
  ApprovalStatus,
  ReconcileWorkflowStatus,
  ReconciliationItem,
} from '@/modules/dataentry/types/thong-ke';

// ─── Types cho API Đối chiếu Báo chuyến mới ──────────────────────────────────
export interface ReconciliationSearchParams {
  fromDate: string; // YYYY-MM-DD
  toDate: string;   // YYYY-MM-DD
  shiftIds?: number[];
  deviceIds?: number[];
  excavatorIds?: number[];
  status?: 'PENDING' | 'APPROVED' | 'REVISION_REQUESTED' | ApprovalStatus;
  page?: number;
  size?: number;
  sort?: string[];
}

export interface ReconciliationTripDataResponse {
  cargoTypeName?: string;
  tripCount?: number;
  loadLevelType?: string;
  loadLevelCustomValue?: string;
  employeeSalaryCode?: string;
  employeeFullName?: string;
  /** Nơi nhận tải / Tầng nhận tải (Khai thác: Tầng xúc) — 2026-12-04 */
  receivingPointName?: string;
  receivingFloor?: string;
  /** Người nhập chuyến (tài khoản tạo chuyến) — 2026-12-05 */
  createdBySalaryCode?: string;
  createdByFullName?: string;
  createdByUsername?: string;
  /** Mã Loại hàng / Nơi nhận tải — bảng hiện mã (2026-12-05) */
  cargoTypeCode?: string;
  receivingPointCode?: string;
  status?: ApprovalStatus;
  note?: string;
}

export interface ReconciliationDecisionResponse {
  status: ApprovalStatus;
  note?: string;
}

export interface ReconciliationRowResponse {
  transportReportTripId?: number;
  excavationReportTripId?: number;
  transportReportId?: number;   // report-level ID
  excavationReportId?: number;  // report-level ID
  reportDate: string;
  shiftName: number | string;
  vehicleCode: string;
  excavationAreaName?: string;
  excavatorName?: string;
  loadingPointName?: string;
  unloadingFloor?: string;
  receivingFloor?: number;
  totalRouteDistanceKm?: number;
  totalRouteLiftM?: number;
  localSlopeDistanceKm?: number;
  localSlopeM?: number;
  unloadingPointName?: string;
  rainyDay?: boolean;
  supplementaryVehicle?: boolean;
  /** ĐVQL xe / ĐVQL máy — mã đơn vị quản lý của xe / máy xúc (2026-12-05) */
  vehicleUnitCode?: string;
  excavatorUnitCode?: string;
  /** Mã danh mục — bảng hiện mã (2026-12-05) */
  excavationAreaCode?: string;
  excavatorCode?: string;
  loadingPointCode?: string;
  unloadingPointCode?: string;
  transportData?: ReconciliationTripDataResponse;
  excavationData?: ReconciliationTripDataResponse;
  matched: boolean;
  decision?: ReconciliationDecisionResponse;
  status?: ReconcileWorkflowStatus;
  resolvedData?: ReconciliationTripDataResponse;
  // Trạng thái THẬT của từng bên — dùng để biết chính xác bên nào đang bị yêu
  // cầu sửa (1 decision chỉ có 1 status chung, không phân biệt được bên).
  transportStatus?: ApprovalStatus;
  excavationStatus?: ApprovalStatus;
  // Có lịch sử để xem qua icon "i" hay không.
  transportHistoryAvailable?: boolean;
  excavationHistoryAvailable?: boolean;
  // true = cặp ghép Vận tải-Khai thác này KHÔNG xác định rõ ràng (nhiều
  // chuyến cùng khoá ngày/ca/xe/máy xúc, không đúng 1 chuyến khớp nội dung
  // để phân biệt) — backend đã từ chối duyệt/yêu cầu sửa cho cặp này ở API,
  // FE PHẢI cảnh báo rõ và khoá hành động thay vì cho thao tác như bình
  // thường (Quality Gate lượt 4 của Codex, 2026-09-15).
  pairingAmbiguous?: boolean;
  /** Mã nhóm gộp chuyến (người dùng gộp ở Đối chiếu, 2026-12-04) */
  mergeGroup?: string | null;
}

export interface ReconciliationHistoryEntry {
  id: number;
  side: 'TRANSPORT' | 'EXCAVATION';
  cargoTypeName?: string;
  tripCount?: number;
  loadLevelType?: string;
  loadLevelCustomValue?: string;
  employeeSalaryCode?: string;
  employeeFullName?: string;
  note?: string;
  createdAt?: string;
}

export interface ReconciliationResubmitRequest {
  transportReportTripId?: number;
  excavationReportTripId?: number;
}

export interface ReconciliationDecisionRequest {
  transportReportTripId?: number;
  excavationReportTripId?: number;
  status: ApprovalStatus;
  note?: string;
}

export interface BulkReconciliationDecisionRequest {
  decisions: ReconciliationDecisionRequest[];
}

export interface ReconciliationTripUpdateRequest {
  transportReportTripId?: number;
  excavationReportTripId?: number;
  cargoTypeId: number;
  tripCount: number;
  loadLevelType: 'FULL_LOAD' | 'RODA_2_3' | 'OTHER';
  loadLevelCustomValue?: string;
  newReportDate?: string;
  newShiftId?: number;
  newVehicleId?: number;
}

export interface ReportStatusUpdateRequest {
  reportType: 'TRANSPORT' | 'EXCAVATION';
  tripId: number;
  status: ApprovalStatus;
  note?: string;
}

export interface PageResponse<T> {
  content: T[];
  pageNumber: number;
  pageSize: number;
  totalElements: number;
  totalPages: number;
  last: boolean;
}

export interface ApiResponse<T> {
  code?: number;
  message?: string;
  result: T;
}

// ─── Service API ──────────────────────────────────────────────────────────────
export const reconciliationService = {
  // GET /api/reconciliation
  searchReconciliation: async (
    params: ReconciliationSearchParams
  ): Promise<PageResponse<ReconciliationRowResponse>> => {
    // Không chỉ định trang → TẢI HẾT mọi dòng trong khoảng ngày (2026-11-27: "chưa có dữ liệu đối chiếu cũng phải hiện hết lên").
    // Trước đây chỉ lấy MỘT trang 200 dòng rồi hiển thị → tháng có > 200 dòng (kể cả dòng chỉ có MỘT bên) bị mất phần sau.
    // 2026-12-05 (6883 mở Đối chiếu ~30s): trước đây tải lần lượt từng trang 2000 dòng — mỗi trang máy chủ tính lại TOÀN BỘ
    // đối chiếu (6 trang ≈ 6 lần tính + 13 MB). Nay gọi MỘT lần với all=true, máy chủ trả hết.
    const loadAll = params.page == null && params.size == null;
    const queryParams: Record<string, any> = loadAll
      ? { fromDate: params.fromDate, toDate: params.toDate, all: true }
      : { fromDate: params.fromDate, toDate: params.toDate, page: params.page ?? 0, size: params.size ?? 2000 };
    if (params.status) {
      queryParams.status = params.status;
    }
    if (params.shiftIds && params.shiftIds.length > 0) {
      queryParams.shiftIds = params.shiftIds.join(',');
    }
    if (params.deviceIds && params.deviceIds.length > 0) {
      queryParams.deviceIds = params.deviceIds.join(',');
    }
    if (params.excavatorIds && params.excavatorIds.length > 0) {
      queryParams.excavatorIds = params.excavatorIds.join(',');
    }
    if (params.sort && params.sort.length > 0) {
      queryParams.sort = params.sort;
    }

    const response = await axiosInstance.get(
      API.RECONCILIATION.SEARCH,
      { params: queryParams }
    );
    const res = response.data as any;
    return res?.data || res?.result || res;
  },

  // POST /api/reconciliation/decisions (Yêu cầu sửa 1 chuyến đối chiếu)
  saveDecision: async (
    payload: ReconciliationDecisionRequest
  ): Promise<ReconciliationDecisionResponse> => {
    const response = await axiosInstance.post(
      API.RECONCILIATION.DECISIONS,
      payload
    );
    const res = response.data as any;
    return res?.data || res?.result || res;
  },

  // POST /api/reconciliation/decisions/bulk (Yêu cầu sửa nhiều chuyến đối chiếu cùng lúc)
  saveDecisionsBulk: async (
    payload: BulkReconciliationDecisionRequest
  ): Promise<ReconciliationDecisionResponse[]> => {
    const response = await axiosInstance.post(
      API.RECONCILIATION.DECISIONS_BULK,
      payload
    );
    const res = response.data as any;
    return res?.data || res?.result || res;
  },

  // PUT /api/reconciliation/trips/bulk (Cập nhật dữ liệu chuyến)
  updateTripsBulk: async (
    payload: ReconciliationTripUpdateRequest[],
    opts?: { ownerOnly?: boolean }
  ): Promise<void> => {
    await axiosInstance.put(
      API.RECONCILIATION.TRIPS_BULK,
      payload,
      opts?.ownerOnly ? { params: { ownerOnly: true } } : undefined
    );
  },

  // POST /api/reconciliation/trips/resubmit (Gửi lại đúng theo bên đang chờ sửa)
  resubmitTrips: async (payload: ReconciliationResubmitRequest): Promise<void> => {
    await axiosInstance.post(API.RECONCILIATION.TRIPS_RESUBMIT, payload);
  },

  // POST /api/reconciliation/supplement — bổ sung chuyến bên còn thiếu, ghi vào Nhập liệu bên đó (2026-12-04)
  supplementTrip: async (payload: ReconciliationSupplementRequest): Promise<void> => {
    await axiosInstance.post(`${API.RECONCILIATION.SEARCH}/supplement`, payload);
  },

  // POST /api/reconciliation/approve-manual — người dùng tự so rồi DUYỆT hàng loạt (2026-12-04)
  manualApprove: async (rows: { transportReportTripId?: number; excavationReportTripId?: number }[]): Promise<void> => {
    await axiosInstance.post(`${API.RECONCILIATION.SEARCH}/approve-manual`, { rows });
  },

  // GET /api/reconciliation/history (Xem lịch sử các lần yêu cầu sửa trước)
  getHistory: async (params: {
    transportReportTripId?: number;
    excavationReportTripId?: number;
  }): Promise<ReconciliationHistoryEntry[]> => {
    const response = await axiosInstance.get(API.RECONCILIATION.HISTORY, { params });
    const res = response.data as any;
    return res?.data || res?.result || res || [];
  },

  // PUT /api/reconciliation/report-status (Duyệt 1 báo cáo ca)
  updateReportStatus: async (
    payload: ReportStatusUpdateRequest
  ): Promise<void> => {
    await axiosInstance.put(
      API.RECONCILIATION.REPORT_STATUS,
      payload
    );
  },

  // PUT /api/reconciliation/report-status/batch (Duyệt hàng loạt nhiều báo cáo ca)
  updateReportStatusBatch: async (
    payload: ReportStatusUpdateRequest[]
  ): Promise<void> => {
    await axiosInstance.put(
      API.RECONCILIATION.REPORT_STATUS_BATCH,
      payload
    );
  },

  // === Đối chiếu sản lượng cũ ===
  getProduction: async (
    params: ProductionFilters
  ): Promise<ProductionReconciliationResponse> => {
    const response = await axiosInstance.get(API.RECONCILIATION.PRODUCTION.LIST, {
      params,
    });
    return response.data;
  },

  exportProduction: async (params: ProductionFilters): Promise<Blob> => {
    const response = await axiosInstance.get(API.RECONCILIATION.PRODUCTION.EXPORT, {
      params,
      responseType: 'blob',
    });
    return response.data;
  },

  // === Đối chiếu nhiên liệu ===
  getFuel: async (params: FuelFilters): Promise<FuelReconciliationResponse> => {
    const response = await axiosInstance.get(API.RECONCILIATION.FUEL.LIST, {
      params,
    });
    return response.data;
  },

  exportFuel: async (params: FuelFilters): Promise<Blob> => {
    const response = await axiosInstance.get(API.RECONCILIATION.FUEL.EXPORT, {
      params,
      responseType: 'blob',
    });
    return response.data;
  },

  // === Dashboard tổng hợp ===
  getDashboard: async (params: {
    startDate: string;
    endDate: string;
  }): Promise<DashboardResponse> => {
    const response = await axiosInstance.get(API.RECONCILIATION.DASHBOARD, {
      params,
    });
    return response.data;
  },
};

// ─── React Query Hooks ────────────────────────────────────────────────────────
export const RECONCILIATION_QUERY_KEY = 'reconciliation-search';

export function useReconciliationSearchQuery(params: ReconciliationSearchParams, enabled = true) {
  return useQuery({
    queryKey: [RECONCILIATION_QUERY_KEY, params],
    queryFn: () => reconciliationService.searchReconciliation(params),
    enabled: enabled && Boolean(params.fromDate && params.toDate),
    // quay lại trang trong 1 phút → hiện ngay dữ liệu đã tải (sửa/duyệt vẫn làm mới ngay qua invalidateQueries);
    // đổi khoảng ngày → giữ bảng cũ trên màn hình tới khi dữ liệu mới về, không nháy trống
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });
}

// Yêu cầu sửa 1 chuyến đối chiếu
export function useSaveReconciliationDecisionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: ReconciliationDecisionRequest) => reconciliationService.saveDecision(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [RECONCILIATION_QUERY_KEY] });
    },
  });
}

// Yêu cầu sửa nhiều chuyến đối chiếu
export function useSaveReconciliationDecisionsBulkMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: BulkReconciliationDecisionRequest) => reconciliationService.saveDecisionsBulk(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [RECONCILIATION_QUERY_KEY] });
    },
  });
}

export function useUpdateReconciliationTripsBulkMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: ReconciliationTripUpdateRequest[]) => reconciliationService.updateTripsBulk(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [RECONCILIATION_QUERY_KEY] });
      // 2026-12-23 (chủ dự án: "ở Đối chiếu, Vận tải sửa 1 bên thì đồng bộ ngược sang bên kia"): sửa ở Đối chiếu Khai thác ghi vào
      // chuyến gốc → làm mới luôn bảng Đối chiếu Vận tải – Sàng tuyển (khoá "transportReports", "sangTuyenCompare") và Nhập liệu hai bên,
      // không chờ hết hạn bộ nhớ đệm (chiều ngược lại — sửa ở màn Sàng tuyển — đã làm mới khoá RECONCILIATION_QUERY_KEY)
      queryClient.invalidateQueries({ queryKey: ["transportReports"] });
      queryClient.invalidateQueries({ queryKey: ["excavationReports"] });
    },
  });
}

export interface ReconciliationSupplementRequest {
  sourceTransportTripId?: number;
  sourceExcavationTripId?: number;
  cargoTypeId?: number;
  tripCount?: number;
  loadLevelType?: "FULL_LOAD" | "RODA_2_3" | "OTHER";
  loadLevelCustomValue?: string;
  receivingPointId?: number;
  receivingFloor?: string;
  excavationAreaId?: number;
  unloadingPointId?: number;
  unloadingFloor?: string;
  employeeId?: number;
}

export function useSupplementTripMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: ReconciliationSupplementRequest) => reconciliationService.supplementTrip(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [RECONCILIATION_QUERY_KEY] });
    },
  });
}

/** Duyệt tay hàng loạt (2026-12-04): mỗi dòng = chuyến Vận tải (bắt buộc) + chuyến Khai thác cùng dòng (nếu có). */
export function useManualApproveMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (rows: { transportReportTripId?: number; excavationReportTripId?: number }[]) =>
      reconciliationService.manualApprove(rows),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [RECONCILIATION_QUERY_KEY] }),
  });
}

// Gửi lại đúng theo bên đang chờ sửa (KHÔNG đụng decision.status trực tiếp)
export function useResubmitReconciliationTripsMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: ReconciliationResubmitRequest) => reconciliationService.resubmitTrips(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [RECONCILIATION_QUERY_KEY] });
    },
  });
}

// Xem lịch sử các lần yêu cầu sửa trước — chỉ fetch khi popover mở (enabled).
export function useReconciliationHistoryQuery(
  params: { transportReportTripId?: number; excavationReportTripId?: number },
  enabled: boolean
) {
  return useQuery({
    queryKey: ['reconciliation-history', params],
    queryFn: () => reconciliationService.getHistory(params),
    enabled: enabled && Boolean(params.transportReportTripId || params.excavationReportTripId),
  });
}

// Duyệt 1 báo cáo ca (report level)
export function useUpdateReportStatusMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: ReportStatusUpdateRequest) => reconciliationService.updateReportStatus(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [RECONCILIATION_QUERY_KEY] });
    },
  });
}

// Duyệt hàng loạt nhiều báo cáo ca (report level batch)
export function useUpdateReportStatusBatchMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: ReportStatusUpdateRequest[]) => reconciliationService.updateReportStatusBatch(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [RECONCILIATION_QUERY_KEY] });
    },
  });
}

// ─── Mapper từ API Response sang ReconciliationItem UI ─────────────────────────
export function mapRowResponseToReconciliationItem(
  row: ReconciliationRowResponse,
  index: number
): ReconciliationItem & { backendRow: ReconciliationRowResponse } {
  const dateParts = (row.reportDate || '').split('-');
  const month = dateParts[1] ? Number(dateParts[1]) : 8;
  const day = dateParts[2] ? Number(dateParts[2]) : 1;

  const mapLoadLevel = (type?: string, customVal?: string) => {
    if (!type) return 'Đủ tải';
    if (type === 'FULL_LOAD') return 'Đủ tải';
    if (type === 'RODA_2_3') return rodaLabel(customVal);
    if (customVal) return `Khác (${customVal})`;
    return 'Khác';
  };

  const transportRecord = row.transportData
    ? {
        cargoType: row.transportData.cargoTypeCode || row.transportData.cargoTypeName || 'Than',
        tripCount: row.transportData.tripCount || 0,
        loadStatus: mapLoadLevel(
          row.transportData.loadLevelType,
          row.transportData.loadLevelCustomValue
        ),
        operatorBadgeNo: row.transportData.employeeSalaryCode || '',
        employeeFullName: row.transportData.employeeFullName || '',
        receivingPointName: row.transportData.receivingPointCode || row.transportData.receivingPointName || '',
        receivingFloor: row.transportData.receivingFloor || '',
        enteredBy: enteredByLabel(row.transportData.createdBySalaryCode, row.transportData.createdByFullName),
        enteredByUsername: row.transportData.createdByUsername || "",
        excavationArea: row.excavationAreaCode || row.excavationAreaName || '',
        excavatorEquipment: row.excavatorName || '',
        pickupLocation: row.loadingPointCode || row.loadingPointName || '',
        unloadBench: row.unloadingFloor || '',
        pickupBench: row.receivingFloor ? String(row.receivingFloor) : '',
        fullRouteDistance: row.totalRouteDistanceKm ?? 0,
        fullRouteElevate: row.totalRouteLiftM ?? 0,
        localSlopeDist: row.localSlopeDistanceKm ?? 0,
        localSlopeDegree: row.localSlopeM ?? 0,
        unloadLocationName: row.unloadingPointCode || row.unloadingPointName || '',
        isRainyDay: row.rainyDay ?? false,
        isTraineeVehicle: row.supplementaryVehicle ?? false,
      }
    : undefined;

  const miningRecord = row.excavationData
    ? {
        material: row.excavationData.cargoTypeCode || row.excavationData.cargoTypeName || 'Than',
        tripCount: row.excavationData.tripCount || 0,
        loadStatus: mapLoadLevel(
          row.excavationData.loadLevelType,
          row.excavationData.loadLevelCustomValue
        ),
        operatorBadgeNo: row.excavationData.employeeSalaryCode || '',
        employeeFullName: row.excavationData.employeeFullName || '',
        receivingPointName: row.excavationData.receivingPointCode || row.excavationData.receivingPointName || '',
        receivingFloor: row.excavationData.receivingFloor || '',
        enteredBy: enteredByLabel(row.excavationData.createdBySalaryCode, row.excavationData.createdByFullName),
        enteredByUsername: row.excavationData.createdByUsername || "",
        mineCode: row.excavatorName || '',
        dumpLocation: row.unloadingPointName || '',
        pickupLocation: row.loadingPointCode || row.loadingPointName || '',
      }
    : undefined;

  const rowId = row.transportReportTripId
    ? `VT_${row.transportReportTripId}`
    : `KT_${row.excavationReportTripId}_${index}`;

  const status = row.transportData && row.excavationData
    ? 'BOTH'
    : row.transportData
      ? 'TRANSPORT_ONLY'
      : 'MINING_ONLY';

  // Đối chiếu không bao giờ nhận chuyến nháp (DRAFT — máy chủ đã lọc) nên ép về ReconcileWorkflowStatus
  const reconciliationStatus = (
    row.status ||
    row.decision?.status ||
    (row.transportData?.status === 'APPROVED' || row.excavationData?.status === 'APPROVED' ? 'APPROVED' : undefined) ||
    'PENDING') as ReconcileWorkflowStatus;
  const requestNote: string | undefined = row.decision?.note || row.transportData?.note || row.excavationData?.note;

  return {
    id: rowId,
    commonKey: {
      year: dateParts[0] ? Number(dateParts[0]) : undefined,
      day,
      month,
      shift: row.shiftName ? `Ca ${row.shiftName}` : 'Ca 1',
      vehicleNo: row.vehicleCode || '',
      tripCount: row.transportData?.tripCount || row.excavationData?.tripCount || 0,
      cargoType: row.transportData?.cargoTypeName || row.excavationData?.cargoTypeName || '',
      fleet: '',
    },
    transportRecord,
    miningRecord,
    status,
    reconciliationStatus,
    requestNote,
    backendRow: row,
  };
}

// ─── Mapper từ API Response sang StandardTripReport UI (cho trang Báo chuyến chốt) ───
export function mapRowResponseToStandardTripReport(
  row: ReconciliationRowResponse,
  index: number
) {
  const mapLoadLevel = (type?: string, customVal?: string) => {
    if (!type) return 'Đủ tải';
    if (type === 'FULL_LOAD') return 'Đủ tải';
    if (type === 'RODA_2_3') return rodaLabel(customVal);
    if (customVal) return `Khác (${customVal})`;
    return 'Khác';
  };

  // Trang "Báo chuyến" luôn lọc status=APPROVED ở tầng API (StandardTripReportPage),
  // nên row.status thực tế chỉ có thể là APPROVED ở đây — ép kiểu về ApprovalStatus
  // (3 giá trị) vì AWAITING_REAPPROVAL chỉ có ý nghĩa ở màn Đối chiếu.
  const status = (
    row.status ||
    row.decision?.status ||
    (row.transportData?.status === 'APPROVED' || row.excavationData?.status === 'APPROVED' ? 'APPROVED' : undefined) ||
    'PENDING'
  ) as ApprovalStatus;
  const finalOptionLabel =
    status === 'APPROVED'
      ? 'Đã duyệt'
      : status === 'REVISION_REQUESTED'
        ? 'Cần sửa'
        : 'Chờ đối soát';

  const resolved = row.resolvedData;

  const cargoType =
    resolved?.cargoTypeName ||
    row.transportData?.cargoTypeName ||
    row.excavationData?.cargoTypeName ||
    'Than';

  const tripCount =
    resolved?.tripCount ??
    row.transportData?.tripCount ??
    row.excavationData?.tripCount ??
    0;

  const loadStatus = mapLoadLevel(
    resolved?.loadLevelType || row.transportData?.loadLevelType || row.excavationData?.loadLevelType,
    resolved?.loadLevelCustomValue || row.transportData?.loadLevelCustomValue || row.excavationData?.loadLevelCustomValue
  );

  const rowId = row.transportReportTripId
    ? `VT_${row.transportReportTripId}`
    : `KT_${row.excavationReportTripId}_${index}`;

  return {
    id: rowId,
    reportDate: row.reportDate,
    shift: typeof row.shiftName === 'number' ? `Ca ${row.shiftName}` : (row.shiftName || 'Ca 1'),
    vehicleNo: row.vehicleCode || '-',
    excavationArea: row.excavationAreaName || '-',
    excavatorEquipment: row.excavatorName || '-',
    pickupLocation: row.loadingPointName || '-',
    pickupBench: row.receivingFloor ? String(row.receivingFloor) : '-',
    unloadLocationName: row.unloadingPointName || '-',
    unloadBench: row.unloadingFloor || '-',
    fullRouteDistance: row.totalRouteDistanceKm ?? 0,
    fullRouteElevate: row.totalRouteLiftM ?? 0,
    operatorBadgeNo:
      resolved?.employeeSalaryCode ||
      row.transportData?.employeeSalaryCode ||
      row.excavationData?.employeeSalaryCode ||
      '-',
    isRainyDay: row.rainyDay ?? false,
    isTraineeVehicle: row.supplementaryVehicle ?? false,
    finalOption: 'TRANSPORT' as const,
    finalOptionLabel,
    cargoType,
    tripCount,
    loadStatus,
    approvedAt: row.reportDate,
    status: sideAwareStatus(row, status),
    // 2026-11-30 (chủ dự án: "khi nhập vào thì 2 bên sẽ nhìn thấy số liệu của nhau ở phần Báo chuyến"): số liệu RIÊNG từng bên
    transport: sideData(row.transportData, mapLoadLevel),
    excavation: sideData(row.excavationData, mapLoadLevel),
    matched: Boolean(row.matched),
  };
}

/** Số liệu một bên (Vận tải / Khai thác) của 1 dòng Báo chuyến; null = bên đó chưa nhập. */
export interface TripSideData {
  /** MÃ loại hàng (thiếu mới dùng tên) — nhiều mã trùng tên nên bảng phải hiện mã */
  cargoType: string;
  /** Tên loại hàng — chỉ để rê chuột xem và tìm kiếm */
  cargoName: string;
  tripCount: number | null;
  loadStatus: string;
  badgeNo: string;
  employeeName: string;
}

function sideData(
  d: ReconciliationTripDataResponse | undefined,
  mapLoadLevel: (type?: string, customVal?: string) => string,
): TripSideData | null {
  if (!d) return null;
  return {
    cargoType: d.cargoTypeCode || d.cargoTypeName || '-',
    cargoName: d.cargoTypeName || '',
    tripCount: d.tripCount ?? null,
    loadStatus: mapLoadLevel(d.loadLevelType, d.loadLevelCustomValue),
    badgeNo: d.employeeSalaryCode || '-',
    employeeName: d.employeeFullName || '',
  };
}

/**
 * Trạng thái dòng theo CẢ HAI bên (trang Báo chuyến nay hiện mọi chuyến, không chỉ chuyến đã khớp):
 * cả hai bên APPROVED → Khớp; một bên đang cần sửa → Cần sửa; còn lại → Đang đối chiếu.
 */
function sideAwareStatus(row: ReconciliationRowResponse, fallback: ApprovalStatus): ApprovalStatus {
  const t = row.transportStatus;
  const e = row.excavationStatus;
  if (!t && !e) return fallback;
  if (t === 'REVISION_REQUESTED' || e === 'REVISION_REQUESTED') return 'REVISION_REQUESTED';
  if (t === 'APPROVED' && e === 'APPROVED') return 'APPROVED';
  return 'PENDING';
}

// ── 2026-11-30 (chủ dự án: "1 máy xúc sẽ xúc cho nhiều xe nên sẽ check theo xe - máy xúc, giờ ca") ──
/** Một dòng tổng số chuyến theo Ngày + Ca + Số xe + Máy xúc (GET /api/reconciliation/vehicle-summary). */
export interface VehicleTripSummaryRow {
  reportDate: string;
  shiftName: string | number | null;
  vehicleCode: string | null;
  excavatorName: string | null;
  transportTrips: number | null;
  excavationTrips: number | null;
  difference: number;
  transportRows: number;
  excavationRows: number;
  transportCargo: string;
  excavationCargo: string;
  matched: boolean;
  /** Chi tiết từng dòng đã báo của mỗi bên, thứ tự như lúc nhập (2026-12-04) */
  transportLines?: SummaryLine[];
  excavationLines?: SummaryLine[];
}

export interface SummaryLine {
  tripId: number;
  cargo: string | null;
  trips: number | null;
  roda: string | null;
  receivingPoint: string | null;
  receivingFloor: string | null;
}

export function useVehicleTripSummaryQuery(
  params: { fromDate: string; toDate: string; shiftIds?: number[]; deviceIds?: number[] },
  enabled = true,
) {
  return useQuery({
    // cùng tiền tố khoá với tìm kiếm Đối chiếu → tự làm mới khi có thay đổi (live updates)
    queryKey: [RECONCILIATION_QUERY_KEY, "vehicle-summary", params],
    enabled: enabled && Boolean(params.fromDate && params.toDate),
    queryFn: async () => {
      const q: Record<string, string> = { fromDate: params.fromDate, toDate: params.toDate };
      if (params.shiftIds?.length) q.shiftIds = params.shiftIds.join(",");
      if (params.deviceIds?.length) q.deviceIds = params.deviceIds.join(",");
      const response = await axiosInstance.get(`${API.RECONCILIATION.SEARCH}/vehicle-summary`, { params: q });
      const res = response.data as { data?: VehicleTripSummaryRow[] };
      return res?.data ?? [];
    },
  });
}

/** ADMIN sửa được chuyến của mọi người ở Đối chiếu (2026-12-22) — để hiện nút bút cả với dòng do người khác nhập. */
export function useReconciliationEditRights() {
  return useQuery({
    queryKey: ['reconciliation-edit-rights'],
    queryFn: async () => {
      const response = await axiosInstance.get(`${API.RECONCILIATION.SEARCH}/edit-rights`);
      return Boolean(response.data?.data?.editAll);
    },
    staleTime: 10 * 60_000,
    refetchOnWindowFocus: false,
  });
}
