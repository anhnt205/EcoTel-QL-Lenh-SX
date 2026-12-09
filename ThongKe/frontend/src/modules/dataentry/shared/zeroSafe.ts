/**
 * ĐỔI Ô NHẬP SANG SỐ MÀ KHÔNG LÀM MẤT SỐ 0 (2026-12-09, chủ dự án: "dữ liệu các đơn vị nhập như nào thì giữ nguyên, ví dụ tầng nhận
 * tải là 0 thì để là 0 chứ không phải để trống"). Cách viết cũ `Number(x) || null` / `parseInt(x) || null` coi 0 là "không có" nên
 * Tầng nhận tải = 0 được lưu thành trống (155 chuyến Vận tải bị như vậy). Chỉ ô TRỐNG hoặc không phải số mới là null.
 */
export function numberOrNull(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  if (s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Như {@link numberOrNull} nhưng lấy phần nguyên ("310 m" → 310); 0 vẫn là 0. */
export function integerOrNull(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  if (s === "") return null;
  const n = parseInt(s, 10);
  return Number.isNaN(n) ? null : n;
}

/** Số để hiện trong ô nhập: 0 hiện "0", trống / không phải số hiện "". */
export function numberOrBlank(v: unknown): number | "" {
  const n = numberOrNull(v);
  return n === null ? "" : n;
}
