/**
 * Tải HẾT các trang của một API phân trang Spring (PageResponse) rồi gộp `content`.
 *
 * 2026-12-01 (chủ dự án: "sao sáng nhập 184 chuyến vận tải mà hiện có 61 chuyến"): trang Nhập liệu gọi
 * danh sách phiếu KHÔNG kèm page/size nên máy chủ trả trang đầu mặc định 20 phiếu — 20 phiếu đầu ngày 28/11 chứa
 * đúng 61 chuyến, phần còn lại không hiện (dữ liệu vẫn đủ trong CSDL). Hàm này lặp các trang tới hết.
 */
export interface PageLike<T> {
  content?: T[];
  totalPages?: number;
  totalElements?: number;
  last?: boolean;
}

export const FETCH_ALL_PAGE_SIZE = 500;
/** Chặn vòng lặp vô hạn nếu máy chủ trả sai cờ `last` (500 × 200 = 100.000 phiếu). */
const MAX_PAGES = 200;

export async function fetchAllPages<T>(
  fetchPage: (page: number, size: number) => Promise<PageLike<T> | T[] | null | undefined>,
  size: number = FETCH_ALL_PAGE_SIZE,
): Promise<{ content: T[]; totalElements: number; totalPages: number; last: true }> {
  const all: T[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await fetchPage(page, size);
    if (!res) break;
    if (Array.isArray(res)) {
      all.push(...res); // API không phân trang — đã là toàn bộ
      break;
    }
    const content = res.content ?? [];
    all.push(...content);
    const totalPages = res.totalPages ?? 0;
    if (res.last === true || content.length < size || page + 1 >= totalPages) break;
  }
  return { content: all, totalElements: all.length, totalPages: 1, last: true };
}
