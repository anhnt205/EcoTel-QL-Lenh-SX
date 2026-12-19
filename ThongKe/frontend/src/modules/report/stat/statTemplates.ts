import type { StatForm } from "./statReports";

/** Mẫu 06B-PXVT-KT (xe phục vụ PXVT6): chưa có số ở đâu cả — chỉ khung biểu. Dùng ở biểu 2.2 và Biểu 6B của thư mục III. */
export const TEMPLATE_06B: StatForm = {
  kind: "template", label: "Mẫu 06B-PXVT (xe phục vụ)", formCode: "Mẫu 06B-PXVT-KT", title: "BÁO CÁO SẢN LƯỢNG THÁNG",
  columns: ["TT", "Loại xe hoạt động", "Ca xe thực hiện", "Km phục vụ", "Km khác", "Km nước (tưới đường, cấp nước khoan, cấp nước ăn…)", "Giờ bơm", "Km cứu thương", "Km kéo", "Giờ cẩu", "Giờ xe Merlo", "Ghi chú"],
  fixedRows: ["Xe phục vụ", "Xe Hyundai nước ăn (mới)", "Xe Kamaz nước khoan", "Xe Hyundai tưới đường", "Xe CAT + HD (cũ)", "Xe CAT 03 (mới)", "Xe cẩu", "Xe Merlo", "Xe kéo"],
  signers: ["Phòng ĐKSX", "Phòng Kế toán", "Phòng CV", "Quản đốc", "Người lập biểu"],
};
