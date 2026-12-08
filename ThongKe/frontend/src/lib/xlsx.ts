/**
 * Thư viện đọc/ghi Excel (~136 KB nén) chỉ nạp khi người dùng thật sự đọc hay xuất file (2026-12-09, rà tốc độ tải: import thẳng
 * làm gần như màn nào mở lần đầu cũng phải tải, chiếm hơn 1/3 dung lượng của màn).
 */
export const loadXlsx = (): Promise<typeof import("xlsx")> => import("xlsx");
