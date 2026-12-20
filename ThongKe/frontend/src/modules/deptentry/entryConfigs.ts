import { ROUTES } from "@/constants/routes";
import { DUY_TU_KEY, DUY_TU_LABEL, duyTuOf, fuelNormOf, hoursTotalOf, isJobKey, JOB_KEYS, jobColsOf, labelKey, labelToStore, UNIT_PRESETS, WORK_PRESETS, type JobCol } from "./coKhiLogic";

const JOB_GROUP = "Giờ hoạt động theo công việc";

/**
 * CẤU HÌNH các màn "Nhập liệu phân xưởng" dùng chung MỘT trang (DeptEntryPage) + MỘT biểu Tạo mới (DeptEntryFlatModal) —
 * 2026-12-09, chủ dự án: "3 menu Nhập liệu mới giống Nhập liệu Vận tải, copy tính năng sang trước, các trường dữ liệu sẽ đưa SAU".
 *
 * !!! CÁC TRƯỜNG DƯỚI ĐÂY LÀ TRƯỜNG TẠM — chủ dự án sẽ gửi danh sách trường thật. Khi có danh sách: CHỈ SỬA `fields` của đúng
 * cấu hình ở file này (thêm / bớt / đổi nhãn / đổi kiểu / đổi nguồn danh mục). Không phải đổi mã trang / biểu nhập, không cần
 * migration (máy chủ lưu mỗi trường trong cột JSON `data`, khoá = `key` bên dưới). !!!
 *
 * Cột CỐ ĐỊNH luôn có và KHÔNG nằm trong `fields`: Năm / Tháng / Ngày (tách từ ngày báo cáo), Ca (chọn từ danh mục Ca, lưu `shiftId`)
 * và Ghi chú (`note`).
 *
 * Quy ước:
 *  - `key`: khoá lưu trong `data[key]` — đặt MỘT LẦN rồi đừng đổi (đổi khoá = dữ liệu cũ không còn hiện). Chỉ chữ cái/số/gạch dưới,
 *    không trùng khoá cố định (year, month, day, shift, note) và không bắt đầu bằng "_".
 *  - `type`: text | number | select | checkbox | date. `select` cần `source` (danh mục) hoặc `options` (danh sách cố định).
 *  - Ô chọn danh mục LƯU MÃ (chuỗi), không lưu id; hiển thị "mã - tên".
 */

export type EntryFieldType = "text" | "number" | "select" | "checkbox" | "date";

/** Danh mục có sẵn dùng làm nguồn cho ô chọn (xem deptSources.ts). */
export type EntrySource =
  | "drillMachines"
  | "coKhiMachines"
  | "machineTypes"
  | "vehicles"
  | "excavators"
  | "cargoTypes"
  | "receivingPoints"
  | "unloadingPoints"
  | "pickupPoints"
  | "drillingPoints"
  | "excavationAreas"
  | "warehouseExportGroups"
  | "warehouseImportGroups"
  | "importFloors";

export interface EntryField {
  key: string;
  label: string;
  type: EntryFieldType;
  required?: boolean;
  /** độ rộng cột trong biểu Tạo mới (px); mặc định theo kiểu */
  width?: number;
  /** tên cột cũ vẫn nhận khi tải lên Excel (đổi tên cột không làm hỏng file mẫu cũ) */
  aliases?: string[];
  /** danh sách cố định cho ô `select` (không dùng danh mục) */
  options?: string[];
  /** danh mục làm nguồn cho ô `select` */
  source?: EntrySource;
  /** ẩn sẵn (bảng + biểu Tạo mới) — người dùng bật lại ở nút "Hiển thị cột" */
  defaultHidden?: boolean;
  /**
   * TỰ ĐIỀN khi chọn ô `field` (một ô chọn danh mục của cùng loại nhập): lấy thuộc tính `link` (tên trường id trong bản ghi danh mục
   * của ô đó, vd "warehouseImportGroupId") rồi tra bản ghi trùng id ở danh mục của CHÍNH ô này (`source`) → điền mã. Người dùng vẫn sửa
   * tay được; chỉ điền lại khi ô nguồn đổi (2026-12-10).
   */
  deriveFrom?: { field: string; link: string };
  /**
   * Ô TÍNH Ở MÁY CHỦ (chỉ đọc, tô xám): Mô hình / Tỷ trọng / Tổng m3 / Tổng tấn — máy chủ tra danh mục có hiệu lực theo ngày rồi tính
   * như Vận tải (POST /dept-entries/{slug}/derive). Khoá trường PHẢI là một trong COMPUTED_KEYS (entryLogic.ts).
   */
  computed?: boolean;
  /** tiêu đề NHÓM hai tầng: các cột liền nhau cùng `group` nằm dưới một ô chung, tầng dưới ghi `short` (tên đầy đủ vẫn dùng ở Excel, lọc, báo lỗi) */
  group?: string;
  short?: string;
  /** ẩn ở biểu nhập (defaultHidden) nhưng HIỆN ở bảng danh sách để lọc */
  listVisible?: boolean;
  /** Ô TỰ TÍNH TRÊN MÁY NGƯỜI DÙNG (chỉ đọc): percent = a/b×100; minus = a−b; factor = a × hệ số của chủng loại ở ô `type` */
  formula?: { op: "percent" | "minus"; a: string; b: string } | { op: "factor"; a: string; type: string; plus?: string } | CalcFormula;
  /**
   * LẤY TỪ CA TRƯỚC (bảng ca, 2026-12-15 — Cơ khí cầu đường): ô còn trống được điền bằng ô `carry` của bản ghi gần nhất CÙNG MÁY ở ca
   * trước (vd Tồn đầu ← Tồn cuối ca trước; Hệ số loại ← Hệ số loại ca trước). Người dùng vẫn sửa tay được.
   */
  carry?: string;
}

/** Ô tự tính bằng hàm: `inputs` = các ô đầu vào (đổi thì tính lại), `num(k)` = số của ô k (trống / không phải số → null). */
export interface CalcFormula {
  op: "calc";
  inputs: string[];
  calc: (num: (key: string) => number | null, row: Record<string, string>) => number | null;
}

/**
 * Một LOẠI NHẬP của màn (vd Sàng tuyển tiêu thụ: "Nhập chuyển tải" / "Nhập Than SX & SPNT") = MỘT TAB của trang, biểu Thêm mới hiện
 * đúng trường của loại đó. Mọi loại lưu chung bảng của màn, phân biệt bằng `data.entryType` (= `label`); máy chủ lọc từng tab theo khoá này
 * (không có cột "Loại nhập"). Đổi trường của một loại = chỉ sửa `fields` của loại đó.
 */
export interface EntryVariant {
  /** mã ngắn (chỉ chữ/số/gạch ngang) — dùng đặt khoá bản nháp / cỡ cột của riêng loại; đặt một lần rồi đừng đổi */
  id: string;
  /** tên loại — tên tab và ĐƯỢC LƯU vào dữ liệu: đổi tên = bản ghi cũ mất liên kết loại */
  label: string;
  fields: EntryField[];
  /** riêng loại này (không ghi = theo màn gốc; `sheet: undefined` ghi rõ = loại này không phải bảng ca) */
  storeKey?: string;
  sheet?: EntryConfig["sheet"];
  noteLabel?: string;
  dayGrid?: boolean;
  /** bản ghi CŨ chưa có `entryType` (nhập trước khi màn tách loại) thuộc tab này */
  legacy?: boolean;
}

export interface EntryConfig {
  /** khớp đúng slug của API `/dept-entries/{slug}` */
  slug: string;
  /** tên ngắn của màn (menu, tiêu đề biểu Tạo mới, thông báo) */
  name: string;
  /** tiêu đề trang IN HOA */
  title: string;
  /** tiêu đề khung bảng */
  tableTitle: string;
  /** tiền tố tên file Excel */
  filePrefix: string;
  /** đường dẫn trang */
  route: string;
  /** resource phân quyền (khớp PermissionResources phía máy chủ) */
  resource: string;
  fields: EntryField[];
  /** màn có nhiều loại nhập (xem EntryVariant); để `[]` — trường nằm trong từng loại */
  variants?: EntryVariant[];
  /** chỉ có ở cấu hình SINH cho một loại (variantConfigOf): tên loại đang nhập */
  variantLabel?: string;
  /** khoá lưu bản nháp / cỡ cột trên trình duyệt (mặc định = slug) — loại nhập có khoá riêng */
  storeKey?: string;
  /** đổi tên cột Ghi chú cuối bảng */
  noteLabel?: string;
  /** màn dạng BẢNG CA (Công trường Khoan): đổ sẵn danh sách máy, nhóm theo chủng loại, kéo đổi thứ tự, dòng Tổng */
  sheet?: {
    machineField: string;
    groupField: string;
    totals: string[];
    /** danh mục chứa hệ số định mức nhiên liệu (`fuelNormFactor`) — chỉ Khoan; màn khác tính định mức bằng công thức riêng */
    factorSource?: EntrySource;
    /** chữ trên nút "Đổ đủ …" (vd "máy khoan") */
    machineWord: string;
    /** Tải xuống / Tải lên theo file tháng "mỗi ngày một sheet" (mẫu riêng của Khoan); không có → file Excel dạng bảng như màn thường */
    monthBook?: boolean;
    /** Đổ máy theo THÁNG: mỗi máy đủ 30/31 ngày (× ca), chọn Tháng thay cho Ngày; dòng chưa nhập số không lưu (sheetLogic.monthRows) */
    monthDays?: boolean;
    /** Tạo mới để sẵn ĐỦ CÁC CA của ngày (mỗi ca đủ máy), dòng Cộng từng ca + TỔNG NGÀY; trang xem theo từng ngày — Khoan "Theo dõi" */
    allShifts?: boolean;
    /** dòng dán từ file có các ca nằm CẠNH NHAU, mỗi ca bấy nhiêu cột (Khoan năng suất: 8) — tách thành từng ca (readSheetPaste) */
    sideWidth?: number;
  };
  /** Cơ khí cầu đường: có cột giờ theo đơn vị / công việc (cột thêm dv_ / cv_, tên cột đổi lưu ở lbl_*). Thêm mới dùng biểu bảng ca thường
   * (2026-12-16 chủ dự án: "làm theo form của PM"); CoKhiMonthModal (bảng tháng) tạm không mở từ trang. */
  monthGrid?: boolean;
  /** Thêm mới / Chỉnh sửa / Sao chép mở BẢNG THÁNG (CoKhiMonthModal) — chỉ Cơ khí cầu đường */
  monthModal?: boolean;
  /** "Thêm mới" mở bảng NHẬP THEO NGÀY (mỗi máy một dòng, 3 ca cạnh nhau) — Khoan "Chi tiết báo cáo năng suất" (KhoanDayModal) */
  dayGrid?: boolean;
  /** cấu hình loại nhập (variantConfigOf): bản ghi chưa có `entryType` cũng thuộc tab này */
  legacyVariant?: boolean;
}

/** Khoá cột cố định — trường cấu hình không được trùng. */
export const RESERVED_KEYS = ["year", "month", "day", "shift", "note"] as const;

export const SANG_TUYEN_CONFIG: EntryConfig = {
  slug: "sang-tuyen",
  name: "Sàng tuyển tiêu thụ",
  title: "DANH SÁCH BÁO CÁO PHÂN XƯỞNG SÀNG TUYỂN TIÊU THỤ",
  tableTitle: "BẢNG BÁO CÁO SÀNG TUYỂN TIÊU THỤ",
  filePrefix: "Bao-cao-sang-tuyen-tieu-thu",
  route: ROUTES.DATA_ENTRY.SANG_TUYEN,
  resource: "entry-sang-tuyen",
  fields: [], // trường nằm trong `variants`
  variants: [
    {
      // 2026-12-09, chủ dự án chốt thứ tự: Năm, Tháng, Ngày, Ca, Máy xúc, Chủng loại hàng, Số xe, Số chuyến, Khu vực xúc, Vị trí xuất
      // (danh mục Nơi nhận tải), Vị trí nhập (danh mục Nơi dỡ tải), Nhóm kho xuất, Nhóm kho nhập, Tầng nhập, Trừ vơi (m3), KL qua cân/TĐ (tấn).
      // "Nhóm kho xuất" / "Nhóm kho nhập" / "Tầng nhập" là ô chọn từ 3 danh mục cùng tên (lưu MÃ).
      id: "chuyen-tai",
      label: "Nhập chuyển tải",
      fields: [
        { key: "excavator", label: "Máy xúc", type: "select", source: "excavators", width: 130 },
        { key: "cargoType", label: "Chủng loại hàng", type: "select", source: "cargoTypes", width: 160 },
        { key: "vehicleNo", label: "Số xe", type: "select", source: "vehicles", width: 120 },
        { key: "tripCount", label: "Số chuyến", type: "number", width: 90 },
        { key: "excavationArea", label: "Khu vực xúc", type: "select", source: "excavationAreas", width: 140 },
        { key: "fromPoint", label: "Vị trí xuất", type: "select", source: "receivingPoints", width: 160 },
        { key: "toPoint", label: "Vị trí nhập", type: "select", source: "unloadingPoints", width: 160 },
        { key: "fromWarehouseGroup", label: "Nhóm kho xuất", type: "select", source: "warehouseExportGroups", width: 140, deriveFrom: { field: "fromPoint", link: "warehouseExportGroupId" } },
        { key: "toWarehouseGroup", label: "Nhóm kho nhập", type: "select", source: "warehouseImportGroups", width: 140, deriveFrom: { field: "toPoint", link: "warehouseImportGroupId" } },
        { key: "toFloor", label: "Tầng nhập", type: "select", source: "importFloors", width: 100, deriveFrom: { field: "toPoint", link: "importFloorId" } },
        { key: "deductM3", label: "Trừ vơi (m3)", type: "number", width: 110 },
        { key: "deductTon", label: "Trừ vơi (tấn)", type: "number", width: 110 },
        { key: "weighedTon", label: "KL qua cân/TĐ (tấn)", type: "number", width: 150 },
        // 2026-12-09, chủ dự án bổ sung: Chủng loại xe … Trọng tải TT (nhập tay), ĐVQL xe / ĐVQL máy. 2026-12-10: "suy ra như Nhập liệu Vận tải" → Chủng loại xe / ĐVQL xe / ĐVQL máy tự điền theo Số xe / Máy xúc; Mô hình, Tỷ trọng, Tổng m3, Tổng tấn do máy chủ tính (chỉ đọc)
        { key: "vehicleType", label: "Chủng loại xe", type: "text", width: 130, deriveFrom: { field: "vehicleNo", link: "vehicleTypeName|materialName" } },
        { key: "model", label: "Mô hình", type: "number", width: 100, computed: true },
        { key: "densityQa", label: "Tỷ trọng (QA)", type: "number", width: 120, computed: true },
        { key: "densityNoQa", label: "Tỷ trọng (Không QA)", type: "number", width: 150, computed: true },
        // Tổng m3 / Tổng tấn (QA) theo công thức Vận tải (2026-12-17, chủ dự án): Đất → Mô hình × Số chuyến − Trừ vơi (m3); Than → Mô hình × Số chuyến × Tỷ trọng − Trừ vơi (tấn) — máy chủ tính
        { key: "totalM3", label: "Tổng m3", type: "number", width: 110, computed: true },
        { key: "totalTonQa", label: "Tổng tấn (QA)", type: "number", width: 130, computed: true },
        // Tấn (TT) = KL qua cân (tấn) nếu khác 0, còn = 0 thì Mô hình × Tỷ trọng × Số chuyến (2026-12-10, chủ dự án) — máy chủ tính
        { key: "tonTt", label: "Tấn (TT)", type: "number", width: 110, computed: true },
        { key: "loadTt", label: "Trọng tải TT", type: "number", width: 120, computed: true }, // = Mô hình × Tỷ trọng (2026-12-10)
        { key: "vehicleDept", label: "ĐVQL xe", type: "text", width: 120, deriveFrom: { field: "vehicleNo", link: "departmentName" } },
        { key: "excavatorDept", label: "ĐVQL máy", type: "text", width: 120, deriveFrom: { field: "excavator", link: "departmentName" } },
      ],
    },
    {
      // 2026-12-09, chủ dự án chốt thứ tự: Năm, Tháng, Ngày, Ca, Máy xúc, Chủng loại hàng, Số xe, Số chuyến, Nơi dỡ tải, Trừ vơi (m3),
      // ĐVQL xe / ĐVQL máy / Chủng loại xe tự điền, Mô hình / Tổng m3 / Tổng tấn (QA) máy chủ tính — chỉ đọc (2026-12-10, "suy ra như Nhập liệu Vận tải").
      id: "than-sx-spnt",
      label: "Nhập Than SX & SPNT",
      fields: [
        { key: "excavator", label: "Máy xúc", type: "select", source: "excavators", width: 130 },
        { key: "cargoType", label: "Chủng loại hàng", type: "select", source: "cargoTypes", width: 160 },
        { key: "vehicleNo", label: "Số xe", type: "select", source: "vehicles", width: 120 },
        { key: "tripCount", label: "Số chuyến", type: "number", width: 90 },
        { key: "scaleNo", label: "Số cân", type: "number", width: 90 }, // 2026-12-10, chủ dự án: thêm sau Số chuyến (nhập số)
        { key: "toPoint", label: "Nơi dỡ tải", type: "select", source: "unloadingPoints", width: 160 },
        { key: "deductM3", label: "Trừ vơi (m3)", type: "number", width: 110 },
        { key: "deductTon", label: "Trừ vơi (tấn)", type: "number", width: 110 },
        { key: "vehicleType", label: "Chủng loại xe", type: "text", width: 130, deriveFrom: { field: "vehicleNo", link: "vehicleTypeName|materialName" } },
        { key: "model", label: "Mô hình", type: "number", width: 100, computed: true },
        { key: "totalM3", label: "Tổng m3", type: "number", width: 110, computed: true },
        { key: "totalTonQa", label: "Tổng tấn (QA)", type: "number", width: 130, computed: true },
        { key: "vehicleDept", label: "ĐVQL xe", type: "text", width: 120, deriveFrom: { field: "vehicleNo", link: "departmentName" } },
        { key: "excavatorDept", label: "ĐVQL máy", type: "text", width: 120, deriveFrom: { field: "excavator", link: "departmentName" } },
      ],
    },
  ],
};

// 2026-12-11, chủ dự án gửi mẫu bảng ca Công trường Khoan: Tên thiết bị = nhóm chủng loại máy, bên dưới là mã máy + hạng
const KHOAN_TRACK_FIELDS: EntryField[] = [
  { key: "machineType", label: "Chủng loại máy", type: "text", width: 170, defaultHidden: true, listVisible: true, deriveFrom: { field: "drillName", link: "machineTypeName" } },
  // 2026-12-16, chủ dự án: "Tên thiết bị > số máy (lấy theo số máy trong danh mục nhé, không phải số hiệu)"
  { key: "drillName", label: "Số máy", aliases: ["Tên thiết bị"], type: "select", source: "drillMachines", width: 210, required: true },
  { key: "drillingPoint", label: "Vị trí khoan", type: "select", source: "drillingPoints", width: 140 },
  { key: "hardness", label: "Độ cứng (f)", type: "number", width: 90 },
  { key: "planMeters", label: "SL ĐM", group: "Sản lượng", short: "ĐM", type: "number", width: 90 },
  { key: "meters", label: "SL TH", group: "Sản lượng", short: "TH", type: "number", width: 90 },
  { key: "ratio", label: "So sánh (%)", group: "Sản lượng", type: "number", width: 100, formula: { op: "percent", a: "meters", b: "planMeters" } },
  { key: "fuelPlan", label: "NL ĐM", group: "Nhiên liệu", short: "ĐM", type: "number", width: 90, formula: { op: "factor", a: "meters", type: "machineType", plus: "fuelMove" } },
  { key: "fuelMove", label: "NL di chuyển", group: "Nhiên liệu", short: "Di chuyển", type: "number", width: 100 },
  { key: "fuelActual", label: "NL TH", group: "Nhiên liệu", short: "TH", type: "number", width: 90 },
  { key: "fuelDiff", label: "CL (TH-ĐM)", group: "Nhiên liệu", type: "number", width: 100, formula: { op: "minus", a: "fuelActual", b: "fuelPlan" } },
  { key: "hours", label: "Giờ HĐ", type: "number", width: 80 },
];

/**
 * "Chi tiết báo cáo năng suất sử dụng khoan" — một bản ghi / máy / ngày / ca; khoá như khoanDay.ts (bảng nhập theo ngày KhoanDayModal).
 * Nguyên nhân khác = 8 − 5 cột giờ (file I = 8−D−E−F−G−H); Giờ hoạt động = Giờ SP + Di chuyển (file AB, cộng theo ca).
 */
const KHOAN_PERF_FIELDS: EntryField[] = [
  { key: "machineType", label: "Chủng loại máy", type: "text", width: 170, defaultHidden: true, listVisible: true, deriveFrom: { field: "drillName", link: "machineTypeName" } },
  { key: "drillName", label: "Số máy", aliases: ["Tên thiết bị"], type: "select", source: "drillMachines", width: 200, required: true },
  { key: "startTime", label: "Thời gian bắt đầu hoạt động", type: "text", width: 110 },
  { key: "repairHours", label: "Sửa chữa (giờ)", type: "number", width: 85 },
  { key: "productHours", label: "Giờ sản phẩm", type: "number", width: 85 },
  { key: "moveHours", label: "Di chuyển (giờ)", type: "number", width: 85 },
  { key: "powerOutHours", label: "Mất điện, chờ đấu điện (giờ)", type: "number", width: 100 },
  { key: "powerWaitHours", label: "Chờ điện (giờ)", type: "number", width: 85 },
  {
    key: "otherHours",
    label: "Nguyên nhân khác (chờ nước, gạt nền, ăn cơm) (giờ)",
    type: "number",
    width: 120,
    formula: { op: "calc", inputs: ["repairHours", "productHours", "moveHours", "powerOutHours", "powerWaitHours"], calc: (n) => Math.round((8 - ["repairHours", "productHours", "moveHours", "powerOutHours", "powerWaitHours"].reduce((s, k) => s + (n(k) ?? 0), 0)) * 100) / 100 },
  },
  { key: "meters", label: "Sản lượng ca (mks)", type: "number", width: 95 },
  {
    key: "workHours",
    label: "Giờ hoạt động (giờ SP + di chuyển)",
    type: "number",
    width: 105,
    formula: { op: "calc", inputs: ["productHours", "moveHours"], calc: (n) => (n("productHours") === null && n("moveHours") === null ? null : Math.round(((n("productHours") ?? 0) + (n("moveHours") ?? 0)) * 100) / 100) },
  },
];

export const KHOAN_CONFIG: EntryConfig = {
  slug: "khoan",
  name: "Công trường Khoan",
  title: "DANH SÁCH BÁO CÁO CÔNG TRƯỜNG KHOAN",
  tableTitle: "BẢNG BÁO CÁO CÔNG TRƯỜNG KHOAN",
  filePrefix: "Bao-cao-cong-truong-khoan",
  route: ROUTES.DATA_ENTRY.KHOAN,
  resource: "entry-khoan",
  storeKey: "khoan-sheet",
  noteLabel: "Nguyên nhân không đạt ĐM (ghi rõ cụ thể)",
  sheet: {
    machineField: "drillName",
    groupField: "machineType",
    totals: ["meters", "fuelPlan", "fuelMove", "fuelActual", "fuelDiff", "hours"],
    factorSource: "machineTypes",
    machineWord: "máy khoan",
    monthBook: true,
    // 2026-12-16 chủ dự án: "mỗi khi ấn Tạo mới theo dõi sl máy khoan > sẽ để sẵn 3 ca/ngày luôn, có tổng của từng ca, và tổng ngày …
    // và ở bảng view thì bạn hiện dạng danh sách cho từng ngày, nghĩa là khi tạo mới người dùng chỉ việc chọn ngày và paste dữ liệu thôi"
    allShifts: true,
  },
  // `fields` / `sheet` / `noteLabel` của màn gốc = loại "Theo dõi sản lượng máy khoan" (bảng ca, file tháng mỗi ngày một sheet)
  fields: KHOAN_TRACK_FIELDS,
  // 2026-12-16, chủ dự án: "Nhập liệu Công trường Khoan cũng tách 2 tab … bỏ tab Sản lượng đi, gồm tab Theo dõi sản lượng máy khoan (đã
  // làm), 1 tab Chi tiết báo cáo năng suất sử dụng khoan giống form như này" (file "báo cáo năng suất ngày T12", mỗi ngày một sheet);
  // "Khi ấn thêm mới bạn cũng cho chọn 1 trong 2 options như STTT"; "đổ sẵn hàng cột dữ liệu cho họ theo danh mục mình".
  variants: [
    // bản ghi nhập trước khi tách tab chưa có entryType → thuộc tab này (legacy); giữ khoá lưu cũ "khoan-sheet" (bản nháp, độ rộng cột)
    { id: "theo-doi", label: "Theo dõi sản lượng máy khoan", fields: KHOAN_TRACK_FIELDS, storeKey: "khoan-sheet", legacy: true },
    // 2026-12-16 (lần 2) chủ dự án: "bạn cũng để template nhập giống như sl khoan nhé" + "bảng view cũng đổ dạng danh sách ngày nhé" →
    // biểu bảng ca như Theo dõi (mỗi dòng = máy × ca, để sẵn 3 ca, Cộng ca, TỔNG NGÀY), dán dòng file (3 ca cạnh nhau) tự tách theo ca
    {
      id: "nang-suat",
      label: "Chi tiết báo cáo năng suất sử dụng khoan",
      fields: KHOAN_PERF_FIELDS,
      storeKey: "khoan-nang-suat",
      noteLabel: "Ghi chú",
      // 2026-12-16 (lần 3) chủ dự án: "bạn đổ sẵn 3 ca nằm ngang như này giúp tôi để user copy paste luôn 1 lần" → Thêm mới / Chỉnh sửa /
      // Sao chép mở lại bảng ngày 3 ca cạnh nhau (KhoanDayModal, máy đổ sẵn theo danh mục); `sheet` giữ cho trang xem danh sách ngày.
      dayGrid: true,
      sheet: {
        machineField: "drillName",
        groupField: "machineType",
        totals: ["repairHours", "productHours", "moveHours", "powerOutHours", "powerWaitHours", "otherHours", "meters", "workHours"],
        machineWord: "máy khoan",
        allShifts: true,
        sideWidth: 8,
      },
    },
  ],
};

export const CO_KHI_CONFIG: EntryConfig = {
  slug: "co-khi",
  name: "Cơ khí cầu đường",
  title: "DANH SÁCH BÁO CÁO PHÂN XƯỞNG CƠ KHÍ CẦU ĐƯỜNG",
  tableTitle: "BẢNG BÁO CÁO CƠ KHÍ CẦU ĐƯỜNG",
  filePrefix: "Bao-cao-co-khi-cau-duong",
  route: ROUTES.DATA_ENTRY.CO_KHI,
  resource: "entry-co-khi",
  storeKey: "co-khi-sheet",
  // 2026-12-16 (lần 2) chủ dự án: "tạo lại UI nhập liệu CKCĐ" với đúng danh sách cột theo sheet "Chi tiết giờ gạt" (mỗi máy ngày
  // 1–30/31, Ca 1 / Ca 2 / Ca 3 / Cộng; cột đơn vị chọn sẵn + thêm được; cột công việc gõ tên + thêm được) → BẬT lại bảng tháng
  // (CoKhiMonthModal): Thêm mới / Chỉnh sửa / Sao chép đều mở bảng tháng. Bảng ca (`sheet` dưới đây) còn dùng cho Excel Tải xuống / lên.
  // 2026-12-16 (lần 3) chủ dự án: "bạn thiết kế như UI bên phải ấy, để còn copy paste, bạn làm theo form của PM chứ" (ảnh biểu bảng ca
  // của Khoan) → Thêm mới / Chỉnh sửa / Sao chép quay về BIỂU BẢNG CA (`sheet`, mỗi dòng = máy × ngày × ca, Đổ đủ máy × ngày, dán Excel).
  // 2026-12-16 (lần 4) chủ dự án gửi ảnh tiêu đề file ("TÊN MÁY | HỆ SỐ LOẠI | NGÀY HĐ | CA HĐ CA1 CA2 CA3 CỘNG | Giờ … | Khai thác 1 …")
  // + "cột Ca bạn tách thành Ca 1, Ca 2, Ca 3 để người dùng tick, và khi paste số 1 vào thì hiểu là tick" → làm RIÊNG màn Cơ khí (không
  // đụng biểu dùng chung): Thêm mới / Chỉnh sửa / Sao chép mở lại BẢNG THÁNG (đúng tiêu đề file), ô nhập kiểu biểu PM, CA HĐ tick.
  monthGrid: true,
  monthModal: true,
  // 2026-12-15, chủ dự án gửi file "GIỜ GẠT TH11-2026" (sheet "Chi tiết giờ gạt"): bảng ca máy gạt / máy san — mỗi dòng = một máy
  // trong một ca; giờ chia theo công việc, nhiên liệu tồn / lĩnh / tiêu thụ / định mức. Công thức: xem coKhiLogic.ts.
  sheet: {
    machineField: "machine",
    groupField: "machineLine",
    totals: ["hours", ...JOB_KEYS, "duyTu", "fuelIssued", "fuelUsed", "fuelNorm", "fuelNormAdj", "fuelDiff", "fuelDiffAdj"],
    machineWord: "máy × ngày",
    // 2026-12-16 chủ dự án: "đổ đủ ngày 30/31 ngày cho từng số máy" (như sheet "Chi tiết giờ gạt")
    monthDays: true,
  },
  fields: [
    { key: "machineLine", label: "Dòng máy", type: "text", width: 150, defaultHidden: true, listVisible: true, deriveFrom: { field: "machine", link: "machineTypeName" } },
    { key: "machine", label: "Tên máy", type: "select", source: "coKhiMachines", width: 120, required: true },
    { key: "kFactor", label: "Hệ số loại", type: "number", width: 80, carry: "kFactor" },
    // CA HĐ (bảng tháng: tick từng ca; 1 = ca có làm) — 2026-12-16
    { key: "caHd", label: "Ca HĐ", type: "number", width: 60 },
    { key: "hours", label: "Giờ HĐ", type: "number", width: 80 },
    // cột giờ theo đơn vị / công việc: tên giống bảng tháng (coKhiLogic UNIT_PRESETS / WORK_PRESETS); cột THÊM ở bảng tháng (dv_* / cv_*)
    // được chèn vào đây khi hiện bảng danh sách / Tải xuống / Tải lên (withJobCols bên dưới)
    ...[...UNIT_PRESETS, ...WORK_PRESETS].map(jobField),
    // Excel cột BE: = Giờ HĐ − mọi công việc khác (kể cả cột thêm)
    { key: "duyTu", label: DUY_TU_LABEL, group: JOB_GROUP, short: "Gạt duy tu (tự tính)", type: "number", width: 95, formula: { op: "calc", inputs: ["hours", ...JOB_KEYS], calc: (n, row) => duyTuOf(n, row) } },
    { key: "hoursTotal", label: "Tổng giờ hoạt động", type: "number", width: 90, formula: { op: "calc", inputs: ["hours", ...JOB_KEYS], calc: (n, row) => hoursTotalOf(n, row) } },
    { key: "pvOther", label: "PV đơn vị khác", type: "number", width: 85 },
    // Excel: Tồn đầu ca = Tồn cuối ca trước; Tiêu thụ = Tồn đầu + Lĩnh − Tồn cuối
    { key: "fuelBegin", label: "NL tồn đầu", group: "Nhiên liệu (lít)", short: "Tồn đầu", type: "number", width: 85, carry: "fuelEnd" },
    { key: "fuelIssued", label: "NL lĩnh", group: "Nhiên liệu (lít)", short: "Lĩnh", type: "number", width: 80 },
    { key: "fuelEnd", label: "NL tồn cuối", group: "Nhiên liệu (lít)", short: "Tồn cuối", type: "number", width: 85 },
    {
      key: "fuelUsed",
      label: "NL tiêu thụ",
      group: "Nhiên liệu (lít)",
      short: "Tiêu thụ",
      type: "number",
      width: 85,
      formula: { op: "calc", inputs: ["fuelBegin", "fuelIssued", "fuelEnd"], calc: (n) => (n("fuelBegin") === null || n("fuelEnd") === null ? null : Math.round(((n("fuelBegin") ?? 0) + (n("fuelIssued") ?? 0) - (n("fuelEnd") ?? 0)) * 100) / 100) },
    },
    {
      key: "fuelNorm",
      label: "NL định mức",
      group: "Nhiên liệu (lít)",
      short: "Định mức",
      type: "number",
      width: 85,
      formula: { op: "calc", inputs: ["machine", "kFactor", "hours", ...JOB_KEYS], calc: (n, row) => normOfRow(n, row) },
    },
    { key: "coFactor", label: "Hệ số cty điều chỉnh", group: "Nhiên liệu (lít)", short: "HS cty", type: "number", width: 70, carry: "coFactor" },
    {
      key: "fuelNormAdj",
      label: "NL định mức × HS",
      group: "Nhiên liệu (lít)",
      short: "ĐM × HS",
      type: "number",
      width: 85,
      // HS cty để trống = 1 (Excel: cả tháng đều 1,00)
      formula: { op: "calc", inputs: ["machine", "kFactor", "hours", ...JOB_KEYS, "coFactor"], calc: (n, row) => mul(normOfRow(n, row), n("coFactor") ?? 1) },
    },
    { key: "fuelDiff", label: "So sánh (tiêu thụ − định mức)", group: "Nhiên liệu (lít)", short: "So sánh", type: "number", width: 85, formula: { op: "minus", a: "fuelUsed", b: "fuelNorm" } },
    { key: "fuelDiffAdj", label: "So sánh áp hệ số (tiêu thụ − ĐM × HS)", group: "Nhiên liệu (lít)", short: "So sánh áp HS", type: "number", width: 95, formula: { op: "minus", a: "fuelUsed", b: "fuelNormAdj" } },
    // cột cuối (không tiêu đề) của bảng tháng — lưu ở bản ghi ca 1 của ngày
    { key: "dayNote", label: "Ghi chú cột cuối (bảng tháng)", type: "text", width: 160 },
  ],
};

function mul(a: number | null, b: number): number | null {
  return a === null ? null : Math.round(a * b * 100) / 100;
}

/** NL định mức của một dòng (kể cả cột thêm có trong dòng). */
function normOfRow(n: (key: string) => number | null, row: Record<string, string>): number | null {
  return fuelNormOf(row.machine ?? "", (k) => (k === DUY_TU_KEY ? duyTuOf(n, row) : n(k)), row);
}

function jobField(j: JobCol): EntryField {
  return { key: j.key, label: j.label, group: JOB_GROUP, type: "number", width: j.key === "coiCap" ? 90 : 75 };
}

/**
 * Cơ khí cầu đường: chèn các cột giờ THÊM ở bảng tháng (`jobs`, vd từ jobColsOfEntries của các bản ghi đang xem / đang xuất) vào
 * cấu hình — bảng danh sách và file Excel hiện đủ cột thêm, tên cột theo tên đã lưu. Cột đã có trong cấu hình được giữ (tên lấy
 * theo `jobs` nếu có). Màn khác → trả nguyên cấu hình.
 */
export function withJobCols(config: EntryConfig, jobs: readonly JobCol[]): EntryConfig {
  if (!config.monthGrid || !jobs.length) return config;
  const labels: Record<string, string> = {};
  const keys: string[] = [];
  for (const f of config.fields)
    if (isJobKey(f.key)) {
      labels[f.key] = f.label;
      keys.push(f.key);
    }
  for (const j of jobs) {
    if (j.label.trim()) labels[j.key] = j.label.trim();
    keys.push(j.key);
  }
  const rest = config.fields.filter((f) => !isJobKey(f.key));
  const at = rest.findIndex((f) => f.key === DUY_TU_KEY);
  return { ...config, fields: [...rest.slice(0, at), ...jobColsOf(labels, keys).map(jobField), ...rest.slice(at)] };
}

/** Khoá tên cột (`lbl_*`) cần lưu kèm dữ liệu một dòng của cấu hình đã có cột thêm (Tải lên Excel). */
export function jobLabelData(config: EntryConfig, data: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!config.monthGrid) return out;
  for (const f of config.fields) {
    if (!isJobKey(f.key) || data[f.key] === null || data[f.key] === undefined) continue;
    const label = labelToStore(f.key, f.label);
    if (label) out[labelKey(f.key)] = label;
  }
  return out;
}

/** Khoá dữ liệu lưu tên loại nhập (máy chủ lọc tab theo khoá này). */
export const ENTRY_TYPE_KEY = "entryType";

/** Bộ lọc máy chủ cho đúng một loại nhập (loại `legacy` gồm cả bản ghi chưa có entryType — ô trống); màn một loại → undefined. */
export function variantFilter(config: EntryConfig): Record<string, string[]> | undefined {
  if (!config.variantLabel) return undefined;
  return { [ENTRY_TYPE_KEY]: config.legacyVariant ? ["", config.variantLabel] : [config.variantLabel] };
}

const variantCache = new Map<string, EntryConfig>();

/** Cấu hình của MỘT loại nhập (cho biểu Tạo mới / Sửa). Không có loại tên đó → loại đầu tiên. */
export function variantConfigOf(config: EntryConfig, label?: string | null): EntryConfig {
  const vs = config.variants ?? [];
  const v = vs.find((x) => x.label === label) ?? vs[0];
  if (!v) return config;
  const key = `${config.slug}|${v.id}`;
  const hit = variantCache.get(key);
  if (hit && hit.fields === v.fields) return hit;
  const out: EntryConfig = {
    ...config,
    variants: undefined,
    variantLabel: v.label,
    storeKey: v.storeKey ?? `${config.slug}-${v.id}`,
    fields: v.fields,
    ...("sheet" in v ? { sheet: v.sheet } : {}),
    ...(v.noteLabel !== undefined ? { noteLabel: v.noteLabel } : {}),
    ...(v.dayGrid ? { dayGrid: true } : {}),
    ...(v.legacy ? { legacyVariant: true } : {}),
  };
  variantCache.set(key, out);
  return out;
}

/** Thẻ kho than (Mẫu 01 theo thẻ giấy STTT, 2026-12-20): trang riêng TheKhoPage (biểu gõ thẳng như file) — chỉ dùng tên / đường dẫn / quyền của cấu hình. */
export const THE_KHO_CONFIG: EntryConfig = {
  slug: "the-kho",
  name: "Thẻ kho than",
  title: "DANH SÁCH THẺ KHO THAN",
  tableTitle: "THẺ KHO THAN",
  filePrefix: "The-kho-than",
  route: ROUTES.DATA_ENTRY.THE_KHO,
  resource: "entry-the-kho",
  storeKey: "the-kho",
  fields: [],
};



/**
 * NHIÊN LIỆU MÁY XÚC (2026-12-18, chủ dự án: "tạo form nhập Nhiên liệu riêng, cũng có các nút như thế này, bỏ trường Thẻ lương"):
 * tách khỏi Nhập liệu Khai thác. Mỗi dòng = một máy xúc trong một ca; NL sử dụng = tồn đầu + lĩnh − tồn cuối. Dùng quyền Nhập liệu Khai thác.
 */
export const NHIEN_LIEU_CONFIG: EntryConfig = {
  slug: "nhien-lieu",
  name: "Nhiên liệu máy xúc",
  title: "DANH SÁCH BÁO NHIÊN LIỆU MÁY XÚC",
  tableTitle: "BẢNG BÁO NHIÊN LIỆU MÁY XÚC",
  filePrefix: "Bao-nhien-lieu-may-xuc",
  route: ROUTES.DATA_ENTRY.NHIEN_LIEU,
  resource: "entry-nhien-lieu",
  storeKey: "nhien-lieu",
  fields: [
    { key: "excavator", label: "Máy xúc", type: "select", source: "excavators", required: true, width: 140 },
    { key: "excavatorDept", label: "ĐVQL máy", type: "text", width: 140, deriveFrom: { field: "excavator", link: "departmentName" } },
    { key: "fuelBegin", label: "Nhiên liệu tồn đầu (lít)", type: "number", width: 150 },
    { key: "fuelReceived", label: "Nhiên liệu lĩnh (lít)", type: "number", width: 150 },
    { key: "fuelEnd", label: "Nhiên liệu tồn cuối (lít)", type: "number", width: 150 },
    {
      key: "fuelUsed",
      label: "Nhiên liệu sử dụng (lít)",
      type: "number",
      width: 160,
      formula: { op: "calc", inputs: ["fuelBegin", "fuelReceived", "fuelEnd"], calc: (n) => ((n("fuelBegin") ?? 0) + (n("fuelReceived") ?? 0) - (n("fuelEnd") ?? 0)) },
    },
  ],
};

/** Mọi màn nhập liệu phân xưởng — thứ tự = thứ tự menu. Thêm màn mới: thêm cấu hình + route + resource quyền. */
export const ENTRY_CONFIGS: EntryConfig[] = [SANG_TUYEN_CONFIG, KHOAN_CONFIG, CO_KHI_CONFIG, THE_KHO_CONFIG, NHIEN_LIEU_CONFIG];
