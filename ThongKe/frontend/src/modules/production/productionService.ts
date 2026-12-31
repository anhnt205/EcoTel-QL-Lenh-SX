import api from "@/config/api.config";
import type { DashRow, DeviceFuel } from "./dashboard/dashboardMath";
import type { BoardData } from "./dashboard/boardMath";

export interface ProductionReportRow {
  id: number;
  transportTripId: number | null;
  productionDate: string | null;
  shiftName: string | null;
  vehicleCode: string | null;
  excavatorCode: string | null;
  excavationAreaName: string | null;
  loadingPointName: string | null;
  unloadingPointName: string | null;
  cargoTypeName: string | null;
  cargoGroupName: string | null;
  tripCount: number | null;
  routeDistanceKm: number | null;
  seamGroupName: string | null;
  benchGroup: string | null;
  mudMark: string | null;
  clhMau4a: string | null; // CLH mẫu 4a / 5a của chủng loại hàng (2026-12-25)
  clhMau5a: string | null;
  maVia: string | null; // Mã vỉa + cột 4a / 5a suy ra theo hàm bảng tính (2026-12-27)
  clh4a: string | null;
  clh5a: string | null;
  bunCn5a: string | null; // cột "Bùn CN 5a" (2026-12-31)
  seamGroupExcavatorKey: string | null;
  acceptanceProduct: string | null;
  totalM3: number | null;
  totalTon: number | null;
  totalTkm: number | null;
  /** tab "Trước trừ đá" (2026-12-22): tấn / Tkm khi than CHƯA trừ đá */
  totalTonBeforeRock?: number | null;
  totalTkmBeforeRock?: number | null;
  /** dòng DaXit.NK (đá tách từ NKSXLĐ) — tab Trước trừ đá bỏ đi */
  daXitRow?: boolean;
  surveyM3: number | null;
  surveyTon: number | null;
  surveyTkm: number | null;
  densityUsed: number | null;
  modelUsed: number | null;
  bulkDensityUsed: number | null;
  hsM3: number | null;
  hsTon: number | null;
  hsTkm: number | null;
  densityOriginal: number | null;
  densityNoMoisture: number | null;
  totalM3Original: number | null;
  totalTonNoMoisture: number | null;
  totalTkmNoMoisture: number | null;
  cargoCode: string | null;
  cargoTtlCode: string | null;
  seamKpmb: string | null;
  receivingFloor: number | null;
  unloadingFloor: string | null;
  routeLiftM: number | null;
  localSlopeDistanceKm: number | null;
  weighedWeightTon: number | null;
  provisionalModel: number | null;
  provisionalDensity: number | null;
  deductionAmount: number | null;
  ctnbDeviationCoefficient: number | null; // Hệ số chênh lệch CTNB đúng số đã nhập (2026-12-24)
  ctnbFactor: number | null;
  wasteRockTon: number | null;
  wasteRockM3: number | null;
  totalTonOriginalBeforeWaste: number | null;
  totalKmTransport: number | null;
  apHsM3: number | null;
  apHsTon: number | null;
  apHsTkm: number | null;
  tdTanL1: number | null;
  tdTkmL1: number | null;
  hsTdiaTan: number | null;
  hsTdiaTkm: number | null;
  fuelPaymentLift: number | null;
  rainyDay: boolean;
  supplementaryVehicle: boolean;
  loadLevel: string | null;
  cargoSpntCn: string | null;
  vehicleNumber: string | null;
  vehicleCarRenovation: string | null;
  vehicleTypeName: string | null;
  vehicleCategoryClassName: string | null;
  vehicleRankName: string | null;
  vehicleRankGroupName: string | null;
  vehicleDepartmentName: string | null;
  vehicleFuelClassName: string | null;
  vehicleTypeRankGroupKey: string | null;
  vehicleTypeRankGroupRodaKey: string | null;
  vehicleFuelNormKey: string | null;
  excavatorNumber: string | null;
  excavatorTypeName: string | null;
  excavatorRankName: string | null;
  excavatorBucketName: string | null;
  excavatorDepartmentName: string | null;
  fuelHb: number | null;
  fuelHa: number | null;
  fuelH1: number | null;
  fuelH2: number | null;
  fuelNbH1: number | null;
  fuelNbH2: number | null;
  fuelNb: number | null;
  fuelNaH1: number | null;
  fuelNaH2: number | null;
  fuelNa: number | null;
  fuelNt: number | null;
  fuelNormSeasonal: number | null;
  fuelNormVehicleClass: number | null;
  fuelNormCarRenovation: number | null;
  fuelCoalCnNkFactor: number | null;
  bsnlRoda: number | null;
  bsnlRainyDay: number | null;
  bsnlSupplementary: number | null;
  bsnlMaintenance: number | null;
  bsnlOther: number | null;
  bsnlSpnt: number | null;
  bsnlMud: number | null;
  bsnlDuot: number | null;
  m3CoalConverted: number | null; // M3 than quy đổi (2026-12-27)
  m3Excess: number | null; // M3 tính vượt
  m3CoalConvertedBeforeRock: number | null;
  m3ExcessBeforeRock: number | null;
  fuelNorm: number | null;
  fuelBaseConsumption: number | null;
  fuelTotalBeforeAdjustment: number | null;
  fuelAdjustFactor: number | null;
  fuelCurrentNorm: number | null;
  hsdmlFactor: number | null;
  tkmSurveyRatio: number | null;
  nldmQd1298: number | null;
  nldmAccepted: number | null;
  nldmAdjusted: number | null;
  nldmAdjustDelta: number | null;
  fuelNormReduced: number | null;
  productivityNorm: number | null;
}

export interface ProductionReportSummary {
  periodId: number;
  periodName: string;
  fromDate: string;
  toDate: string;
  dayCount: number;
  /** 0 nghĩa là kỳ CHƯA được tính lần nào — khác với đã tính và ra 0. */
  rowCount: number;
  calculatedAt: string | null;
  /** QĐ-25: số chuyến Vận tải của kỳ KHÔNG nằm trong số liệu vì chưa duyệt đối chiếu. */
  unapprovedTripCount?: number;
  totalM3: number;
  totalTon: number;
  totalTkm: number;
  surveyM3: number;
  surveyTon: number;
  surveyTkm: number;
}

export interface CalculationSummary {
  tripCount: number;
  coefficientRowCount: number;
  warnings: string[];
  /** QĐ-25: số chuyến chưa duyệt bị bỏ qua khi tính ở chế độ "chỉ tính chuyến đã duyệt". */
  excludedTripCount?: number;
}

/** Kết quả tự tính một tháng — khớp `ProductionAutoRecalculateListener.MonthStatus` phía máy chủ. */
export interface AutoCalcStatus {
  /** yyyy-MM */
  month: string;
  ok: boolean;
  /** lý do chưa tính được (ok=false), hoặc ghi chú (ok=true, vd tháng chưa có chuyến đã duyệt) */
  message: string | null;
  tripCount: number;
  excludedTripCount: number;
  at: string;
}

export interface ReportPeriodOption {
  id: number;
  year: number;
  month: number;
  periodIndex: number;
  fromDate: string;
  toDate: string;
  displayName: string;
  dayCount: number;
  /** Đã chốt — không tính lại được cho tới khi mở khoá (QĐ-03). */
  locked: boolean;
  /** Vừa mở khoá, kết quả đang hiện coi như lỗi thời cho tới khi chốt lại (QĐ-03). */
  stale: boolean;
}

export interface ReportPeriodAudit {
  id: number;
  action: "LOCK" | "UNLOCK";
  performedByUsername: string;
  performedByFullName: string | null;
  performedAt: string;
  reason: string | null;
  totalM3: number | null;
  totalTon: number | null;
  totalTkm: number | null;
}

export interface SurveyCoefficientRow {
  id: number;
  kind: "AP_TDIA" | "AP_TKM";
  seamGroupExcavatorKey: string;
  acceptanceProduct: string;
  totalM3: number | null;
  totalTon: number | null;
  totalTkm: number | null;
  surveyM3: number | null;
  surveyTon: number | null;
  surveyTkm: number | null;
  hsM3: number | null;
  hsTon: number | null;
  hsTkm: number | null;
  tripCount: number | null;
}

/**
 * Một dòng danh mục "AP Tdia (m3-tấn-tkm)" (chỉ xem) — khớp
 * `AreaApplicationRowResponse` phía backend. Gộp theo tháng, PIVOT ba khối
 * Đất CN / Đất SX / Than từ các dòng `SurveyCoefficient` (kind AP_TDIA) mà
 * "Tính lại kỳ" ở màn Báo cáo thống kê đã sinh sẵn — không tính lại gì mới.
 */
export interface AreaApplicationRow {
  year: number;
  month: number;
  excavatorCode: string | null;
  seamGroupExcavatorKey: string;
  earthCnTotalM3: number | null;
  earthCnTotalTon: number | null;
  earthCnTotalTkm: number | null;
  earthSxTotalM3: number | null;
  earthSxTotalTon: number | null;
  earthSxTotalTkm: number | null;
  coalTotalM3: number | null;
  coalTotalTon: number | null;
  coalTotalTkm: number | null;
  earthCnSurveyM3: number | null;
  earthCnSurveyTon: number | null;
  earthCnSurveyTkm: number | null;
  earthSxSurveyM3: number | null;
  earthSxSurveyTon: number | null;
  earthSxSurveyTkm: number | null;
  coalSurveyM3: number | null;
  coalSurveyTon: number | null;
  coalSurveyTkm: number | null;
  earthCnHsM3: number | null;
  earthCnHsTon: number | null;
  earthCnHsTkm: number | null;
  earthSxHsM3: number | null;
  earthSxHsTon: number | null;
  earthSxHsTkm: number | null;
  coalHsM3: number | null;
  coalHsTon: number | null;
  coalHsTkm: number | null;
}

const unwrap = <T,>(res: { data?: { data?: T } }): T => res.data?.data as T;

export const productionService = {
  periodsOfMonth: async (year: number, month: number): Promise<ReportPeriodOption[]> =>
    unwrap(await api.get("/report-periods/by-month", { params: { year, month } })) ?? [],

  summary: async (periodId: number): Promise<ProductionReportSummary> =>
    unwrap(await api.get("/production/summary", { params: { periodId } })),

  rows: async (periodId: number, keyword: string, page: number, size: number) => {
    const res = await api.get("/production/results", {
      params: { periodId, keyword, page, size },
    });
    return unwrap<{
      content: ProductionReportRow[];
      totalElements: number;
      totalPages: number;
    }>(res);
  },

  allRows: async (periodId: number): Promise<ProductionReportRow[]> =>
    unwrap(await api.get("/production/results/all", { params: { periodId } })) ?? [],

  /** Dòng thống kê theo khoảng NGÀY sản xuất (không theo kỳ) — bảng xem Báo cáo thống kê. */
  rowsByDate: async (fromDate: string, toDate: string): Promise<ProductionReportRow[]> =>
    unwrap(await api.get("/production/results/by-date", { params: { fromDate, toDate } })) ?? [],

  /** Dashboard (2026-12-08): Sản lượng nhanh — Vận tải cộng sẵn theo ngày/ca/đơn vị/chủng loại xe (máy chủ, ≤ 93 ngày). */
  quickTransportDashboard: async (fromDate: string, toDate: string): Promise<{ rows: DashRow[]; failedTrips: number; stale?: boolean; devices?: DeviceFuel[] }> =>
    unwrap(await api.get("/production/quick-transport", { params: { fromDate, toDate } })) ?? { rows: [], failedTrips: 0 },

  /** Bảng điều hành (tab của Dashboard, 2026-12-19): các khối theo Nhập liệu từng đơn vị, một khoảng ngày (tối đa 93 ngày), tuỳ chọn các ca. */
  dispatchBoard: async (from: string, to: string, shifts: string[] = []): Promise<BoardData> =>
    unwrap(await api.get("/production/dispatch-board", { params: { from, to, shifts: shifts.length ? shifts.join(",") : undefined } })),

  coefficients: async (periodId: number): Promise<SurveyCoefficientRow[]> =>
    unwrap(await api.get("/production/survey-coefficients", { params: { periodId } })) ?? [],

  calculate: async (
    periodId: number,
    onlyApproved = false,
  ): Promise<CalculationSummary> =>
    unwrap(await api.post("/production/calculate", null, { params: { periodId, onlyApproved } })),

  /** Icon làm mới: tính lại NGAY các tháng có chuyến đã duyệt trong khoảng ngày (bỏ trống = mọi tháng) — 2026-12-05. */
  recalculate: async (fromDate?: string, toDate?: string): Promise<AutoCalcStatus[]> =>
    unwrap(await api.post("/production/recalculate", null, { params: { fromDate: fromDate || undefined, toDate: toDate || undefined } })) ?? [],

  /** Trạng thái lần tự tính gần nhất của từng tháng (tháng nào chưa tính được và vì sao). */
  /** Sửa một ô của bảng thống kê — máy chủ ghi ngược vào chuyến Vận tải + Khai thác ghép cặp; trả câu báo đã ghi vào đâu. */
  editSource: async (resultId: number, changes: Record<string, unknown>): Promise<string> =>
    unwrap<string>(await api.put(`/production/results/${resultId}/source`, changes)) ?? "",

  autoStatus: async (): Promise<AutoCalcStatus[]> => unwrap(await api.get("/production/auto-status")) ?? [],

  /** Chốt kỳ (QĐ-03) — đóng băng kết quả, chặn "Tính lại" cho tới khi mở khoá. */
  lockPeriod: async (periodId: number): Promise<ReportPeriodOption> =>
    unwrap(await api.post(`/report-periods/${periodId}/lock`)),

  /** Mở khoá kỳ đã chốt — bắt buộc lý do (QĐ-03), chỉ ADMIN. */
  unlockPeriod: async (periodId: number, reason: string): Promise<ReportPeriodOption> =>
    unwrap(await api.post(`/report-periods/${periodId}/unlock`, { reason })),

  periodAudits: async (periodId: number): Promise<ReportPeriodAudit[]> =>
    unwrap(await api.get(`/report-periods/${periodId}/audits`)) ?? [],

  /** "Áp Tkm": cùng dạng dòng với Áp trắc địa; ô Tổng tấn / tkm là Σ TĐ.tanL1 / TĐ.tkmL1. */
  apTkm: async (year: number, month: number, excavatorCode?: string, key?: string): Promise<AreaApplicationRow[]> =>
    unwrap(
      await api.get("/production/ap-tkm", {
        params: { year, month, excavatorCode: excavatorCode || undefined, key: key || undefined },
      }),
    ) ?? [],

  apTracDia: async (
    year: number,
    month: number,
    excavatorCode?: string,
    key?: string,
  ): Promise<AreaApplicationRow[]> =>
    unwrap(
      await api.get("/production/ap-tracdia", {
        params: { year, month, excavatorCode: excavatorCode || undefined, key: key || undefined },
      }),
    ) ?? [],
};
