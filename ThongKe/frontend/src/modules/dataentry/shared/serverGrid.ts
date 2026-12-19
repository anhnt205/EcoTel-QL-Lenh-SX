import { useCallback, useEffect, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { ColumnFiltersState, PaginationState, RowData, SortingState } from "@tanstack/react-table";
import api from "@/config/api.config";

// hộp lọc ⋮ (useTanstackLayout) xin danh sách giá trị từ máy chủ qua `table.options.meta.fetchFilterValues`
declare module "@tanstack/react-table" {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface TableMeta<TData extends RowData> {
    fetchFilterValues?: (column: string) => Promise<GridValues>;
  }
}

/**
 * Bảng Nhập liệu PHÂN TRANG TẠI MÁY CHỦ (2026-12-08, chủ dự án: "Đổi như bảng lệnh. Đảm bảo luôn nhanh" → "Làm ngay"). Trình duyệt chỉ
 * tải ĐÚNG TRANG đang xem (15 dòng mặc định); lọc ⋮ theo cột, tìm kiếm, sắp xếp, đếm tổng đều do máy chủ làm (TripGridService.java).
 * Mỗi dòng có `cells` = chữ hiển thị từng cột do máy chủ tính → bảng hiện đúng chữ đó, lọc theo đúng chữ đó.
 */

/**
 * Máy chủ trả TỐI ĐA 500 dòng mỗi lần (GridEngine.MAX_PAGE_SIZE). Trước đây ô "Số dòng" có "1000 / Tất cả" → bảng xin 1 tỷ dòng,
 * máy chủ cắt còn 500 nhưng chân bảng vẫn ghi "1–9983" và chỉ có 1 trang → không xem/chọn được phần còn lại (2026-12-19).
 * Bảng máy chủ dùng bộ lựa chọn này (không có "Tất cả") và cỡ trang luôn bị chặn ở mức tối đa.
 */
export const SERVER_MAX_PAGE_SIZE = 500;
export const SERVER_ROW_OPTIONS = [15, 20, 50, 100, 200, 500];

export interface GridBase {
  fromDate: string;
  toDate: string;
  shiftIds?: number[];
  deviceIds?: number[];
  receivingLocationIds?: number[];
  excavationFloors?: string[];
  q?: string;
  /** đang dùng bộ lọc của trang (ca, xe, từ khoá…) → xếp sớm → muộn như trước */
  pageFiltered?: boolean;
}

export interface GridRequest extends GridBase {
  filters?: Record<string, string[]>;
  sortCol?: string | null;
  sortDesc?: boolean;
  page: number;
  size: number;
  column?: string;
}

export interface GridRowOut {
  id: string;
  reportId: number | null;
  tripId: number | null;
  canModify: boolean;
  cells: Record<string, string>;
}

export interface GridPage<R> {
  rows: GridRowOut[];
  reports: R[];
  total: number;
  page: number;
  size: number;
}

export interface GridValues {
  values: string[];
  truncated: boolean;
}

/** Phần trạng thái bảng truyền xuống TanStack khi chạy chế độ máy chủ. */
export interface ServerTableState {
  total: number;
  pagination: PaginationState;
  setPagination: (u: PaginationState | ((p: PaginationState) => PaginationState)) => void;
  sorting: SortingState;
  setSorting: (u: SortingState | ((p: SortingState) => SortingState)) => void;
  columnFilters: ColumnFiltersState;
  setColumnFilters: (u: ColumnFiltersState | ((p: ColumnFiltersState) => ColumnFiltersState)) => void;
  fetchValues: (column: string) => Promise<GridValues>;
  isFetching: boolean;
}

export const DEFAULT_PAGE_SIZE = 15;

/** Tuỳ chọn TanStack cho chế độ máy chủ (phân trang / sắp / lọc thủ công + hộp lọc ⋮ lấy giá trị từ máy chủ). */
export function serverTableOptions(server: ServerTableState | undefined) {
  if (!server) return {};
  return {
    manualPagination: true,
    manualSorting: true,
    manualFiltering: true,
    rowCount: server.total,
    onPaginationChange: server.setPagination,
    meta: { fetchFilterValues: server.fetchValues },
  };
}

/** Bộ lọc ⋮ dạng mảng (Excel) → { cột: [giá trị] } gửi máy chủ. */
export function filtersOf(columnFilters: ColumnFiltersState): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const f of columnFilters) if (Array.isArray(f.value)) out[f.id] = (f.value as unknown[]).map(String);
  return out;
}

/**
 * Trạng thái + truy vấn một bảng máy chủ. `queryKey` nên bắt đầu bằng khoá danh sách cũ ("transportReports" / "excavationReports")
 * để các thao tác lưu/xoá và tín hiệu realtime đang invalidate khoá đó tự làm mới bảng.
 */
export function useServerGrid<R>(opts: {
  url: string;
  valuesUrl: string;
  queryKey: unknown[];
  base: GridBase;
  enabled?: boolean;
  /** bộ lọc CỐ ĐỊNH của màn (vd tab "loại nhập"): luôn gửi kèm, người dùng không bỏ được (2026-12-09) */
  fixedFilters?: Record<string, string[]>;
}) {
  const { url, valuesUrl, queryKey, base, enabled = true, fixedFilters } = opts;
  const [pagination, setPaginationRaw] = useState<PaginationState>({ pageIndex: 0, pageSize: DEFAULT_PAGE_SIZE });
  const setPagination = useCallback<Dispatch<SetStateAction<PaginationState>>>(
    (next) =>
      setPaginationRaw((prev) => {
        const v = typeof next === "function" ? next(prev) : next;
        return v.pageSize > SERVER_MAX_PAGE_SIZE ? { ...v, pageSize: SERVER_MAX_PAGE_SIZE } : v;
      }),
    [],
  );
  const [sorting, setSorting] = useState<SortingState>([]);
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);

  // đổi bộ lọc / khoảng ngày / sắp xếp → về trang 1
  const resetSig = JSON.stringify([base, columnFilters, sorting, fixedFilters]);
  useEffect(() => {
    setPagination((p) => (p.pageIndex === 0 ? p : { ...p, pageIndex: 0 }));
  }, [resetSig]);

  const req = useMemo<GridRequest>(
    () => ({
      ...base,
      q: base.q?.trim() || undefined,
      filters: { ...filtersOf(columnFilters), ...(fixedFilters ?? {}) },
      sortCol: sorting[0]?.id ?? null,
      sortDesc: sorting[0]?.desc ?? false,
      page: pagination.pageIndex,
      size: pagination.pageSize,
    }),
    [base, columnFilters, sorting, pagination, fixedFilters],
  );

  const query = useQuery({
    queryKey: [...queryKey, req],
    queryFn: async () => (await api.post(url, req)).data?.data as GridPage<R>,
    enabled,
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  });

  const fetchValues = useCallback(
    async (column: string): Promise<GridValues> =>
      ((await api.post(valuesUrl, { ...req, page: 0, column })).data?.data as GridValues) ?? { values: [], truncated: false },
    [valuesUrl, req],
  );

  // ỔN ĐỊNH tham chiếu (2026-12-08, hiệu năng): bảng Nhập liệu được ghi nhớ theo `server` — trang vẽ lại vì việc khác (vd tick
  // chọn dòng) thì bảng không vẽ lại. Chỉ đổi khi tổng / trang / sắp / lọc / đang tải đổi.
  const total = query.data?.total ?? 0;
  const server = useMemo<ServerTableState>(
    () => ({ total, pagination, setPagination, sorting, setSorting, columnFilters, setColumnFilters, fetchValues, isFetching: query.isFetching }),
    [total, pagination, setPagination, sorting, columnFilters, fetchValues, query.isFetching],
  );
  return { query, data: query.data, server, req };
}

/** Giá trị ổn định sau khi ngừng gõ `ms` (ô tìm kiếm → máy chủ, không gọi theo từng phím). */
export function useDebouncedValue<T>(value: T, ms = 350): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}
