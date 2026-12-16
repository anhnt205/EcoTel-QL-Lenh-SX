import { useLayoutEffect, useState, type CSSProperties, type RefObject } from "react";

/**
 * Vị trí hộp chọn thả xuống theo NÚT, đặt `position: fixed` để không bị khung cuộn hẹp cắt mất (2026-12-16: hộp lọc trong khung
 * "Dữ liệu" của Báo cáo động bị cắt nửa ô tick bên trái). Luôn nằm trọn trong màn hình; cuộn / đổi cỡ thì đi theo nút.
 */
export function usePopupPos(anchor: RefObject<HTMLElement | null>, open: boolean, width: number, alignRight?: boolean): CSSProperties {
  const [style, setStyle] = useState<CSSProperties>({ position: "fixed", visibility: "hidden" });
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = anchor.current?.getBoundingClientRect();
      if (!r) return;
      const w = Math.min(width, window.innerWidth - 16);
      const left = Math.max(8, Math.min(alignRight ? r.right - w : r.left, window.innerWidth - w - 8));
      // dưới nút không đủ chỗ (~360px) mà phía trên rộng hơn → mở lên trên
      const below = window.innerHeight - r.bottom;
      setStyle(below < 360 && r.top > below ? { position: "fixed", bottom: window.innerHeight - r.top + 4, left, width: w } : { position: "fixed", top: r.bottom + 4, left, width: w });
    };
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [anchor, open, width, alignRight]);
  return style;
}
