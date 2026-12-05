import { useState, type DragEvent } from "react";
import { Layers, X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Thanh NHÓM DÒNG kiểu Excel/DevExpress (2026-12-05, chủ dự án: "Trong sản lượng thống kê. Thêm kéo tiêu đề cột của bảng lên
 * để nhóm thông tin lại"): kéo tiêu đề cột thả vào thanh → bảng nhóm theo cột đó (nhiều cột = nhóm lồng nhau theo thứ tự).
 * Bấm × trên thẻ để bỏ nhóm theo cột đó. Tiêu đề cột kéo được qua {@link groupDragProps}.
 */
const MIME = "application/x-tk-group-col";

/** Gắn vào phần chữ của tiêu đề cột để kéo được lên thanh nhóm (không gắn vào cả ô — giữ thanh chỉnh độ rộng). */
export function groupDragProps(colId: string) {
  return {
    draggable: true,
    onDragStart: (e: DragEvent) => {
      e.dataTransfer.setData(MIME, colId);
      e.dataTransfer.setData("text/plain", colId);
      e.dataTransfer.effectAllowed = "copy";
    },
    title: "Kéo lên thanh phía trên để nhóm theo cột này",
  } as const;
}

/** Thêm `colId` vào cuối danh sách nhóm (bỏ qua nếu đã có). */
export const addGrouping = (grouping: string[], colId: string): string[] =>
  !colId || grouping.includes(colId) ? grouping : [...grouping, colId];

interface Props {
  grouping: string[];
  onChange: (next: string[]) => void;
  labelOf: (colId: string) => string;
  /** cột được phép nhóm (mặc định mọi cột) */
  canGroup?: (colId: string) => boolean;
}

export default function GroupByBar({ grouping, onChange, labelOf, canGroup }: Props) {
  const [over, setOver] = useState(false);
  const accept = (e: DragEvent) => e.dataTransfer.types.includes(MIME);
  return (
    <div
      onDragOver={(e) => {
        if (!accept(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        const id = e.dataTransfer.getData(MIME);
        if (!id || (canGroup && !canGroup(id))) return;
        e.preventDefault();
        onChange(addGrouping(grouping, id));
      }}
      className={cn(
        "flex min-h-[40px] flex-wrap items-center gap-2 rounded-lg border border-dashed px-3 py-1.5 text-xs transition-colors",
        over
          ? "border-blue-500 bg-blue-50 dark:bg-blue-950/40"
          : "border-gray-300 bg-gray-50/60 dark:border-gray-700 dark:bg-gray-900/40",
      )}
      aria-label="Thanh nhóm dòng"
    >
      <Layers className="h-4 w-4 shrink-0 text-gray-500" />
      {grouping.length === 0 ? (
        <span className="text-gray-500 dark:text-gray-400">Kéo tiêu đề cột lên đây để nhóm thông tin theo cột đó</span>
      ) : (
        <>
          {grouping.map((id, i) => (
            <span key={id} className="inline-flex items-center gap-1">
              {i > 0 && <span className="text-gray-400">›</span>}
              <span className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-white px-2 py-0.5 font-semibold text-blue-700 shadow-xs dark:border-blue-800 dark:bg-gray-900 dark:text-blue-300">
                {labelOf(id)}
                <button
                  type="button"
                  aria-label={`Bỏ nhóm theo ${labelOf(id)}`}
                  onClick={() => onChange(grouping.filter((g) => g !== id))}
                  className="rounded p-0.5 text-gray-400 hover:bg-gray-100 hover:text-red-600 dark:hover:bg-gray-800"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            </span>
          ))}
          <button
            type="button"
            onClick={() => onChange([])}
            className="ml-auto rounded px-2 py-0.5 text-gray-500 hover:bg-gray-100 hover:text-gray-800 dark:hover:bg-gray-800"
          >
            Bỏ nhóm
          </button>
        </>
      )}
    </div>
  );
}
