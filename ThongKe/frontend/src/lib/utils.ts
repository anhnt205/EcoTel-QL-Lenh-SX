import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('vi-VN').format(value)
}

export function formatDate(date: string | Date): string {
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(date))
}

/**
 * Khoảng ngày mặc định cho các màn danh sách báo chuyến (Khai thác/Vận
 * tải) — TOÀN BỘ tháng hiện tại (yyyy-MM-01 .. ngày cuối tháng), tính
 * theo giờ máy khách.
 *
 * Trước đây hai màn này để CỨNG "2026-08-01".."2026-08-31" — bản ghi nhập
 * ở tháng bất kỳ khác tháng 8/2026 "biến mất" khỏi danh sách mặc định
 * (không phải lỗi lưu, chỉ là lọc quá hẹp) — chủ dự án báo hiểu nhầm là
 * lưu thất bại, sự cố thật ngày 2026-09-08.
 */
export function currentMonthRange(): { from: string; to: string } {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  const y = now.getFullYear()
  const m = now.getMonth() // 0-based
  const lastDay = new Date(y, m + 1, 0).getDate()
  return {
    from: `${y}-${pad(m + 1)}-01`,
    to: `${y}-${pad(m + 1)}-${pad(lastDay)}`,
  }
}

/**
 * Bộ lọc thời gian MẶC ĐỊNH = TẤT CẢ (2026-12-01, chủ dự án: "bộ lọc để hiện tất cả cho tôi, không fix lọc thời gian theo
 * tháng hiện tại"). Ô ngày để TRỐNG nghĩa là không giới hạn; API bắt buộc có khoảng ngày nên khi gọi thì thay bằng mốc rất
 * rộng dưới đây.
 */
export const ALL_TIME_FROM = "2000-01-01";
export const ALL_TIME_TO = "2099-12-31";
export const apiFromDate = (d?: string | null): string => (d && d.trim() ? d : ALL_TIME_FROM);
export const apiToDate = (d?: string | null): string => (d && d.trim() ? d : ALL_TIME_TO);

/**
 * 2026-12-08 (chủ dự án: "Đổi như bảng lệnh. Đảm bảo luôn nhanh") — màn danh sách lớn (Nhập liệu VT/KT, Sản lượng nhanh) KHÔNG
 * còn "ô trống = tất cả": mặc định THÁNG HIỆN TẠI, mỗi lần xem tối đa {@link MAX_LIST_DAYS} ngày (máy chủ cũng chặn — xem
 * DateRangeGuard.java). Chi phí mỗi lần tải chỉ theo khoảng ngày, không lớn dần theo số năm dữ liệu.
 */
export const MAX_LIST_DAYS = 93;
const isoLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const parseIso = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};
/**
 * 2026-12-10 (chủ dự án: "để ô lọc thời gian mặc định mà hiển thị hết ra"): màn Nhập liệu + tab Sản lượng — ô ngày TRỐNG = tất cả
 * (2000..2099), không còn giới hạn số ngày. Đối chiếu vẫn dùng {@link boundedRange}.
 */
export function fullRange(from?: string | null, to?: string | null): { from: string; to: string; clamped: boolean } {
  return { from: apiFromDate(from), to: apiToDate(to), clamped: false };
}
export function monthRangeOf(iso?: string | null): { from: string; to: string } {
  const base = iso && iso.trim() ? parseIso(iso) : new Date();
  return { from: isoLocal(new Date(base.getFullYear(), base.getMonth(), 1)), to: isoLocal(new Date(base.getFullYear(), base.getMonth() + 1, 0)) };
}
/** Khoảng ngày thật gửi máy chủ: ô trống → theo tháng của ô còn lại (hoặc tháng này); rộng quá thì giữ Đến ngày, lùi Từ ngày. */
export function boundedRange(from?: string | null, to?: string | null): { from: string; to: string; clamped: boolean } {
  const f0 = from && from.trim() ? from : monthRangeOf(to).from;
  const t0 = to && to.trim() ? to : monthRangeOf(f0).to;
  if (f0 > t0) return { from: f0, to: t0, clamped: false }; // để máy chủ báo "Khoảng ngày không hợp lệ"
  const days = Math.round((parseIso(t0).getTime() - parseIso(f0).getTime()) / 86400000) + 1;
  if (days <= MAX_LIST_DAYS) return { from: f0, to: t0, clamped: false };
  const start = parseIso(t0);
  start.setDate(start.getDate() - (MAX_LIST_DAYS - 1));
  return { from: isoLocal(start), to: t0, clamped: true };
}
