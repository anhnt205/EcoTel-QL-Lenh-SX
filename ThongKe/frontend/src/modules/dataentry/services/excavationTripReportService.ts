import { z } from "zod";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "@/config/api.config";
import { fetchAllPages } from "@/lib/fetchAllPages";
import { isRodaStatus, loadStatusToLevel, rodaLabel } from "../shared/constants.ts";
import { resolveCatalog, resolveDevice } from "../shared/smartEntryLogic.ts";
import { numberOrBlank } from "../shared/zeroSafe.ts";
import type {
  MiningSessionDraft,
  TripRow,
} from "../components/MiningBatchEntryModal";

export const excavationTripReportTripRequestSchema = z.object({
  vehicleId: z
    .number({ message: "Số xe là bắt buộc" })
    .min(1, "Số xe là bắt buộc"),
  tripCount: z.number().min(1, "Số chuyến phải >= 1"),
  cargoTypeId: z
    .number({ message: "Loại hàng không hợp lệ" })
    .min(1, "Loại hàng là bắt buộc"),
  loadLevelType: z.enum(["FULL_LOAD", "RODA_2_3", "OTHER"]),
  loadLevelCustomValue: z
    .string()
    .nullable()
    .optional()
    .refine((val) => !val || val === "2/3T" || /^\d+\/[1-9]\d*$/.test(val), {
      message: "Chỉ chấp nhận dạng phân số không khoảng trắng, ví dụ: 1/2, 2/3",
    }),
  // 2026-11-30: form Khai thác theo Phân loại (Than/Đất) — PHẢI có trong schema, zod bỏ mọi khoá lạ khi parse
  classificationId: z.number().nullable().optional(),
  excavationAreaId: z.number().nullable().optional(),
  receivingPointId: z.number().nullable().optional(), // Nơi dỡ tải (vỉa/kho) — danh mục Nơi nhận tải
  unloadingPointId: z.number().nullable().optional(), // Nơi chuyển đến — danh mục Nơi dỡ tải
  surveyFactor: z.number().nullable().optional(),
  surveyFactorSoil: z.number().nullable().optional(),
  surveyFactorMud: z.number().nullable().optional(),
  deductionAmount: z.number().nullable().optional(), // Trừ vơi (tấn, chỉ dòng Than) — 2026-12-05
});

export const excavationTripReportRequestSchema = z.object({
  reportDate: z
    .string({ message: "Thời gian là bắt buộc" })
    .min(1, "Thời gian là bắt buộc"),
  shiftId: z.number({ message: "Ca là bắt buộc" }).min(1, "Ca là bắt buộc"),
  excavatorDeviceId: z
    .number({ message: "Máy xúc là bắt buộc" })
    .min(1, "Máy xúc là bắt buộc"),
  excavationFloor: z.string().nullable().optional(),
  // 2026-11-30: không bắt buộc (form Khai thác mới nhập Nơi dỡ tải (vỉa/kho) theo từng chuyến)
  receivingLocationId: z.number().nullable().optional(),
  fuelBeginning: z.number().nullable(), // để trống = null (2026-11-27: cho phép để trống nhiên liệu)
  fuelEnding: z.number().nullable(),
  fuelReceived: z.number().nullable(),
  // 2026-11-30: không bắt buộc (form Khai thác mới không có Số thẻ lương)
  employeeId: z.number().nullable().optional(),
  trips: z
    .array(excavationTripReportTripRequestSchema)
    .min(1, "Cần ít nhất 1 chuyến"),
});

export type ExcavationTripReportTripRequest = z.infer<
  typeof excavationTripReportTripRequestSchema
>;

/**
 * Payload sửa 1 chuyến Khai thác — xem javadoc bản Vận tải
 * (`transportReportTripUpdateRequestSchema`) cho lý do đầy đủ. Phiếu Khai thác
 * định danh bằng (Ngày, Ca, MÁY XÚC, Số thẻ lương); `vehicleId` đã có sẵn ở
 * cấp chuyến nên không lặp lại ở đây.
 */
export const excavationTripReportTripUpdateRequestSchema =
  excavationTripReportTripRequestSchema.extend({
    reportDate: z.string().optional(),
    shiftId: z.number().optional(),
    excavatorDeviceId: z.number().optional(),
    employeeId: z.number().optional(),
    // 2026-12-25: Tầng xúc (cấp phiếu) — form "Chỉnh sửa" đổi tầng của dòng; trống = giữ tầng của phiếu
    excavationFloor: z.string().nullable().optional(),
    // 2026-12-08: nhiên liệu đầu xe (cấp phiếu) — dòng trùng chuyến đã báo "cập nhật tất cả"; trống = giữ nguyên
    fuelBeginning: z.number().nullable().optional(),
    fuelEnding: z.number().nullable().optional(),
    fuelReceived: z.number().nullable().optional(),
  });

export type ExcavationTripReportTripUpdateRequest = z.infer<
  typeof excavationTripReportTripUpdateRequestSchema
>;
export type ExcavationTripReportRequest = z.infer<
  typeof excavationTripReportRequestSchema
>;

export interface ApiResponse<T> {
  status: number;
  success: boolean;
  message: string;
  data: T;
  timestamp: string;
}

export interface ExcavationReportTripResponse {
  id: number;
  status?: "PENDING" | "APPROVED" | "REVISION_REQUESTED";
  note?: string;
  /** Ghi chú Thống kê gửi kèm khi yêu cầu sửa — chỉ có khi đang REVISION_REQUESTED. */
  revisionNote?: string | null;
  createdBySalaryCode?: string | null; // Người nhập chuyến (2026-12-03) — chuyến cũ null
  createdByFullName?: string | null;
  canModify?: boolean | null; // người đang đăng nhập được sửa/xoá chuyến này (2026-12-03)
  vehicleId?: number;
  vehicleCode?: string;
  vehicleName?: string;
  vehicleDepartmentName?: string;
  vehicleCategoryName?: string;
  tripCount: number;
  cargoTypeId: number;
  cargoTypeName: string;
  cargoGroupId?: number;
  cargoGroupName?: string;
  loadLevelType: "FULL_LOAD" | "RODA_2_3" | "OTHER";
  loadLevelCustomValue?: string | null;
  // 2026-11-30: form Khai thác theo Phân loại
  classificationId?: number | null;
  classificationCode?: string | null;
  classificationName?: string | null;
  excavationAreaId?: number | null;
  excavationAreaName?: string | null;
  excavationAreaCode?: string | null;
  cargoTypeCode?: string | null;
  receivingPointId?: number | null;
  receivingPointCode?: string | null;
  receivingPointName?: string | null;
  unloadingPointId?: number | null;
  unloadingPointCode?: string | null;
  unloadingPointName?: string | null;
  surveyFactor?: number | null;
  surveyFactorSoil?: number | null;
  surveyFactorMud?: number | null;
  /** Trừ vơi (tấn, chỉ dòng Than) — 2026-12-05 */
  deductionAmount?: number | null;
  /** Cột tự tính (máy chủ tính khi đọc, không lưu). */
  metrics?: ExcavationTripMetrics | null;
}

export interface ExcavationReportResponse {
  id: number;
  reportDate: string;
  shiftId: number;
  shiftName: string;
  excavatorDeviceId: number;
  excavatorDeviceCode: string;
  excavatorDeviceName: string;
  excavatorDeviceDepartmentName?: string;
  excavatorDeviceDepartmentCode?: string | null; // mã ĐVQL máy (2026-12-05)
  vehicleId?: number;
  vehicleCode?: string;
  vehicleName?: string;
  vehicleDepartmentName?: string;
  vehicleCategoryName?: string;
  excavationFloor?: string | null;
  receivingLocationId: number;
  receivingLocationName: string;
  fuelBeginning: number | null;
  fuelEnding: number | null;
  fuelReceived: number | null;
  fuelUsed?: number;
  employeeId: number;
  employeeSalaryCode: string;
  employeeFullName: string;
  fuelEnteredBySalaryCode?: string | null; // Người nhập nhiên liệu (khác người nhập chuyến)
  fuelEnteredByFullName?: string | null;
  employeeDepartmentName?: string;
  departmentId?: number;
  departmentName?: string;
  status?: "PENDING" | "APPROVED" | "REVISION_REQUESTED";
  note?: string;
  trips: ExcavationReportTripResponse[];
}

export interface PageResponse<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
  size: number;
  number: number;
}

export interface ExcavationReportBulkUpdateItem {
  id: number;
  data: ExcavationTripReportRequest;
}

export interface BulkDeleteResponse {
  requestedCount: number;
  deletedCount: number;
}

export interface ExcelImportResultResponse {
  totalRows: number;
  successReportCount: number;
  errorRowCount: number;
  errors: string[];
}

/**
 * Hàm hỗ trợ map dữ liệu từ 1 MiningSessionDraft (màn hình UI) thành ExcavationTripReportRequest (API Backend)
 */
export function buildExcavationTripRequestItem(
  t: TripRow,
  masterData: {
    rawVehicles: any[];
    rawCargoTypes: any[];
  },
  idx: number = 0,
): ExcavationTripReportTripRequest {
  // Map vehicleId cho từng chuyến
  // 2026-12-08: đúng y mã → số xe → tên → id (resolveDevice), không lấy "xe đầu tiên khớp một trong các trường"
  const vehicleItem = resolveDevice(masterData.rawVehicles ?? [], String(t.vehicleNo ?? ""));
  if (!vehicleItem) {
    throw new Error(
      `Chuyến #${idx + 1}: Số xe "${t.vehicleNo}" không tồn tại trong hệ thống`,
    );
  }
  const vehicleId = Number(vehicleItem.id);

  // Map cargoTypeId
  // 2026-12-08 (chủ dự án: "tất cả danh mục nhập liệu luôn tra theo mã"): mã / mã số, tên chỉ khi duy nhất — xem resolveCatalog
  const cargoTypeItem = resolveCatalog(masterData.rawCargoTypes, t.material);
  if (!cargoTypeItem) {
    throw new Error(
      `Chuyến #${idx + 1}: Loại hàng "${t.material}" không tồn tại trong hệ thống`,
    );
  }
  const cargoTypeId = Number(cargoTypeItem.id);

  // Map loadLevelType & loadLevelCustomValue
  let loadLevelType: "FULL_LOAD" | "RODA_2_3" | "OTHER" = "FULL_LOAD";
  let loadLevelCustomValue: string | null = null;

  if (isRodaStatus(t.loadStatus)) {
    loadLevelType = "RODA_2_3";
    loadLevelCustomValue = loadStatusToLevel(t.loadStatus).loadLevelCustomValue;
  } else if (t.loadStatus === "Khác" || t.loadStatus === "OTHER") {
    loadLevelType = "OTHER";
    loadLevelCustomValue = t.loadStatusNote
      ? t.loadStatusNote.trim().replace(/\s+/g, "")
      : "1/2";
  }

  return {
    vehicleId,
    tripCount: Number(t.tripCount) || 1,
    cargoTypeId,
    loadLevelType,
    loadLevelCustomValue:
      loadLevelType === "OTHER" ? loadLevelCustomValue : null,
  };
}

/**
 * Hàm hỗ trợ map dữ liệu từ 1 MiningSessionDraft (màn hình UI) thành ExcavationTripReportRequest (API Backend)
 */
export function buildExcavationReportRequest(
  sess: MiningSessionDraft,
  masterData: {
    rawShifts: any[];
    /**
     * Danh mục "Nơi chất tải" — PHẢI là dữ liệu từ `/api/pickup-points`
     * (`rawPickupPoints` của `useMasterData`), KHÔNG PHẢI `/api/locations`.
     * Hai bảng tình cờ trùng tên vài dòng (KX1..KX4) nhưng ID khác hẳn —
     * backend xác thực `receivingLocationId` qua `pickupPointRepository`,
     * nên nhầm sang `/api/locations` sẽ khiến LƯU LUÔN 404 "Nơi chất tải
     * không tồn tại: <id sai>" (bug thật, vá ngày 2026-09-08).
     */
    rawLocations: any[];
    rawExcavators: any[];
    rawVehicles: any[];
    rawUsers: any[];
    rawCargoTypes: any[];
    rawDepartments?: any[];
  },
): ExcavationTripReportRequest {
  // 1. Map shiftId
  const shiftItem = masterData.rawShifts.find(
    (s) =>
      String(s.name) === String(sess.shift) ||
      String(s.id) === String(sess.shift),
  );
  if (!shiftItem) {
    throw new Error(
      `Ca làm việc "${sess.shift}" không hợp lệ, vui lòng chọn lại từ danh sách`,
    );
  }
  const shiftId = Number(shiftItem.id);

  // 2. Map excavatorDeviceId
  const excavatorItem = resolveDevice(masterData.rawExcavators ?? [], String(sess.excavator ?? ""));
  if (!excavatorItem) {
    throw new Error(`Máy xúc "${sess.excavator}" không tồn tại trong hệ thống`);
  }
  const excavatorDeviceId = Number(excavatorItem.id);

  // 3. Map receivingLocationId (Nơi chất tải)
  const receivingLocItem = resolveCatalog(masterData.rawLocations, sess.pickupLocation);
  if (!receivingLocItem) {
    throw new Error(
      `Nơi chất tải "${sess.pickupLocation}" không tồn tại trong hệ thống`,
    );
  }
  const receivingLocationId = Number(receivingLocItem.id);

  // 4. Map employeeId (Người vận hành theo số thẻ lương)
  const userItem = masterData.rawUsers.find(
    (u) =>
      u.salaryCode === sess.operatorBadgeNo ||
      u.username === sess.operatorBadgeNo ||
      String(u.id) === String(sess.operatorBadgeNo),
  );
  if (!userItem) {
    throw new Error(
      `Số thẻ lương "${sess.operatorBadgeNo}" không tồn tại trong hệ thống`,
    );
  }
  const employeeId = Number(userItem.id);

  // 5. Map danh sách chuyến (trips)
  const trips: ExcavationTripReportTripRequest[] = sess.trips.map((t, idx) =>
    buildExcavationTripRequestItem(t, masterData, idx),
  );

  return {
    reportDate: sess.workingDate,
    shiftId,
    excavatorDeviceId,
    excavationFloor: sess.totalScoops !== "" ? String(sess.totalScoops) : null,
    receivingLocationId,
    fuelBeginning: sess.initialFuel === "" ? null : Number(sess.initialFuel), // ô trống gửi null, KHÔNG thành 0
    fuelEnding: sess.finalFuel === "" ? null : Number(sess.finalFuel),
    fuelReceived: sess.receivedFuel === "" ? null : Number(sess.receivedFuel),
    employeeId,
    trips,
  };
}

/**
 * Reverse Mapper: Chuyển dữ liệu ExcavationReportResponse từ backend sang MiningSessionDraft của UI Form
 */
export function mapReportResponseToDraft(
  report: ExcavationReportResponse,
): MiningSessionDraft {
  const fallbackVehicleNo =
    report.vehicleCode ||
    report.vehicleName ||
    "";
  const fallbackVehicleManagementUnit =
    report.vehicleDepartmentName ||
    "";
  const fallbackVehicleType =
    report.vehicleCategoryName ||
    "";

  return {
    _tempId: `sess_edit_${report.id}`,
    reportId: report.id,
    workingDate: report.reportDate || "",
    shift: report.shiftName || String(report.shiftId || ""),
    department: "",
    pickupLocation: report.receivingLocationName || "",
    excavator: report.excavatorDeviceCode || report.excavatorDeviceName || "",
    excavatorManagementUnit: report.excavatorDeviceDepartmentName || "",
    totalScoops: numberOrBlank(report.excavationFloor), // Tầng xúc 0 giữ là 0 (2026-12-09)
    initialFuel: report.fuelBeginning ?? "",
    receivedFuel: report.fuelReceived ?? "",
    finalFuel: report.fuelEnding ?? "",
    operatorBadgeNo: report.employeeSalaryCode || "",
    operatorName: report.employeeFullName || "",
    operatorUnit: report.employeeDepartmentName || "",
    trips: (report.trips || []).map((t, idx) => ({
      _tempId: `trip_edit_${t.id || idx}`,
      vehicleNo: t.vehicleCode || t.vehicleName || fallbackVehicleNo,
      vehicleManagementUnit: t.vehicleDepartmentName || fallbackVehicleManagementUnit,
      vehicleType: t.vehicleCategoryName || fallbackVehicleType,
      tripCount: t.tripCount || 1,
      material: t.cargoTypeCode || t.cargoTypeName || "",
      loadStatus:
        t.loadLevelType === "OTHER"
          ? "Khác"
          : t.loadLevelType === "RODA_2_3"
          ? rodaLabel(t.loadLevelCustomValue)
          : "Đủ tải",
      loadStatusNote: t.loadLevelType === "OTHER" ? t.loadLevelCustomValue || "" : "",
      src: t,
    })),
  };
}

/**
 * Reverse Mapper: Chuyển dữ liệu 1 chuyến ExcavationReportTripResponse sang MiningSessionDraft chỉ gồm chuyến đó
 */
export function mapExcavationTripResponseToDraft(
  tripRes: ExcavationReportTripResponse,
  baseRecord?: any,
): MiningSessionDraft {
  let workingDate = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}-${String(new Date().getDate()).padStart(2, "0")}`;
  if (baseRecord?.createdAt) {
    workingDate = baseRecord.createdAt;
  } else if (baseRecord?.year && baseRecord?.month && baseRecord?.day) {
    workingDate = `${baseRecord.year}-${String(baseRecord.month).padStart(2, "0")}-${String(baseRecord.day).padStart(2, "0")}`;
  }

  const rawShift = String(baseRecord?.shift || "1");
  const cleanShift = rawShift.replace(/^ca\s+/i, "").trim();

  return {
    _tempId: `sess_mining_trip_${tripRes.id}_${Date.now()}`,
    reportId: baseRecord?.reportId,
    singleTripId: tripRes.id,
    revisionNote: tripRes.revisionNote || undefined,
    workingDate,
    shift: cleanShift || "1",
    department: baseRecord?.departmentName || "",
    pickupLocation: baseRecord?.pickupLocation || "",
    excavator:
      baseRecord?.excavator ||
      baseRecord?.mineCode ||
      "",
    excavatorManagementUnit:
      baseRecord?.excavatorManagementUnit ||
      baseRecord?.miningUnit ||
      "",
    totalScoops:
      baseRecord?.totalScoops !== undefined && baseRecord?.totalScoops !== ""
        ? baseRecord.totalScoops
        : numberOrBlank(baseRecord?.excavationBench),
    initialFuel: baseRecord?.initialFuel ?? "",
    receivedFuel: baseRecord?.receivedFuel ?? "",
    finalFuel: baseRecord?.finalFuel ?? "",
    operatorBadgeNo: baseRecord?.operatorBadgeNo || "",
    operatorName: baseRecord?.operatorName || "",
    operatorUnit: baseRecord?.operatorUnit || "",
    trips: [
      {
        _tempId: `trip_${tripRes.id}_${Date.now()}`,
        vehicleNo:
          tripRes.vehicleCode ||
          tripRes.vehicleName ||
          baseRecord?.vehicleNo ||
          baseRecord?.transportVehicleNo ||
          "",
        vehicleManagementUnit:
          tripRes.vehicleDepartmentName ||
          baseRecord?.vehicleManagementUnit ||
          "",
        vehicleType:
          tripRes.vehicleCategoryName ||
          baseRecord?.vehicleType ||
          "",
        tripCount: tripRes.tripCount || 1,
        material: tripRes.cargoTypeCode || tripRes.cargoTypeName || "",
        loadStatus:
          tripRes.loadLevelType === "OTHER"
            ? "Khác"
            : tripRes.loadLevelType === "RODA_2_3"
            ? rodaLabel(tripRes.loadLevelCustomValue)
            : "Đủ tải",
        loadStatusNote: tripRes.loadLevelType === "OTHER" ? tripRes.loadLevelCustomValue || "" : "",
        src: tripRes,
      },
    ],
  };
}

/**
 * Gọi API GET /api/excavation-reports/trips/{tripId} (Lấy chi tiết 1 chuyến)
 */
export async function fetchExcavationTripById(
  tripId: number,
): Promise<ApiResponse<ExcavationReportTripResponse>> {
  const res = await api.get(`/excavation-reports/trips/${tripId}`);
  return res.data;
}

/**
 * Gọi API POST /api/excavation-reports
 */
export async function createExcavationTripReport(
  payload: ExcavationTripReportRequest,
): Promise<ApiResponse<ExcavationReportResponse>> {
  const validatedPayload = excavationTripReportRequestSchema.parse(payload);
  const res = await api.post("/excavation-reports", validatedPayload);
  return res.data;
}

/**
 * Gọi API GET /api/excavation-reports
 */
/** Bảng báo nhiên liệu: CHỈ phiếu đã có nhiên liệu (dữ liệu do người nhập nhiên liệu báo riêng, không lẫn phiếu chuyến). */
export async function fetchExcavationFuelReports(params: {
  fromDate: string;
  toDate: string;
  shiftIds?: number[];
  excavatorIds?: number[];
  page?: number;
  size?: number;
}): Promise<ApiResponse<PageResponse<ExcavationReportResponse>>> {
  const res = await api.get("/excavation-reports/fuel", { params });
  return res.data;
}

export async function fetchExcavationReports(params: {
  fromDate?: string;
  toDate?: string;
  shiftIds?: number[];
  excavatorIds?: number[];
  receivingLocationIds?: number[];
  excavationFloors?: string[];
  page?: number;
  size?: number;
}): Promise<ApiResponse<PageResponse<ExcavationReportResponse> | ExcavationReportResponse[]>> {
  if (params.page == null && params.size == null) {
    // Không chỉ định trang → tải HẾT (trước đây chỉ nhận trang đầu 20 phiếu, xem lib/fetchAllPages.ts)
    let wrapper: any = null;
    const merged = await fetchAllPages<ExcavationReportResponse>(async (page, size) => {
      const r = await api.get("/excavation-reports", { params: { ...params, page, size } });
      wrapper = r.data;
      return r.data?.data;
    });
    return { ...(wrapper ?? {}), data: merged } as ApiResponse<PageResponse<ExcavationReportResponse>>;
  }
  const res = await api.get("/excavation-reports", { params });
  return res.data;
}

/**
 * Gọi API GET /api/excavation-reports/excavation-floors — toàn bộ giá trị
 * Tầng xúc trong khoảng ngày, ĐỘC LẬP phân trang và mọi bộ lọc khác. Dùng
 * để dựng tuỳ chọn cho ô lọc "Tầng xúc": nếu gom từ danh sách chuyến đã
 * phân trang, tầng chỉ xuất hiện ở trang chưa xem thì không chọn được.
 */
export async function fetchDistinctExcavationFloors(
  fromDate: string,
  toDate: string,
): Promise<ApiResponse<string[]>> {
  const res = await api.get("/excavation-reports/excavation-floors", {
    params: { fromDate, toDate },
  });
  return res.data;
}

/**
 * Gọi API GET /api/excavation-reports/{id}
 */
export async function fetchExcavationReportById(
  id: number,
): Promise<ApiResponse<ExcavationReportResponse>> {
  const res = await api.get(`/excavation-reports/${id}`);
  return res.data;
}

/** NHIỀU phiếu trong MỘT yêu cầu (2026-12-08 — mở "Chỉnh sửa" nhiều dòng; trước gọi GET /{id} cho từng phiếu). */
export async function fetchExcavationReportsByIds(ids: number[]): Promise<ExcavationReportResponse[]> {
  const res = await api.post("/excavation-reports/by-ids", ids);
  return (res.data?.data as ExcavationReportResponse[]) ?? [];
}

/**
 * Gọi API PUT /api/excavation-reports/{id}
 */
export async function updateExcavationTripReport(
  id: number,
  payload: ExcavationTripReportRequest,
): Promise<ApiResponse<ExcavationReportResponse>> {
  const validatedPayload = excavationTripReportRequestSchema.parse(payload);
  const res = await api.put(`/excavation-reports/${id}`, validatedPayload);
  return res.data;
}

/**
 * Gọi API DELETE /api/excavation-reports/{id}
 */
export async function deleteExcavationTripReport(
  id: number,
): Promise<ApiResponse<void>> {
  const res = await api.delete(`/excavation-reports/${id}`);
  return res.data;
}

/**
 * Gọi API POST /api/excavation-reports/bulk
 */
export async function bulkCreateExcavationTripReports(
  payloads: ExcavationTripReportRequest[],
): Promise<ApiResponse<ExcavationReportResponse[]>> {
  const validatedPayloads = z
    .array(excavationTripReportRequestSchema)
    .parse(payloads);
  const res = await api.post("/excavation-reports/bulk", validatedPayloads);
  return res.data;
}

/**
 * Gọi API PUT /api/excavation-reports/bulk
 */
export async function bulkUpdateExcavationTripReports(
  items: ExcavationReportBulkUpdateItem[],
): Promise<ApiResponse<ExcavationReportResponse[]>> {
  const validatedItems = items.map((item) => ({
    id: item.id,
    data: excavationTripReportRequestSchema.parse(item.data),
  }));
  const res = await api.put("/excavation-reports/bulk", validatedItems);
  return res.data;
}

export interface ExcavationTripBulkUpdateItem {
  id: number;
  data: ExcavationTripReportTripRequest;
}

/**
 * Gọi API PUT /api/excavation-reports/trips/{tripId} (Sửa 1 chuyến)
 */
export async function updateExcavationTrip(
  tripId: number,
  payload: ExcavationTripReportTripUpdateRequest,
): Promise<ApiResponse<ExcavationReportTripResponse>> {
  const validatedPayload =
    excavationTripReportTripUpdateRequestSchema.parse(payload);
  const res = await api.put(`/excavation-reports/trips/${tripId}`, validatedPayload);
  return res.data;
}

/**
 * Gọi API DELETE /api/excavation-reports/trips/{tripId} (Xóa 1 chuyến)
 */
export async function deleteExcavationTrip(
  tripId: number,
): Promise<ApiResponse<void>> {
  const res = await api.delete(`/excavation-reports/trips/${tripId}`);
  return res.data;
}

/**
 * Gọi API PUT /api/excavation-reports/trips/bulk (Sửa nhiều chuyến)
 */
export async function bulkUpdateExcavationTrips(
  items: ExcavationTripBulkUpdateItem[],
): Promise<ApiResponse<ExcavationReportTripResponse[]>> {
  const validatedItems = items.map((item) => ({
    id: item.id,
    data: excavationTripReportTripRequestSchema.parse(item.data),
  }));
  const res = await api.put("/excavation-reports/trips/bulk", validatedItems);
  return res.data;
}

/**
 * Gọi API DELETE /api/excavation-reports/trips/bulk (Xóa nhiều chuyến)
 */
export async function bulkDeleteExcavationTrips(
  ids: number[],
): Promise<ApiResponse<BulkDeleteResponse>> {
  const res = await api.delete("/excavation-reports/trips/bulk", { data: { ids } });
  return res.data;
}

/** Một dòng báo nhiên liệu Khai thác RIÊNG (2026-12-04) — POST /api/excavation-reports/fuel */
export interface ExcavationFuelItem {
  reportDate: string; // yyyy-MM-dd
  shiftId: number;
  excavatorDeviceId: number;
  employeeId?: number | null;
  fuelBeginning?: number | null;
  fuelReceived?: number | null;
  fuelEnding?: number | null;
  /** Chỉnh sửa: id phiếu đang giữ nhiên liệu — đổi Ngày / Ca / Máy xúc thì nhiên liệu chuyển sang phiếu mới */
  sourceReportId?: number | null;
}

export async function saveExcavationFuel(items: ExcavationFuelItem[]): Promise<ApiResponse<unknown>> {
  const res = await api.post("/excavation-reports/fuel", items);
  return res.data;
}

/**
 * Gọi API DELETE /api/excavation-reports/bulk (Xóa nhiều báo cáo ca)
 */
export async function bulkDeleteExcavationTripReports(
  ids: number[],
): Promise<ApiResponse<BulkDeleteResponse>> {
  const res = await api.delete("/excavation-reports/bulk", { data: { ids } });
  return res.data;
}

/**
 * Gọi API GET /api/excavation-reports/export
 */
export async function exportExcavationReports(params: {
  fromDate: string;
  toDate: string;
  shiftIds?: number[];
  excavatorIds?: number[];
  receivingLocationIds?: number[];
  excavationFloors?: string[];
}): Promise<Blob> {
  const res = await api.get("/excavation-reports/export", {
    params,
    responseType: "blob",
  });
  return res.data;
}

/** POST /api/excavation-reports/export-selected — chỉ các chuyến đã tick (2026-12-05). */
/** `grid` = bộ lọc + sắp xếp của bảng đang xem → file ra đúng thứ tự hàng của bảng (2026-12-09). */
export async function exportSelectedExcavationReports(body: { fromDate: string; toDate: string; tripIds: number[]; grid?: unknown; all?: boolean }): Promise<Blob> {
  const res = await api.post("/excavation-reports/export-selected", body, { responseType: "blob" });
  return res.data;
}

/**
 * Gọi API POST /api/excavation-reports/import
 */
export async function importExcavationReports(
  file: File,
  removed: "ASK" | "DELETE" | "KEEP" = "KEEP", // dòng đã xoá khỏi file — xem shared/removedRows
): Promise<ApiResponse<ExcelImportResultResponse>> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("removed", removed);
  const res = await api.post("/excavation-reports/import", formData, {
    headers: {
      "Content-Type": "multipart/form-data",
    },
  });
  return res.data;
}

/**
 * React Query Hooks
 */
export function useImportExcavationReportsMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (file: File) => importExcavationReports(file),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["excavationReports"] });
      queryClient.invalidateQueries({ queryKey: ["statistics"] });
    },
  });
}

export function useCreateExcavationTripReportMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: ExcavationTripReportRequest) =>
      createExcavationTripReport(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["excavationReports"] });
      queryClient.invalidateQueries({ queryKey: ["statistics"] });
    },
  });
}

export function useUpdateExcavationTripReportMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: number;
      payload: ExcavationTripReportRequest;
    }) => updateExcavationTripReport(id, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["excavationReports"] });
      queryClient.invalidateQueries({ queryKey: ["statistics"] });
    },
  });
}

export function useDeleteExcavationTripReportMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: number) => deleteExcavationTripReport(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["excavationReports"] });
      queryClient.invalidateQueries({ queryKey: ["statistics"] });
    },
  });
}

export function useBulkCreateExcavationTripReportMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payloads: ExcavationTripReportRequest[]) =>
      bulkCreateExcavationTripReports(payloads),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["excavationReports"] });
      queryClient.invalidateQueries({ queryKey: ["statistics"] });
    },
  });
}

export function useBulkUpdateExcavationTripReportMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (items: ExcavationReportBulkUpdateItem[]) =>
      bulkUpdateExcavationTripReports(items),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["excavationReports"] });
      queryClient.invalidateQueries({ queryKey: ["statistics"] });
    },
  });
}

export function useBulkDeleteExcavationTripReportMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (ids: number[]) => bulkDeleteExcavationTripReports(ids),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["excavationReports"] });
      queryClient.invalidateQueries({ queryKey: ["statistics"] });
    },
  });
}

export function useExcavationReportsQuery(
  params: {
    fromDate?: string;
    toDate?: string;
    shiftIds?: number[];
    excavatorIds?: number[];
    receivingLocationIds?: number[];
    excavationFloors?: string[];
    page?: number;
    size?: number;
  },
  options?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: ["excavationReports", params],
    queryFn: () => fetchExcavationReports(params),
    enabled: options?.enabled ?? true,
  });
}

export function useExcavationReportByIdQuery(
  id: number | null,
  enabled = true,
) {
  return useQuery({
    queryKey: ["excavationReport", id],
    queryFn: () => fetchExcavationReportById(id!),
    enabled: Boolean(id) && enabled,
  });
}

// ─── Trip-level Mutation Hooks ───────────────────────────────────────────────

export function useUpdateExcavationTripMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      tripId,
      payload,
    }: {
      tripId: number;
      payload: ExcavationTripReportTripUpdateRequest;
    }) => updateExcavationTrip(tripId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["excavationReports"] });
      queryClient.invalidateQueries({ queryKey: ["reconciliation"] });
      queryClient.invalidateQueries({ queryKey: ["statistics"] });
    },
  });
}

export function useDeleteExcavationTripMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (tripId: number) => deleteExcavationTrip(tripId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["excavationReports"] });
      queryClient.invalidateQueries({ queryKey: ["reconciliation"] });
      queryClient.invalidateQueries({ queryKey: ["statistics"] });
    },
  });
}

export function useBulkUpdateExcavationTripsMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (items: ExcavationTripBulkUpdateItem[]) =>
      bulkUpdateExcavationTrips(items),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["excavationReports"] });
      queryClient.invalidateQueries({ queryKey: ["reconciliation"] });
      queryClient.invalidateQueries({ queryKey: ["statistics"] });
    },
  });
}

export function useBulkDeleteExcavationTripsMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (ids: number[]) => bulkDeleteExcavationTrips(ids),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["excavationReports"] });
      queryClient.invalidateQueries({ queryKey: ["reconciliation"] });
      queryClient.invalidateQueries({ queryKey: ["statistics"] });
    },
  });
}


/**
 * "Báo chuyến": PUT /api/excavation-reports/trips/submit — chuyển các chuyến NHÁP (DRAFT) sang Chờ duyệt để vào Đối chiếu.
 * Chuyến không phải nháp bị bỏ qua. Trả về số chuyến đã báo.
 */
export async function submitExcavationTrips(tripIds: number[]): Promise<number> {
  const res = await api.put("/excavation-reports/trips/submit", { ids: tripIds });
  return Number(res.data?.data ?? 0);
}

// ── 2026-11-30 (chủ dự án): form Khai thác theo Phân loại — cột TỰ TÍNH (máy chủ tính theo công thức sheet THAN/ĐẤT) ──

/** Kết quả tự tính của một dòng — khớp ExcavationTripMetrics (backend). Ô null = thiếu danh mục (xem `warnings`). */
export interface ExcavationTripMetrics {
  kind?: "THAN" | "DAT" | null;
  vehicleUnit?: string | null;
  vehicleType?: string | null;
  floorGroup?: number | null;
  model?: number | null;
  density?: number | null;
  coalXit?: number | null;
  coalXitSt1?: number | null;
  coalXitSt2?: number | null;
  xitM3?: number | null;
  xitTon?: number | null;
  xitTonSt1?: number | null;
  xitTonSt2?: number | null;
  coal?: number | null;
  coalSurvey?: number | null;
  totalM3?: number | null;
  /** Tổng tấn = Tổng m3 × Tỷ trọng (2026-12-05, cả Than lẫn Đất) */
  totalTon?: number | null;
  soilBlockM3?: number | null;
  mudBlockM3?: number | null;
  mudLooseM3?: number | null;
  shiftNorm?: number | null;
  // ĐẤT — thêm theo Book3 (Gộp vỉa, Tấn DDLT, các cột trắc địa)
  seamGroup?: string | null;
  ddltTon?: number | null;
  ddltSurveyTon?: number | null;
  totalSurveyM3?: number | null;
  soilBlockSurveyM3?: number | null;
  mudBlockSurveyM3?: number | null;
  mudLooseSurveyM3?: number | null;
  warnings?: string[];
}

/** Một dòng đang nhập gửi lên để tính trước (chưa lưu). */
export type ExcavationMetricsPreviewItem = Partial<ExcavationTripReportTripRequest> & {
  reportDate?: string | null;
  excavatorDeviceId?: number | null;
  excavationFloor?: string | null;
};

/** POST /api/excavation-reports/metrics-preview — tính các cột tự tính cho các dòng đang nhập. */
export async function previewExcavationMetrics(items: ExcavationMetricsPreviewItem[]): Promise<ExcavationTripMetrics[]> {
  const res = await api.post("/excavation-reports/metrics-preview", items);
  return (res.data?.data ?? []) as ExcavationTripMetrics[];
}

/** XOÁ nhiên liệu của các phiếu đã chọn (bảng nhiên liệu): chuyến giữ nguyên, phiếu chỉ có nhiên liệu thì bỏ luôn. */
export async function clearExcavationFuel(ids: number[]): Promise<number> {
  const res = await api.post("/excavation-reports/fuel/clear", ids);
  return (res.data?.data as number) ?? 0;
}
