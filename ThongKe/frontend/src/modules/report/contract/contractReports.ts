import type { PivotConfig } from "../conveyor/dynamicLogic";

/**
 * Bảng 5 "Danh mục biểu mẫu báo cáo" — Phụ lục hợp đồng 9197/HĐ-TCS-KH (Cao Sơn - Vũ Nguyên), Hạng mục 1: Nâng cấp giao ca nhận lệnh
 * (2026-12-19, chủ dự án: "Đọc báo cáo ở bảng 5 và tạo lên báo cáo ở mục Báo cáo, trình bày dạng thư mục như phần mềm thống kê").
 * Đầu báo cáo (mã HD9197-x.y, tên, thư mục) tạo bằng migration V45; file này nói mỗi mã lấy số ở đâu:
 *  - "dynamic": Báo cáo động dựng sẵn bố cục trên kết quả tính sản lượng (cùng số với Báo cáo thống kê);
 *  - "embed":   dùng lại bảng đã có của Thống kê (Sản lượng khoan / sàng tuyển, Đối chiếu, Quyết toán nhiên liệu);
 *  - "template": số liệu thuộc phần Lệnh (Điều phối) — chỉ hiện khung biểu mẫu + ghi chú chưa nối dữ liệu, KHÔNG có số.
 */
export type ContractEmbed = "khoan" | "sangTuyen" | "doiChieu" | "nhienLieu";

export interface ContractReport {
  code: string;
  /** khoá lưu phiên bản báo cáo (ổn định giữa các máy chủ, không theo id) */
  key: string;
  kind: "dynamic" | "embed" | "template";
  /** tiêu đề in trên tờ báo cáo (dynamic) */
  title?: string;
  layout?: PivotConfig;
  embed?: ContractEmbed;
  /** cột của biểu mẫu khi chưa có dữ liệu (template) */
  columns?: string[];
  /** nguồn số liệu hiện dùng (hiện ở đầu trang) */
  source: string;
  /** phần biểu mẫu yêu cầu mà Thống kê CHƯA có số — ghi rõ, không bịa */
  missing?: string;
}

const DIEU_PHOI = "Số liệu thuộc phần Lệnh sản xuất (Điều phối) — chưa nối sang Thống kê.";

export const CONTRACT_REPORTS: ContractReport[] = [
  {
    code: "HD9197-1.1",
    key: "hd9197-1-1",
    kind: "template",
    columns: ["STT", "Đơn vị", "Mã thiết bị", "Chủng loại", "Trạng thái đầu ca (Huy động / Nghỉ / Bảo dưỡng)", "Lý do", "Ghi chú"],
    source: DIEU_PHOI,
    missing: "Danh sách thiết bị huy động, nghỉ, bảo dưỡng đầu ca theo đơn vị (từ lệnh / giao ca bên Điều phối).",
  },
  {
    code: "HD9197-1.2",
    key: "hd9197-1-2",
    kind: "template",
    columns: ["STT", "Số lệnh", "Đơn vị", "Thiết bị", "Tuyến", "Bãi nhận tải", "Nhiệm vụ", "Khối lượng giao", "Ghi chú"],
    source: DIEU_PHOI,
    missing: "Lệnh sản xuất và phân bổ thiết bị theo ca (từ Điều phối).",
  },
  {
    code: "HD9197-1.3",
    key: "hd9197-1-3",
    kind: "embed",
    embed: "doiChieu",
    source: "Màn Đối chiếu của Thống kê: chuyến Vận tải ↔ Khai thác, ô lệch tô màu, trạng thái duyệt / khóa.",
    missing: "Nguồn thứ 3 (Lệnh / Điều phối) chưa đưa vào đối chiếu; nhật ký chỉnh sửa xem ở từng chuyến.",
  },
  {
    code: "HD9197-1.4",
    key: "hd9197-1-4",
    kind: "dynamic",
    title: "BÁO CÁO SẢN LƯỢNG XÚC THEO MÁY XÚC, CA",
    layout: { rows: ["excavator", "shift"], filters: { excavatorUnitCode: [], area: [] }, measures: ["tripCount", "totalM3", "totalTon"] },
    source: "Kết quả tính sản lượng (chuyến đã báo, cùng số với Báo cáo thống kê) — Thực hiện theo máy xúc, ca.",
    missing: "Kế hoạch (KH) theo máy xúc chưa có trong Thống kê nên chưa có cột KH và so sánh KH-TH; chưa có biểu đồ.",
  },
  {
    code: "HD9197-1.5",
    key: "hd9197-1-5",
    kind: "embed",
    embed: "khoan",
    source: "Bảng Sản lượng của Công trường Khoan (số liệu nhập liệu khoan theo máy, ca).",
  },
  {
    code: "HD9197-1.6",
    key: "hd9197-1-6",
    kind: "embed",
    embed: "sangTuyen",
    source: "Bảng Sản lượng Sàng tuyển tiêu thụ (số liệu nhập liệu sàng tuyển).",
  },
  {
    code: "HD9197-1.7",
    key: "hd9197-1-7",
    kind: "dynamic",
    title: "BÁO CÁO THỐNG KÊ SẢN XUẤT TỔNG HỢP",
    layout: { rows: ["class", "vehicleUnitCode"], filters: { shift: [], day: [] }, measures: ["tripCount", "totalM3", "totalTon", "totalTkm", "avgDistance"] },
    source: "Kết quả tính sản lượng — chọn ngày / ca ở bộ lọc, gộp nhiều tháng (quý, năm) ở ô Tháng; xuất Excel.",
    missing: "Giờ hoạt động và hiệu suất thiết bị lấy từ Điều phối — chưa nối.",
  },
  {
    code: "HD9197-1.8",
    key: "hd9197-1-8",
    kind: "template",
    columns: ["STT", "Thiết bị", "Đơn vị", "Số lần sự cố", "Tổng thời gian dừng máy (giờ)", "Loại lỗi thường gặp", "Tần suất lỗi"],
    source: DIEU_PHOI,
    missing: "Nhật ký sự cố / dừng máy (từ Điều phối).",
  },
  {
    code: "HD9197-2.1",
    key: "hd9197-2-1",
    kind: "template",
    columns: ["STT", "Lệnh nhận", "Người nhận", "Thời điểm nhận", "Thiết bị", "Tình trạng thiết bị nhận ca", "Ghi chú"],
    source: DIEU_PHOI,
    missing: "Phiếu giao ca, nhận lệnh (từ Điều phối).",
  },
  {
    code: "HD9197-2.2",
    key: "hd9197-2-2",
    kind: "dynamic",
    title: "BÁO CÁO CHUYẾN, SẢN LƯỢNG CỦA ĐƠN VỊ",
    layout: { rows: ["vehicleUnitCode", "vehicle"], filters: { day: [], shift: [] }, measures: ["tripCount", "totalM3", "totalTon", "totalTkm"] },
    source: "Kết quả tính sản lượng — số chuyến, khối lượng (m3, tấn), Tkm theo đơn vị và từng xe.",
    missing: "Mét khoan xem ở biểu 1.5; nhiên liệu đã cấp theo thiết bị xem ở biểu 2.4.",
  },
  {
    code: "HD9197-2.3",
    key: "hd9197-2-3",
    kind: "template",
    columns: ["STT", "Thiết bị", "Đơn vị", "Ca", "Giờ đầu ca", "Giờ cuối ca", "Giờ hoạt động", "Giờ lũy kế"],
    source: DIEU_PHOI,
    missing: "Giờ đầu - cuối ca, giờ hoạt động theo ca (từ báo cáo ca bên Điều phối).",
  },
  {
    code: "HD9197-2.4",
    key: "hd9197-2-4",
    kind: "embed",
    embed: "nhienLieu",
    source: "Báo cáo Quyết toán nhiên liệu: nhiên liệu thực hiện, NLĐM, so sánh (+/-), % so với định mức theo đơn vị, chủng loại xe.",
  },
  {
    code: "HD9197-2.5",
    key: "hd9197-2-5",
    kind: "template",
    columns: ["STT", "Thiết bị", "Thời điểm", "Loại sự cố", "Nguyên nhân", "Biện pháp khắc phục", "Người báo"],
    source: DIEU_PHOI,
    missing: "Báo sự cố, hỏng hóc (từ Điều phối).",
  },
];

const BY_CODE = new Map(CONTRACT_REPORTS.map((r) => [r.code, r]));
const BY_KEY = new Map(CONTRACT_REPORTS.map((r) => [r.key, r]));

export const contractByCode = (code: string | undefined): ContractReport | undefined => BY_CODE.get((code ?? "").trim().toUpperCase());
export const contractByKey = (key: string | undefined): ContractReport | undefined => BY_KEY.get(key ?? "");
