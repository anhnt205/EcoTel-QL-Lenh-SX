/**
 * Chiều cao tối đa của khung bảng khi bảng có NHIỀU dòng (2026-12-05, chủ dự án: "chiều dài bảng vẫn còn nên khi ấn hiển thị
 * nhiều hơn thì bạn kéo chiều dài bảng dài hết cỡ đi"): kéo khung xuống tới ĐÁY MÀN HÌNH (chừa chỗ cho chân trang: số dòng /
 * chuyển trang), nhưng không thấp hơn chiều cao `minHeight` (tiêu đề + 15 dòng như trước). Đo theo vị trí của khung trên TRANG
 * (không theo chỗ đang cuộn) để khung không co giãn theo thao tác cuộn trang.
 */
export const FOOTER_RESERVE = 64;

export function fillHeight(el: HTMLElement, minHeight: number, reserve = FOOTER_RESERVE): number {
  const pageTop = el.getBoundingClientRect().top + window.scrollY;
  return Math.max(minHeight, Math.floor(window.innerHeight - pageTop - reserve));
}
