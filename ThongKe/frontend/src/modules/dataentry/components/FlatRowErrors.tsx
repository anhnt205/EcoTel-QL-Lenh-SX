import { useRef, useState } from "react";
import { AlertCircle, Filter, X } from "lucide-react";
import { errorLines, type RowErrors, type RowProblem } from "../shared/flatRowErrors";

/** Khoá bộ lọc ẩn "chỉ hiện dòng lỗi" (dùng chung cơ chế lọc cột — xem FlatRowFilter). */
export const ERROR_FILTER_KEY = "__rowError";
export const ERROR_FILTER_VALUE = "Lỗi";

/**
 * Lỗi theo dòng của bảng nhập liệu: tô đỏ STT + ô lỗi, khung danh sách lỗi TRONG biểu nhập (không dùng nút trên thông báo
 * nổi — bấm ra ngoài hộp thoại sẽ đóng luôn biểu nhập).
 */
export function useFlatRowErrors() {
  const [list, setList] = useState<RowErrors[]>([]);
  const [byId, setById] = useState<Record<string, RowProblem[]>>({});
  // đọc trong bộ lọc "chỉ hiện dòng lỗi" ngay sau khi vừa đặt lỗi (state mới chưa kịp render)
  const ref = useRef<Record<string, RowProblem[]>>({});
  const set = (errs: RowErrors[]) => {
    const m = Object.fromEntries(errs.map((e) => [e.id, e.problems]));
    ref.current = m;
    setById(m);
    setList(errs);
  };
  /** sửa một ô của dòng → bỏ tô đỏ dòng đó (danh sách giữ tới lần bấm Xác nhận sau) */
  const clearRow = (id: string) => {
    if (!(id in ref.current)) return;
    const rest = { ...ref.current };
    delete rest[id];
    ref.current = rest;
    setById(rest);
  };
  return {
    list,
    set,
    clear: () => set([]),
    clearRow,
    /** giá trị cho bộ lọc ẩn ERROR_FILTER_KEY */
    filterValue: (id: string) => (ref.current[id]?.length ? ERROR_FILTER_VALUE : ""),
    /** ô (dòng `id`, cột `key`) có lỗi → các thông báo; không lỗi → undefined */
    cell: (id: string, key: string) => {
      const ps = byId[id]?.filter((p) => p.keys?.includes(key));
      return ps?.length ? ps.map((p) => p.msg).join("\n") : undefined;
    },
    row: (id: string) => (byId[id]?.length ? byId[id].map((p) => p.msg).join("\n") : undefined),
  };
}

export type FlatRowErrorsApi = ReturnType<typeof useFlatRowErrors>;

/** Khung "N dòng có lỗi — chưa lưu" + danh sách từng dòng (bấm để tới dòng đó) + nút "Chỉ hiện dòng lỗi". */
export function FlatErrorPanel({ errors, onShowOnly, onJump }: { errors: FlatRowErrorsApi; onShowOnly: () => void; onJump: (id: string) => void }) {
  if (errors.list.length === 0) return null;
  const lines = errorLines(errors.list, 200);
  return (
    <div className="shrink-0 rounded-lg border border-red-300 bg-red-50 dark:bg-red-950/30 dark:border-red-800 px-3 py-2 text-xs text-red-800 dark:text-red-200">
      <div className="flex items-center gap-2">
        <AlertCircle className="w-4 h-4 shrink-0" />
        <span className="font-bold">{errors.list.length} dòng chưa đủ / sai dữ liệu — sửa các ô tô đỏ (rê chuột lên ô xem lỗi) thì mới lưu được.</span>
        <button type="button" onClick={onShowOnly} className="ml-auto inline-flex items-center gap-1 rounded border border-red-300 bg-white dark:bg-gray-900 px-2 py-0.5 font-semibold text-red-700 hover:bg-red-100">
          <Filter className="w-3.5 h-3.5" />
          Chỉ hiện dòng lỗi
        </button>
        <button type="button" title="Ẩn danh sách lỗi" onClick={errors.clear} className="rounded p-0.5 hover:bg-red-100">
          <X className="w-4 h-4" />
        </button>
      </div>
      <ul className="mt-1 max-h-28 overflow-auto pl-6 leading-5">
        {errors.list.map((e, i) => (
          <li key={e.id}>
            <button type="button" className="text-left hover:underline" title="Tới dòng này" onClick={() => onJump(e.id)}>
              {lines[i]}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
