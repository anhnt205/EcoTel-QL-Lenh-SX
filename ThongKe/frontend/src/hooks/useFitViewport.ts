import { useEffect, type RefObject } from "react";

/**
 * Chiều cao khung cuộn vừa màn hình: từ mép trên thực của khung (hoặc mép dính 8px khi đã cuộn tới) tới đáy màn hình, chừa `gap`.
 * Không thấp hơn `min` (màn quá thấp thì cho trang cuộn thay vì ép khung bé xíu). Thuần tính toán để dễ kiểm thử.
 */
export function fitViewportHeight(top: number, innerHeight: number, gap = 12, min = 320): number {
  return Math.max(min, Math.floor(innerHeight - Math.max(top, 8) - gap));
}

/** Cửa sổ cha cùng origin khi trang chạy nhúng trong Điều phối (khung nhúng cao bằng nội dung, nên màn hình thật là của cha); không có thì null. */
function parentWindow(): Window | null {
  try {
    if (window.parent !== window && window.frameElement) return window.parent;
  } catch {
    /* khác origin: không đọc được cha */
  }
  return null;
}

/**
 * Chiều cao vừa màn hình cho phần tử `el`. Nhúng trong Điều phối: iframe cao bằng nội dung (`useEmbedAutoHeight`) nên `innerHeight` của
 * chính trang này vô nghĩa — dùng chiều cao cửa sổ cha và vị trí iframe trong cha.
 */
export function fitHeightFor(el: Element, gap = 12, min = 320): number {
  const parent = parentWindow();
  const top = el.getBoundingClientRect().top;
  if (!parent) return fitViewportHeight(top, window.innerHeight, gap, min);
  const off = window.frameElement!.getBoundingClientRect().top;
  return fitViewportHeight(top + off, parent.innerHeight, gap, min);
}

/** Chiều cao màn hình thật: nhúng trong Điều phối là của cửa sổ cha. */
export function screenHeight(): number {
  return (parentWindow() ?? window).innerHeight;
}

/** Gọi `cb` khi đổi cỡ cửa sổ (và cuộn nếu `scroll`) (cả cửa sổ cha khi nhúng); trả hàm gỡ. */
export function onViewportChange(cb: () => void, scroll = true): () => void {
  const wins = [window, parentWindow()].filter(Boolean) as Window[];
  wins.forEach((w) => {
    w.addEventListener("resize", cb);
    if (scroll) w.addEventListener("scroll", cb, { passive: true, capture: true });
  });
  return () =>
    wins.forEach((w) => {
      w.removeEventListener("resize", cb);
      if (scroll) w.removeEventListener("scroll", cb, { capture: true });
    });
}

/**
 * Gắn max-height cho phần tử `ref` theo cỡ màn hình, tự tính lại khi đổi cỡ cửa sổ hoặc khi cuộn (khung dính nên mép trên đổi).
 * Thay cho các hằng px cứng (720/760/700) — màn thấp bị tràn, màn cao thừa khoảng trống.
 * Chỉ áp từ cỡ `lg` trở lên (dưới đó bố cục xếp dọc, các khung giãn theo nội dung).
 */
export function useFitViewport(ref: RefObject<HTMLElement | null>, opts: { gap?: number; min?: number; minWidth?: number; narrowFraction?: number } = {}, dep?: unknown) {
  const { gap = 12, min = 320, minWidth = 1024, narrowFraction } = opts;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let frame = 0;
    const apply = () => {
      frame = 0;
      if (window.innerWidth < minWidth) {
        // bố cục xếp dọc: không ép vừa màn hình, chỉ giới hạn theo tỉ lệ màn hình (nhúng: màn hình của cha — vh của iframe cao bằng nội dung là vô nghĩa)
        el.style.maxHeight = narrowFraction ? `${Math.floor(screenHeight() * narrowFraction)}px` : "";
        return;
      }
      el.style.maxHeight = `${fitHeightFor(el, gap, min)}px`;
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(apply);
    };
    apply();
    const off = onViewportChange(schedule);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      off();
      el.style.maxHeight = "";
    };
  }, [ref, gap, min, minWidth, narrowFraction, dep]);
}
