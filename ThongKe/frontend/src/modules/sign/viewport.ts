/**
 * Nhúng trong Điều phối, khung Thống kê cao bằng NỘI DUNG (báo cáo dài cao hàng nghìn px) nên "giữa khung" nằm ngoài tầm nhìn. Hai hàm này
 * lấy đúng phần người dùng đang thấy (cùng tên miền nên đọc được vị trí khung trong trang cha).
 */
import { isEmbedded } from "@/lib/embed";

/** Chỗ chừa cho đầu trang của Điều phối ở mép trên màn hình. */
const PARENT_HEADER = 96;

function frameInParent(): { rect: DOMRect; screen: number } | null {
  if (!isEmbedded() || window.parent === window) return null;
  try {
    const frame = window.frameElement;
    return frame ? { rect: frame.getBoundingClientRect(), screen: window.parent.innerHeight } : null;
  } catch {
    return null;
  }
}

/** Chiều cao màn hình của người dùng. */
export const screenHeight = (): number => frameInParent()?.screen ?? window.innerHeight;

/** Phần khung đang nhìn thấy (toạ độ trong khung); null = không nhúng. */
export function visibleBox(box = frameInParent()): { top: number; height: number } | null {
  if (!box) return null;
  const top = Math.max(0, PARENT_HEADER - box.rect.top);
  const bottom = Math.min(box.rect.height, box.screen - box.rect.top) - 12;
  return { top, height: Math.max(360, bottom - top) };
}
