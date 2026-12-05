import { useMemo, useState } from "react";
import type { ColumnFiltersState } from "@tanstack/react-table";

/**
 * Thứ tự dòng của bảng xem (chuyến / nhiên liệu) theo trạng thái LỌC — 2026-12-05, chủ dự án: "cả 2 đều để mới nhất lên nhé, khi lọc
 * thì xếp thứ tự từ sớm đến muộn". Chưa lọc: giữ `data` như trang đưa vào (mới nhất lên trước). Đang lọc — bộ lọc của trang
 * (`pageFiltered`: xe, ca, từ khoá, lọc cột…) hoặc lọc theo cột ở tiêu đề bảng (nút ba chấm) — thì xếp bằng `asc` (sớm → muộn).
 * `asc` phải là hàm ổn định (khai báo ở cấp module).
 */
export function useFilteredOrder<T>(data: T[], asc: (rows: T[]) => T[], pageFiltered = false) {
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const filtered = pageFiltered || columnFilters.length > 0;
  const rows = useMemo(() => (filtered ? asc(data) : data), [filtered, data, asc]);
  return { rows, columnFilters, setColumnFilters, filtered };
}
