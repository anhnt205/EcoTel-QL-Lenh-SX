import { Plus, X } from "lucide-react";
import { FIELD } from "../conveyor/ConveyorForm";
import { colLetter, type SheetModel } from "./sheetModel";
import { groupStart, type ColumnGroups } from "./sheetColumns";

/**
 * Khung sửa tiêu đề / thêm cột cho các cột mốc của mẫu (xem sheetColumns.ts). Mỗi nhóm: các ô tiêu đề (cột đầu là cột của mẫu), "+ Thêm cột" chèn
 * thêm một cột ngay sau cột cuối của nhóm, ✕ bỏ cột thêm (số đã nhập ở cột đó bỏ theo).
 */
export default function SheetColumnsPanel({ model, anchors, groups, readOnly, onChange }: { model: SheetModel; anchors: number[]; groups: ColumnGroups; readOnly?: boolean; onChange: (next: ColumnGroups) => void }) {
  const set = (a: number, list: string[]) => onChange({ ...groups, [String(a)]: list });
  return (
    <div className="space-y-2" data-testid="sheet-columns">
      {anchors.map((a) => {
        const list = groups[String(a)] ?? [""];
        const start = groupStart(model, anchors, groups, a);
        return (
          <div key={a} className="space-y-1 rounded border border-slate-200 p-2">
            {list.map((t, j) => (
              <div key={j} className="flex items-center gap-1">
                <span className="w-8 shrink-0 text-xs font-semibold text-slate-500">{colLetter(start + j)}</span>
                <input
                  value={t}
                  disabled={readOnly}
                  aria-label={`Tiêu đề cột ${colLetter(start + j)}`}
                  onChange={(e) => set(a, list.map((x, i) => (i === j ? e.target.value : x)))}
                  className={FIELD}
                />
                {j > 0 && !readOnly && (
                  <button type="button" title="Bỏ cột này (số đã nhập ở cột này bỏ theo)" aria-label={`Bỏ cột ${colLetter(start + j)}`} onClick={() => set(a, list.filter((_, i) => i !== j))} className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600">
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
            {!readOnly && (
              <button type="button" onClick={() => set(a, [...list, "Cột mới"])} className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-blue-700 hover:bg-blue-50">
                <Plus className="h-3.5 w-3.5" /> Thêm cột sau {colLetter(start + list.length - 1)}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
