/**
 * Hai màn nhập Vận tải dùng chung mã (2026-12-28, chủ dự án: "Nhập liệu Vận tải (Nội bộ) / (Thuê ngoài)"; số thuê ngoài chỉ để nhập,
 * chưa tính vào đâu). Màn Thuê ngoài gọi đường dẫn API riêng — máy chủ tách dữ liệu và quyền theo đường dẫn đó.
 */
export const OUTSOURCED_TRANSPORT_PATH = "/nhap-lieu/thue-ngoai-van-tai";

export const isOutsourcedTransport = (): boolean =>
  typeof window !== "undefined" && window.location.pathname.includes(OUTSOURCED_TRANSPORT_PATH);

/** Gốc API Vận tải của màn đang mở. */
export const transportApi = (): string => (isOutsourcedTransport() ? "/outsourced-transport-reports" : "/transport-reports");

/** Khoá nháp / khoá bố cục cột riêng cho từng màn. */
export const transportKey = (key: string): string => (isOutsourcedTransport() ? `outsourced-${key}` : key);
