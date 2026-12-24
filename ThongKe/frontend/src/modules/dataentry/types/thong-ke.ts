/**
 * Định nghĩa Type System cho Module Thống kê (Đối chiếu Vận tải – Khai thác)
 */

export type RoleType = "ROLE_TRANSPORT" | "ROLE_MINING" | "ROLE_STATISTICIAN";
export type ReconcileWorkflowStatus =
  "PENDING" | "APPROVED" | "REVISION_REQUESTED" | "AWAITING_REAPPROVAL";
export type DepartmentTarget = "MINING" | "TRANSPORT" | "BOTH";
/** DRAFT = Chưa báo (mới lưu ở Nhập liệu, chưa vào Đối chiếu — bấm "Báo chuyến" mới thành PENDING). */
export type ApprovalStatus = "DRAFT" | "PENDING" | "APPROVED" | "REVISION_REQUESTED";

// 2. Bản ghi Nhập liệu bên VẬN TẢI (Xe) - Header & Detail
export interface TransportRecord {
  /** Chữ hiển thị từng cột do máy chủ tính (bảng phân trang máy chủ, 2026-12-08) — có thì bảng hiện đúng chữ này. */
  cells?: Record<string, string>;
  /** Đối chiếu (2026-12-04): Nơi nhận tải / Tầng nhận tải của chuyến (để so với Khai thác) */
  receivingPointName?: string;
  receivingFloor?: string;
  // 2026-11-30 (chủ dự án: "ở bảng thì hiện mã"): MÃ chỉ để hiển thị trên bảng — các trường tên giữ nguyên cho Chỉnh sửa
  excavationAreaCode?: string;
  excavatorCode?: string;
  pickupLocationCode?: string;
  unloadLocationCode?: string;
  cargoTypeCode?: string;
  id?: string;
  reportId?: number;
  tripId?: number;
  status?: ApprovalStatus;
  note?: string;
  changeRequestNote?: string;
  year?: number;
  month?: number;
  day?: number;
  shift?: string; // Ca

  vehicleNo?: string; // Số xe
  vehicleType?: string; // Chủng loại xe
  equipmentUnit?: string; // Đơn vị quản lý thiết bị
  departmentId?: number;
  departmentName?: string;

  operatorBadgeNo?: string; // Số thẻ lương
  operatorName?: string; // Họ và tên
  operatorUnit?: string; // Đơn vị công tác
  employeeFullName?: string; // Họ tên người nhập chuyến (nhập tay, độc lập với Số thẻ lương)

  isRainyDay?: boolean; // Ngày mưa
  vehicleShift?: string; // Ca xe 1/2/3 (2026-12-01)
  isTraineeVehicle?: boolean; // Xe bổ túc
  averageLift?: number | null; // Nâng tải bình quân (2026-12-03, chỉ theo dõi)
  ctnbDeviationCoefficient?: number | null; // Hệ số CTNB (2026-12-24)
  enteredBy?: string; // Người nhập chuyến "thẻ lương - Tên" (2026-12-03; tài khoản đã tạo chuyến, chuyến cũ trống)
  /** Tài khoản người nhập — Đối chiếu chỉ cho sửa bên do mình nhập (2026-12-22) */
  enteredByUsername?: string;
  canModify?: boolean; // false = chuyến của người khác, không sửa/xoá được (2026-12-03)
  weighedWeightTon?: number | null; // KL qua cân (tấn) — nhập ở Báo chuyến Vận tải
  provisionalModel?: number | null; // Mô hình (tạm tính)
  provisionalDensity?: number | null; // Tỷ trọng (cập nhật)
  wasteRockTon?: number | null; // Đá thải (tấn) — người dùng tự nhập ở Báo chuyến Vận tải

  initialFuel?: number; // NL tồn đầu
  receivedFuel?: number; // NL lĩnh trong ca
  finalFuel?: number; // NL tồn cuối
  fuelConsumption?: number; // NL tiêu thụ (Calculated)

  // ==========================
  // B. Detail (1 dòng / chuyến)
  // ==========================
  excavationArea?: string; // Khu vực xúc
  excavatorEquipment?: string; // Máy xúc

  pickupLocation?: string; // Nơi nhận tải
  pickupBench?: string; // Tầng nhận tải
  pickupBenchGroup?: string | number; // Nhóm tầng nhận tải

  unloadLocationName?: string; // Nơi dỡ tải
  unloadBench?: string; // Tầng dỡ tải

  fullRouteDistance?: number; // CĐ toàn tuyến (Km)
  fullRouteElevate?: number; // Nâng tải toàn tuyến (m)

  localSlopeDist?: number; // CĐ dốc cục bộ (Km)
  localSlopeDegree?: number; // Dốc cục bộ (m)

  cargoType?: string; // Loại hàng
  cargoGroup?: string; // Nhóm hàng
  seamGroup?: string; // Nhóm vỉa (theo Nơi nhận tải)
  deductionAmount?: number | null; // Trừ vơi (đất-m3, than-tấn)

  tripCount?: number; // Số chuyến
  loadStatus?: string; // Mức tải
  createdBy?: string; // Người nhập
  createdByName?: string; // Tên người nhập chuyến

  // Additional fields used in UI & reconciliation
  fleet?: string;
  shiftCode?: string;
  roda?: string;
  extraLoad?: string | number;
  totalUnload?: string | number;
  earthDeduction?: string | number;
  createdAt?: string;
  workingDateRef?: string;
}

// 3. Bản ghi Nhập liệu bên KHAI THÁC
export interface MiningRecord {
  /** Chữ hiển thị từng cột do máy chủ tính (bảng phân trang máy chủ, 2026-12-08). */
  cells?: Record<string, string>;
  /** Đối chiếu (2026-12-04): Tầng nhận tải (= Tầng xúc của máy xúc); Nơi nhận tải dùng `receivingPointName` bên dưới */
  receivingFloor?: string;
  // A. Thông tin chung ca
  id?: string;
  enteredBy?: string; // Người nhập chuyến "thẻ lương - Tên" (2026-12-03; chuyến cũ trống)
  /** Tài khoản người nhập — Đối chiếu chỉ cho sửa bên do mình nhập (2026-12-22) */
  enteredByUsername?: string;
  canModify?: boolean; // false = chuyến của người khác, không sửa/xoá được (2026-12-03)
  reportId?: number;
  tripId?: number;
  status?: ApprovalStatus;
  note?: string;
  changeRequestNote?: string;
  year?: number;
  month?: number;
  day?: number;
  shift?: string;
  miningUnit?: string; // Đơn vị khai thác (Danh mục)
  mineCode: string; // Máy xúc (Danh mục, VD: MX-01, EKG-5A)
  excavationBench?: string; // Tầng xúc (Danh mục / Text)
  departmentId?: number;
  departmentName?: string;
  // B. Chuyến xe nhận tải
  tripCount: number;
  transportVehicleNo?: string;
  pickupLocation?: string; // Nơi nhận tải (Danh mục / Text)
  dumpLocation?: string; // Vị trí đổ (Danh mục / Text)
  material?: string; // Vật liệu (Danh mục - tách riêng với loadStatus, VD: Đất đá, Than...)
  loadStatus?: string; // Loại hàng / Mức tải (Đủ tải / Roda / 2/3T / Khác...)
  tempVolume?: number; // Khối lượng tạm tính (m3)
  tempWeight?: number; // Trọng lượng tạm tính (tấn)
  vehicleManagementUnit?: string; // ĐVQL xe — đơn vị quản lý XE (Auto từ Số xe)
  excavatorManagementUnit?: string; // ĐVQL máy — đơn vị quản lý MÁY XÚC (2026-12-03)
  excavatorManagementUnitCode?: string; // mã ĐVQL máy (2026-12-05 — bảng hiện mã, giống form)
  deductionAmount?: number | null; // Trừ vơi (tấn, chỉ dòng Than) — 2026-12-05
  vehicleType?: string; // Chủng loại xe (Auto từ Số xe)
  // 2026-11-30: form Khai thác theo Phân loại
  classificationName?: string; // Phân loại
  excavationAreaName?: string; // Khu vực xúc
  receivingPointName?: string; // Nơi dỡ tải (vỉa/kho)
  unloadingPointName?: string; // Nơi chuyển đến
  // mã để bảng hiển thị MÃ (2026-11-30)
  classificationCode?: string;
  cargoTypeCode?: string;
  excavationAreaCode?: string;
  unloadingPointCode?: string;
  surveyFactor?: number; // Hệ số TĐ (than)
  surveyFactorSoil?: number; // Hệ số TĐ đất
  surveyFactorMud?: number; // Hệ số TĐ bùn
  /** Cột tự tính (máy chủ) — xem ExcavationTripMetrics. */
  metrics?: import("../services/excavationTripReportService").ExcavationTripMetrics;

  // C. Nhiên liệu (Chung theo máy xúc / ca)
  initialFuel?: number; // Nhiên liệu tồn đầu (Number)
  receivedFuel?: number; // Nhiên liệu lĩnh trong ca (Number)
  finalFuel?: number; // Nhiên liệu tồn cuối (Number)
  fuelConsumption?: number; // Nhiên liệu tiêu thụ (Calculated, locked/read-only)
  fuelNorm?: number; // Định mức (Number - Khuyến nghị bổ sung)
  fuelDiff?: number; // Tiết kiệm / Vượt định mức (Calculated, locked/read-only)

  // D. Người vận hành
  operatorBadgeNo?: string; // Số thẻ lương (Danh mục)
  operatorName?: string; // Họ và tên (Auto từ Số thẻ lương)
  operatorUnit?: string; // Đơn vị công tác (Auto từ Số thẻ lương)
  employeeFullName?: string; // Họ tên người nhập chuyến (nhập tay, độc lập với Số thẻ lương)

  // Trường tương thích cũ & UI
  vehicleNo?: string;
  fleet?: string;
  contractCode?: string; // Mã C/T
  category?: string; // Loại
  vehicleTypeDetail?: string; // Loại xe-PXVT
  cargoType?: string;
  extraLoad?: string | number;
  createdAt?: string;
  createdBy?: string;
  createdByName?: string; // Tên người nhập chuyến
}

// 4. View mode cho Batch Entry Form
export type BatchViewMode = "compact" | "expanded";

// 5. Kết quả Line-by-Line Validation của Import Excel
export interface ImportRowValidationResult<T> {
  rowIndex: number;
  rowData: Partial<T>;
  isValid: boolean;
  errors: string[];
}

// 6. Trạng thái đối chiếu cho màn hình Reconciliation
export type MatchStatus = "BOTH" | "TRANSPORT_ONLY" | "MINING_ONLY";

export interface ReconciliationItem {
  id: string;
  commonKey: {
    year?: number;
    month: number;
    day: number;
    shift: string;
    vehicleNo: string;
    tripCount: number;
    cargoType: string;
    fleet: string;
  };
  transportRecord?: TransportRecord;
  miningRecord?: MiningRecord;
  status: MatchStatus;

  // QTM / Workflow status
  reconciliationStatus?: ReconcileWorkflowStatus;
  requestNote?: string;
  targetDepartment?: DepartmentTarget;
  requestedAt?: string;
  backendRow?: any;
}

export interface ReconciliationNotification {
  id: string;
  rowId: string;
  vehicleNo: string;
  shift: string;
  workingDate: string;
  senderName: string;
  targetDepartment: DepartmentTarget;
  message: string;
  createdAt: string;
  isRead: boolean;
}
