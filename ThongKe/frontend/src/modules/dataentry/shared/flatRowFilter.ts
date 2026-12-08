/**
 * LỌC THEO CỘT cho bảng nhập liệu nhiều dòng (Vận tải / Khai thác) — 2026-12-04, chủ dự án: "thêm cho tôi nút lọc ở từng
 * cột trong biểu nhập liệu".
 *
 * Lọc chỉ ẨN dòng khỏi màn hình (kiểu Excel): STT giữ số dòng thật, Lưu vẫn lưu TẤT CẢ các dòng. Bộ lọc được áp MỘT LẦN lúc
 * bấm Áp dụng (như Excel): sửa một ô của dòng đang hiện không làm dòng đó biến mất giữa chừng; dòng thêm mới luôn hiện.
 * Điền cả cột / chép cột / dán nhiều dòng chỉ tác động vào các dòng ĐANG HIỆN (giống Excel khi đang lọc).
 */

/** cột → các giá trị được giữ (không có khoá = cột đó không lọc) */
export type FlatFilterMap = Record<string, string[]>;

/** Chữ dùng để lọc của một ô: ô tích → Có/Không; mức tải "Khác" kèm ghi chú; còn lại = giá trị đã bỏ khoảng trắng. */
export function flatCellText(row: Record<string, string>, col: { key: string; kind: string }, auto: () => string): string {
  switch (col.kind) {
    case "auto":
      return (auto() ?? "").trim();
    case "check":
      return row[col.key] === "1" ? "Có" : "Không";
    case "load": {
      const s = (row.loadStatus ?? "").trim();
      const note = (row.loadStatusNote ?? "").trim();
      return s === "Khác" && note ? `Khác (${note})` : s;
    }
    default:
      return (row[col.key] ?? "").trim();
  }
}

/** Id các dòng KHÔNG thoả mọi bộ lọc (bị ẩn). */
export function hiddenRowIds<R extends object>(
  rows: R[],
  filters: FlatFilterMap,
  valueOf: (row: R, index: number, key: string) => string,
  idOf: (row: R, index: number) => string = defaultRowId,
): Set<string> {
  const keys = Object.keys(filters);
  const hidden = new Set<string>();
  if (keys.length === 0) return hidden;
  const sets = keys.map((k) => [k, new Set(filters[k])] as const);
  rows.forEach((r, i) => {
    if (sets.some(([k, keep]) => !keep.has(valueOf(r, i, k)))) hidden.add(idOf(r, i));
  });
  return hidden;
}

/** Id dòng mặc định: trường `_id` (bảng Vận tải/Khai thác). Bảng khác truyền `idOf` riêng (vd `__k` của danh mục). */
export const defaultRowId = (r: object): string => String((r as { _id?: unknown })._id);

/**
 * Chỗ đổ `count` dòng dán bắt đầu từ dòng `start`: lần lượt các dòng ĐANG HIỆN (bỏ dòng bị lọc ẩn) từ `start`; thiếu thì
 * `extra` dòng mới thêm vào cuối bảng. Không lọc gì → đúng `start, start+1, …` như trước.
 */
export function pasteSlots<R extends Record<string, unknown>>(rows: R[], start: number, count: number, hidden: Set<string>): { indices: number[]; extra: number } {
  const indices: number[] = [];
  for (let i = start; i < rows.length && indices.length < count; i++) if (!hidden.has(String(rows[i]._id))) indices.push(i);
  const extra = count - indices.length;
  for (let k = 0; k < extra; k++) indices.push(rows.length + k);
  return { indices, extra };
}
