import { useRef, useState } from "react";
import { AlertCircle, Filter, FilterX, X } from "lucide-react";
import type { FlatRowFilterApi } from "./FlatRowFilter";
import { errorLines, type RowErrors, type RowProblem } from "../shared/flatRowErrors";

/** Khoá bộ lọc ẩn "chỉ hiện dòng lỗi" (dùng chung cơ chế lọc cột — xem FlatRowFilter). */
export const ERROR_FILTER_KEY = "__rowError";
export const ERROR_FILTER_VALUE = "Lỗi";

/**
 * Lỗi theo dòng của bảng nhập liệu: tô đỏ STT + ô lỗi, khung danh sách lỗi TRONG biểu nhập (không dùng nút trên thông báo
 * nổi — bấm ra ngoài hộp thoại sẽ đóng luôn biểu nhập).
 */
/** Lỗi "THIẾU" (ô bắt buộc để trống) — chỉ báo khi bấm Xác nhận; còn lại ("chưa nhận": sai/không có trong danh mục) báo ngay. */
export const isMissingProblem = (p: RowProblem) => p.missing ?? /^thiếu /i.test(p.msg);

/**
 * MẪU BÁO LỖI DÙNG CHUNG cho bảng nhập liệu Vận tải + Khai thác (2026-12-05, chủ dự án: "bảng học cách báo lỗi ở bảng nhập liệu vận
 * tải cho bảng nhập liệu khai thác", "cả 2 bảng nếu thiếu trường thì khi ấn xác nhận phải báo thiếu chỗ nào, nháy đỏ lên, còn nếu
 * vẫn đang dán thì ko cần báo, trường nào chưa nhận được cũng nháy đỏ", "đồng bộ chung template hiện lỗi"):
 *  - đang nhập/dán (`live`): CHỈ báo ô chưa nhận được (giá trị sai / không có trong danh mục) — ô còn trống chưa báo;
 *  - bấm Xác nhận (`submit`): báo ĐỦ (kể cả ô thiếu), ô lỗi + STT NHÁY ĐỎ; từ đó tới khi đóng biểu, kiểm trực tiếp báo đủ để
 *    sửa xong ô nào hết đỏ ô đó.
 */
export function useFlatRowErrors() {
  const [list, setList] = useState<RowErrors[]>([]);
  const [byId, setById] = useState<Record<string, RowProblem[]>>({});
  const [flash, setFlash] = useState(0);
  const submitted = useRef(false);
  // đọc trong bộ lọc "chỉ hiện dòng lỗi" ngay sau khi vừa đặt lỗi (state mới chưa kịp render)
  const ref = useRef<Record<string, RowProblem[]>>({});
  const set = (errs: RowErrors[]) => {
    const m = Object.fromEntries(errs.map((e) => [e.id, e.problems]));
    ref.current = m;
    setById(m);
    setList(errs);
  };
  /** Kiểm trực tiếp khi đang nhập: trước lần Xác nhận đầu chỉ giữ lỗi "chưa nhận" (bỏ lỗi thiếu). */
  const live = (errs: RowErrors[]) =>
    set(
      submitted.current
        ? errs
        : errs.map((e) => ({ ...e, problems: e.problems.filter((p) => !isMissingProblem(p)) })).filter((e) => e.problems.length > 0),
    );
  /** Bấm Xác nhận: báo đủ + nháy đỏ (đổi tên hiệu ứng để chạy lại mỗi lần bấm). */
  const submit = (errs: RowErrors[]) => {
    submitted.current = true;
    set(errs);
    if (errs.length) setFlash((n) => n + 1);
  };
  // 2026-12-05 (chủ dự án: "hiện đỏ nhẹ nhàng thôi, nhìn sợ quá", "nhạt nhạt thôi", "không cần nháy"): BỎ hiệu ứng nháy — ô lỗi
  // chỉ tô nền hồng nhạt + viền mảnh. `flash` vẫn đếm số lần bấm Xác nhận (không dùng để tạo hiệu ứng nữa).
  void flash;
  const blink: string | undefined = undefined;
  const LIVE_BLINK: string | undefined = undefined;
  const hasLive = (ps?: RowProblem[]) => !!ps?.some((p) => !isMissingProblem(p));
  const cellMsg = (id: string, key: string) => {
    const ps = byId[id]?.filter((p) => p.keys?.includes(key));
    return ps?.length ? ps.map((p) => p.msg).join("\n") : undefined;
  };
  const rowMsg = (id: string) => (byId[id]?.length ? byId[id].map((p) => p.msg).join("\n") : undefined);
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
    live,
    submit,
    /** mở lại biểu: xoá lỗi + quay về chế độ "chưa bấm Xác nhận" */
    clear: () => {
      submitted.current = false;
      set([]);
    },
    clearRow,
    /** "chữ ký" lỗi của một dòng — đổi khi lỗi của dòng đó đổi (để dòng ghi nhớ biết phải vẽ lại; 2026-12-08) */
    sig: (id: string) => {
      const ps = byId[id];
      return ps?.length ? JSON.stringify(ps) : "";
    },
    /** giá trị cho bộ lọc ẩn ERROR_FILTER_KEY */
    filterValue: (id: string) => (ref.current[id]?.length ? ERROR_FILTER_VALUE : ""),
    /** ô (dòng `id`, cột `key`) có lỗi → các thông báo; không lỗi → undefined */
    cell: cellMsg,
    row: rowMsg,
    /** thuộc tính <td> của ô dữ liệu theo mẫu chung (nền hồng nhạt + viền mảnh đỏ nhạt, không nháy) */
    cellProps: (id: string, key: string) => {
      const err = cellMsg(id, key);
      const anim = !err ? undefined : blink ?? (hasLive(byId[id]?.filter((p) => p.keys?.includes(key))) ? LIVE_BLINK : undefined);
      return {
        "data-err": err ? "1" : undefined,
        title: err,
        // 2026-12-05 (chủ dự án: "hiện đỏ nhẹ nhàng thôi, nhìn sợ quá"): nền hồng nhạt + viền mảnh đỏ nhạt
        // 2026-12-05 (chủ dự án gửi ảnh: "bạn tô đỏ vào ô lỗi thế này này, không cần nháy đỏ"): ô lỗi nền hồng nhạt #fdecee (như
        // bảng xem trước Nhập liệu thông minh cũ) + viền mảnh; đặt INLINE để không bị nền hàng chẵn của bảng (.entry-clean…) đè mất.
        className: err ? "outline outline-1 -outline-offset-1 outline-red-300" : "",
        style: err ? { backgroundColor: "#fdecee", ...(anim ? { animation: anim } : null) } : undefined,
      };
    },
    /** thuộc tính <td> ô STT theo mẫu chung (đỏ đậm khi dòng có lỗi) */
    sttProps: (id: string) => {
      const err = rowMsg(id);
      const anim = !err ? undefined : blink ?? (hasLive(byId[id]) ? LIVE_BLINK : undefined);
      return {
        title: err,
        // "không cần tô ở số thứ tự" (2026-12-05): STT giữ nguyên màu, chỉ còn chú thích lỗi khi rê chuột
        className: "text-gray-500",
        style: anim ? { animation: anim } : undefined,
      };
    },
  };
}

export type FlatRowErrorsApi = ReturnType<typeof useFlatRowErrors>;

/**
 * Cuộn tới dòng có `data-row-id={id}` trong `root` và đứng vào ô lỗi đầu tiên (không có ô lỗi thì ô nhập đầu tiên) — dùng cho các
 * bảng KHÔNG có bộ lọc dòng (Danh mục, Nhập liệu thông minh…): gắn `data-row-id` lên <tr>, ô lỗi dùng `cellProps` (có data-err).
 */
export function jumpToRowEl(root: HTMLElement | null | undefined, id: string) {
  const tr = root?.querySelector<HTMLElement>(`[data-row-id="${CSS.escape(id)}"]`);
  if (!tr) return;
  tr.scrollIntoView({ block: "center" });
  const el = (tr.querySelector("td[data-err]") ?? tr)?.querySelector<HTMLElement>("input:not([type=checkbox]),select,textarea,button");
  el?.focus();
}

/** Khung "N dòng có lỗi — chưa lưu" + danh sách từng dòng (bấm để tới dòng đó) + nút "Chỉ hiện dòng lỗi" (khi bảng có bộ lọc dòng). */
export function FlatErrorPanel({
  errors,
  errorFilter,
  onJump,
}: {
  errors: FlatRowErrorsApi;
  /** bộ lọc dòng của bảng (có thì hiện MỘT nút bật/tắt "Lọc dòng lỗi" / "Bỏ lọc dòng lỗi") */
  errorFilter?: Pick<FlatRowFilterApi, "filters" | "apply">;
  onJump?: (id: string) => void;
}) {
  // 2026-12-05 (chủ dự án: "Chỉ hiện dòng lỗi > Lọc dòng lỗi/Bỏ lọc dòng lỗi luôn ở 1 nút thôi")
  const filtering = !!errorFilter?.filters[ERROR_FILTER_KEY];
  const onShowOnly = errorFilter
    ? () => errorFilter.apply(ERROR_FILTER_KEY, filtering ? null : [ERROR_FILTER_VALUE])
    : undefined;
  if (errors.list.length === 0) return null;
  const lines = errorLines(errors.list, 200);
  return (
    // 2026-12-05 (chủ dự án: "9 dòng chưa đủ / sai dữ liệu — sửa các ô tô đỏ … bỏ câu này đi nhé"): bỏ câu tiêu đề, chỉ còn danh
    // sách "Dòng N: lỗi" + nút lọc / ẩn ở góc phải
    <div className="shrink-0 rounded-lg border border-red-200 bg-red-50/60 dark:bg-red-950/30 dark:border-red-800 px-3 py-1.5 text-xs text-red-800 dark:text-red-200 flex items-start gap-2">
      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
      <ul className="flex-1 max-h-28 overflow-auto leading-5">
        {errors.list.map((e, i) => (
          <li key={e.id}>
            {onJump ? (
              <button type="button" className="text-left hover:underline" title="Tới dòng này" onClick={() => onJump(e.id)}>
                {lines[i]}
              </button>
            ) : (
              lines[i]
            )}
          </li>
        ))}
      </ul>
      {onShowOnly && (
        <button
          type="button"
          onClick={onShowOnly}
          className={`shrink-0 inline-flex items-center gap-1 rounded border px-2 py-0.5 font-semibold ${
            filtering ? "border-red-400 bg-red-100 text-red-800 hover:bg-red-200" : "border-red-200 bg-white dark:bg-gray-900 text-red-700 hover:bg-red-50"
          }`}
        >
          {filtering ? <FilterX className="w-3.5 h-3.5" /> : <Filter className="w-3.5 h-3.5" />}
          {filtering ? "Bỏ lọc dòng lỗi" : "Lọc dòng lỗi"}
        </button>
      )}
      <button type="button" title="Ẩn danh sách lỗi" onClick={errors.clear} className="shrink-0 rounded p-0.5 hover:bg-red-100">
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
