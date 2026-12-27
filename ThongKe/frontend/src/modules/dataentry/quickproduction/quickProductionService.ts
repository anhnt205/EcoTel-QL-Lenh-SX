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
 *  - Khai thác: GET /excavation-reports/quick-production — theo số Khai thác TỰ NHẬP (không có Tkm).
 */
export interface QuickIssue {
  message: string;
  count: number;
  /** khoảng ngày (yyyy-MM-dd) các chuyến cùng lý do */
  fromDate?: string | null;
  toDate?: string | null;
}

export interface QuickProductionResult {
  rows: QuickProductionRow[];
  /** lý do các chuyến chưa tính được (thiếu danh mục…), kèm số chuyến */
  issues: QuickIssue[];
  failedTrips: number;
}

// Khai thác (2026-12-06, chủ dự án: "Số KT tự nhập"): theo chuyến Khai thác tự nhập — cột tự tính của form (Tổng m3 Đất,
// Tổng tấn Than); không có cung độ nên không có Tkm.
const PATH: Record<QuickSide, string> = {
  transport: "/transport-reports/quick-production",
  mining: "/excavation-reports/quick-production",
  sangTuyen: "/dept-entries/sang-tuyen/quick-production",
  transportFuel: "/transport-reports/quick-fuel",
  miningFuel: "/excavation-reports/quick-fuel",
};

export const quickProductionService = {
  /** fromDate / toDate để trống ("") = không giới hạn phía đó (2026-12-06: không chọn sẵn ngày) */
  fetch: async (side: QuickSide, fromDate: string, toDate: string): Promise<QuickProductionResult> => {
    const res = await api.get(PATH[side], { params: { fromDate: fromDate || undefined, toDate: toDate || undefined } });
    const data = (res.data as { data?: Partial<QuickProductionResult> })?.data ?? {};
    return { rows: data.rows ?? [], issues: data.issues ?? [], failedTrips: data.failedTrips ?? 0 };
  },
};
