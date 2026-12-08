import { useCallback, useState } from "react";
import { createSelectionStore, useSelectedIds, type SelectionStore } from "@/components/table/rowSelection";

/**
 * Chọn dòng của bảng Nhập liệu. 2026-12-08 (chủ dự án: "200 dòng ấn chọn tất cả là treo luôn"): tập chọn nằm trong KHO NGOÀI
 * (`store`, xem components/table/rowSelection.tsx) — bảng truyền `store` cho cột tick, mỗi ô tick tự đăng ký id của nó nên chọn /
 * bỏ chọn không vẽ lại cả bảng. `selectedIds` vẫn trả như cũ cho trang (đếm, Sửa/Xóa, tải xuống dòng đã chọn).
 */
export function useRowSelection<T extends { id?: string | number }>(rows: T[]) {
  const [store] = useState<SelectionStore>(createSelectionStore);
  const selectedIds = useSelectedIds(store) as Set<string>;

  // 2026-12-08 (bảng phân trang máy chủ): chọn / bỏ chọn ĐÚNG các dòng đang có (= trang đang xem), giữ các dòng đã tick ở trang khác.
  const toggleSelectAll = useCallback(
    (checked?: boolean) => {
      const ids = rows.map((r) => (r.id != null ? String(r.id) : "")).filter(Boolean);
      const allOn = ids.length > 0 && ids.every((id) => store.has(id));
      store.setMany(ids, !(checked === false || (checked === undefined && allOn)));
    },
    [rows, store],
  );

  const toggleSelect = useCallback((id: string) => store.toggle(id), [store]);
  const clearSelection = useCallback(() => store.clear(), [store]);
  const setSelectedIds = useCallback(
    (next: Set<string> | ((prev: Set<string>) => Set<string>)) =>
      store.replace(typeof next === "function" ? next(new Set(store.get())) : next),
    [store],
  );

  return {
    store,
    selectedIds,
    setSelectedIds,
    toggleSelectAll,
    toggleSelect,
    clearSelection,
  };
}
