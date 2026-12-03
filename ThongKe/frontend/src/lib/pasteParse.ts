import { useEffect, useRef } from "react";

/**
 * Đọc chữ DÁN từ Excel vào các ô chọn ngày/tháng tự vẽ (không phải <input>) — dùng với sự kiện `grid-fill` của
 * `lib/gridKeyboard.ts` (dán Ctrl+V tại ô, hoặc dán nhiều ô một lần).
 */

const pad = (n: number) => String(n).padStart(2, "0");
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const validYm = (y: number, m: number) => y >= 1900 && y <= 2999 && m >= 1 && m <= 12;

/** "dd/MM/yyyy" (cả d/M/yyyy, dấu - hoặc .), "yyyy-MM-dd" → "yyyy-MM-dd"; không hợp lệ → null. */
export function parsePastedDate(raw: string): string | null {
  const s = raw.trim();
  let y: number, m: number, d: number;
  let r = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
  if (r) {
    [d, m, y] = [Number(r[1]), Number(r[2]), Number(r[3])];
  } else if ((r = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/.exec(s))) {
    [y, m, d] = [Number(r[1]), Number(r[2]), Number(r[3])];
  } else return null;
  if (!validYm(y, m) || d < 1 || d > lastDay(y, m)) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** "MM/yyyy" hoặc "yyyy-MM" → [năm, tháng]. */
function parseYm(s: string): [number, number] | null {
  let r = /^(\d{1,2})[/.-](\d{4})$/.exec(s.trim());
  if (r) return validYm(Number(r[2]), Number(r[1])) ? [Number(r[2]), Number(r[1])] : null;
  r = /^(\d{4})[/.-](\d{1,2})$/.exec(s.trim());
  if (r) return validYm(Number(r[1]), Number(r[2])) ? [Number(r[1]), Number(r[2])] : null;
  return null;
}

/**
 * Khoảng THÁNG "MM/yyyy - MM/yyyy" (dấu - – — hoặc "đến"), hoặc một tháng "MM/yyyy" → {from: ngày 1 tháng đầu, to: ngày cuối
 * tháng cuối} (đúng giá trị ô "Thời gian" của Mô hình / Tỷ trọng / Định mức ca lưu). Đảo nếu tháng đầu sau tháng cuối.
 */
export function parsePastedMonthRange(raw: string): { from: string; to: string } | null {
  const parts = raw.trim().split(/\s*(?:[–—]|\s-\s|đến|->)\s*/i).filter(Boolean);
  let a: [number, number] | null;
  let b: [number, number] | null;
  if (parts.length === 1) {
    // "01/2026-06/2026" (không cách) hoặc một tháng
    const m = /^(\d{1,2}[/.]\d{4})-(\d{1,2}[/.]\d{4})$/.exec(parts[0]);
    a = parseYm(m ? m[1] : parts[0]);
    b = m ? parseYm(m[2]) : a;
  } else if (parts.length === 2) {
    a = parseYm(parts[0]);
    b = parseYm(parts[1]);
  } else return null;
  if (!a || !b) return null;
  let [lo, hi] = [a, b];
  if (lo[0] * 12 + lo[1] > hi[0] * 12 + hi[1]) [lo, hi] = [hi, lo];
  return { from: `${lo[0]}-${pad(lo[1])}-01`, to: `${hi[0]}-${pad(hi[1])}-${pad(lastDay(hi[0], hi[1]))}` };
}

/**
 * Gắn trình nhận `grid-fill` vào phần tử (thường là nút mở lịch/danh sách, kèm thuộc tính `data-grid-fill`). `apply(raw)` trả
 * false khi chữ dán không đọc được → bảng báo "chưa điền được" cho ô này.
 */
export function useGridFill<T extends HTMLElement>(apply: (raw: string) => boolean) {
  const ref = useRef<T>(null);
  const latest = useRef(apply);
  latest.current = apply;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onFill = (e: Event) => {
      if (!latest.current(String((e as CustomEvent).detail ?? ""))) e.preventDefault();
    };
    el.addEventListener("grid-fill", onFill);
    return () => el.removeEventListener("grid-fill", onFill);
  }, []);
  return ref;
}
