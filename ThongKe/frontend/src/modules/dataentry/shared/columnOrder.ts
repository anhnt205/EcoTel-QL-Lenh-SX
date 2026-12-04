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

const isKeys = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");

/**
 * Thứ tự đã lưu (chuỗi JSON từ máy chủ) → mảng khoá cột; hỏng/trống → null (= thứ tự mặc định).
 *
 * PHIÊN BẢN thứ tự mặc định (2026-12-05): mỗi lần chủ dự án đổi thứ tự MẶC ĐỊNH của một bảng thì tăng `version` của bảng đó —
 * thứ tự người dùng đã lưu theo mặc định CŨ bị bỏ qua (về mặc định mới), kéo thả sau đó lại được lưu. Lý do: tài khoản đã lưu
 * thứ tự trước khi đổi mặc định không thấy thứ tự mới ("xếp lại giúp tôi nhé…" phải nhắn lại lần 2).
 * Lưu: version 1 = mảng (như cũ); version > 1 = {"v": version, "order": [...]}.
 */
export function parseColumnOrder(value: string | null | undefined, version = 1): string[] | null {
  if (!value) return null;
  try {
    const v = JSON.parse(value);
    if (isKeys(v)) return version === 1 ? v : null;
    if (v && typeof v === "object" && v.v === version && isKeys(v.order)) return v.order;
    return null;
  } catch {
    return null;
  }
}

/** Chuỗi lưu lên máy chủ cho thứ tự `order` ở phiên bản `version` (xem parseColumnOrder). */
export function serializeColumnOrder(order: string[], version = 1): string {
  return JSON.stringify(version === 1 ? order : { v: version, order });
}
