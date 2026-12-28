export const ROUTES = {
  AUTH: {
    LOGIN: '/auth/sign-in',
  },
  DASHBOARD: '/',
  FORBIDDEN: '/403',
  NOT_FOUND: '/404',
  STATISTICS: {
    INTERNAL_TRUCKS: '/statistics/internal-trucks',
    EXTERNAL_TRUCKS: '/statistics/external-trucks',
  },
  RECONCILIATION: {
    PRODUCTION: '/nhap-lieu/doi-chieu',
    FUEL: '/nhap-lieu/doi-chieu',
    DASHBOARD: '/nhap-lieu/doi-chieu',
    TRIP_REPORT: '/nhap-lieu/bao-chuyen',
  },
  DATA_ENTRY: {
    TRANSPORT: '/nhap-lieu/van-tai',
    TRANSPORT_OUTSOURCED: '/nhap-lieu/thue-ngoai-van-tai', // 2026-12-28: Nhập liệu Vận tải (Thuê ngoài)
    MINING: '/nhap-lieu/khai-thac',
    RECONCILIATION: '/nhap-lieu/doi-chieu',
    TRIP_REPORT: '/nhap-lieu/bao-chuyen',
    // 2026-12-09: Nhập liệu phân xưởng (một trang dùng chung theo cấu hình — modules/deptentry/entryConfigs.ts)
    SANG_TUYEN: '/nhap-lieu/sang-tuyen-tieu-thu',
    KHOAN: '/nhap-lieu/khoan',
    CO_KHI: '/nhap-lieu/co-khi-cau-duong',
    THE_KHO: '/nhap-lieu/the-kho',
    NHIEN_LIEU: '/nhap-lieu/nhien-lieu',
  },
  DANH_MUC: {
    DON_VI: '/danh-muc/don-vi',
    THONG_TIN_XE: '/danh-muc/thong-tin-xe',
    THONG_TIN_MAY: '/danh-muc/thong-tin-may',
    CA_LAM_VIEC: '/danh-muc/ca-lam-viec',
    NGUOI_DUNG: '/danh-muc/nguoi-dung',
    CHUC_VU: '/danh-muc/chuc-vu',
    KHU_VUC_XUC: '/danh-muc/khu-vuc-xuc',
    NOI_NHAN_TAI: '/danh-muc/noi-nhan-tai',
    NOI_DO_TAI: '/danh-muc/noi-do-tai',
    NOI_CHAT_TAI: '/danh-muc/noi-chat-tai',
    VI_TRI_KHOAN: '/danh-muc/vi-tri-khoan',
    NHOM_KHO_XUAT: '/danh-muc/nhom-kho-xuat',
    NHOM_KHO_NHAP: '/danh-muc/nhom-kho-nhap',
    TANG_NHAP: '/danh-muc/tang-nhap',
    CHUNG_LOAI_HANG: '/danh-muc/chung-loai-hang',
    NHOM_CHUNG_LOAI_HANG: '/danh-muc/nhom-chung-loai-hang',
    PHAN_LOAI: '/danh-muc/phan-loai',
    HAU_TO: '/danh-muc/hau-to',
    KY_HIEU_BUN: '/danh-muc/ky-hieu-bun',
    SAN_PHAM_NGHIEM_THU: '/danh-muc/san-pham-nghiem-thu',
    TTL_CLH: '/danh-muc/ttl-clh',
    CLH_MAU_5A: '/danh-muc/clh-mau-5a',
    CLH_MAU_4A: '/danh-muc/clh-mau-4a',
    NHOM_VIA: '/danh-muc/nhom-via',
    CHUNG_LOAI_XE: '/danh-muc/chung-loai-xe',
    CHUNG_LOAI_MAY: '/danh-muc/chung-loai-may',
    CHUNG_LOAI_MAY_XUC: '/danh-muc/chung-loai-may-xuc',
    CHUNG_LOAI_XE_NL: '/danh-muc/chung-loai-xe-nl',
    NHOM_HANG_XE: '/danh-muc/nhom-hang-xe',
    HANG_XE: '/danh-muc/hang-xe',
    HANG_XE_THEO_THOI_GIAN: '/danh-muc/hang-xe-theo-thoi-gian', // 2026-12-24
    HE_SO: '/danh-muc/he-so',
    HE_SO_THAN: '/danh-muc/he-so-than',
    HE_SO_DA_THAI: '/danh-muc/he-so-da-thai',
    HE_SO_TRU_DA: '/danh-muc/he-so-tru-da', // 2026-12-23
    HE_SO_XIT: '/danh-muc/he-so-xit', // 2026-11-30: form Khai thác tự tính
    DINH_MUC_CA: '/danh-muc/dinh-muc-ca',
    HE_SO_TAN_DDLT: '/danh-muc/he-so-tan-ddlt',
    NANG_SUAT_XUC_966: '/danh-muc/nang-suat-xuc-966', // 2026-12-27
    HE_SO_DMNL_MUA: '/danh-muc/he-so-dmnl-mua',
    HE_SO_DMNL_HANG_XE: '/danh-muc/he-so-dmnl-hang-xe',
    HE_SO_DMNL_CAI_TAO_BEN: '/danh-muc/he-so-dmnl-cai-tao-ben',
    HE_SO_THAN_CNNK: '/danh-muc/he-so-than-cn-nk',
    HE_SO_THAN_QUY_DOI: '/danh-muc/he-so-than-quy-doi', // 2026-12-27
    HE_SO_HSDML: '/danh-muc/he-so-hsdml', // 2026-12-28
    HE_SO_BSNL: '/danh-muc/he-so-bsnl',
    KY_BAO_CAO: '/danh-muc/ky-bao-cao',
    KHOA_SO: '/danh-muc/khoa-so', // Khoá sổ hằng tháng (2026-11-30)
    TOKEN_KET_NOI: '/he-thong/token-ket-noi', // Token cấp cho Điều phối / Tài sản (2026-12-26) — không phải danh mục
    MO_HINH: '/danh-muc/mo-hinh',
    MO_HINH_LUOI: '/danh-muc/mo-hinh/luoi-day-du',
    DINH_MUC_NHIEN_LIEU: '/danh-muc/dinh-muc-nhien-lieu',
    DINH_MUC_NHIEN_LIEU_THEM_MOI: '/danh-muc/dinh-muc-nhien-lieu/them-moi',
    DINH_MUC_NHIEN_LIEU_LUOI: '/danh-muc/dinh-muc-nhien-lieu/luoi-day-du',
    NANG_SUAT_XE: '/danh-muc/nang-suat-xe',
    NANG_SUAT_XE_966: '/danh-muc/nang-suat-xe-966',
    HS_DIEU_CHINH_NLDM: '/danh-muc/hs-dieu-chinh-nldm',
    TY_TRONG: '/danh-muc/ty-trong',
    STD_DAT_CN: '/danh-muc/std-dat-cn',
    STD_DAT_SX: '/danh-muc/std-dat-sx-than-sx',
    AP_TRAC_DIA: '/danh-muc/ap-tracdia',
    AP_TKM: '/danh-muc/ap-tkm',
    TTSL_XE: '/danh-muc/thuoc-tinh-san-luong-xe',
    TTSL_MAY: '/danh-muc/thuoc-tinh-san-luong-may',
  },
  BAO_CAO: {
    THONG_KE: '/bao-cao/thong-ke',
    /** Báo cáo quyết toán nhiên liệu các phân xưởng vận tải (2026-12-16) */
    QUYET_TOAN_NHIEN_LIEU: '/bao-cao/quyet-toan-nhien-lieu',
    KY_DUYET: '/bao-cao/ky-duyet', // Ký duyệt báo cáo (2026-12-27)
    DASHBOARD: '/bao-cao/dashboard',
    DAU_BAO_CAO: '/bao-cao/dau-bao-cao',
    /** Thêm / sửa / xóa báo cáo trong danh sách (đứng trước `/:id` nên không bị coi là mã báo cáo) */
    QUAN_LY: '/bao-cao/dau-bao-cao/quan-ly',
    /** Báo cáo thống kê — 13 biểu Bảng 5 HĐ 9197 (2026-12-19), mục menu riêng; từng biểu: /bao-cao/bao-cao-thong-ke/HD9197-1.4 */
    BAO_CAO_THONG_KE: '/bao-cao/bao-cao-thong-ke',
  },
} as const;
