import { createContext, useContext, useId, useRef, useState, useSyncExternalStore } from "react";
import type { SelectionStore } from "@/components/table/rowSelection";
import { Pencil } from "lucide-react";
import type { ReportColumn } from "./productionReportColumns";
import { cellValue, formatCell } from "./productionReportColumns";
import { EDIT_SPECS, suggestionsFor, type EditLookups } from "./productionEdit";
import type { ProductionReportRow } from "./productionService";

export interface ProductionEditApi {
  lookups: EditLookups;
  /** Lưu một ô; ném Error (câu tiếng Việt) khi không hợp lệ / máy chủ từ chối. */
  save: (row: ProductionReportRow, col: ReportColumn, text: string) => Promise<void>;
  canEdit: boolean;
  /** Chế độ Chỉnh sửa (nút Chỉnh sửa, chỉ phòng Thống kê): chỉ dòng được TICK mới sửa được (2026-12-19). */
  selection?: SelectionStore;
}

export const ProductionEditContext = createContext<ProductionEditApi | null>(null);

/** Giá trị thô để đưa vào ô nhập (số: không định dạng nghìn; cờ: "x" hoặc trống). */
function initialText(row: ProductionReportRow, col: ReportColumn): string {
  const v = cellValue(row, col);
  if (v === null || v === undefined) return "";
  if (typeof v === "boolean") return v ? "x" : "";
  return String(v);
}

/**
 * Ô của bảng thống kê. Cột sửa được: nhấp đúp (hoặc bấm biểu tượng bút) để nhập, Enter lưu, Esc bỏ.
 * Lưu = ghi ngược vào Vận tải / Khai thác ghép cặp (xem productionEdit.ts), cột tính ra thì chỉ xem.
 */
export default function EditableCell({ row, col }: { row: ProductionReportRow; col: ReportColumn }) {
  const api = useContext(ProductionEditContext);
  const spec = EDIT_SPECS[col.key];
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const done = useRef(false);
  const listId = useId();
  const noopSubscribe = () => () => {};
  const rowSelected = useSyncExternalStore(api?.selection ? api.selection.subscribe : noopSubscribe, () => (api?.selection ? api.selection.has(String(row.id)) : true));

  const shown = <span className={col.numeric ? "tabular-nums" : undefined}>{formatCell(cellValue(row, col), col)}</span>;
  if (!api || !api.canEdit || !spec || !rowSelected) return shown;

  const start = () => {
    done.current = false;
    setError("");
    setText(initialText(row, col));
    setEditing(true);
  };
  const cancel = () => {
    done.current = true;
    setEditing(false);
    setError("");
  };
  const commit = async () => {
    if (done.current || busy) return;
    if (text.trim() === initialText(row, col).trim()) return cancel();
    done.current = true;
    setBusy(true);
    try {
      await api.save(row, col, text);
      setEditing(false);
    } catch (e) {
      done.current = false;
      setError(e instanceof Error ? e.message : "Không lưu được");
    } finally {
      setBusy(false);
    }
  };

  if (!editing) {
    return (
      <span
        onDoubleClick={start}
        className="group inline-flex max-w-full cursor-text items-center gap-1 rounded px-0.5 hover:bg-blue-50"
        title={`Nhấp đúp để sửa${spec.sides === "both" ? " — ghi vào cả Vận tải và Khai thác" : " — ghi vào chuyến Vận tải"}`}
      >
        {shown}
        <Pencil className="h-3 w-3 shrink-0 text-blue-400 opacity-100" onClick={start} />
      </span>
    );
  }
  const options = suggestionsFor(spec.kind, api.lookups);
  return (
    <span className="relative inline-block w-full">
      <input
        autoFocus
        value={text}
        disabled={busy}
        list={options.length ? listId : undefined}
        onChange={(e) => setText(e.target.value)}
        onFocus={(e) => e.currentTarget.select()}
        onKeyDown={(e) => {
          if (e.key === "Enter") void commit();
          else if (e.key === "Escape") cancel();
        }}
        onBlur={() => void commit()}
        className={`h-7 w-full min-w-[70px] rounded border px-1 text-center text-xs outline-none focus:ring-2 ${error ? "border-red-400 focus:ring-red-100" : "border-blue-400 focus:ring-blue-100"}`}
      />
      {options.length > 0 && (
        <datalist id={listId}>
          {options.slice(0, 3000).map((o) => (
            <option key={o} value={o} />
          ))}
        </datalist>
      )}
      {error && <span className="absolute left-0 top-full z-20 mt-0.5 max-w-[260px] whitespace-normal rounded bg-red-600 px-1.5 py-0.5 text-left text-[11px] text-white shadow">{error}</span>}
    </span>
  );
}
