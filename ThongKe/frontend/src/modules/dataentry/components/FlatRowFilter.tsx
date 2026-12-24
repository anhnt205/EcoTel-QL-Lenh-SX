import React, { useMemo, useState } from "react";
import { Filter, FilterX } from "lucide-react";
import ExcelFilterPopup, { distinctSorted } from "@/components/table/ExcelFilterPopup";
import { defaultRowId, hiddenRowIds, type FlatFilterMap } from "../shared/flatRowFilter";

/**
 * Bộ lọc theo cột của bảng nhập liệu nhiều dòng — xem shared/flatRowFilter.ts. Lọc chỉ ẨN dòng (Lưu vẫn lưu tất cả); dòng ẩn
 * được tính lúc bấm Áp dụng (sửa ô sau đó không làm dòng biến mất giữa chừng). `idOf` mặc định là `_id` của dòng.
 */
export function useFlatRowFilter<R extends object>(
  rows: R[],
  valueOf: (row: R, index: number, key: string) => string,
  idOf: (row: R, index: number) => string = defaultRowId,
) {
  const [filters, setFilters] = useState<FlatFilterMap>({});
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const active = Object.keys(filters).length > 0;
  const apply = (key: string, keep: string[] | null) => {
    const next = { ...filters };
    if (keep === null) delete next[key];
    else next[key] = keep;
    setFilters(next);
    setHidden(hiddenRowIds(rows, next, valueOf, idOf));
  };
  const clear = () => {
    setFilters({});
    setHidden(new Set());
  };
  const isHidden = (r: R, i = -1) => active && hidden.has(idOf(r, i));
  return {
    active,
    filters,
    hidden: active ? hidden : new Set<string>(),
    apply,
    clear,
    isHidden,
    shownCount: active ? rows.filter((r, i) => !hidden.has(idOf(r, i))).length : rows.length,
    values: (key: string) => distinctSorted(rows.map((r, i) => valueOf(r, i, key))),
  };
}

/** Phần của bộ lọc mà nút / dòng trạng thái cần (không phụ thuộc kiểu dòng). */
export type FlatRowFilterApi = Pick<ReturnType<typeof useFlatRowFilter>, "active" | "filters" | "apply" | "clear" | "values" | "shownCount">;

/** Nút phễu trong ô tiêu đề cột — mở hộp lọc kiểu Excel (gắn TRONG hộp thoại nhập liệu, không ra <body>). */
export function FlatFilterButton({ filter, colKey, title, container }: { filter: FlatRowFilterApi; colKey: string; title: string; container: React.RefObject<HTMLElement | null> }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const selected = filter.filters[colKey] ?? null;
  // danh sách giá trị chỉ tính lúc mở hộp
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const values = useMemo(() => (anchor ? filter.values(colKey) : []), [anchor]);
  const on = selected !== null;
  return (
    <>
      <button
        type="button"
        title={on ? `Đang lọc «${title}» — bấm để đổi / xoá lọc` : `Lọc «${title}»`}
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
        className={`th-icon ml-0.5 inline-flex align-middle p-0.5 rounded font-normal ${on ? "bg-blue-600 text-white hover:bg-blue-700" : "text-blue-700 hover:bg-blue-100"}`}
      >
        <Filter className="w-3.5 h-3.5" fill={on ? "currentColor" : "none"} />
      </button>
      {anchor && (
        <ExcelFilterPopup
          anchor={anchor}
          title={title}
          values={values}
          selected={selected}
          container={container.current}
          onApply={(keep) => {
            filter.apply(colKey, keep);
            setAnchor(null);
          }}
          onClose={() => setAnchor(null)}
        />
      )}
    </>
  );
}

/** Dòng báo "Đang lọc: hiện x/y dòng" + nút Bỏ lọc (đặt cạnh tiêu đề danh sách). */
export function FlatFilterStatus({ filter, total }: { filter: FlatRowFilterApi; total: number }) {
  if (!filter.active) return null;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-amber-50 border border-amber-300 px-2 py-0.5 text-xs text-amber-800">
      Đang lọc: hiện {filter.shownCount}/{total} dòng (Lưu vẫn lưu tất cả)
      <button type="button" onClick={filter.clear} className="inline-flex items-center gap-0.5 rounded px-1 font-semibold text-blue-700 hover:bg-blue-100">
        <FilterX className="w-3.5 h-3.5" />
        Bỏ lọc
      </button>
    </span>
  );
}
