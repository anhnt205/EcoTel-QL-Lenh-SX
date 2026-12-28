import { z } from "zod";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "@/config/api.config";
import { fetchAllPages } from "@/lib/fetchAllPages";
import { isRodaStatus, loadStatusToLevel, rodaLabel, withDefaultExcavationArea } from "../shared/constants.ts";
import { resolveCatalog, resolveDevice } from "../shared/smartEntryLogic.ts";
import { transportApi } from "../shared/transportChannel.ts";
import { integerOrNull, numberOrNull } from "../shared/zeroSafe.ts";
import type {
  TransportSessionDraft,
  TransportTripRow,
} from "../components/TransportHeaderDetailModal";

export const transportReportTripRequestSchema = z.object({
  rainyDay: z.boolean().optional(),
  supplementaryVehicle: z.boolean().optional(),
  vehicleShift: z.number().nullable().optional(), // Ca xe 1/2/3
  // Bốn trường "(Báo chuyến)" còn lại — để trống được, trống KHÁC 0.
  averageLift: z.number().nullable().optional(), // Nâng tải bình quân (2026-12-03, chỉ theo dõi)
  ctnbDeviationCoefficient: z.number().nullable().optional(), // Hệ số CTNB (2026-12-24)
  weighedWeightTon: z.number().nullable().optional(),
  provisionalModel: z.number().nullable().optional(),
  provisionalDensity: z.number().nullable().optional(),
  deductionAmount: z.number().nullable().optional(),
  wasteRockTon: z.number().nullable().optional(),
  excavationAreaId: z
    .number({ message: "Khu vực xúc không hợp lệ" })
    .min(1, "Khu vực xúc là bắt buộc"),
  // không bắt buộc (2026-12-10): để trống = chuyến chưa gán Máy xúc
  excavatorDeviceId: z.number({ message: "Máy xúc không hợp lệ" }).nullable().optional(),
  // không bắt buộc (2026-12-18): để trống = chuyến chưa có Nơi nhận tải
  loadingPointId: z.number({ message: "Nơi nhận tải không hợp lệ" }).nullable().optional(),
  receivingFloor: z.number().nullable().optional(),
  unloadingFloor: z.string().nullable().optional(),
  totalRouteDistanceKm: z.number().nullable().optional(),
  totalRouteLiftM: z.number().nullable().optional(),
  localSlopeDistanceKm: z.number().nullable().optional(),
  localSlopeM: z.number().nullable().optional(),
  unloadingPointId: z
    .number({ message: "Nơi dỡ tải không hợp lệ" })
    .min(1, "Nơi dỡ tải là bắt buộc"),
  cargoTypeId: z
    .number({ message: "Loại hàng không hợp lệ" })
    .min(1, "Loại hàng là bắt buộc"),
  tripCount: z.number().min(1, "Số chuyến phải >= 1"),
  loadLevelType: z.enum(["FULL_LOAD", "RODA_2_3", "OTHER"]),
  loadLevelCustomValue: z
    .string()
    .nullable()
    .optional()
    .refine((val) => !val || val === "2/3T" || /^\d+\/[1-9]\d*$/.test(val), {
      message: "Chỉ chấp nhận dạng phân số không khoảng trắng, ví dụ: 1/2, 2/3",
    }),
});

export const transportReportRequestSchema = z.object({
  reportDate: z
    .string({ message: "Thời gian là bắt buộc" })
    .min(1, "Thời gian là bắt buộc"),
  shiftId: z.number({ message: "Ca là bắt buộc" }).min(1, "Ca là bắt buộc"),
  vehicleId: z
    .number({ message: "Số xe là bắt buộc" })
    .min(1, "Số xe là bắt buộc"),
  // 2026-12-20: Số thẻ lương không bắt buộc — trống = không gửi employeeId (phiếu chưa gán thẻ lương)
  employeeId: z
    .number({ message: "Số thẻ lương không hợp lệ" })
    .min(1, "Số thẻ lương không hợp lệ")
    .nullable()
    .optional(),
  fuelBeginning: z.number().nullable(), // để trống = null (2026-11-27: cho phép để trống nhiên liệu)
  fuelEnding: z.number().nullable(),
  fuelReceived: z.number().nullable(),
  trips: z
    .array(transportReportTripRequestSchema)
    .min(1, "Cần ít nhất 1 chuyến"),
});

export type TransportReportTripRequest = z.infer<
  typeof transportReportTripRequestSchema
>;

/**
 * Payload sửa 1 chuyến: ngoài các trường cấp chuyến còn kèm 4 trường cấp PHIẾU
 * (Ngày, Ca, Số xe, Số thẻ lương). Bắt buộc phải khai ở schema — `.parse()` của
 * zod CẮT BỎ mọi key không khai báo, nên trước đây dù form có gửi kèm Ca thì
 * cũng bị loại sạch trước khi ra khỏi trình duyệt. Backend nhận 4 trường này để
 * chuyển chuyến sang phiếu đúng. Chốt 2026-09-09.
 */
export const transportReportTripUpdateRequestSchema =
  transportReportTripRequestSchema.extend({
    reportDate: z.string().optional(),
    shiftId: z.number().optional(),
    vehicleId: z.number().optional(),
    employeeId: z.number().optional(),
    // 2026-12-08: nhiên liệu đầu xe (cấp phiếu) — dòng trùng chuyến đã báo "cập nhật tất cả"; trống = giữ nguyên
    fuelBeginning: z.number().nullable().optional(),
    fuelEnding: z.number().nullable().optional(),
    fuelReceived: z.number().nullable().optional(),
  });

export type TransportReportTripUpdateRequest = z.infer<
  typeof transportReportTripUpdateRequestSchema
>;
export type TransportReportRequest = z.infer<
  typeof transportReportRequestSchema
>;

export interface ApiResponse<T> {
  status: number;
  success: boolean;
  message: string;
  data: T;
  timestamp: string;
}

export interface TransportReportTripResponse {
  id: number;
  status?: "PENDING" | "APPROVED" | "REVISION_REQUESTED";
  note?: string;
  /** Ghi chú Thống kê gửi kèm khi yêu cầu sửa — chỉ có khi đang REVISION_REQUESTED. */
  revisionNote?: string | null;
  vehicleId?: number;
  vehicleCode?: string;
  vehicleName?: string;
  vehicleDepartmentName?: string;
  vehicleCategoryName?: string;
  rainyDay?: boolean;
  supplementaryVehicle?: boolean;
  vehicleShift?: number | null; // Ca xe 1/2/3
  seamGroupName?: string | null; // Nhóm vỉa của Nơi nhận tải
  averageLift?: number | null; // Nâng tải bình quân (2026-12-03)
  ctnbDeviationCoefficient?: number | null; // Hệ số CTNB (2026-12-24)
  createdBySalaryCode?: string | null; // Người nhập chuyến (2026-12-03) — chuyến cũ null
  createdByFullName?: string | null;
  canModify?: boolean | null; // người đang đăng nhập được sửa/xoá chuyến này (2026-12-03)
  weighedWeightTon?: number | null;
  provisionalModel?: number | null;
  provisionalDensity?: number | null;
  deductionAmount?: number | null;
  wasteRockTon?: number | null;
  excavationAreaId: number;
  excavationAreaName: string;
  excavatorDeviceId?: number | null;
  excavatorDeviceName?: string | null;
  loadingPointId: number;
  loadingPointName: string;
  receivingFloor?: number | null;
  receivingFloorGroup?: number | null;
  unloadingFloor?: string | null;
  totalRouteDistanceKm?: number | null;
  totalRouteLiftM?: number | null;
  localSlopeDistanceKm?: number | null;
  localSlopeM?: number | null;
  unloadingPointId: number;
  unloadingPointName: string;
  cargoTypeId: number;
  cargoTypeName: string;
  cargoGroupId?: number;
  cargoGroupName?: string;
  // 2026-11-30: mã để bảng hiển thị MÃ
  cargoTypeCode?: string | null;
  excavationAreaCode?: string | null;
  excavatorDeviceCode?: string | null;
  excavatorDepartmentName?: string | null; // ĐVQL máy (2026-12-03)
  excavatorDepartmentCode?: string | null;
  loadingPointCode?: string | null;
  unloadingPointCode?: string | null;
  tripCount: number;
  loadLevelType: "FULL_LOAD" | "RODA_2_3" | "OTHER";
  loadLevelCustomValue?: string | null;
}

export interface TransportReportResponse {
  id: number;
  reportDate: string;
  shiftId: number;
  shiftName: number | string;
  vehicleId?: number;
  vehicleCode?: string;
  vehicleName?: string;
  vehicleDepartmentName?: string;
  vehicleDepartmentCode?: string | null; // ĐVQL xe (2026-12-03)
  vehicleCategoryName?: string;
  vehicleTypeName?: string | null; // Chủng loại xe theo danh mục thiết bị (2026-12-03)
  vehicleMaterialName?: string | null;
  employeeId: number;
  employeeSalaryCode: string;
  employeeFullName: string;
  employeeDepartmentName?: string;
  employeeDepartmentCode?: string; // mã đơn vị theo Số thẻ lương (bảng hiện mã)
  departmentId?: number;
  departmentName?: string;
  fuelBeginning: number | null;
  fuelEnding: number | null;
  fuelReceived: number | null;
  fuelUsed?: number;
  status?: "PENDING" | "APPROVED" | "REVISION_REQUESTED";
  note?: string;
  trips: TransportReportTripResponse[];
}

export interface PageResponse<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
  size: number;
  number: number;
}

export interface TransportReportBulkUpdateItem {
  id: number;
  data: TransportReportRequest;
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

export function buildTransportTripRequestItem(
  t: TransportTripRow,
  masterData: {
    rawLocations: any[];
    rawExcavators: any[];
    rawCargoTypes: any[];
    rawDepartments?: any[];
    rawExcavationAreas?: any[];
    rawReceivingPoints?: any[];
    rawUnloadingPoints?: any[];
  },
  idx: number = 0,
): TransportReportTripRequest {
  // Map excavationAreaId (Khu vực xúc) — tra đúng danh mục "excavation_areas"
  // (FK thật của cột excavation_area_id), KHÔNG tra rawLocations/rawDepartments
  // như trước đây (2 danh sách đó là danh mục KHÁC, id không tương ứng nên
  // backend luôn từ chối với "Khu vực xúc không tồn tại: <id>").
  // 2026-12-08 (chủ dự án: "tất cả danh mục nhập liệu luôn tra theo mã"): mã / mã số, tên chỉ khi duy nhất — xem resolveCatalog
  const areaItem = resolveCatalog(masterData.rawExcavationAreas, withDefaultExcavationArea(t.excavationArea)); // để trống → Cao Sơn (CS), chủ dự án 2026-12-18
  if (!areaItem) {
    throw new Error(
      `Chuyến #${idx + 1}: Khu vực xúc "${withDefaultExcavationArea(t.excavationArea)}" không tồn tại trong hệ thống`,
    );
  }
  const excavationAreaId = Number(areaItem.id);

  // Map excavatorDeviceId (Máy xúc)
  // 2026-12-05: đúng y mã trước, rồi mới bỏ dấu chấm cuối (P2 ↔ P2.) — resolveDevice
  // Máy xúc không bắt buộc (2026-12-10): để trống → null; có gõ mà không có trong danh mục vẫn báo lỗi
  const excavatorText = String(t.excavatorEquipment ?? "").trim();
  let excavatorDeviceId: number | null = null;
  if (excavatorText) {
    const excavatorItem = resolveDevice(masterData.rawExcavators, excavatorText);
    if (!excavatorItem) {
      throw new Error(`Chuyến #${idx + 1}: Máy xúc "${t.excavatorEquipment}" không tồn tại trong hệ thống`);
    }
    excavatorDeviceId = Number(excavatorItem.id);
  }

  // Map loadingPointId (Nơi nhận tải) — tra danh mục "receiving_points"
  // (FK thật của loading_point_id), không phải rawLocations.
  const loadingLocItem = String(t.pickupLocation ?? "").trim() ? resolveCatalog(masterData.rawReceivingPoints, t.pickupLocation) : null;
  if (String(t.pickupLocation ?? "").trim() && !loadingLocItem) {
    throw new Error(
      `Chuyến #${idx + 1}: Nơi nhận tải "${t.pickupLocation}" không tồn tại trong hệ thống`,
    );
  }
  const loadingPointId = loadingLocItem ? Number(loadingLocItem.id) : null;

  // Map unloadingPointId (Nơi dỡ tải) — tra danh mục "unloading_points"
  // (FK thật của unloading_point_id), không phải rawLocations.
  const unloadingLocItem = resolveCatalog(masterData.rawUnloadingPoints, t.unloadLocationName);
  if (!unloadingLocItem) {
    throw new Error(
      `Chuyến #${idx + 1}: Nơi dỡ tải "${t.unloadLocationName}" không tồn tại trong hệ thống`,
    );
  }
  const unloadingPointId = Number(unloadingLocItem.id);

  // Map cargoTypeId
  const cargoTypeItem = resolveCatalog(masterData.rawCargoTypes, t.cargoType);
  if (!cargoTypeItem) {
    throw new Error(
      `Chuyến #${idx + 1}: Loại hàng "${t.cargoType}" không tồn tại trong hệ thống`,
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
    rainyDay: Boolean(t.isRainyDay),
    supplementaryVehicle: Boolean(t.isTraineeVehicle),
    vehicleShift: ["1", "2", "3"].includes(String(t.vehicleShift ?? "")) ? Number(t.vehicleShift) : null,
    averageLift: t.averageLift === "" || t.averageLift == null ? null : Number(t.averageLift),
    ctnbDeviationCoefficient: t.ctnbDeviationCoefficient === "" || t.ctnbDeviationCoefficient == null ? null : Number(t.ctnbDeviationCoefficient),
    weighedWeightTon: t.weighedWeightTon === "" ? null : Number(t.weighedWeightTon),
    provisionalModel: t.provisionalModel === "" ? null : Number(t.provisionalModel),
    provisionalDensity: t.provisionalDensity === "" ? null : Number(t.provisionalDensity),
    deductionAmount: t.deductionAmount === "" ? null : Number(t.deductionAmount),
    wasteRockTon: t.wasteRockTon === "" ? null : Number(t.wasteRockTon),
    excavationAreaId,
    excavatorDeviceId,
    loadingPointId,
    receivingFloor:
      t.pickupBench !== "" && t.pickupBench !== undefined && t.pickupBench !== null
        ? integerOrNull(t.pickupBench) // 0 giữ là 0 (2026-12-09), chỉ ô trống mới là null
        : null,
    unloadingFloor: t.unloadBench || null,
    totalRouteDistanceKm: numberOrNull(t.fullRouteDistance),
    totalRouteLiftM: numberOrNull(t.fullRouteElevate),
    localSlopeDistanceKm: numberOrNull(t.localSlopeDist),
    localSlopeM: numberOrNull(t.localSlopeDegree),
    unloadingPointId,
    cargoTypeId,
    tripCount: Number(t.tripCount) || 0,
    loadLevelType,
    loadLevelCustomValue:
      loadLevelType === "OTHER" ? loadLevelCustomValue : null,
  };
}

/**
 * Hàm hỗ trợ map dữ liệu từ TransportSessionDraft (UI Form) thành TransportReportRequest (API Backend)
 */
export function buildTransportReportRequest(
  sess: TransportSessionDraft,
  masterData: {
    rawShifts: any[];
    rawLocations: any[];
    rawExcavators: any[];
    rawVehicles: any[];
    rawUsers: any[];
    rawCargoTypes: any[];
    rawDepartments?: any[];
    rawExcavationAreas?: any[];
    rawReceivingPoints?: any[];
    rawUnloadingPoints?: any[];
  },
): TransportReportRequest {
  // 1. Map shiftId
  const shiftItem = masterData.rawShifts.find(
    (s) =>
      String(s.name) === String(sess.shift) ||
      String(s.id) === String(sess.shift) ||
      String(s.name).replace(/^ca\s+/i, "").trim() ===
        String(sess.shift).replace(/^ca\s+/i, "").trim(),
  );
  if (!shiftItem) {
    throw new Error(
      `Ca làm việc "${sess.shift}" không hợp lệ, vui lòng chọn lại từ danh sách`,
    );
  }
  const shiftId = Number(shiftItem.id);

  // 2. Map vehicleId (Header)
  // 2026-12-05: đúng y mã → số xe → tên → id, rồi mới bỏ dấu chấm cuối (P2 ↔ P2.) — resolveDevice
  const vehicleItem = resolveDevice(masterData.rawVehicles, String(sess.vehicleNo ?? ""));
  if (!vehicleItem) {
    throw new Error(
      `Số xe "${sess.vehicleNo}" không tồn tại trong hệ thống`,
    );
  }
  const vehicleId = Number(vehicleItem.id);

  // 3. Map employeeId (Người vận hành theo số thẻ lương)
  // 2026-12-20: Số thẻ lương không bắt buộc — để trống thì không gán nhân viên; nhập mà không có trong hệ thống vẫn báo lỗi
  const badge = String(sess.operatorBadgeNo ?? "").trim();
  let employeeId: number | null = null;
  if (badge) {
    const userItem = masterData.rawUsers.find(
      (u) => u.salaryCode === badge || u.username === badge || String(u.id) === badge,
    );
    if (!userItem) {
      throw new Error(`Số thẻ lương "${badge}" không tồn tại trong hệ thống`);
    }
    employeeId = Number(userItem.id);
  }
  // 4. Map danh sách chuyến (trips)
  const trips: TransportReportTripRequest[] = sess.trips.map((t, idx) =>
    buildTransportTripRequestItem(t, masterData, idx),
  );

  return {
    reportDate: sess.workingDate,
    shiftId,
    vehicleId,
    employeeId,
    fuelBeginning: sess.initialFuel === "" ? null : Number(sess.initialFuel), // ô trống gửi null, KHÔNG thành 0
    fuelEnding: sess.finalFuel === "" ? null : Number(sess.finalFuel),
    fuelReceived: sess.receivedFuel === "" ? null : Number(sess.receivedFuel),
    trips,
  };
}

/**
 * Reverse Mapper: Chuyển dữ liệu TransportReportResponse từ backend sang TransportSessionDraft của UI Form
 */
export function mapReportResponseToDraft(
  report: TransportReportResponse,
): TransportSessionDraft {
  const rawShift = String(report.shiftName || report.shiftId || "");
  const cleanShift = rawShift.replace(/^ca\s+/i, "").trim();

  // ponytail: vehicle info at report level or fallback to first trip
  const vehicleNo =
    report.vehicleCode ||
    report.vehicleName ||
    report.trips?.[0]?.vehicleCode ||
    report.trips?.[0]?.vehicleName ||
    "";
  const equipmentUnit =
    report.vehicleDepartmentName ||
    report.trips?.[0]?.vehicleDepartmentName ||
    "";
  // 2026-12-03 (chủ dự án): Chủng loại xe lấy theo DANH MỤC THIẾT BỊ (không phải nhóm thiết bị "Xe")
  const vehicleType = report.vehicleTypeName || report.vehicleMaterialName || "";

  return {
    _tempId: `sess_edit_${report.id}`,
    reportId: report.id,
    workingDate: report.reportDate || "",
    shift: cleanShift,
    department: "",
    vehicleNo,
    equipmentUnit,
    vehicleType,
    initialFuel: report.fuelBeginning ?? "",
    receivedFuel: report.fuelReceived ?? "",
    finalFuel: report.fuelEnding ?? "",
    operatorBadgeNo: report.employeeSalaryCode || "",
    operatorName: report.employeeFullName || "",
    operatorUnit: report.employeeDepartmentName || "",
    trips: (report.trips || []).map((t, idx) => ({
      _tempId: `trip_edit_${t.id || idx}`,
      excavationArea: t.excavationAreaCode || t.excavationAreaName || "",
      excavatorEquipment: t.excavatorDeviceName || "",
      pickupLocation: t.loadingPointCode || t.loadingPointName || "",
      pickupBench: t.receivingFloor != null ? String(t.receivingFloor) : "",
      pickupBenchGroup: t.receivingFloorGroup != null ? t.receivingFloorGroup : "",
      unloadBench: t.unloadingFloor || "",
      fullRouteDistance: t.totalRouteDistanceKm ?? "",
      fullRouteElevate: t.totalRouteLiftM ?? "",
      localSlopeDist: t.localSlopeDistanceKm ?? "",
      localSlopeDegree: t.localSlopeM ?? "",
      unloadLocationName: t.unloadingPointCode || t.unloadingPointName || "",
      cargoType: t.cargoTypeCode || t.cargoTypeName || "",
      cargoGroup: t.cargoGroupName || "",
      tripCount: t.tripCount ?? 1,
      loadStatus:
        t.loadLevelType === "OTHER"
          ? "Khác"
          : t.loadLevelType === "RODA_2_3"
          ? rodaLabel(t.loadLevelCustomValue)
          : "Đủ tải",
      loadStatusNote: t.loadLevelType === "OTHER" ? t.loadLevelCustomValue || "" : "",
      isRainyDay: Boolean(t.rainyDay),
      averageLift: t.averageLift ?? "",
      ctnbDeviationCoefficient: t.ctnbDeviationCoefficient ?? "",
      weighedWeightTon: t.weighedWeightTon ?? "",
      provisionalModel: t.provisionalModel ?? "",
      provisionalDensity: t.provisionalDensity ?? "",
      isTraineeVehicle: Boolean(t.supplementaryVehicle),
      vehicleShift: t.vehicleShift != null ? String(t.vehicleShift) : "",
      deductionAmount: t.deductionAmount ?? "",
      wasteRockTon: t.wasteRockTon ?? "",
    })),
  };
}

/**
 * Reverse Mapper: Chuyển dữ liệu 1 chuyến TransportReportTripResponse sang TransportSessionDraft chỉ gồm chuyến đó
 */
export function mapTransportTripResponseToDraft(
  tripRes: TransportReportTripResponse,
  baseRecord?: any,
): TransportSessionDraft {
  let workingDate = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}-${String(new Date().getDate()).padStart(2, "0")}`;
  if (baseRecord?.createdAt) {
    workingDate = baseRecord.createdAt;
  } else if (baseRecord?.year && baseRecord?.month && baseRecord?.day) {
    workingDate = `${baseRecord.year}-${String(baseRecord.month).padStart(2, "0")}-${String(baseRecord.day).padStart(2, "0")}`;
  }

  const rawShift = String(baseRecord?.shift || "1");
  const cleanShift = rawShift.replace(/^ca\s+/i, "").trim();

  return {
    _tempId: `sess_trip_${tripRes.id}_${Date.now()}`,
    reportId: baseRecord?.reportId,
    singleTripId: tripRes.id,
    revisionNote: tripRes.revisionNote || undefined,
    workingDate,
    shift: cleanShift || "1",
    department: baseRecord?.departmentName || "",
    vehicleNo:
      tripRes.vehicleCode ||
      tripRes.vehicleName ||
      baseRecord?.vehicleNo ||
      "",
    equipmentUnit:
      tripRes.vehicleDepartmentName || baseRecord?.equipmentUnit || "",
    vehicleType:
      tripRes.vehicleCategoryName || baseRecord?.vehicleType || "",
    initialFuel: baseRecord?.initialFuel ?? "",
    receivedFuel: baseRecord?.receivedFuel ?? "",
    finalFuel: baseRecord?.finalFuel ?? "",
    operatorBadgeNo: baseRecord?.operatorBadgeNo || "",
    operatorName: baseRecord?.operatorName || "",
    operatorUnit: baseRecord?.operatorUnit || "",
    trips: [
      {
        _tempId: `trip_${tripRes.id}_${Date.now()}`,
        excavationArea: tripRes.excavationAreaCode || tripRes.excavationAreaName || "",
        excavatorEquipment: tripRes.excavatorDeviceName || "",
        pickupLocation: tripRes.loadingPointCode || tripRes.loadingPointName || "",
        pickupBench:
          tripRes.receivingFloor != null ? String(tripRes.receivingFloor) : "",
        pickupBenchGroup:
          tripRes.receivingFloorGroup != null
            ? tripRes.receivingFloorGroup
            : "",
        unloadBench: tripRes.unloadingFloor || "",
        fullRouteDistance: tripRes.totalRouteDistanceKm ?? "",
        fullRouteElevate: tripRes.totalRouteLiftM ?? "",
        localSlopeDist: tripRes.localSlopeDistanceKm ?? "",
        localSlopeDegree: tripRes.localSlopeM ?? "",
        unloadLocationName: tripRes.unloadingPointCode || tripRes.unloadingPointName || "",
        cargoType: tripRes.cargoTypeCode || tripRes.cargoTypeName || "",
        cargoGroup: tripRes.cargoGroupName || "",
        tripCount: tripRes.tripCount ?? 1,
        loadStatus:
          tripRes.loadLevelType === "OTHER"
            ? "Khác"
            : tripRes.loadLevelType === "RODA_2_3"
            ? rodaLabel(tripRes.loadLevelCustomValue)
            : "Đủ tải",
        loadStatusNote: tripRes.loadLevelType === "OTHER" ? tripRes.loadLevelCustomValue || "" : "",
        isRainyDay: Boolean(tripRes.rainyDay),
        averageLift: tripRes.averageLift ?? "",
        ctnbDeviationCoefficient: tripRes.ctnbDeviationCoefficient ?? "",
        weighedWeightTon: tripRes.weighedWeightTon ?? "",
        provisionalModel: tripRes.provisionalModel ?? "",
        provisionalDensity: tripRes.provisionalDensity ?? "",
        isTraineeVehicle: Boolean(tripRes.supplementaryVehicle),
        vehicleShift: tripRes.vehicleShift != null ? String(tripRes.vehicleShift) : "",
        deductionAmount: tripRes.deductionAmount ?? "",
        wasteRockTon: tripRes.wasteRockTon ?? "",
      },
    ],
  };
}

/**
 * Gọi API POST /api/transport-reports
 */
export async function createTransportReport(
  payload: TransportReportRequest,
): Promise<ApiResponse<TransportReportResponse>> {
  const validatedPayload = transportReportRequestSchema.parse(payload);
  const res = await api.post(transportApi(), validatedPayload);
  return res.data;
}

/**
 * Gọi API GET /api/transport-reports
 */
export async function fetchTransportReports(params: {
  fromDate?: string;
  toDate?: string;
  shiftIds?: number[];
  deviceIds?: number[];
  page?: number;
  size?: number;
}): Promise<ApiResponse<PageResponse<TransportReportResponse> | TransportReportResponse[]>> {
  const queryParams: Record<string, any> = { ...params };
  if (Array.isArray(params.shiftIds)) {
    if (params.shiftIds.length > 0) {
      queryParams.shiftIds = params.shiftIds.join(",");
    } else {
      delete queryParams.shiftIds;
    }
  }
  if (Array.isArray(params.deviceIds)) {
    if (params.deviceIds.length > 0) {
      queryParams.deviceIds = params.deviceIds.join(",");
    } else {
      delete queryParams.deviceIds;
    }
  }
  if (params.page == null && params.size == null) {
    // Không chỉ định trang → tải HẾT (trước đây chỉ nhận trang đầu 20 phiếu, xem lib/fetchAllPages.ts)
    let wrapper: any = null;
    const merged = await fetchAllPages<TransportReportResponse>(async (page, size) => {
      const r = await api.get(transportApi(), { params: { ...queryParams, page, size } });
      wrapper = r.data;
      return r.data?.data;
    });
    return { ...(wrapper ?? {}), data: merged } as ApiResponse<PageResponse<TransportReportResponse>>;
  }
  const res = await api.get(transportApi(), { params: queryParams });
  return res.data;
}

/**
 * Gọi API GET /api/transport-reports/{id}
 */
export async function fetchTransportReportById(
  id: number,
): Promise<ApiResponse<TransportReportResponse>> {
  const res = await api.get(`${transportApi()}/${id}`);
  return res.data;
}

/** NHIỀU phiếu trong MỘT yêu cầu (2026-12-08 — mở "Chỉnh sửa" nhiều dòng; trước gọi GET /{id} cho từng phiếu). */
export async function fetchTransportReportsByIds(ids: number[]): Promise<TransportReportResponse[]> {
  const res = await api.post(`${transportApi()}/by-ids`, ids);
  return (res.data?.data as TransportReportResponse[]) ?? [];
}

/**
 * Gọi API GET /api/transport-reports/trips/{tripId} (Lấy chi tiết 1 chuyến)
 */
export async function fetchTransportTripById(
  tripId: number,
): Promise<ApiResponse<TransportReportTripResponse>> {
  const res = await api.get(`${transportApi()}/trips/${tripId}`);
  return res.data;
}

/**
 * Gọi API PUT /api/transport-reports/{id}
 */
export async function updateTransportReport(
  id: number,
  payload: TransportReportRequest,
): Promise<ApiResponse<TransportReportResponse>> {
  const validatedPayload = transportReportRequestSchema.parse(payload);
  const res = await api.put(`${transportApi()}/${id}`, validatedPayload);
  return res.data;
}

/**
 * Gọi API DELETE /api/transport-reports/{id}
 */
export async function deleteTransportReport(
  id: number,
): Promise<ApiResponse<void>> {
  const res = await api.delete(`${transportApi()}/${id}`);
  return res.data;
}

/**
 * Gọi API POST /api/transport-reports/bulk
 */
export async function bulkCreateTransportReports(
  payloads: TransportReportRequest[],
): Promise<ApiResponse<TransportReportResponse[]>> {
  const validatedPayloads = z
    .array(transportReportRequestSchema)
    .parse(payloads);
  const res = await api.post(`${transportApi()}/bulk`, validatedPayloads);
  return res.data;
}

/**
 * Gọi API PUT /api/transport-reports/bulk
 */
export async function bulkUpdateTransportReports(
  items: TransportReportBulkUpdateItem[],
): Promise<ApiResponse<TransportReportResponse[]>> {
  const validatedItems = items.map((item) => ({
    id: item.id,
    data: transportReportRequestSchema.parse(item.data),
  }));
  const res = await api.put(`${transportApi()}/bulk`, validatedItems);
  return res.data;
}

export interface TripBulkUpdateItem {
  id: number;
  data: TransportReportTripRequest;
}

/**
 * Gọi API PUT /api/transport-reports/trips/{tripId} (Sửa 1 chuyến)
 */
export async function updateTransportTrip(
  tripId: number,
  payload: TransportReportTripUpdateRequest,
): Promise<ApiResponse<TransportReportTripResponse>> {
  const validatedPayload = transportReportTripUpdateRequestSchema.parse(payload);
  const res = await api.put(`${transportApi()}/trips/${tripId}`, validatedPayload);
  return res.data;
}

/**
 * Gọi API DELETE /api/transport-reports/trips/{tripId} (Xóa 1 chuyến)
 */
export async function deleteTransportTrip(
  tripId: number,
): Promise<ApiResponse<void>> {
  const res = await api.delete(`${transportApi()}/trips/${tripId}`);
  return res.data;
}

/**
 * Gọi API PUT /api/transport-reports/trips/bulk (Sửa nhiều chuyến)
 */
export async function bulkUpdateTransportTrips(
  items: TripBulkUpdateItem[],
): Promise<ApiResponse<TransportReportTripResponse[]>> {
  const validatedItems = items.map((item) => ({
    id: item.id,
    data: transportReportTripRequestSchema.parse(item.data),
  }));
  const res = await api.put(`${transportApi()}/trips/bulk`, validatedItems);
  return res.data;
}

/**
 * Gọi API DELETE /api/transport-reports/trips/bulk (Xóa nhiều chuyến)
 */
export async function bulkDeleteTransportTrips(
  ids: number[],
): Promise<ApiResponse<BulkDeleteResponse>> {
  const res = await api.delete(`${transportApi()}/trips/bulk`, { data: { ids } });
  return res.data;
}

/**
 * Gọi API DELETE /api/transport-reports/bulk (Xóa nhiều báo cáo ca)
 */
export async function bulkDeleteTransportReports(
  ids: number[],
): Promise<ApiResponse<BulkDeleteResponse>> {
  const res = await api.delete(`${transportApi()}/bulk`, { data: { ids } });
  return res.data;
}

/**
 * Gọi API DELETE /api/transport-reports/fuel/bulk — xoá SỐ NHIÊN LIỆU của các ca, chuyến giữ nguyên (Bảng báo nhiên liệu, 2026-12-22)
 */
export async function bulkClearTransportFuel(ids: number[]): Promise<ApiResponse<BulkDeleteResponse>> {
  const res = await api.delete(`${transportApi()}/fuel/bulk`, { data: { ids } });
  return res.data;
}

/**
 * Gọi API GET /api/transport-reports/export
 */
export async function exportTransportReports(params: {
  fromDate: string;
  toDate: string;
  shiftIds?: number[];
  deviceIds?: number[];
}): Promise<Blob> {
  const queryParams: Record<string, any> = { ...params };
  if (Array.isArray(params.shiftIds)) {
    if (params.shiftIds.length > 0) {
      queryParams.shiftIds = params.shiftIds.join(",");
    } else {
      delete queryParams.shiftIds;
    }
  }
  if (Array.isArray(params.deviceIds)) {
    if (params.deviceIds.length > 0) {
      queryParams.deviceIds = params.deviceIds.join(",");
    } else {
      delete queryParams.deviceIds;
    }
  }
  const res = await api.get(`${transportApi()}/export`, {
    params: queryParams,
    responseType: "blob",
  });
  return res.data;
}

/** POST /api/transport-reports/export-selected — chỉ các chuyến đã tick (2026-12-05). */
/** `grid` = bộ lọc + sắp xếp của bảng đang xem → máy chủ xếp hàng của file đúng thứ tự bảng (2026-12-09). */
export async function exportSelectedTransportReports(body: { fromDate: string; toDate: string; tripIds: number[]; grid?: unknown; all?: boolean }): Promise<Blob> {
  const res = await api.post(`${transportApi()}/export-selected`, body, { responseType: "blob" });
  return res.data;
}

/**
 * Gọi API POST /api/transport-reports/import
 */
export async function importTransportReports(
  file: File,
  removed: "ASK" | "DELETE" | "KEEP" = "KEEP", // dòng đã xoá khỏi file — xem shared/removedRows
): Promise<ApiResponse<ExcelImportResultResponse>> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("removed", removed);
  const res = await api.post(`${transportApi()}/import`, formData, {
    headers: {
      "Content-Type": "multipart/form-data",
    },
  });
  return res.data;
}

/**
 * React Query Hooks cho Vận tải
 */
export function useImportTransportReportsMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (file: File) => importTransportReports(file),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["transportReports"] });
      queryClient.invalidateQueries({ queryKey: ["statistics"] });
    },
  });
}

export function useCreateTransportReportMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: TransportReportRequest) =>
      createTransportReport(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["transportReports"] });
      queryClient.invalidateQueries({ queryKey: ["statistics"] });
    },
  });
}

export function useUpdateTransportReportMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: number;
      payload: TransportReportRequest;
    }) => updateTransportReport(id, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["transportReports"] });
      queryClient.invalidateQueries({ queryKey: ["statistics"] });
    },
  });
}

export function useDeleteTransportReportMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: number) => deleteTransportReport(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["transportReports"] });
      queryClient.invalidateQueries({ queryKey: ["statistics"] });
    },
  });
}

export function useBulkCreateTransportReportMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payloads: TransportReportRequest[]) =>
      bulkCreateTransportReports(payloads),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["transportReports"] });
      queryClient.invalidateQueries({ queryKey: ["statistics"] });
    },
  });
}

export function useBulkUpdateTransportReportMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (items: TransportReportBulkUpdateItem[]) =>
      bulkUpdateTransportReports(items),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["transportReports"] });
      queryClient.invalidateQueries({ queryKey: ["statistics"] });
    },
  });
}

export function useBulkDeleteTransportReportMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (ids: number[]) => bulkDeleteTransportReports(ids),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["transportReports"] });
      queryClient.invalidateQueries({ queryKey: ["statistics"] });
    },
  });
}

export function useBulkClearTransportFuelMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ids: number[]) => bulkClearTransportFuel(ids),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["transportReports"] });
      queryClient.invalidateQueries({ queryKey: ["statistics"] });
    },
  });
}

export function useTransportReportsQuery(
  params: {
    fromDate?: string;
    toDate?: string;
    shiftIds?: number[];
    deviceIds?: number[];
    page?: number;
    size?: number;
  },
  options?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: ["transportReports", transportApi(), params],
    queryFn: () => fetchTransportReports(params),
    enabled: options?.enabled ?? true,
  });
}

export function useTransportReportByIdQuery(
  id: number | null,
  enabled = true,
) {
  return useQuery({
    queryKey: ["transportReport", id],
    queryFn: () => fetchTransportReportById(id!),
    enabled: Boolean(id) && enabled,
  });
}

// ─── Trip-level Mutation Hooks ───────────────────────────────────────────────

export function useUpdateTransportTripMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      tripId,
      payload,
    }: {
      tripId: number;
      payload: TransportReportTripUpdateRequest;
    }) => updateTransportTrip(tripId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["transportReports"] });
      queryClient.invalidateQueries({ queryKey: ["reconciliation"] });
      queryClient.invalidateQueries({ queryKey: ["statistics"] });
    },
  });
}

export function useDeleteTransportTripMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (tripId: number) => deleteTransportTrip(tripId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["transportReports"] });
      queryClient.invalidateQueries({ queryKey: ["reconciliation"] });
      queryClient.invalidateQueries({ queryKey: ["statistics"] });
    },
  });
}

export function useBulkUpdateTransportTripsMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (items: TripBulkUpdateItem[]) => bulkUpdateTransportTrips(items),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["transportReports"] });
      queryClient.invalidateQueries({ queryKey: ["reconciliation"] });
      queryClient.invalidateQueries({ queryKey: ["statistics"] });
    },
  });
}

export function useBulkDeleteTransportTripsMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (ids: number[]) => bulkDeleteTransportTrips(ids),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["transportReports"] });
      queryClient.invalidateQueries({ queryKey: ["reconciliation"] });
      queryClient.invalidateQueries({ queryKey: ["statistics"] });
    },
  });
}


/**
 * "Báo chuyến": PUT /api/transport-reports/trips/submit — chuyển các chuyến NHÁP (DRAFT) sang Chờ duyệt để vào Đối chiếu.
 * Chuyến không phải nháp bị bỏ qua. Trả về số chuyến đã báo.
 */
export async function submitTransportTrips(tripIds: number[]): Promise<number> {
  const res = await api.put(`${transportApi()}/trips/submit`, { ids: tripIds });
  return Number(res.data?.data ?? 0);
}
