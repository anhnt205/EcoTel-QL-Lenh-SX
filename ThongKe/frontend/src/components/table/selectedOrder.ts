import type { Table } from "@tanstack/react-table";

/**
 * Các dòng đang chọn theo ĐÚNG thứ tự đang hiển thị (đã lọc + sắp xếp theo cột) — 2026-12-09, chủ dự án: "tải xuống phải theo
 * thứ tự hàng cột trong phần mềm". `getFilteredSelectedRowModel()` trả theo thứ tự dữ liệu gốc nên bấm sắp xếp cột rồi tải xuống
 * vẫn ra file theo thứ tự cũ.
 */
export function selectedInScreenOrder<T>(table: Table<T>): T[] {
  return table
    .getPrePaginationRowModel()
    .rows.filter((r) => r.getIsSelected())
    .map((r) => r.original);
}
