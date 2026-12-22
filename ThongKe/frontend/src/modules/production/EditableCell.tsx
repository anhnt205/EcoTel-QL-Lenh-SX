import { createContext, useContext, useSyncExternalStore } from "react";
import type { SelectionStore } from "@/components/table/rowSelection";
import type { ReportColumn } from "./productionReportColumns";
import { cellValue, formatCell } from "./productionReportColumns";
import { EDIT_SPECS, suggestionsFor, type EditKind, type EditLookups } from "./productionEdit";
import type { ProductionReportRow } from "./productionService";

/**
 * Bản nháp các ô đang sửa (dòng → cột → chữ) — kho ngoài để gõ một ô không vẽ lại cả bảng.
 */
export interface DraftStore {
  get: (rowId: number, colKey: string) => string | undefined;
  set: (rowId: number, colKey: string, text: string) => void;
  entries: () => Map<number, Map<string, string>>;
  clear: (rowId?: number) => void;
  subscribe: (fn: () => void) => () => void;
  version: () => number;
}

export function createDraftStore(): DraftStore {
  const data = new Map<number, Map<string, string>>();
  const subs = new Set<() => void>();
  let v = 0;
  const emit = () => {
    v++;
    subs.forEach((f) => f());
  };
  return {
    get: (r, c) => data.get(r)?.get(c),
    set: (r, c, t) => {
      if (!data.has(r)) data.set(r, new Map());
      data.get(r)!.set(c, t);
      emit();
    },
    entries: () => data,
    clear: (r) => {
      if (r === undefined) data.clear();
      else data.delete(r);
      emit();
    },
    subscribe: (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    version: () => v,
  };
}

export interface ProductionEditApi {
  lookups: EditLookups;
  canEdit: boolean;
  /** Đang ở chế độ sửa (đã bấm Chỉnh sửa): ô sửa được của các dòng ĐÃ TICK thành ô nhập ngay trong bảng (2026-12-22). */
  editing: boolean;
  selection: SelectionStore;
  drafts: DraftStore;
  /** Lỗi của từng dòng sau lần Xác nhận (dòng lỗi vẫn ở chế độ sửa). */
  errors: Map<number, string>;
}

export const ProductionEditContext = createContext<ProductionEditApi | null>(null);

/** Giá trị thô để đưa vào ô nhập (số: không định dạng nghìn; cờ: "x" hoặc trống). */
export function initialText(row: ProductionReportRow, col: ReportColumn): string {
  const v = cellValue(row, col);
  if (v === null || v === undefined) return "";
  if (typeof v === "boolean") return v ? "x" : "";
  return String(v);
}

/** id của datalist gợi ý dùng chung cho mọi ô cùng kiểu (vẽ MỘT lần ở trang, không lặp theo từng ô). */
export const suggestionListId = (kind: EditKind) => `prod-edit-list-${kind}`;

/** Các datalist gợi ý (số xe, máy xúc, chủng loại hàng...) — đặt một lần trong trang khi đang sửa. */
export function EditSuggestionLists({ lookups }: { lookups: EditLookups }) {
  const kinds: EditKind[] = ["vehicle", "excavator", "cargoType", "receivingPoint", "unloadingPoint", "loadLevel"];
  return (
    <>
      {kinds.map((k) => (
        <datalist key={k} id={suggestionListId(k)}>
          {suggestionsFor(k, lookups).slice(0, 3000).map((o) => (
            <option key={o} value={o} />
          ))}
        </datalist>
      ))}
    </>
  );
}

const noopSubscribe = () => () => {};

/**
 * Ô của bảng thống kê (2026-12-22, chủ dự án: "tick dòng nào thì ấn chỉnh sửa sẽ sửa dòng đó, xong thì ấn Xác nhận … sửa thẳng vào bảng
 * không cần popup"). Đang sửa + dòng đã tick + cột sửa được → ô nhập; còn lại chỉ xem. Lưu ở nút Xác nhận của trang (ghi ngược về Vận tải /
 * Khai thác như trước, xem productionEdit.ts).
 */
export default function EditableCell({ row, col }: { row: ProductionReportRow; col: ReportColumn }) {
  const api = useContext(ProductionEditContext);
  const spec = EDIT_SPECS[col.key];
  const rowSelected = useSyncExternalStore(api?.selection ? api.selection.subscribe : noopSubscribe, () => (api?.selection ? api.selection.has(String(row.id)) : false));
  useSyncExternalStore(api?.drafts ? api.drafts.subscribe : noopSubscribe, () => (api?.drafts ? api.drafts.version() : 0));

  const shown = <span className={col.numeric ? "tabular-nums" : undefined}>{formatCell(cellValue(row, col), col)}</span>;
  if (!api || !api.canEdit || !api.editing || !spec || !rowSelected) return shown;

  const draft = api.drafts.get(row.id, col.key);
  const text = draft ?? initialText(row, col);
  const changed = draft !== undefined && draft.trim() !== initialText(row, col).trim();
  const hasList = ["vehicle", "excavator", "cargoType", "receivingPoint", "unloadingPoint", "loadLevel"].includes(spec.kind);
  return (
    <input
      value={text}
      list={hasList ? suggestionListId(spec.kind) : undefined}
      onChange={(e) => api.drafts.set(row.id, col.key, e.target.value)}
      onFocus={(e) => e.currentTarget.select()}
      title={api.errors.get(row.id) ?? (spec.sides === "both" ? "Ghi vào cả Vận tải và Khai thác" : "Ghi vào chuyến Vận tải")}
      className={`h-7 w-full min-w-[70px] rounded border px-1 text-center text-xs outline-none focus:ring-2 ${
        api.errors.has(row.id) ? "border-red-400 bg-red-50 focus:ring-red-100" : changed ? "border-amber-400 bg-amber-50 focus:ring-amber-100" : "border-blue-300 focus:ring-blue-100"
      }`}
    />
  );
}
