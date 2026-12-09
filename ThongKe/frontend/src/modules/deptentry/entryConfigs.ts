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
  | "excavationAreas";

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
  // trường tạm — chủ dự án sẽ gửi danh sách thật
  fields: [
    { key: "vehicleNo", label: "Số xe", type: "select", source: "vehicles", width: 120 },
    { key: "cargoType", label: "Chủng loại hàng", type: "select", source: "cargoTypes", width: 160 },
    { key: "receivingPoint", label: "Nơi nhận tải", type: "select", source: "receivingPoints", width: 150 },
    { key: "weightTon", label: "Khối lượng (tấn)", type: "number", width: 110 },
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

/** Mọi màn nhập liệu phân xưởng — thứ tự = thứ tự menu. Thêm màn mới: thêm cấu hình + route + resource quyền. */
export const ENTRY_CONFIGS: EntryConfig[] = [SANG_TUYEN_CONFIG, KHOAN_CONFIG, CO_KHI_CONFIG];
