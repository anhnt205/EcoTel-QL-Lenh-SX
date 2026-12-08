import type { ColumnDef } from "@tanstack/react-table";

/**
 * Chữ để TÌM KIẾM của một dòng = giá trị hiển thị của MỌI cột trong bảng (2026-12-05, chủ dự án: "ô tìm kiếm nào cũng cho tìm
 * theo các trường ở bảng nhé"). Lấy theo `accessorFn` / `accessorKey` của từng cột (kể cả cột trong nhóm) — đúng chữ ô đang hiện,
 * nên cột nào thêm/bớt ở bảng thì ô tìm kiếm tự theo. Trả về chữ thường, các giá trị cách nhau bằng " | " để cụm tìm không
 * dính qua hai cột.
 */
// 2026-12-08 (hiệu năng bảng lớn): nhớ chữ tìm kiếm theo (bộ cột, dòng) — gõ từng phím không dựng lại chữ của hàng nghìn dòng
// (trước: mỗi phím O(số dòng × số cột) phép ghép chuỗi). Dòng mới sau mỗi lần tải là đối tượng mới → tự tính lại.
const cache = new WeakMap<object, WeakMap<object, string>>();

export function rowSearchText<T>(columns: ColumnDef<T, any>[], row: T): string {
  if (row !== null && typeof row === "object") {
    let byRow = cache.get(columns);
    if (!byRow) cache.set(columns, (byRow = new WeakMap()));
    let s = byRow.get(row as object);
    if (s === undefined) byRow.set(row as object, (s = buildRowSearchText(columns, row)));
    return s;
  }
  return buildRowSearchText(columns, row);
}

function buildRowSearchText<T>(columns: ColumnDef<T, any>[], row: T): string {
  const out: string[] = [];
  const walk = (cols: ColumnDef<T, any>[]) => {
    for (const c of cols) {
      const anyC = c as { columns?: ColumnDef<T, any>[]; accessorFn?: (r: T, i: number) => unknown; accessorKey?: string };
      if (anyC.columns?.length) walk(anyC.columns);
      let v: unknown;
      if (typeof anyC.accessorFn === "function") v = anyC.accessorFn(row, 0);
      else if (anyC.accessorKey) v = (row as Record<string, unknown>)[anyC.accessorKey];
      else continue;
      if (v != null && v !== "") out.push(String(v));
    }
  };
  walk(columns);
  return out.join(" | ").toLowerCase();
}

/** Dòng có khớp từ khoá không (từ khoá trống = khớp). */
export function matchesKeyword<T>(columns: ColumnDef<T, any>[], row: T, keyword: string): boolean {
  const kw = keyword.trim().toLowerCase();
  return !kw || rowSearchText(columns, row).includes(kw);
}
