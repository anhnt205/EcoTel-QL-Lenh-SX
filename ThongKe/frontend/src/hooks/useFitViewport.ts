import { useEffect, type RefObject } from "react";

/**
 * Chiều cao khung cuộn vừa màn hình: từ mép trên thực của khung (hoặc mép dính 8px khi đã cuộn tới) tới đáy màn hình, chừa `gap`.
 * Không thấp hơn `min` (màn quá thấp thì cho trang cuộn thay vì ép khung bé xíu). Thuần tính toán để dễ kiểm thử.
 */
export function fitViewportHeight(top: number, innerHeight: number, gap = 12, min = 320): number {
  return Math.max(min, Math.floor(innerHeight - Math.max(top, 8) - gap));
}

/**
 * Gắn max-height cho phần tử `ref` theo cỡ màn hình, tự tính lại khi đổi cỡ cửa sổ hoặc khi cuộn (khung dính nên mép trên đổi).
 * Thay cho các hằng px cứng (720/760/700) — màn thấp bị tràn, màn cao thừa khoảng trống. Trang nhúng trong Điều phối: khung nhúng
 * cao đúng phần còn lại của màn hình nên `innerHeight` trong khung cũng là phần còn lại đó.
 * Chỉ áp từ cỡ `lg` trở lên (dưới đó bố cục xếp dọc, các khung giãn theo nội dung).
 */
export function useFitViewport(ref: RefObject<HTMLElement | null>, opts: { gap?: number; min?: number; minWidth?: number } = {}, dep?: unknown) {
  const { gap = 12, min = 320, minWidth = 1024 } = opts;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let frame = 0;
    const apply = () => {
      frame = 0;
      if (window.innerWidth < minWidth) {
        el.style.maxHeight = "";
        return;
      }
      el.style.maxHeight = `${fitViewportHeight(el.getBoundingClientRect().top, window.innerHeight, gap, min)}px`;
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(apply);
    };
    apply();
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, { passive: true, capture: true });
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, { capture: true });
      el.style.maxHeight = "";
    };
  }, [ref, gap, min, minWidth, dep]);
}
