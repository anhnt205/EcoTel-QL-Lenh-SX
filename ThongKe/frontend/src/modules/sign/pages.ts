/** Chia trang và thu phóng cho khung xem tờ báo cáo (cùng khổ A4 lề 10 mm với lúc In — lib/printPaper). */
import { A4_LANDSCAPE_PX, A4_PORTRAIT_PX, printLayout } from "@/lib/printPaper";

/** Lề trắng quanh nội dung trên tờ giấy (≈ 10 mm) và khoảng hở quanh tờ giấy trong khung xem (px ở 100%). */
export const PAPER_PADDING = 38;
export const VIEW_GAP = 16;

export interface Sheet {
  /** bề ngang phần nội dung */
  width: number;
  /** chiều cao nội dung một trang */
  pageHeight: number;
}

/** Tờ rộng `contentWidth` in khổ nào thì xem theo khổ đó; tờ rộng hơn khổ ngang giữ nguyên bề ngang, mỗi trang cao lên theo tỉ lệ thu khi in. */
export function sheetFor(contentWidth: number): Sheet {
  const { landscape, zoom } = printLayout(contentWidth);
  const width = landscape ? A4_LANDSCAPE_PX : A4_PORTRAIT_PX;
  const height = landscape ? A4_PORTRAIT_PX : A4_LANDSCAPE_PX;
  return { width: Math.round(width / zoom), pageHeight: Math.round(height / zoom) };
}

export const pageCount = (contentHeight: number, pageHeight: number): number => Math.max(1, Math.ceil((contentHeight - 2) / pageHeight));

export const clampZoom = (z: number): number => (Number.isFinite(z) ? Math.min(2, Math.max(0.25, z)) : 1);

/** Vừa bề ngang khung (không phóng quá 100%). */
export const fitWidthZoom = (viewWidth: number, sheet: Sheet): number =>
  clampZoom(Math.min(1, (viewWidth - VIEW_GAP * 2) / (sheet.width + PAPER_PADDING * 2)));

/** Thấy trọn một trang. */
export const fitPageZoom = (viewWidth: number, viewHeight: number, sheet: Sheet): number =>
  clampZoom(Math.min(fitWidthZoom(viewWidth, sheet), (viewHeight - VIEW_GAP * 2) / (sheet.pageHeight + PAPER_PADDING * 2)));

/** Vị trí cuộn để thấy đầu trang `page` (từ 1). */
export const pageScrollTop = (page: number, sheet: Sheet, zoom: number): number =>
  page <= 1 ? 0 : Math.round(VIEW_GAP + (PAPER_PADDING + (page - 1) * sheet.pageHeight) * zoom);

/** Trang đang xem: trang chứa điểm cách mép trên khung 1/3 chiều cao; cuộn tới đáy thì là trang cuối. */
export function pageAt(scrollTop: number, viewHeight: number, contentHeight: number, sheet: Sheet, zoom: number, pages: number): number {
  if (scrollTop <= 0) return 1;
  if (scrollTop + viewHeight >= contentHeight - 2) return pages;
  const y = scrollTop + viewHeight / 3 - VIEW_GAP - PAPER_PADDING * zoom;
  return Math.min(pages, Math.max(1, Math.floor(y / (sheet.pageHeight * zoom)) + 1));
}
