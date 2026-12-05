import React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import type {
  ReconciliationItem,
  RoleType,
} from "@/modules/dataentry/types/thong-ke";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CustomNoteTooltip } from "@/modules/reconciliation/components/CustomNoteTooltip";
import { ReconciliationHistoryPopover } from "@/modules/reconciliation/components/ReconciliationHistoryPopover";
import { Check, AlertTriangle, Pencil, Plus, Save, X } from "lucide-react";import { ComboboxInput, type ComboboxOption } from "@/components/ui/combobox-input";
import { LoadStatusRadioGroup } from "@/modules/dataentry/components/LoadStatusRadioGroup";
import type { MasterOption } from "@/modules/dataentry/hooks/useMasterData";
import { ReconFilterButton } from "./reconFilters";

/**
 * MÃ để HIỂN THỊ ô Loại hàng / Nơi nhận tải của một bên (2026-12-05, chủ dự án: "dữ liệu ở bảng hiển thị theo mã thôi nhé, có
 * khi chọn thì hiện mã - tên"): lấy mã máy chủ trả kèm; giá trị dùng để sửa/lưu vẫn là tên như cũ, ô chọn hiện "mã - tên".
 */
type TripCodes = { cargoTypeCode?: string; receivingPointCode?: string };
export const sideCode = (item: ReconciliationItem, side: "t" | "m", field: "cargo" | "receiving"): string | undefined => {
  const b = (item.backendRow ?? {}) as { transportData?: TripCodes; excavationData?: TripCodes };
  const d = side === "t" ? b.transportData : b.excavationData;
  return (field === "cargo" ? d?.cargoTypeCode : d?.receivingPointCode) || undefined;
};

/**
 * Ô Nơi nhận tải / Tầng nhận tải của một bên — chỉ xem, hoặc sửa được khi dòng đang ở chế độ Chỉnh sửa (2026-12-04).
 * Bên Khai thác: Tầng nhận tải = Tầng xúc ở báo cáo máy xúc — sửa sẽ áp cho mọi chuyến của máy xúc trong ca đó.
 */
function ReceivingCell({
  meta,
  item,
  side,
  field,
}: {
  meta: ReconciliationColumnsMeta;
  item: ReconciliationItem;
  side: "t" | "m";
  field: "receivingPointName" | "receivingFloor";
}) {
  const dirty = meta.getDirtyRow(item);
  const rec = side === "t" ? dirty.transportRecord : dirty.miningRecord;
  const val = (rec?.[field] as string | undefined) ?? "";
  if (!meta.canEdit(item, side) || !rec) {
    const shown = field === "receivingPointName" ? sideCode(item, side, "receiving") || val : val;
    return <span className="text-sm">{shown || "-"}</span>;
  }
  const set = (v: string) =>
    meta.setDirtyField(item, (d) => {
      const r = side === "t" ? d.transportRecord : d.miningRecord;
      if (r) (r as Record<string, unknown>)[field] = v;
    });
  if (field === "receivingPointName") {
    return <ComboboxInput value={val} onChange={set} options={meta.receivingPointOptions} className="h-7 text-xs w-full min-w-[110px]" />;
  }
  return (
    <Input
      value={val}
      onChange={(e) => set(e.target.value)}
      title={side === "m" ? "Tầng xúc của máy xúc — áp cho mọi chuyến của máy xúc trong ca" : undefined}
      className="h-7 text-xs w-20 text-center bg-white dark:bg-gray-900 border-gray-300 dark:border-gray-700"
    />
  );
}

/** Tiêu đề cột con có nút ⋮ lọc kiểu Excel (2026-12-04). */
const FilterHeader = ({ id, label }: { id: string; label: string }) => (
  // min-w-0 + truncate: cột hẹp thì chữ tự cắt "…" trong ô, không tràn đè cột bên (2026-12-04: "nhảy chữ như cột khu vực xúc")
  <div className="flex min-w-0 items-center justify-center gap-0.5" title={label}>
    <span className="truncate">{label}</span>
    <ReconFilterButton colId={id} label={label} />
  </div>
);

// ─── Width constants ────────────────────────────────────────────────────────
// 2026-12-04 (chủ dự án): THÔNG TIN CHUNG = Năm/Tháng/Ngày/Ca/Khu vực xúc/Số xe/Máy xúc/Nơi dỡ tải/Tầng dỡ tải — lấy theo
// Vận tải (dòng chỉ có Khai thác thì lấy được gì từ Khai thác); bỏ hẳn cự ly/dốc/ngày mưa/xe bổ túc…
export const SUB_FIELD_WIDTHS: Record<string, number> = {
  select: 50,
  stt: 50,
  year: 74,
  month: 74,
  day: 66,
  shift: 66,
  excavationArea: 124,
  vehicleNo: 90,
  vehicleUnit: 96,
  excavatorEquipment: 100,
  excavatorUnit: 96,
  unloadLocationName: 128,
  unloadBench: 112,
  routeDistance: 110,
  routeLift: 110,
};
export const COMMON_INFO_COL_WIDTH = Object.values(SUB_FIELD_WIDTHS).reduce((a, b) => a + b, 0);

/** Thông tin chung lấy theo VẬN TẢI (backendRow) — dòng chỉ có Khai thác thì máy chủ điền những gì Khai thác có. */
const bk = (item: ReconciliationItem) => (item.backendRow ?? {}) as {
  excavationAreaName?: string;
  excavatorName?: string;
  unloadingPointName?: string;
  unloadingFloor?: string;
  vehicleUnitCode?: string;
  excavatorUnitCode?: string;
  excavationAreaCode?: string;
  excavatorCode?: string;
  unloadingPointCode?: string;
  totalRouteDistanceKm?: number | null;
  totalRouteLiftM?: number | null;
};
const pad2 = (n?: number) => (n ? String(n).padStart(2, "0") : "--");
const fmtNum = (v?: number | null) => (v == null ? "-" : v.toLocaleString("vi-VN", { maximumFractionDigits: 3 }));

export interface SubField {
  id: string;
  label: string;
  render: (item: ReconciliationItem, checked?: boolean) => React.ReactNode;
}

export const COMMON_SUB_FIELDS: SubField[] = [
  { id: "select", label: "", render: () => null },
  { id: "stt", label: "STT", render: () => null },
  { id: "year", label: "Năm", render: (item) => (item.commonKey.year ? String(item.commonKey.year) : "-") },
  { id: "month", label: "Tháng", render: (item) => pad2(item.commonKey.month) },
  { id: "day", label: "Ngày", render: (item) => pad2(item.commonKey.day) },
  { id: "shift", label: "Ca", render: (item) => item.commonKey.shift || "-" },
  // 2026-12-05 ("dữ liệu ở bảng hiển thị theo mã thôi nhé"): Khu vực xúc / Máy xúc / Nơi dỡ tải hiện MÃ (chưa có mã thì tên)
  { id: "excavationArea", label: "Khu vực xúc", render: (item) => bk(item).excavationAreaCode || bk(item).excavationAreaName || item.transportRecord?.excavationArea || "-" },
  { id: "vehicleNo", label: "Số xe", render: (item) => item.commonKey.vehicleNo || "-" },
  // 2026-12-05 (chủ dự án: "bổ sung thêm ĐVQL xe và ĐVQL vào bảng đối chiếu, để ở phần thông tin chung") — mã đơn vị quản lý theo danh mục thiết bị
  { id: "vehicleUnit", label: "ĐVQL xe", render: (item) => bk(item).vehicleUnitCode || "-" },
  {
    id: "excavatorEquipment",
    label: "Máy xúc",
    render: (item) => bk(item).excavatorCode || bk(item).excavatorName || item.transportRecord?.excavatorEquipment || item.miningRecord?.mineCode || "-",
  },
  { id: "excavatorUnit", label: "ĐVQL máy", render: (item) => bk(item).excavatorUnitCode || "-" },
  {
    id: "unloadLocationName",
    label: "Nơi dỡ tải",
    render: (item) => bk(item).unloadingPointCode || bk(item).unloadingPointName || item.transportRecord?.unloadLocationName || item.miningRecord?.dumpLocation || "-",
  },
  { id: "unloadBench", label: "Tầng dỡ tải", render: (item) => bk(item).unloadingFloor || item.transportRecord?.unloadBench || "-" },
  // 2026-12-04 (chủ dự án: "ở nhóm Thông tin chung hiện thêm Cung độ toàn tuyến + Nâng tải toàn tuyến") — theo chuyến Vận tải
  { id: "routeDistance", label: "Cung độ toàn tuyến (km)", render: (item) => fmtNum(bk(item).totalRouteDistanceKm) },
  { id: "routeLift", label: "Nâng tải toàn tuyến (m)", render: (item) => fmtNum(bk(item).totalRouteLiftM) },
];

export const CommonInfoSubHeader: React.FC<{
  scrollRef: React.RefObject<HTMLDivElement | null>;
  onScroll?: (e: React.UIEvent<HTMLDivElement>) => void;
  dragProps?: {
    onMouseDown: (e: React.MouseEvent<HTMLDivElement>) => void;
    onMouseMove: (e: React.MouseEvent<HTMLDivElement>) => void;
    onMouseUp: () => void;
    onMouseLeave: () => void;
  };
  isAllSelected?: boolean;
  isSomeSelected?: boolean;
  onToggleSelectAll?: (checked: boolean) => void;
}> = ({
  scrollRef,
  onScroll,
  dragProps,
  isAllSelected,
  isSomeSelected,
  onToggleSelectAll,
}) => {
  // ponytail: cột "select" (checkbox) tách ra khỏi vùng scroll -> luôn cố định
  const scrollableFields = COMMON_SUB_FIELDS.filter((f) => f.id !== "select");
  const checkboxWidth = SUB_FIELD_WIDTHS.select;

  return (
    <div
      className="flex h-full items-stretch bg-gray-50 dark:bg-gray-900"
      style={{ width: COMMON_INFO_COL_WIDTH, maxWidth: COMMON_INFO_COL_WIDTH }}
    >
      {/* Cột checkbox - CỐ ĐỊNH, không tham gia scroll ngang */}
      <div
        className="shrink-0 flex items-center justify-center border-r border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900"
        style={{ width: checkboxWidth }}
      >
        <Checkbox
          checked={
            isAllSelected ? true : isSomeSelected ? "indeterminate" : false
          }
          onCheckedChange={(checked) => onToggleSelectAll?.(Boolean(checked))}
          className="border-gray-400 dark:border-gray-500"
        />
      </div>

      {/* Các cột thông tin chung còn lại - vẫn scroll ngang như cũ */}
      <div
        ref={scrollRef}
        onScroll={onScroll}
        {...dragProps}
        className="flex overflow-x-auto [&::-webkit-scrollbar]:hidden cursor-grab select-none items-center flex-1"
        style={{ scrollbarWidth: "none" }}
      >
        {scrollableFields.map((f) => (
          <div
            key={f.id}
            className="shrink-0 px-1 py-1 text-center text-sm font-semibold text-gray-700 dark:text-gray-300 border-r border-gray-200 dark:border-gray-700 last:border-r-0 flex items-center justify-center min-h-[32px]"
            style={{ width: SUB_FIELD_WIDTHS[f.id] }}
          >
            {f.label}
            {f.id !== "stt" && <ReconFilterButton colId={f.id} label={f.label} light />}
          </div>
        ))}
      </div>
    </div>
  );
};

/**
 * ─────────────────────────────────────────────────────────────────────────
 * QUAN TRỌNG — vì sao dùng `metaRef` thay vì truyền trực tiếp props/callback:
 *
 * TanStack Table gọi `flexRender(cell.column.columnDef.cell, ctx)`. Nếu hàm
 * `cell` đó bị tạo MỚI (reference khác) ở lần render sau — tức là `columns`
 * bị build lại — thì React coi đây là một "component type" khác, sẽ
 * UNMOUNT + MOUNT LẠI toàn bộ DOM của ô đó. Với các ô có <Input>/<ComboboxInput>
 * đang được focus, hệ quả là: gõ 1 ký tự -> input bị remount -> mất focus ->
 * con trỏ "nhảy" sang phần tử khác.
 *
 * Trước đây `columns` được useMemo với rất nhiều dependency (currentRole,
 * canEditRecord, các callback từ component cha, availableCargoTypes,
 * availableMaterials, operatorOptions, getOperatorDetails, dragProps...).
 * Chỉ cần 1 trong số đó không ổn định về reference (rất thường gặp: hook
 * `useMasterData()` trả về array/object mới mỗi lần gọi, hoặc component cha
 * truyền callback dạng inline arrow function) là `columns` sẽ bị rebuild
 * ngay cả khi chỉ gõ 1 ký tự (vì gõ chữ -> setDirtyRows -> re-render).
 *
 * Giải pháp: `columns` chỉ được tạo ĐÚNG 1 LẦN (xem cách gọi
 * `createReconciliationColumns` với useMemo deps = [] ở component cha).
 * Mọi giá trị "hay đổi" (role, dirtyRows, master data, callbacks...) được
 * đọc qua `metaRef.current.*` ngay tại thời điểm cell được gọi để render —
 * luôn là giá trị mới nhất, nhưng KHÔNG làm đổi reference của `columns`.
 * ─────────────────────────────────────────────────────────────────────────
 */
export interface ReconciliationColumnsMeta {
  currentRole: RoleType;
  canEditRecord: (item: ReconciliationItem) => boolean;
  getDirtyRow: (item: ReconciliationItem) => ReconciliationItem;
  setDirtyField: (
    item: ReconciliationItem,
    updater: (draft: ReconciliationItem) => void,
  ) => void;
  clearDirtyRow: (id: string) => void;
  dirtyRowsRef: React.MutableRefObject<Map<string, ReconciliationItem>>;
  isMatched: (item: ReconciliationItem) => boolean;
  onDeleteItem?: (id: string) => void;
  onUpdateItem?: (updatedItem: ReconciliationItem) => void;
  onApproveItem?: (rowId: string) => void;
  onResubmitItem?: (rowId: string) => void;
  setRequestModalItem: (item: ReconciliationItem | null) => void;
  availableCargoTypes: (string | ComboboxOption)[];
  availableMaterials: (string | ComboboxOption)[];
  operatorOptions: MasterOption[];
  getOperatorDetails?: (badgeNo: string) => {
    operatorName: string;
    operatorUnit: string;
  };
  headerScrollRef: React.RefObject<HTMLDivElement | null>;
  cellScrollRefs: React.MutableRefObject<Map<string, HTMLDivElement>>;
  onHeaderScroll?: (e: React.UIEvent<HTMLDivElement>) => void;
  onCellScroll: (e: React.UIEvent<HTMLDivElement>) => void;
  dragProps: {
    onMouseDown: (e: React.MouseEvent<HTMLDivElement>) => void;
    onMouseMove: (e: React.MouseEvent<HTMLDivElement>) => void;
    onMouseUp: () => void;
    onMouseLeave: () => void;
  };
  isAllSelected?: boolean;
  isSomeSelected?: boolean;
  onToggleSelectAll?: (checked: boolean) => void;
  /** Cột Chỉnh sửa (2026-12-04): ô bên `side` của dòng sửa được không (dòng đang Chỉnh sửa + có quyền Sửa ở Nhập liệu bên đó) */
  canEdit: (item: ReconciliationItem, side: "t" | "m") => boolean;
  isEditing: (item: ReconciliationItem) => boolean;
  canEditAnySide: (item: ReconciliationItem) => boolean;
  /** Bên được BỔ SUNG chuyến (dòng chỉ có một bên, người dùng có quyền Thêm ở Nhập liệu bên còn thiếu) — 2026-12-04. */
  supplementSide: (item: ReconciliationItem) => "t" | "m" | null;
  /** Dòng thuộc nhóm KHỚP TỔNG (cùng ngày/ca/xe/máy xúc, tổng chuyến hai bên bằng nhau, các trường trùng) — 2026-12-04 */
  isGroupMatched: (item: ReconciliationItem) => boolean;
  startSupplement: (item: ReconciliationItem) => void;
  startEdit: (item: ReconciliationItem) => void;
  cancelEdit: (item: ReconciliationItem) => void;
  saveEdit: (item: ReconciliationItem) => Promise<void>;
  receivingPointOptions: (string | ComboboxOption)[];
}

/** @deprecated giữ lại tên cũ để không phải sửa import ở nơi khác */
export type CreateReconciliationColumnsOptions = ReconciliationColumnsMeta;

/**
 * Tạo mảng columns. Hàm này chỉ nên được gọi 1 LẦN (useMemo deps = []).
 * Mọi dữ liệu động phải đi qua `metaRef.current`, không đóng gói (closure)
 * trực tiếp giá trị truyền vào tại thời điểm gọi hàm này.
 */
export function createReconciliationColumns(
  metaRef: React.MutableRefObject<ReconciliationColumnsMeta>,
): ColumnDef<ReconciliationItem>[] {
  const meta = () => metaRef.current;

  return [
    // 1. THÔNG TIN CHUNG
    {
      id: "group_common_info",
      header: () => (
        <div className="text-center font-bold text-gray-800 dark:text-gray-200">
          THÔNG TIN CHUNG
        </div>
      ),
      // 2026-12-04 (chủ dự án: "cho tôi kéo thả các cột, và thêm ... điều chỉnh kích thước + ẩn hiện cột"): Thông tin chung tách
      // thành CỘT THẬT (trước là một khung cuộn ngang chứa 9 ô) để kéo thả đổi chỗ, đổi độ rộng, ẩn/hiện từng cột.
      columns: [
        {
          id: "select",
          meta: { headerTitle: "Chọn" },
          enableHiding: false,
          enableResizing: false,
          header: () => (
            <div className="flex justify-center">
              <Checkbox
                checked={meta().isAllSelected ? true : meta().isSomeSelected ? "indeterminate" : false}
                onCheckedChange={(checked) => meta().onToggleSelectAll?.(Boolean(checked))}
                className="border-gray-400 dark:border-gray-500"
              />
            </div>
          ),
          cell: ({ row }) => (
            <div className="flex justify-center">
              <Checkbox
                checked={row.getIsSelected()}
                onCheckedChange={() => row.toggleSelected(!row.getIsSelected())}
                className="border-gray-400 dark:border-gray-500"
              />
            </div>
          ),
          size: SUB_FIELD_WIDTHS.select,
          // kéo cả nhóm Thông tin chung (2026-12-05) không làm ô tick giãn/co theo
          minSize: SUB_FIELD_WIDTHS.select,
          maxSize: SUB_FIELD_WIDTHS.select,
        },
        {
          id: "stt",
          meta: { headerTitle: "STT" },
          header: "STT",
          cell: ({ row }) => {
            const item = row.original;
            // chỉ báo chấm xanh động khi dòng có yêu cầu sửa / ghi chú từ Thống kê
            const hasNote = Boolean(item.requestNote);
            if (item.reconciliationStatus !== "REVISION_REQUESTED" && !hasNote) return <span>{row.index + 1}</span>;
            const ind = (
              <div className="flex items-center justify-center gap-1 cursor-help font-semibold text-blue-700 dark:text-blue-400">
                <span>{row.index + 1}</span>
                <span className="w-2 h-2 rounded-full bg-blue-500 ring-2 ring-blue-200 dark:ring-blue-900 animate-pulse shrink-0" title="Có yêu cầu chỉnh sửa từ Thống kê" />
              </div>
            );
            return hasNote ? <CustomNoteTooltip note={item.requestNote}>{ind}</CustomNoteTooltip> : ind;
          },
          size: SUB_FIELD_WIDTHS.stt,
        },
        ...COMMON_SUB_FIELDS.filter((f) => f.id !== "select" && f.id !== "stt").map(
          (f): ColumnDef<ReconciliationItem> => ({
            id: f.id,
            meta: { headerTitle: f.label },
            header: () => <FilterHeader id={f.id} label={f.label} />,
            cell: ({ row }) => <span className="whitespace-nowrap">{f.render(row.original)}</span>,
            size: SUB_FIELD_WIDTHS[f.id],
          }),
        ),
      ],
    },

    // 2. SỐ LIỆU BÁO CHUYẾN (VẬN TẢI) (5 cols)
    {
      id: "group_transport_data",
      // 2026-12-05 (chủ dự án): "SỐ LIỆU BÁO CHUYẾN (VẬN TẢI) sửa thành BÁO CHUYẾN VẬN TẢI, tương tự BÁO CHUYẾN KHAI THÁC,
      // KẾT QUẢ ĐỐI CHIẾU > KẾT QUẢ, CHỈNH SỬA > THAO TÁC"
      header: "BÁO CHUYẾN VẬN TẢI",
      columns: [
        {
          id: "transCargo",
          meta: { headerTitle: "Vận tải – Loại hàng" },
          header: () => <FilterHeader id="transCargo" label="Loại hàng" />,
          cell: ({ row }) => {
            const {
              getDirtyRow,
              currentRole,
              canEditRecord,
              setDirtyField,
              availableCargoTypes,
            } = meta();
            const dirtyItem = getDirtyRow(row.original);
            const val = dirtyItem.transportRecord?.cargoType || "-";
            const editable =
              meta().canEdit(row.original, "t");
            if (editable) {
              return (
                <ComboboxInput
                  value={val === "-" ? "" : val}
                  onChange={(newCargo) => {
                    setDirtyField(row.original, (d) => {
                      if (!d.transportRecord) d.transportRecord = {} as any;
                      d.transportRecord!.cargoType = newCargo;
                    });
                  }}
                  options={availableCargoTypes}
                  className="h-7 text-xs w-full min-w-[100px]"
                />
              );
            }
            const shownT = sideCode(row.original, "t", "cargo") || val; // hiện MÃ (2026-12-05)
            if (
              currentRole === "ROLE_TRANSPORT" &&
              !canEditRecord(row.original)
            ) {
              return (
                <span
                  className="text-gray-400 text-sm italic"
                  title="Không thuộc đơn vị của bạn"
                >
                  {shownT}
                </span>
              );
            }
            return <span className="text-sm">{shownT}</span>;
          },
          size: 125,
        },
        {
          id: "transTrips",
          meta: { headerTitle: "Vận tải – Số chuyến" },
          header: () => <FilterHeader id="transTrips" label="Số chuyến" />,
          cell: ({ row }) => {
            const { getDirtyRow, setDirtyField } =
              meta();
            const dirtyItem = getDirtyRow(row.original);
            const trips = dirtyItem.transportRecord?.tripCount ?? 0;
            const editable =
              meta().canEdit(row.original, "t");
            if (editable) {
              return (
                <Input
                  type="number"
                  min={1}
                  value={trips}
                  onChange={(e) => {
                    setDirtyField(row.original, (d) => {
                      if (!d.transportRecord) d.transportRecord = {} as any;
                      d.transportRecord!.tripCount = Number(e.target.value);
                    });
                  }}
                  className="h-7 text-xs w-16 text-center bg-white dark:bg-gray-900 border-gray-300 dark:border-gray-700"
                />
              );
            }
            return (
              <span>{row.original.transportRecord?.tripCount ?? "-"}</span>
            );
          },
          size: 85,
        },
        {
          id: "transLoadStatus",
          meta: { headerTitle: "Vận tải – Roda" },
          header: () => <FilterHeader id="transLoadStatus" label="Roda" />,
          cell: ({ row }) => {
            const { getDirtyRow, setDirtyField } =
              meta();
            const dirtyItem = getDirtyRow(row.original);
            const val = dirtyItem.transportRecord?.loadStatus;
            const note =
              (dirtyItem.transportRecord as any)?.loadStatusNote || "";
            const hasRecord = Boolean(dirtyItem.transportRecord);
            const editable =
              meta().canEdit(row.original, "t") &&
              hasRecord;
            if (editable) {
              return (
                <div className="min-w-[135px] text-left">
                  <LoadStatusRadioGroup
                    value={val || "Đủ tải"}
                    note={note}
                    onChange={(newVal, newNote) => {
                      setDirtyField(row.original, (d) => {
                        if (!d.transportRecord) d.transportRecord = {} as any;
                        d.transportRecord!.loadStatus = newVal;
                        (d.transportRecord as any).loadStatusNote = newNote;
                      });
                    }}
                    onNoteChange={(newNote) => {
                      setDirtyField(row.original, (d) => {
                        if (!d.transportRecord) d.transportRecord = {} as any;
                        (d.transportRecord as any).loadStatusNote = newNote;
                      });
                    }}
                    direction="column"
                    colorScheme="emerald"
                  />
                </div>
              );
            }
            if (!val) {
              return <span className="text-sm">-</span>;
            }
            return (
              <span className="text-sm">
                {val === "Khác" && note ? `Khác (${note})` : val}
              </span>
            );
          },
          size: 145,
        },
        // 2026-12-04 (chủ dự án): bỏ Số thẻ lương / Người nhập chuyến; thêm Nơi nhận tải + Tầng nhận tải (2 ô cũng phải khớp)
        {
          id: "transReceivingPoint",
          meta: { headerTitle: "Vận tải – Nơi nhận tải" },
          header: () => <FilterHeader id="transReceivingPoint" label="Nơi nhận tải" />,
          cell: ({ row }) => <ReceivingCell meta={meta()} item={row.original} side="t" field="receivingPointName" />,
          size: 130,
        },
        {
          id: "transReceivingFloor",
          meta: { headerTitle: "Vận tải – Tầng nhận tải" },
          header: () => <FilterHeader id="transReceivingFloor" label="Tầng nhận tải" />,
          cell: ({ row }) => <ReceivingCell meta={meta()} item={row.original} side="t" field="receivingFloor" />,
          size: 100,
        },
        // 2026-12-05 (chủ dự án: "thêm cho tôi cột người nhập chuyến ở 2 nhóm vận tải và khai thác") — tài khoản đã tạo chuyến, chỉ xem
        {
          id: "transEnteredBy",
          meta: { headerTitle: "Vận tải – Người nhập chuyến" },
          header: () => <FilterHeader id="transEnteredBy" label="Người nhập chuyến" />,
          cell: ({ row }) => <span className="whitespace-nowrap">{row.original.transportRecord?.enteredBy || "-"}</span>,
          size: 160,
        },
      ],
    },

    // 3. SỐ LIỆU BÁO CHUYẾN (KHAI THÁC) (5 cols)
    {
      id: "group_mining_data",
      header: "BÁO CHUYẾN KHAI THÁC",
      columns: [
        {
          id: "miningCargo",
          meta: { headerTitle: "Khai thác – Loại hàng" },
          header: () => <FilterHeader id="miningCargo" label="Loại hàng" />,
          cell: ({ row }) => {
            const {
              getDirtyRow,
              currentRole,
              canEditRecord,
              setDirtyField,
              availableMaterials,
            } = meta();
            const dirtyItem = getDirtyRow(row.original);
            const val = dirtyItem.miningRecord?.material || "-";
            const editableMining =
              meta().canEdit(row.original, "m");
            if (editableMining) {
              return (
                <ComboboxInput
                  value={val === "-" ? "" : val}
                  onChange={(newMaterial) => {
                    setDirtyField(row.original, (d) => {
                      if (!d.miningRecord) d.miningRecord = {} as any;
                      d.miningRecord!.material = newMaterial;
                    });
                  }}
                  options={availableMaterials}
                  className="h-7 text-xs w-full min-w-[100px]"
                />
              );
            }
            const shownM = sideCode(row.original, "m", "cargo") || val; // hiện MÃ (2026-12-05)
            if (currentRole === "ROLE_MINING" && !canEditRecord(row.original)) {
              return (
                <span
                  className="text-gray-400 text-sm italic"
                  title="Không thuộc đơn vị của bạn"
                >
                  {shownM}
                </span>
              );
            }
            return <span className="text-sm">{shownM}</span>;
          },
          size: 125,
        },
        {
          id: "miningTrips",
          meta: { headerTitle: "Khai thác – Số chuyến" },
          header: () => <FilterHeader id="miningTrips" label="Số chuyến" />,
          cell: ({ row }) => {
            const { getDirtyRow, setDirtyField } =
              meta();
            const editableMiningTrips =
              meta().canEdit(row.original, "m");
            if (editableMiningTrips) {
              const dirtyItem = getDirtyRow(row.original);
              const trips = dirtyItem.miningRecord?.tripCount ?? 0;
              return (
                <Input
                  type="number"
                  min={1}
                  value={trips}
                  onChange={(e) => {
                    setDirtyField(row.original, (d) => {
                      if (!d.miningRecord) d.miningRecord = {} as any;
                      d.miningRecord!.tripCount = Number(e.target.value);
                    });
                  }}
                  className="h-7 text-xs w-16 text-center bg-white dark:bg-gray-900 border-gray-300 dark:border-gray-700"
                />
              );
            }
            return <span>{row.original.miningRecord?.tripCount ?? "-"}</span>;
          },
          size: 85,
        },
        {
          id: "miningLoadStatus",
          meta: { headerTitle: "Khai thác – Roda" },
          header: () => <FilterHeader id="miningLoadStatus" label="Roda" />,
          cell: ({ row }) => {
            const { getDirtyRow, setDirtyField } =
              meta();
            const dirtyItem = getDirtyRow(row.original);
            const val = dirtyItem.miningRecord?.loadStatus;
            const note = (dirtyItem.miningRecord as any)?.loadStatusNote || "";
            const hasRecord = Boolean(dirtyItem.miningRecord);
            const editableMining =
              meta().canEdit(row.original, "m") &&
              hasRecord;
            if (editableMining) {
              return (
                <div className="min-w-[135px] text-left">
                  <LoadStatusRadioGroup
                    value={val || "Đủ tải"}
                    note={note}
                    onChange={(newVal, newNote) => {
                      setDirtyField(row.original, (d) => {
                        if (!d.miningRecord) d.miningRecord = {} as any;
                        d.miningRecord!.loadStatus = newVal;
                        (d.miningRecord as any).loadStatusNote = newNote;
                      });
                    }}
                    onNoteChange={(newNote) => {
                      setDirtyField(row.original, (d) => {
                        if (!d.miningRecord) d.miningRecord = {} as any;
                        (d.miningRecord as any).loadStatusNote = newNote;
                      });
                    }}
                    direction="column"
                    colorScheme="sky"
                  />
                </div>
              );
            }
            if (!val) {
              return <span className="text-sm">-</span>;
            }
            return (
              <span className="text-sm">
                {val === "Khác" && note ? `Khác (${note})` : val}
              </span>
            );
          },
          size: 145,
        },
        // 2026-12-04 (chủ dự án): bỏ Số thẻ lương / Người nhập chuyến; thêm Nơi nhận tải (Vỉa xúc) + Tầng nhận tải (= Tầng xúc)
        {
          id: "miningReceivingPoint",
          meta: { headerTitle: "Khai thác – Nơi nhận tải" },
          header: () => <FilterHeader id="miningReceivingPoint" label="Nơi nhận tải" />,
          cell: ({ row }) => <ReceivingCell meta={meta()} item={row.original} side="m" field="receivingPointName" />,
          size: 130,
        },
        {
          id: "miningReceivingFloor",
          meta: { headerTitle: "Khai thác – Tầng nhận tải" },
          header: () => <FilterHeader id="miningReceivingFloor" label="Tầng nhận tải" />,
          cell: ({ row }) => <ReceivingCell meta={meta()} item={row.original} side="m" field="receivingFloor" />,
          size: 100,
        },
        {
          id: "miningEnteredBy",
          meta: { headerTitle: "Khai thác – Người nhập chuyến" },
          header: () => <FilterHeader id="miningEnteredBy" label="Người nhập chuyến" />,
          cell: ({ row }) => <span className="whitespace-nowrap">{row.original.miningRecord?.enteredBy || "-"}</span>,
          size: 160,
        },
      ],
    },

    // 4. KẾT QUẢ ĐỐI CHIẾU (2 cols)
    {
      id: "group_reconciliation_result",
      header: "KẾT QUẢ",
      columns: [
        // 2026-12-04 (chủ dự án: "Cột Kết quả, hiện tick hay lỗi là được, không cần tách 2 cột thế"): MỘT cột — tick xanh =
        // khớp / đã tính sản lượng, tam giác vàng = sai lệch, "?" tím = ghép cặp không chắc chắn
        {
          id: "result",
          meta: { headerTitle: "Kết quả" },
          header: "Kết quả",
          cell: ({ row }) => {
            const bRow = row.original.backendRow;
            const hasHistory =
              bRow?.transportHistoryAvailable || bRow?.excavationHistoryAvailable;
            // Dòng đã duyệt thì coi như đã chốt xong: hiện dấu tích xanh thay
            // cho cảnh báo lệch — thống kê viên đã xem và chấp nhận số liệu,
            // để nguyên tam giác vàng sẽ gây hiểu nhầm là còn việc phải xử lý.
            // Chốt 2026-09-09.
            const isApproved =
              row.original.reconciliationStatus === "APPROVED";
            // Cặp ghép KHÔNG xác định rõ ràng (nhiều chuyến cùng khoá, không
            // đúng 1 chuyến khớp nội dung) — backend đã chặn duyệt/yêu cầu
            // sửa cho cặp này, FE phải cảnh báo RIÊNG (khác hẳn tam giác "sai
            // lệch" thường — đây không phải lỗi số liệu mà là không chắc
            // chắn đúng cặp). Quality Gate lượt 4 của Codex, 2026-09-15.
            // nhóm khớp TỔNG thì không cảnh báo "ghép không chắc" nữa — đã so được ở mức nhóm (2026-12-04)
            const isAmbiguous = !!bRow?.pairingAmbiguous && !isApproved && !meta().isGroupMatched(row.original);
            return (
              <div className="flex items-center justify-center gap-1">
                {isAmbiguous ? (
                  <div
                    className="w-5 h-5 rounded-full bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300 flex items-center justify-center"
                    title="Ghép cặp không chắc chắn — nhiều chuyến cùng ngày/ca/xe/máy xúc, không đúng 1 chuyến khớp nội dung. Không thể duyệt/yêu cầu sửa cho tới khi làm rõ dữ liệu."
                  >
                    <span className="text-[11px] font-bold leading-none">?</span>
                  </div>
                ) : isApproved ? (
                  <div
                    className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 flex items-center justify-center"
                    title="Khớp — đã tính sản lượng"
                  >
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                  </div>
                ) : !meta().isMatched(row.original) && meta().isGroupMatched(row.original) ? (
                  // 2026-12-04: nhóm khớp TỔNG (vd VT 2+4+3 = KT 9) — tick gợi ý, người dùng tự tick dòng rồi bấm Duyệt
                  <div
                    className="w-5 h-5 rounded-full bg-teal-100 text-teal-700 ring-1 ring-teal-400 dark:bg-teal-950 dark:text-teal-300 flex items-center justify-center"
                    title="Khớp TỔNG nhóm (cùng ngày, ca, xe, máy xúc): tổng số chuyến hai bên bằng nhau, Loại hàng / Roda / Nơi nhận tải / Tầng nhận tải trùng nhau — hệ thống tự duyệt"
                  >
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                  </div>
                ) : !meta().isMatched(row.original) ? (
                  <div className="w-5 h-5 rounded-full bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400 flex items-center justify-center" title="Sai lệch / thiếu một bên">
                    <AlertTriangle className="w-3.5 h-3.5 fill-amber-500 text-amber-100" />
                  </div>
                ) : (
                  <div className="w-5 h-5 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-400 flex items-center justify-center" title="Khớp">
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                  </div>
                )}
                {hasHistory && (
                  <ReconciliationHistoryPopover
                    transportReportTripId={bRow?.transportReportTripId}
                    excavationReportTripId={bRow?.excavationReportTripId}
                  />
                )}
              </div>
            );
          },
          size: 90,
        },
      ],
    },

    // 5. CHỈNH SỬA (2026-12-04, chủ dự án: "bỏ cột Thao tác/Trạng thái, thay bằng cột Chỉnh sửa cho phép người dùng chỉnh sửa
    // dòng sai lệch và lưu kết quả ngược lại"): dòng SAI LỆCH có nút Sửa → các ô của bên mình có quyền Sửa (Nhập liệu Vận tải /
    // Khai thác) mở ra sửa: Loại hàng, Số chuyến, Roda, Nơi nhận tải, Tầng nhận tải → Lưu ghi ngược về chuyến gốc ở Nhập liệu,
    // máy chủ so lại; khớp đủ 5 ô thì tự chuyển Khớp. Dòng đã khớp không cần sửa ở đây.
    {
      id: "group_edit",
      header: "THAO TÁC",
      columns: [
        {
          id: "editAction",
          meta: { headerTitle: "Chỉnh sửa" },
          header: "Chỉnh sửa",
          cell: ({ row }) => {
            const m = meta();
            const item = row.original;
            if (m.isEditing(item)) {
              return (
                <div className="flex items-center justify-center gap-1.5">
                  <Button
                    size="sm"
                    onClick={() => void m.saveEdit(item)}
                    className="h-7 px-3 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold gap-1 rounded-lg"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Lưu
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => m.cancelEdit(item)}
                    className="h-7 px-2 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg"
                    title="Hủy thay đổi"
                  >
                    <X className="w-3.5 h-3.5" />
                  </Button>
                </div>
              );
            }
            // 2026-12-05 (chủ dự án: "cho phép chỉnh sửa đã chuyến đã khớp số"): dòng đã khớp / đã duyệt vẫn hiện trạng thái
            // VÀ có nút Sửa — lưu thì máy chủ mở lại cặp (hoặc cả nhóm khớp tổng) để so và tự duyệt lại
            const khop = item.reconciliationStatus === "APPROVED" || m.isMatched(item);
            const statusTag = khop ? (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                <Check className="w-3.5 h-3.5" /> {item.reconciliationStatus === "APPROVED" ? "Đã duyệt" : "Khớp"}
              </span>
            ) : null;
            if (khop && !m.canEditAnySide(item)) return statusTag;
            const sup = khop ? null : m.supplementSide(item);
            const supBtn = sup ? (
              <Button
                size="sm"
                onClick={() => m.startSupplement(item)}
                className="h-7 px-2 text-xs font-semibold gap-0.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white"
                title={`Bổ sung chuyến ${sup === "t" ? "Vận tải" : "Khai thác"} còn thiếu — ghi thẳng vào Nhập liệu ${sup === "t" ? "Vận tải" : "Khai thác"}`}
              >
                <Plus className="w-3.5 h-3.5" />
                {sup === "t" ? "VT" : "KT"}
              </Button>
            ) : null;
            if (!m.canEditAnySide(item)) {
              return supBtn ?? <span className="text-xs text-gray-400" title="Bạn không có quyền Sửa ở Nhập liệu Vận tải / Khai thác">-</span>;
            }
            return (
              <div className="flex items-center justify-center gap-1.5">
              {statusTag}
              {supBtn}
              <Button
                size="sm"
                variant="outline"
                onClick={() => m.startEdit(item)}
                title={khop ? "Sửa số liệu dòng đã khớp — lưu xong hệ thống so lại và tự duyệt lại nếu vẫn khớp" : "Sửa số liệu dòng này"}
                className="h-7 px-2 rounded-lg border-amber-400 text-amber-700 hover:bg-amber-50 dark:text-amber-300 dark:hover:bg-amber-950/40"
              >
                {/* 2026-12-04 (chủ dự án: "bút Sửa để icon bút là được"): chỉ biểu tượng bút */}
                <Pencil className="w-3.5 h-3.5" />
              </Button>
              </div>
            );
          },
          size: 130,
        },
      ],
    },
  ];
}
