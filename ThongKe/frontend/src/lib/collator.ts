/**
 * So sánh chuỗi tiếng Việt DÙNG CHUNG một Intl.Collator (2026-12-05, 6883 mở Đối chiếu chậm).
 *
 * `a.localeCompare(b, "vi", {...})` tạo bộ so sánh MỚI ở mỗi lần gọi: sắp 11.000 dòng mất ~670 ms chỉ cho một khoá
 * (đo trên máy nhanh), trong khi `Intl.Collator(...).compare` dựng sẵn cho đúng thứ tự đó trong ~20 ms.
 * Kết quả so sánh y hệt `localeCompare` cùng locale/tuỳ chọn.
 */
const viNumericCollator = new Intl.Collator("vi", { numeric: true });
const viCollator = new Intl.Collator("vi");

/** = a.localeCompare(b, "vi", { numeric: true }) — số tự nhiên: 96 < 100 < 101A */
export const compareViNumeric = (a: string, b: string): number => viNumericCollator.compare(a, b);
/** = a.localeCompare(b, "vi") */
export const compareVi = (a: string, b: string): number => viCollator.compare(a, b);
