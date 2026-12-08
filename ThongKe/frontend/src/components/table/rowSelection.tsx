import { memo, useEffect, useRef, useSyncExternalStore } from "react";
import type { ColumnDef, Row } from "@tanstack/react-table";
import { flexRender } from "@tanstack/react-table";
import { TableCell, TableRow } from "@/components/ui/table";

/**
 * CHỌN DÒNG NHANH cho bảng lớn (2026-12-08, chủ dự án: "Khi tôi để 1 page tầm 200 dòng ấn chọn tất cả là treo luôn … đây là phần
 * mềm thống kê nên số lượng dòng và dữ liệu sẽ rất lớn. Hãy nghiên cứu thật kỹ và dùng thuật toán tốt nhất").
 *
 * Nguyên nhân cũ (đã đo: 200 dòng × 29 cột = 5.800 ô, mỗi lần tick 0,9–1,5 s, tick MỘT ô cũng 1,3 s): danh sách cột được dựng lại
 * mỗi khi tập chọn đổi (useMemo phụ thuộc `selectedIds`) → TanStack coi mọi hàm `cell` là component MỚI → React gỡ ra lắp lại
 * TOÀN BỘ 5.800 ô, kèm 200 Radix Checkbox.
 *
 * Cách làm (độ phức tạp theo số ô THAY ĐỔI, không theo số ô của bảng):
 *  1. Tập chọn nằm trong một KHO NGOÀI ({@link createSelectionStore}) — mỗi ô tick tự đăng ký đúng MỘT id qua
 *     `useSyncExternalStore`, chỉ vẽ lại khi giá trị của chính nó đổi: tick 1 ô = vẽ lại 1 ô; chọn tất cả = vẽ lại 200 ô tick.
 *  2. Cột dựng MỘT lần (không phụ thuộc tập chọn) → React không bao giờ gỡ ô ra lắp lại vì chọn.
 *  3. Dòng thân bảng ghi nhớ ({@link MemoTableRow}): trang cha vẽ lại (đếm số chọn…) thì dòng KHÔNG vẽ lại.
 *  4. Màu dòng đã chọn bằng CSS `tr:has(input[data-row-select]:checked)` (tk-skin.css) — không cần React.
 *  5. Ô tick trong dòng là `<input type="checkbox">` gốc (nhẹ hơn Radix ~10 lần cây DOM/JS).
 * Mỗi thao tác tạo một Set mới (O(k) với k = số id đổi + sao chép tập cũ) và báo cho người đăng ký một lần.
 */
export interface SelectionStore {
  get(): ReadonlySet<string>;
  subscribe(listener: () => void): () => void;
  has(id: string): boolean;
  toggle(id: string): void;
  /** bật (on=true) / tắt nhiều id trong MỘT lần cập nhật */
  setMany(ids: readonly string[], on: boolean): void;
  replace(next: ReadonlySet<string>): void;
  clear(): void;
}

export function createSelectionStore(): SelectionStore {
  let current: ReadonlySet<string> = new Set();
  const listeners = new Set<() => void>();
  const emit = (next: ReadonlySet<string>) => {
    if (next === current) return;
    current = next;
    listeners.forEach((l) => l());
  };
  return {
    get: () => current,
    subscribe(l) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    has: (id) => current.has(id),
    toggle(id) {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      emit(next);
    },
    setMany(ids, on) {
      let changed = false;
      for (const id of ids) if (current.has(id) !== on) { changed = true; break; }
      if (!changed) return;
      const next = new Set(current);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      emit(next);
    },
    replace: (next) => emit(new Set(next)),
    clear: () => emit(current.size ? new Set() : current),
  };
}

/** Tập chọn hiện tại (để đếm, lấy dòng đã chọn…) — component gọi hook này vẽ lại mỗi khi chọn đổi. */
export function useSelectedIds(store: SelectionStore): ReadonlySet<string> {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}

/** Ô tick MỘT dòng — chỉ vẽ lại khi CHÍNH dòng này đổi trạng thái chọn. */
export const RowSelectCheckbox = memo(function RowSelectCheckbox({ store, id }: { store: SelectionStore; id: string }) {
  const checked = useSyncExternalStore(
    store.subscribe,
    () => store.has(id),
    () => store.has(id),
  );
  return (
    <input
      type="checkbox"
      data-row-select=""
      checked={checked}
      onChange={() => store.toggle(id)}
      aria-label="Chọn dòng"
      className="size-4 cursor-pointer accent-blue-600 align-middle"
    />
  );
});

/** Ô tick "chọn tất cả" các dòng đang hiện (= trang đang xem). Vẽ lại chỉ khi trạng thái tất cả / một phần / không đổi. */
export function SelectAllCheckbox({ store, ids }: { store: SelectionStore; ids: readonly string[] }) {
  const state = useSyncExternalStore(
    store.subscribe,
    () => selectionState(store.get(), ids),
    () => selectionState(store.get(), ids),
  );
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = state === "some";
  }, [state]);
  return (
    <input
      ref={ref}
      type="checkbox"
      checked={state === "all"}
      disabled={ids.length === 0}
      onChange={() => store.setMany(ids, state !== "all")}
      aria-label="Chọn tất cả dòng đang hiện"
      className="size-4 cursor-pointer accent-white align-middle"
    />
  );
}

export function selectionState(selected: ReadonlySet<string>, ids: readonly string[]): "all" | "some" | "none" {
  if (ids.length === 0 || selected.size === 0) return "none";
  let n = 0;
  for (const id of ids) if (selected.has(id)) n++;
  return n === 0 ? "none" : n === ids.length ? "all" : "some";
}

/** Cột tick dùng chung — id dòng lấy bằng `getId` (vd `r => r.id`). Đặt ở cột ĐẦU, không sắp / không ẩn được. */
export function selectColumn<T>(store: SelectionStore, getId: (row: T) => string | null | undefined, size = 50): ColumnDef<T> {
  return {
    id: "select",
    header: ({ table }) => {
      const ids = table
        .getRowModel()
        .rows.map((r) => getId(r.original))
        .filter((x): x is string => !!x);
      return (
        <div className="flex justify-center">
          <SelectAllCheckbox store={store} ids={ids} />
        </div>
      );
    },
    cell: ({ row }) => {
      const id = getId(row.original);
      return <div className="flex items-center justify-center">{id ? <RowSelectCheckbox store={store} id={id} /> : null}</div>;
    },
    size,
    enableSorting: false,
    enableHiding: false,
    enableResizing: false,
  };
}

/**
 * Dòng thân bảng GHI NHỚ: chỉ vẽ lại khi dữ liệu dòng (`row` — TanStack giữ nguyên đối tượng khi dữ liệu/lọc/sắp/trang không đổi),
 * vị trí, độ rộng cột hay cột ẩn/hiện đổi. Trang cha vẽ lại (đếm số chọn, thanh nút…) không kéo theo 200 dòng × N ô.
 */
interface MemoRowProps<T> {
  row: Row<T>;
  className: string;
  cellClassName: string;
  /** đổi tham chiếu khi độ rộng cột đổi (vd `table.getState().columnSizing`) */
  sizing: unknown;
  /** đổi tham chiếu khi cột ẩn/hiện đổi (vd `table.getState().columnVisibility`) */
  visibility: unknown;
  /** giá trị khác làm ô hiển thị khác (vd trang, cỡ trang cho STT) */
  extra?: unknown;
}

function MemoRowInner<T>({ row, className, cellClassName }: MemoRowProps<T>) {
  return (
    <TableRow className={className}>
      {row.getVisibleCells().map((cell) => (
        <TableCell key={cell.id} style={{ width: cell.column.getSize() }} data-col={cell.column.id} className={cellClassName}>
          {flexRender(cell.column.columnDef.cell, cell.getContext())}
        </TableCell>
      ))}
    </TableRow>
  );
}

export const MemoTableRow = memo(
  MemoRowInner,
  (a, b) =>
    a.row === b.row &&
    a.className === b.className &&
    a.cellClassName === b.cellClassName &&
    a.sizing === b.sizing &&
    a.visibility === b.visibility &&
    a.extra === b.extra,
) as typeof MemoRowInner;
