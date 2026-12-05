import api from "@/config/api.config";
import type { QuickProductionRow, QuickSide } from "./quickProduction";

/**
 * NGUỒN SỐ LIỆU của tab "Sản lượng" (sản lượng nhanh) — 2026-12-06.
 *
 * Trả MỘT dòng {@link QuickProductionRow} cho mỗi chuyến đã nhập (chưa cần duyệt Đối chiếu) trong khoảng ngày
 * [fromDate, toDate] (yyyy-MM-dd), theo phạm vi đơn vị của người đang đăng nhập. Giao diện tự lọc / gom / cộng tổng.
 *
 *  - Vận tải: GET /transport-reports/quick-production — máy chủ tính từng chuyến bằng đúng phần tính theo chuyến của
 *    sản lượng chính thức (Tổng m3 / KLVC / Tkm + NL tiêu hao theo ĐM), không qua STD; Ca xe = 1 ở dòng đầu mỗi
 *    (ngày, ca, số xe) như cột "Ca xe" của sheet tinh toan.
 *  - Khai thác: CHƯA có (chờ chủ dự án chốt nguồn số) → rỗng.
 */
export interface QuickIssue {
  message: string;
  count: number;
}

export interface QuickProductionResult {
  rows: QuickProductionRow[];
  /** lý do các chuyến chưa tính được (thiếu danh mục…), kèm số chuyến */
  issues: QuickIssue[];
  failedTrips: number;
}

const EMPTY: QuickProductionResult = { rows: [], issues: [], failedTrips: 0 };

export const quickProductionService = {
  fetch: async (side: QuickSide, fromDate: string, toDate: string): Promise<QuickProductionResult> => {
    if (side !== "transport") return EMPTY;
    const res = await api.get("/transport-reports/quick-production", { params: { fromDate, toDate } });
    const data = (res.data as { data?: Partial<QuickProductionResult> })?.data ?? {};
    return { rows: data.rows ?? [], issues: data.issues ?? [], failedTrips: data.failedTrips ?? 0 };
  },
};
