/**
 * Thứ tự hiển thị ở bảng XEM = thứ tự người dùng đã NHẬP (chủ dự án chốt 2026-11-26): người dùng cần sắp xếp thì tự bấm sắp xếp ở tiêu đề cột.
 * Bản ghi lưu phẳng nên thứ tự nhập chính là `id` tăng dần (lưu hàng loạt theo đúng thứ tự dòng trên màn hình).
 */
export const byInputOrder = <T extends { id: number }>(rows: T[]): T[] => [...rows].sort((a, b) => a.id - b.id);

/**
 * Các dòng cùng khoá (vd cùng mã chủng loại hàng) phải đứng LIỀN NHAU để bảng gộp ô — nhưng nhóm xếp theo lần xuất hiện ĐẦU TIÊN
 * (thứ tự nhập), dòng trong nhóm giữ nguyên thứ tự nhập; không xếp lại theo bảng chữ cái.
 */
export function groupKeepOrder<T>(rows: T[], keyOf: (r: T) => string): T[] {
  const groups = new Map<string, T[]>();
  for (const r of rows) {
    const k = keyOf(r);
    const g = groups.get(k);
    if (g) g.push(r);
    else groups.set(k, [r]);
  }
  return [...groups.values()].flat();
}
