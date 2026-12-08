import { useState, useCallback } from "react";

export function useRowSelection<T extends { id?: string | number }>(rows: T[]) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // 2026-12-08 (bảng phân trang máy chủ): ô chọn ở tiêu đề chọn / bỏ chọn ĐÚNG các dòng đang có (= trang đang xem), giữ nguyên các
  // dòng đã tick ở trang khác — như bảng Lệnh. Trước đây `rows` là toàn bộ dữ liệu nên "chọn tất cả" chọn hết mọi trang.
  const toggleSelectAll = useCallback(
    (checked?: boolean) => {
      const ids = rows.map((r) => (r.id != null ? String(r.id) : "")).filter(Boolean);
      setSelectedIds((prev) => {
        const allOn = ids.length > 0 && ids.every((id) => prev.has(id));
        const next = new Set(prev);
        if (checked === false || (checked === undefined && allOn)) ids.forEach((id) => next.delete(id));
        else ids.forEach((id) => next.add(id));
        return next;
      });
    },
    [rows],
  );

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set());
  }, []);

  return {
    selectedIds,
    setSelectedIds,
    toggleSelectAll,
    toggleSelect,
    clearSelection,
  };
}
