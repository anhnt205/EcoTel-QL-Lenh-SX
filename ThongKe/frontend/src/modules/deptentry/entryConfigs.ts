import { ROUTES } from "@/constants/routes";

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
  formula?: { op: "percent" | "minus"; a: string; b: string } | { op: "factor"; a: string; type: string };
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
    /** ô lấy lại từ bảng ca gần nhất của cùng máy */
    carry: string[];
    totals: string[];
    /** danh mục chứa hệ số định mức nhiên liệu (`fuelNormFactor`) */
    factorSource: EntrySource;
  };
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
        // Tổng m3: KL qua cân > 0 → KL qua cân ÷ Tỷ trọng (QA); không thì Mô hình × Số chuyến − Trừ vơi (2026-12-10, chủ dự án) — máy chủ tính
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
    carry: ["drillingPoint", "hardness", "planMeters"],
    totals: ["meters", "fuelPlan", "fuelMove", "fuelActual", "fuelDiff", "hours"],
    factorSource: "machineTypes",
  },
  // 2026-12-11, chủ dự án gửi mẫu bảng ca Công trường Khoan: Tên thiết bị = nhóm chủng loại máy, bên dưới là mã máy + hạng
  fields: [
    { key: "machineType", label: "Chủng loại máy", type: "text", width: 170, defaultHidden: true, listVisible: true, deriveFrom: { field: "drillName", link: "machineTypeName" } },
    { key: "drillName", label: "Tên thiết bị", type: "select", source: "drillMachines", width: 210, required: true },
    { key: "drillingPoint", label: "Vị trí khoan", type: "select", source: "drillingPoints", width: 140 },
    { key: "hardness", label: "Độ cứng (f)", type: "number", width: 90 },
    { key: "planMeters", label: "SL ĐM", group: "Sản lượng", short: "ĐM", type: "number", width: 90 },
    { key: "meters", label: "SL TH", group: "Sản lượng", short: "TH", type: "number", width: 90 },
    { key: "ratio", label: "So sánh (%)", group: "Sản lượng", type: "number", width: 100, formula: { op: "percent", a: "meters", b: "planMeters" } },
    { key: "fuelPlan", label: "NL ĐM", group: "Nhiên liệu", short: "ĐM", type: "number", width: 90, formula: { op: "factor", a: "meters", type: "machineType" } },
    { key: "fuelMove", label: "NL di chuyển", group: "Nhiên liệu", short: "Di chuyển", type: "number", width: 100 },
    { key: "fuelActual", label: "NL TH", group: "Nhiên liệu", short: "TH", type: "number", width: 90 },
    { key: "fuelDiff", label: "CL (TH-ĐM)", group: "Nhiên liệu", type: "number", width: 100, formula: { op: "minus", a: "fuelActual", b: "fuelPlan" } },
    { key: "hours", label: "Giờ HĐ", type: "number", width: 80 },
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
  // trường tạm — chủ dự án sẽ gửi danh sách thật
  fields: [
    { key: "device", label: "Thiết bị", type: "text", width: 150 },
    { key: "job", label: "Công việc", type: "text", width: 200 },
    { key: "hours", label: "Số giờ", type: "number", width: 90 },
  ],
};

/** Khoá dữ liệu lưu tên loại nhập (máy chủ lọc tab theo khoá này). */
export const ENTRY_TYPE_KEY = "entryType";

const variantCache = new Map<string, EntryConfig>();

/** Cấu hình của MỘT loại nhập (cho biểu Tạo mới / Sửa). Không có loại tên đó → loại đầu tiên. */
export function variantConfigOf(config: EntryConfig, label?: string | null): EntryConfig {
  const vs = config.variants ?? [];
  const v = vs.find((x) => x.label === label) ?? vs[0];
  if (!v) return config;
  const key = `${config.slug}|${v.id}`;
  const hit = variantCache.get(key);
  if (hit && hit.fields === v.fields) return hit;
  const out: EntryConfig = { ...config, variants: undefined, variantLabel: v.label, storeKey: `${config.slug}-${v.id}`, fields: v.fields };
  variantCache.set(key, out);
  return out;
}

/** Mọi màn nhập liệu phân xưởng — thứ tự = thứ tự menu. Thêm màn mới: thêm cấu hình + route + resource quyền. */
export const ENTRY_CONFIGS: EntryConfig[] = [SANG_TUYEN_CONFIG, KHOAN_CONFIG, CO_KHI_CONFIG];
