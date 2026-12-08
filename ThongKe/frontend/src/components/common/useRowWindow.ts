import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

/**
 * CHỈ DỰNG CÁC DÒNG ĐANG NHÌN THẤY (ảo hoá dòng) cho bảng nhập nhiều dòng — 2026-12-08, chủ dự án: "Khi chọn 200 dòng ấn chỉnh sửa
 * thì bị treo và giật … rà soát mọi case đảm bảo thao tác nhanh nhất có thể".
 *
 * Biểu nhập mỗi dòng ~38 ô (7 ô combo) → mở 200 dòng = dựng ~7.600 ô ≈ 1,5 s. Nay chỉ dựng phần đang thấy + `overscan` dòng trên/
 * dưới (≈ 40–50 dòng), phần còn lại thay bằng 2 dòng đệm giữ đúng chiều cao thanh cuộn. Số dòng ≤ `threshold` thì dựng đủ như cũ
 * (nhập mới thường vài chục dòng — không đổi hành vi).
 *
 * `count` = số dòng ĐANG HIỆN (sau lọc cột). Chiều cao một dòng đo thật từ dòng đầu đã dựng. `ensureVisible(i)` cuộn tới dòng thứ
 * i (theo thứ tự đang hiện) để các thao tác tìm ô trong DOM (Enter xuống dòng, bấm lỗi để nhảy tới) luôn có ô để đặt con trỏ.
 */
export function useRowWindow(
  count: number,
  opts: { estimate?: number; overscan?: number; threshold?: number } = {},
) {
  const { estimate = 41, overscan = 15, threshold = 80 } = opts;
  const enabled = count > threshold;
  // vùng cuộn giữ bằng STATE (ref dạng hàm `scrollRef` trả ra): hộp thoại dựng nội dung muộn hơn một nhịp — dùng useRef thì lúc
  // gắn bộ nghe cuộn phần tử chưa có và không bao giờ gắn lại (đo thật: cuộn xuống chỉ thấy khoảng trắng)
  const [el, scrollRef] = useState<HTMLElement | null>(null);
  const tbodyRef = useRef<HTMLTableSectionElement | null>(null);
  const hRef = useRef(estimate);
  const [range, setRange] = useState({ start: 0, end: Math.min(count, 60) });

  const compute = useCallback(() => {
    const body = tbodyRef.current;
    if (!el || !enabled) return;
    const h = hRef.current;
    const rowsTop = body ? body.offsetTop : 0; // dưới tiêu đề bảng (thead dính)
    const top = el.scrollTop - rowsTop;
    const start = Math.max(0, Math.floor(top / h) - overscan);
    const end = Math.min(count, Math.ceil((top + el.clientHeight) / h) + overscan);
    setRange((r) => (r.start === start && r.end === end ? r : { start, end }));
  }, [el, count, overscan, enabled]);

  // đo chiều cao dòng thật (dòng đầu đang dựng) — sai lệch > 1px thì tính lại vùng
  useLayoutEffect(() => {
    if (!enabled) return;
    const first = tbodyRef.current?.querySelector<HTMLElement>("tr[data-row]");
    const h = first?.getBoundingClientRect().height;
    if (h && Math.abs(h - hRef.current) > 1) {
      hRef.current = h;
      compute();
    }
  });

  useEffect(() => {
    if (!enabled || !el) return;
    compute();
    // sự kiện cuộn vốn đã được trình duyệt gộp theo khung hình và compute() không đổi state khi vùng giữ nguyên → gọi thẳng
    el.addEventListener("scroll", compute, { passive: true });
    const ro = new ResizeObserver(compute);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", compute);
      ro.disconnect();
    };
  }, [el, compute, enabled]);

  /** Cuộn tới dòng thứ `i` (theo thứ tự đang hiện) và dựng vùng quanh nó ngay. */
  const ensureVisible = useCallback(
    (i: number) => {
      if (!el || !enabled) return;
      const h = hRef.current;
      const rowsTop = tbodyRef.current ? tbodyRef.current.offsetTop : 0;
      const y = rowsTop + i * h;
      if (y < el.scrollTop + rowsTop || y + h > el.scrollTop + el.clientHeight) el.scrollTop = Math.max(0, y - el.clientHeight / 2);
      const start = Math.max(0, i - overscan * 2);
      const end = Math.min(count, i + overscan * 2);
      // dòng đích đã nằm trong vùng đang dựng thì giữ; chưa thì dựng QUANH dòng đích (không gộp cả khoảng ở giữa)
      setRange((r) => (r.start <= i && r.end > i + 1 ? r : { start, end }));
    },
    [el, count, overscan, enabled],
  );

  const start = enabled ? Math.min(range.start, count) : 0;
  const end = enabled ? Math.min(Math.max(range.end, start), count) : count;
  return {
    scrollRef,
    tbodyRef,
    start,
    end,
    padTop: enabled ? start * hRef.current : 0,
    padBottom: enabled ? (count - end) * hRef.current : 0,
    ensureVisible,
    enabled,
  };
}
