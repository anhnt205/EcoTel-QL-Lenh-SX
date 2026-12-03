import { useCallback, useRef } from "react";

/**
 * "Điền cả cột / Sao chép cả cột sang cột khác" dùng chung cho mọi bảng nhập liệu nhiều dòng
 * (Danh mục, Định mức…) — giống menu "⋯" ở tiêu đề cột của form Vận tải/Khai thác.
 *
 * Các hàm ở đây là hàm THUẦN trên mảng dòng (không đụng DOM) để test được và để mỗi form tự
 * quyết định "giá trị ô" của nó là gì (chuỗi, số, id…).
 */

/** Ô có giá trị chưa: null/undefined/chuỗi rỗng (sau trim) là trống. */
export const isFilled = (v: unknown): boolean => v != null && String(v).trim() !== "";

/**
 * Dòng nguồn để điền cả cột: dòng của ô người dùng đang đứng (nếu ô đó có giá trị ở cột này),
 * không thì dòng ĐẦU TIÊN có giá trị. Trả -1 khi cả cột trống.
 */
export function pickSourceRow<T>(rows: T[], focusedRow: number | null | undefined, hasValue: (r: T) => boolean): number {
  if (focusedRow != null && focusedRow >= 0 && focusedRow < rows.length && hasValue(rows[focusedRow])) return focusedRow;
  return rows.findIndex(hasValue);
}

/** Gán `keys` của mọi dòng = giá trị ở dòng `srcIdx`. */
export function fillColumnRows<T extends object>(rows: T[], srcIdx: number, keys: readonly string[]): T[] {
  const src = rows[srcIdx] as Record<string, unknown> | undefined;
  if (!src) return rows;
  const patch = Object.fromEntries(keys.map((k) => [k, src[k]]));
  return rows.map((r) => ({ ...r, ...patch }));
}

/** Mỗi dòng: cột `dstKey` = giá trị cột `srcKey` của chính dòng đó. */
export function copyColumnRows<T extends object>(rows: T[], srcKey: string, dstKey: string): T[] {
  return rows.map((r) => ({ ...r, [dstKey]: (r as Record<string, unknown>)[srcKey] }));
}

/**
 * Ghi lại DÒNG của ô vừa nhận focus trong bảng — gắn `onFocusCapture` vào `<tbody>`.
 * Dòng lấy từ `data-r` của `<tr>`/`<td>` gần nhất nếu có, không thì thứ tự `<tr>` trong `<tbody>`
 * (đúng khi mỗi dòng dữ liệu là đúng một `<tr>`).
 */
export function useFocusedRow() {
  const ref = useRef<number | null>(null);
  const onFocusCapture = useCallback((e: React.FocusEvent<HTMLElement>) => {
    const t = e.target as HTMLElement;
    const tagged = t.closest("[data-r]") as HTMLElement | null;
    if (tagged && e.currentTarget.contains(tagged)) {
      const n = Number(tagged.dataset.r);
      if (Number.isFinite(n)) ref.current = n;
      return;
    }
    const tr = t.closest("tr") as HTMLTableRowElement | null;
    if (tr && e.currentTarget.contains(tr)) ref.current = tr.sectionRowIndex;
  }, []);
  return { focusedRow: ref, onFocusCapture };
}
