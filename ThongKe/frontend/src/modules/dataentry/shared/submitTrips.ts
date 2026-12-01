/** Một dòng của Bảng báo chuyến (chỉ các trường cần cho "Báo chuyến"). */
export interface SubmitRow {
  id?: string | number;
  tripId?: number;
  status?: string;
}

/**
 * Chuyến sẽ "Báo chuyến": các dòng ĐANG CHỌN (nếu có chọn), không chọn thì tất cả dòng đang hiển thị;
 * chỉ lấy chuyến CHƯA BÁO (DRAFT), bỏ trùng tripId. Chuyến đã báo/đã duyệt/cần sửa không gửi lại.
 */
export function tripIdsToSubmit(rows: SubmitRow[], selectedIds: Set<string>): { ids: number[]; fromSelection: boolean } {
  const selected = rows.filter((r) => r.id != null && selectedIds.has(String(r.id)));
  const pool = selected.length > 0 ? selected : rows;
  const ids = [...new Set(pool.filter((r) => r.status === "DRAFT" && r.tripId != null).map((r) => Number(r.tripId)))];
  return { ids, fromSelection: selected.length > 0 };
}
