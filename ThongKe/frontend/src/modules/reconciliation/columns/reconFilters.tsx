import { createContext, useContext, useMemo, useRef, useState } from "react";
import { EllipsisVertical } from "lucide-react";
import type { ReconciliationItem } from "@/modules/dataentry/types/thong-ke";
import ExcelFilterPopup, { BLANK_LABEL, distinctSorted } from "@/components/table/ExcelFilterPopup";
import { cn } from "@/lib/utils";
import { groupMatchedIds } from "./reconGroupMatch";
import { pairMatched, RECON_RESULT_LABEL, reconResultKind } from "./reconResult";

/**
 * Lọc KIỂU EXCEL theo từng cột của bảng Đối chiếu (2026-12-04, chủ dự án: "thêm cho tôi nút ba chấm lọc ở từng tiêu đề cột
 * bên trong"): nút ⋮ ở mỗi tiêu đề cột (cả các cột của Thông tin chung) mở hộp lọc dùng chung (tìm + tick giá trị). Danh sách
 * giá trị thu hẹp theo bộ lọc của CÁC cột khác (như Excel). Chữ dùng để lọc = đúng chữ đang hiển thị ở ô.
 */

export type ReconFilters = Record<string, string[]>;

const pad2 = (n?: number) => (n ? String(n).padStart(2, "0") : "");
const bk = (it: ReconciliationItem) =>
  (it.backendRow ?? {}) as {
    excavationAreaName?: string; excavatorName?: string; unloadingPointName?: string; unloadingFloor?: string;
    vehicleUnitCode?: string; excavatorUnitCode?: string;
    excavationAreaCode?: string; excavatorCode?: string; unloadingPointCode?: string;
    transportData?: { cargoTypeCode?: string; receivingPointCode?: string };
    excavationData?: { cargoTypeCode?: string; receivingPointCode?: string };
  };
const s = (v: unknown) => (v == null ? "" : String(v));

/** Chữ hiển thị của từng cột lọc được — PHẢI khớp cách reconciliationColumns hiển thị. */
export const RECON_FILTER_TEXT: Record<string, (it: ReconciliationItem) => string> = {
  year: (it) => s(it.commonKey.year),
  month: (it) => pad2(it.commonKey.month),
  day: (it) => pad2(it.commonKey.day),
  shift: (it) => s(it.commonKey.shift),
  // 2026-12-05: các cột danh mục hiện MÃ → lọc theo MÃ (chưa có mã thì tên), đúng chữ ở ô
  excavationArea: (it) => s(bk(it).excavationAreaCode || bk(it).excavationAreaName || it.transportRecord?.excavationArea),
  vehicleNo: (it) => s(it.commonKey.vehicleNo),
  vehicleUnit: (it) => s(bk(it).vehicleUnitCode),
  excavatorEquipment: (it) => s(bk(it).excavatorCode || bk(it).excavatorName || it.transportRecord?.excavatorEquipment || it.miningRecord?.mineCode),
  excavatorUnit: (it) => s(bk(it).excavatorUnitCode),
  unloadLocationName: (it) => s(bk(it).unloadingPointCode || bk(it).unloadingPointName || it.transportRecord?.unloadLocationName || it.miningRecord?.dumpLocation),
  unloadBench: (it) => s(bk(it).unloadingFloor || it.transportRecord?.unloadBench),
  transCargo: (it) => s(it.transportRecord ? bk(it).transportData?.cargoTypeCode || it.transportRecord.cargoType : ""),
  transTrips: (it) => s(it.transportRecord?.tripCount),
  transLoadStatus: (it) => s(it.transportRecord?.loadStatus),
  transReceivingPoint: (it) => s(it.transportRecord ? bk(it).transportData?.receivingPointCode || it.transportRecord.receivingPointName : ""),
  transReceivingFloor: (it) => s(it.transportRecord?.receivingFloor),
  transEnteredBy: (it) => s(it.transportRecord?.enteredBy),
  miningEnteredBy: (it) => s(it.miningRecord?.enteredBy),
  miningCargo: (it) => s(it.miningRecord ? bk(it).excavationData?.cargoTypeCode || it.miningRecord.material : ""),
  miningTrips: (it) => s(it.miningRecord?.tripCount),
  miningLoadStatus: (it) => s(it.miningRecord?.loadStatus),
  miningReceivingPoint: (it) => s(it.miningRecord ? bk(it).excavationData?.receivingPointCode || it.miningRecord.receivingPointName : ""),
  miningReceivingFloor: (it) => s(it.miningRecord?.receivingFloor),
};

/**
 * Cột KẾT QUẢ (2026-12-08, chủ dự án: "cho tôi lọc ở cột Kết quả nhé") — lọc theo đúng biểu tượng ô đang hiện. "Khớp tổng
 * nhóm" phụ thuộc cả nhóm dòng nên cần tập `groupMatched` (tính trên toàn bộ dòng trước bộ lọc cột). Không nằm trong
 * RECON_FILTER_TEXT để ô tìm kiếm không khớp nhầm chữ "Khớp" của mọi dòng.
 */
export const RESULT_COL = "result";
const isFilterable = (colId: string) => colId === RESULT_COL || !!RECON_FILTER_TEXT[colId];

const shown = (it: ReconciliationItem, colId: string, groupMatched?: Set<string>) =>
  colId === RESULT_COL
    ? RECON_RESULT_LABEL[reconResultKind(it, pairMatched, (i) => !!groupMatched?.has(i.id))]
    : RECON_FILTER_TEXT[colId]?.(it) || BLANK_LABEL;

/**
 * Dòng thoả MỌI bộ lọc cột (trừ cột `exceptId` — để liệt kê giá trị của chính cột đó như Excel). `groupMatched` = id dòng
 * khớp tổng nhóm của TOÀN BỘ dòng trước lọc cột (không truyền thì tự tính trên `items`).
 */
export function applyReconFilters(
  items: ReconciliationItem[],
  filters: ReconFilters,
  exceptId?: string,
  groupMatched?: Set<string>,
): ReconciliationItem[] {
  const active = Object.entries(filters).filter(([id, v]) => id !== exceptId && v && isFilterable(id));
  if (!active.length) return items;
  const gm = groupMatched ?? (active.some(([id]) => id === RESULT_COL) ? groupMatchedIds(items) : new Set<string>());
  const sets = active.map(([id, v]) => [id, new Set(v)] as const);
  return items.filter((it) => sets.every(([id, set]) => set.has(shown(it, id, gm))));
}

interface Ctx {
  items: ReconciliationItem[];
  filters: ReconFilters;
  setFilter: (colId: string, values: string[] | null) => void;
  groupMatched?: Set<string>;
}
export const ReconFilterContext = createContext<Ctx | null>(null);

/** Nút ⋮ lọc đặt trong ô tiêu đề cột. `light` = tiêu đề nền sáng (Thông tin chung), mặc định nền màu đậm. */
export function ReconFilterButton({ colId, label, light }: { colId: string; label: string; light?: boolean }) {
  const ctx = useContext(ReconFilterContext);
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const selected = ctx?.filters[colId] ?? null;
  const values = useMemo(() => {
    if (!open || !ctx) return [] as string[];
    const gm = ctx.groupMatched ?? groupMatchedIds(ctx.items);
    return distinctSorted(applyReconFilters(ctx.items, ctx.filters, colId, gm).map((it) => shown(it, colId, gm)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  if (!ctx || !isFilterable(colId)) return null;
  return (
    <>
      <button
        ref={btnRef}
        type="button"
        aria-label={`Lọc theo ${label}`}
        title={selected ? `Đang lọc ${selected.length} giá trị — bấm để sửa` : "Lọc"}
        onMouseDown={(e) => e.stopPropagation() /* không kích hoạt kéo-cuộn của vùng Thông tin chung */}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
        className={cn(
          "ml-0.5 shrink-0 rounded p-0.5",
          light ? "text-gray-500 hover:bg-gray-200 dark:hover:bg-gray-700" : "text-white/90 hover:bg-white/20",
          selected && "bg-blue-600 text-white hover:bg-blue-700",
        )}
      >
        <EllipsisVertical className="h-3.5 w-3.5" />
      </button>
      {open && btnRef.current && (
        <ExcelFilterPopup
          anchor={btnRef.current}
          title={label}
          values={values}
          selected={selected}
          onApply={(next) => {
            ctx.setFilter(colId, next);
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
