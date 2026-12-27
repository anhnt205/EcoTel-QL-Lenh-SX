import { ROUTES } from "@/constants/routes";

/**
 * Cấu trúc nhóm của menu "Danh mục" — chủ dự án chốt 2026-09-09.
 *
 * Trước đây 34 danh mục nằm phẳng một danh sách dài, phải cuộn mới tìm được.
 * Nay gom theo nhóm nghiệp vụ.
 *
 * Để Ở ĐÂY dưới dạng DỮ LIỆU thay vì viết thẳng JSX vì menu được render ở HAI
 * chỗ (thanh trên cùng cho màn rộng, và menu thu gọn cho màn hẹp) — trước đây
 * hai chỗ đó chép tay riêng nên rất dễ sửa một nơi quên nơi kia.
 */
export interface CatalogMenuItem {
  label: string;
  to: string;
}

export interface CatalogMenuGroup {
  label: string;
  items: CatalogMenuItem[];
}

export const CATALOG_MENU: CatalogMenuGroup[] = [
  {
    label: "Vật liệu, hàng hoá",
    items: [
      { label: "Chủng loại hàng", to: ROUTES.DANH_MUC.CHUNG_LOAI_HANG },
      { label: "Nhóm chủng loại hàng", to: ROUTES.DANH_MUC.NHOM_CHUNG_LOAI_HANG },
      { label: "Phân loại", to: ROUTES.DANH_MUC.PHAN_LOAI },
      { label: "Ký hiệu bùn", to: ROUTES.DANH_MUC.KY_HIEU_BUN },
      { label: "Sản phẩm nghiệm thu", to: ROUTES.DANH_MUC.SAN_PHAM_NGHIEM_THU },
    ],
  },
  {
    label: "Vị trí",
    items: [
      { label: "Nơi nhận tải / Vị trí xuất", to: ROUTES.DANH_MUC.NOI_NHAN_TAI },
      { label: "Nơi dỡ tải / Vị trí nhập", to: ROUTES.DANH_MUC.NOI_DO_TAI },
      { label: "Nơi chất tải", to: ROUTES.DANH_MUC.NOI_CHAT_TAI },
      { label: "Vị trí khoan", to: ROUTES.DANH_MUC.VI_TRI_KHOAN },
      { label: "Nhóm kho xuất", to: ROUTES.DANH_MUC.NHOM_KHO_XUAT },
      { label: "Nhóm kho nhập", to: ROUTES.DANH_MUC.NHOM_KHO_NHAP },
      { label: "Tầng nhập", to: ROUTES.DANH_MUC.TANG_NHAP },
      { label: "Khu vực xúc", to: ROUTES.DANH_MUC.KHU_VUC_XUC },
    ],
  },
  {
    label: "Thiết bị",
    items: [
      { label: "Thông tin xe", to: ROUTES.DANH_MUC.THONG_TIN_XE },
      { label: "Thông tin máy", to: ROUTES.DANH_MUC.THONG_TIN_MAY },
      { label: "Chủng loại xe", to: ROUTES.DANH_MUC.CHUNG_LOAI_XE },
      { label: "Chủng loại máy", to: ROUTES.DANH_MUC.CHUNG_LOAI_MAY },
      { label: "Chủng loại máy xúc", to: ROUTES.DANH_MUC.CHUNG_LOAI_MAY_XUC },
      { label: "Năng suất xúc (966)", to: ROUTES.DANH_MUC.NANG_SUAT_XUC_966 },
      { label: "Chủng loại xe (NL)", to: ROUTES.DANH_MUC.CHUNG_LOAI_XE_NL },
      { label: "Nhóm hạng xe/máy", to: ROUTES.DANH_MUC.NHOM_HANG_XE },
      { label: "Hạng xe/máy", to: ROUTES.DANH_MUC.HANG_XE },
      { label: "Hạng xe theo thời gian", to: ROUTES.DANH_MUC.HANG_XE_THEO_THOI_GIAN },
    ],
  },
  {
    label: "Số trắc địa (STD)",
    items: [
      { label: "STD (Đất CN)", to: ROUTES.DANH_MUC.STD_DAT_CN },
      { label: "STD (Đất SX/Than SX)", to: ROUTES.DANH_MUC.STD_DAT_SX },
      { label: "Áp Tkm", to: ROUTES.DANH_MUC.AP_TKM }, // 2026-12-28, chủ dự án: nằm trong nhóm Số trắc địa
    ],
  },
  {
    label: "Danh mục khác",
    items: [
      { label: "TTL CLH", to: ROUTES.DANH_MUC.TTL_CLH },
      { label: "CLH mẫu 5a", to: ROUTES.DANH_MUC.CLH_MAU_5A },
      { label: "CLH mẫu 4a", to: ROUTES.DANH_MUC.CLH_MAU_4A },
      { label: "Nhóm vỉa", to: ROUTES.DANH_MUC.NHOM_VIA },
      { label: "Hệ số", to: ROUTES.DANH_MUC.HE_SO },
      { label: "Hệ số đá thải", to: ROUTES.DANH_MUC.HE_SO_DA_THAI },
      { label: "Hệ số trừ đá", to: ROUTES.DANH_MUC.HE_SO_TRU_DA },
      { label: "Hệ số than nhập kho", to: ROUTES.DANH_MUC.HE_SO_THAN }, // 2026-12-24: danh mục "Hệ số Than TKE trừ đá / KCS" đổi tên
      { label: "Hệ số xít", to: ROUTES.DANH_MUC.HE_SO_XIT },
      { label: "Định mức ca theo máy xúc", to: ROUTES.DANH_MUC.DINH_MUC_CA },
      { label: "Hệ số tấn DDLT", to: ROUTES.DANH_MUC.HE_SO_TAN_DDLT },
      { label: "Hệ số ĐMNL theo mùa", to: ROUTES.DANH_MUC.HE_SO_DMNL_MUA },
      { label: "Hệ số ĐMNL theo hạng xe", to: ROUTES.DANH_MUC.HE_SO_DMNL_HANG_XE },
      { label: "Hệ số ĐMNL theo cải tạo ben", to: ROUTES.DANH_MUC.HE_SO_DMNL_CAI_TAO_BEN },
      { label: "Hệ số Than (CN-NK)", to: ROUTES.DANH_MUC.HE_SO_THAN_CNNK },
      { label: "Hệ số than quy đổi", to: ROUTES.DANH_MUC.HE_SO_THAN_QUY_DOI },
      { label: "HSDML", to: ROUTES.DANH_MUC.HE_SO_HSDML },
      { label: "Hệ số BSNL", to: ROUTES.DANH_MUC.HE_SO_BSNL },
      { label: "Kỳ báo cáo", to: ROUTES.DANH_MUC.KY_BAO_CAO },
      { label: "Mô hình", to: ROUTES.DANH_MUC.MO_HINH },
      { label: "Năng suất xe (3305)", to: ROUTES.DANH_MUC.NANG_SUAT_XE },
      { label: "Năng suất xe (966)", to: ROUTES.DANH_MUC.NANG_SUAT_XE_966 },
      { label: "HS điều chỉnh NLĐM", to: ROUTES.DANH_MUC.HS_DIEU_CHINH_NLDM },
      { label: "Tỷ trọng", to: ROUTES.DANH_MUC.TY_TRONG },
      { label: "Ca làm việc", to: ROUTES.DANH_MUC.CA_LAM_VIEC },
      { label: "Hậu tố", to: ROUTES.DANH_MUC.HAU_TO },
    ],
  },
  {
    label: "Danh mục Hệ thống",
    items: [
      { label: "Phòng ban", to: ROUTES.DANH_MUC.DON_VI },
      { label: "Chức vụ", to: ROUTES.DANH_MUC.CHUC_VU },
      { label: "Tài khoản", to: ROUTES.DANH_MUC.NGUOI_DUNG },
    ],
  },
];
