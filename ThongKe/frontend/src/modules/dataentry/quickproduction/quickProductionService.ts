import type { QuickProductionRow, QuickSide } from "./quickProduction";

/**
 * NGUỒN SỐ LIỆU của tab "Sản lượng" (sản lượng nhanh) — CHỖ ĐẨY LOGIC TÍNH (2026-12-06, chủ dự án: "bạn dựng UI lên cho tôi
 * nhé, tôi sẽ đẩy logic sau khi bạn dựng").
 *
 * Trả MỘT dòng {@link QuickProductionRow} cho mỗi chuyến đã nhập (chưa cần duyệt Đối chiếu) trong khoảng ngày
 * [fromDate, toDate] (yyyy-MM-dd), theo phạm vi đơn vị của người đang đăng nhập. Giao diện tự lọc / gom / cộng tổng.
 *
 * HIỆN CHƯA CÓ LOGIC → trả rỗng (giao diện hiện "Chưa có số liệu sản lượng nhanh").
 */
export const quickProductionService = {
  fetchRows: async (side: QuickSide, fromDate: string, toDate: string): Promise<QuickProductionRow[]> => {
    void side;
    void fromDate;
    void toDate;
    return [];
  },
};
