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
}

/**
 * Một LOẠI NHẬP của màn (vd Sàng tuyển tiêu thụ: "Nhập chuyển tải" / "Nhập than sản xuất & SPNT"): bấm Thêm mới → chọn loại → biểu
 * hiện đúng trường của loại đó. Mọi loại lưu chung bảng của màn, phân biệt bằng `data.entryType` (= `label`); danh sách hiện cột "Loại nhập"
 * và hợp các trường của mọi loại. Đổi trường của một loại = chỉ sửa `fields` của loại đó.
 */
export interface EntryVariant {
  /** mã ngắn (chỉ chữ/số/gạch ngang) — dùng đặt khoá bản nháp / cỡ cột của riêng loại; đặt một lần rồi đừng đổi */
  id: string;
  /** tên loại — hiện ở lựa chọn khi Thêm mới, cột "Loại nhập" và ĐƯỢC LƯU vào dữ liệu: đổi tên = bản ghi cũ mất liên kết loại */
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
  /** màn có nhiều loại nhập (xem EntryVariant); `fields` của màn khi đó được SINH ra (hợp các loại) — xem listConfigOf */
  variants?: EntryVariant[];
  /** chỉ có ở cấu hình SINH cho một loại (variantConfigOf): tên loại đang nhập */
  variantLabel?: string;
  /** khoá lưu bản nháp / cỡ cột trên trình duyệt (mặc định = slug) — loại nhập có khoá riêng */
  storeKey?: string;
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
  fields: [], // sinh từ `variants` (listConfigOf) — không sửa ở đây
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
        { key: "fromWarehouseGroup", label: "Nhóm kho xuất", type: "select", source: "warehouseExportGroups", width: 140 },
        { key: "toWarehouseGroup", label: "Nhóm kho nhập", type: "select", source: "warehouseImportGroups", width: 140 },
        { key: "toFloor", label: "Tầng nhập", type: "select", source: "importFloors", width: 110 },
        { key: "deductM3", label: "Trừ vơi (m3)", type: "number", width: 110 },
        { key: "weighedTon", label: "KL qua cân/TĐ (tấn)", type: "number", width: 150 },
        // 2026-12-09, chủ dự án bổ sung thêm (ô nhập tay, chưa tự tính): Chủng loại xe … Trọng tải TT, rồi ĐVQL xe / ĐVQL máy
        { key: "vehicleType", label: "Chủng loại xe", type: "text", width: 130 },
        { key: "model", label: "Mô hình", type: "number", width: 100 },
        { key: "densityQa", label: "Tỷ trọng (QA)", type: "number", width: 120 },
        { key: "densityNoQa", label: "Tỷ trọng (Không QA)", type: "number", width: 150 },
        { key: "totalM3", label: "Tổng m3", type: "number", width: 110 },
        { key: "totalTonQa", label: "Tổng tấn (QA)", type: "number", width: 130 },
        { key: "loadTt", label: "Trọng tải TT", type: "number", width: 120 },
        { key: "vehicleDept", label: "ĐVQL xe", type: "text", width: 120 },
        { key: "excavatorDept", label: "ĐVQL máy", type: "text", width: 120 },
      ],
    },
    {
      // 2026-12-09, chủ dự án chốt thứ tự: Năm, Tháng, Ngày, Ca, Máy xúc, Chủng loại hàng, Số xe, Số chuyến, Nơi dỡ tải, Trừ vơi (m3),
      // Chủng loại xe, Mô hình, Tổng m3, Tổng tấn (QA), ĐVQL xe, ĐVQL máy. Mô hình / Tổng m3 / Tổng tấn (QA) / Chủng loại xe / ĐVQL xe /
      // ĐVQL máy hiện là Ô NHẬP TAY (chưa tự tính / tự kéo theo Số xe, Máy xúc — chủ dự án sẽ bổ sung công thức sau).
      id: "than-sx-spnt",
      label: "Nhập than sản xuất & SPNT",
      fields: [
        { key: "excavator", label: "Máy xúc", type: "select", source: "excavators", width: 130 },
        { key: "cargoType", label: "Chủng loại hàng", type: "select", source: "cargoTypes", width: 160 },
        { key: "vehicleNo", label: "Số xe", type: "select", source: "vehicles", width: 120 },
        { key: "tripCount", label: "Số chuyến", type: "number", width: 90 },
        { key: "toPoint", label: "Nơi dỡ tải", type: "select", source: "unloadingPoints", width: 160 },
        { key: "deductM3", label: "Trừ vơi (m3)", type: "number", width: 110 },
        { key: "vehicleType", label: "Chủng loại xe", type: "text", width: 130 },
        { key: "model", label: "Mô hình", type: "number", width: 100 },
        { key: "totalM3", label: "Tổng m3", type: "number", width: 110 },
        { key: "totalTonQa", label: "Tổng tấn (QA)", type: "number", width: 130 },
        { key: "vehicleDept", label: "ĐVQL xe", type: "text", width: 120 },
        { key: "excavatorDept", label: "ĐVQL máy", type: "text", width: 120 },
      ],
    },
  ],
};

export const KHOAN_CONFIG: EntryConfig = {
  slug: "khoan",
  name: "Khoan",
  title: "DANH SÁCH BÁO CÁO PHÂN XƯỞNG KHOAN",
  tableTitle: "BẢNG BÁO CÁO KHOAN",
  filePrefix: "Bao-cao-khoan",
  route: ROUTES.DATA_ENTRY.KHOAN,
  resource: "entry-khoan",
  // trường tạm — chủ dự án sẽ gửi danh sách thật
  fields: [
    { key: "drillName", label: "Máy khoan", type: "text", width: 130 },
    { key: "drillingPoint", label: "Vị trí khoan", type: "select", source: "drillingPoints", width: 150 },
    { key: "meters", label: "Số mét khoan", type: "number", width: 110 },
    { key: "hours", label: "Số giờ", type: "number", width: 90 },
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

/** Khoá dữ liệu lưu tên loại nhập. */
export const ENTRY_TYPE_KEY = "entryType";

const listCache = new WeakMap<EntryConfig, EntryConfig>();
const variantCache = new Map<string, EntryConfig>();

/**
 * Cấu hình để HIỂN THỊ DANH SÁCH / Excel: màn không có loại nhập → chính nó; có → thêm cột "Loại nhập" + hợp các trường của mọi loại
 * (trùng khoá giữ lần đầu; "bắt buộc" bỏ vì mỗi loại bắt buộc khác nhau — kiểm theo từng loại). Kết quả được nhớ để React không dựng lại.
 */
export function listConfigOf(config: EntryConfig): EntryConfig {
  if (!config.variants?.length) return config;
  const hit = listCache.get(config);
  if (hit) return hit;
  const seen = new Set<string>([ENTRY_TYPE_KEY]);
  const fields: EntryField[] = [{ key: ENTRY_TYPE_KEY, label: "Loại nhập", type: "select", options: config.variants.map((v) => v.label), width: 190 }];
  for (const v of config.variants) {
    for (const f of v.fields) {
      if (seen.has(f.key)) continue;
      seen.add(f.key);
      fields.push({ ...f, required: false });
    }
  }
  const out: EntryConfig = { ...config, fields };
  listCache.set(config, out);
  return out;
}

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
