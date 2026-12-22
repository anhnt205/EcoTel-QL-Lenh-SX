/**
 * MỘT kiểu nút sắp xếp cho mọi bảng (chủ dự án 2026-12-23: "đang có 2 kiểu, đồng bộ 1 nút cho tôi, và cho vào hết cả cột bảng"):
 * ⇅ khi chưa sắp, ↑ tăng dần, ↓ giảm dần. Trang danh mục (DIcon "sort" / "sort-asc" / "sort-desc") vẽ đúng ba hình này.
 */
import type { Column, ColumnDef } from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import type { ReactNode } from "react";

export function SortIcon({ dir, className = "h-3.5 w-3.5" }: { dir: false | "asc" | "desc"; className?: string }) {
  if (dir === "asc") return <ArrowUp className={className} aria-label="Đang tăng dần" />;
  if (dir === "desc") return <ArrowDown className={className} aria-label="Đang giảm dần" />;
  return <ArrowUpDown className={className} />;
}

/** Tiêu đề cột bấm được để sắp xếp: chữ + nút ⇅ / ↑ / ↓. */
export function SortHeader<T>({ column, title }: { column: Column<T, unknown>; title: ReactNode }) {
  const dir = column.getIsSorted();
  return (
    <button
      type="button"
      title={dir === "asc" ? "Đang tăng dần — bấm để giảm dần" : dir === "desc" ? "Đang giảm dần — bấm để tăng dần" : "Sắp xếp"}
      onClick={() => column.toggleSorting(dir === "asc")}
      className="inline-flex h-7 items-center gap-1 rounded px-1 text-sm font-bold hover:bg-white/10"
      data-testid="sort-header"
    >
      {title}
      <SortIcon dir={dir} className="h-3 w-3 shrink-0" />
    </button>
  );
}

const hasValue = <T,>(c: ColumnDef<T, unknown>) => "accessorFn" in c || "accessorKey" in c;

/**
 * Mọi cột có dữ liệu và tiêu đề dạng chữ → tiêu đề có nút sắp xếp (cột tự khai `enableSorting: false` như ô tick, STT thì giữ nguyên).
 * Tên cột cho menu Hiển thị cột / lọc / xuất Excel vẫn đọc được qua `meta.headerTitle`.
 */
export function withSortHeaders<T>(cols: ColumnDef<T, any>[]): ColumnDef<T, any>[] { // eslint-disable-line @typescript-eslint/no-explicit-any
  return cols.map((c) => {
    if (c.enableSorting === false || typeof c.header !== "string" || !hasValue(c)) return c;
    const title = c.header;
    return { ...c, meta: { headerTitle: title, ...(c.meta ?? {}) }, header: ({ column }) => <SortHeader column={column} title={title} /> } as ColumnDef<T, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  });
}
