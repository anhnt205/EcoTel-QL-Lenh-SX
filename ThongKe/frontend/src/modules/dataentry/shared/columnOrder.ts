/**
 * THỨ TỰ CỘT của bảng nhập liệu (Vận tải / Khai thác) do người dùng kéo thả — 2026-12-04, chủ dự án: "cho phép kéo thả các cột
 * nhập liệu … lưu lần cuối chứ không phải thoát ra là mất", "lưu theo từng account", "kéo thứ tự nhé".
 */

/**
 * Áp thứ tự đã lưu lên danh sách cột mặc định: cột đã lưu theo thứ tự đã lưu (bỏ cột không còn tồn tại); cột MỚI (chưa có trong
 * thứ tự đã lưu — vd thêm cột sau này) chèn ngay sau cột đứng trước nó trong thứ tự mặc định (đầu bảng nếu là cột đầu).
 */
export function applyColumnOrder(defaults: string[], saved: string[] | null | undefined): string[] {
  if (!saved || saved.length === 0) return [...defaults];
  const known = new Set(defaults);
  const out = saved.filter((k, i) => known.has(k) && saved.indexOf(k) === i);
  defaults.forEach((k, i) => {
    if (out.includes(k)) return;
    const prev = i > 0 ? out.indexOf(defaults[i - 1]) : -1;
    out.splice(prev + 1, 0, k);
  });
  return out;
}

/** Chuyển cột `from` tới trước (`before` = true) hoặc sau cột `to`. Trả về danh sách mới (không đổi mảng cũ). */
export function moveColumn(order: string[], from: string, to: string, before: boolean): string[] {
  if (from === to || !order.includes(from) || !order.includes(to)) return order;
  const out = order.filter((k) => k !== from);
  const at = out.indexOf(to) + (before ? 0 : 1);
  out.splice(at, 0, from);
  return out;
}

/** Thứ tự đã lưu (chuỗi JSON từ máy chủ) → mảng khoá cột; hỏng/trống → null (= thứ tự mặc định). */
export function parseColumnOrder(value: string | null | undefined): string[] | null {
  if (!value) return null;
  try {
    const v = JSON.parse(value);
    return Array.isArray(v) && v.every((x) => typeof x === "string") ? v : null;
  } catch {
    return null;
  }
}
