import RowsPerPage, { PageArrows } from "@/components/table/RowsPerPage";
import React, { useState, useMemo, useRef, useCallback } from "react";
import type {
  ReconciliationItem,
  DepartmentTarget,
} from "@/modules/dataentry/types/thong-ke";
import {
  flexRender,
  getCoreRowModel,
  getPaginationRowModel,
  useReactTable,
} from "@tanstack/react-table";
import type { Column, ColumnDef } from "@tanstack/react-table";
import { fillHeight } from "@/components/table/fillHeight";
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "sonner";
import { useRoleStore } from "@/stores/useRoleStore";
import { RequestChangeModal } from "./RequestChangeModal";
import { SupplementTripModal } from "./SupplementTripModal";
import { useSupplementTripMutation } from "../services/reconciliation.service";
import { loadStatusToLevel } from "@/modules/dataentry/shared/constants";
import { COMMON_SUB_FIELDS } from "../columns/reconciliationColumns";
import { computeCommonSpans } from "../columns/reconSpans";
import { groupMatchedIds } from "../columns/reconGroupMatch";
import { useAuth } from "@/auth/useAuth";
import { useMasterData } from "@/modules/dataentry/hooks/useMasterData";
import { nameValueCodeOptions } from "@/modules/dataentry/shared/smartEntryLogic";
import type { ComboboxOption } from "@/components/ui/combobox-input";
import {
  createReconciliationColumns,
  type ReconciliationColumnsMeta,
} from "../columns";
import { useTanstackLayout } from "@/components/table/useTanstackLayout";
import { TanstackColumnToggle, usePersistentColumnVisibility } from "@/components/table/ColumnVisibilityPopover";

interface ReconciliationComparisonTablesProps {
  items: ReconciliationItem[];
  onDeleteItem?: (id: string) => void;
  onUpdateItem?: (updatedItem: ReconciliationItem) => void;
  onRequestChangeSubmit?: (
    rowId: string,
    note: string,
    target: DepartmentTarget,
  ) => void;
  onApproveItem?: (rowId: string) => void;
  onResubmitItem?: (rowId: string) => void;
  rowSelection?: Record<string, boolean>;
  onRowSelectionChange?: React.Dispatch<
    React.SetStateAction<Record<string, boolean>>
  >;
}

/** * Vùng màu của bảng Đối chiếu (để phân biệt nhanh khi nhìn): Thông tin chung (xanh dương đậm) · Số liệu báo chuyến Vận tải (xanh lá) · * Số liệu báo chuyến Khai thác (xanh da trời) · Kết quả đối chiếu (tím) · Thao tác/Trạng thái (xám xanh). Màu dòng theo trạng thái * (đỏ/vàng/đã chọn) vẫn thắng màu vùng — xem tk-skin.css (`.tks-recon`). */const zoneOf = (id: string): string => {  if (id === "group_transport_data" || id.startsWith("trans")) return "transport";  if (id === "group_mining_data" || id.startsWith("mining")) return "mining";  if (id === "group_reconciliation_result" || id === "result" || id === "matched" || id === "mismatched") return "result";  if (id === "group_workflow_action" || id === "workflowAction" || id === "actions" || id === "group_edit" || id === "editAction") return "action";  return "common";};
export const ReconciliationComparisonTables: React.FC<
  ReconciliationComparisonTablesProps
> = ({
  items,
  onDeleteItem,
  onUpdateItem,
  onRequestChangeSubmit,
  onApproveItem,
  onResubmitItem,
  rowSelection: propRowSelection,
  onRowSelectionChange: propOnRowSelectionChange,
}) => {
  const currentRole = useRoleStore((state) => state.currentRole);
  const { user } = useAuth();
  const userDepartmentId = user?.departmentId ?? null;

  const masterData = useMasterData();
  const {
    cargoTypeValues = [],
    materialValues = [],
    operatorOptions = [],
    getOperatorDetails,
  } = masterData;

  // 2026-12-05 (chủ dự án: "combo box hiện mã-tên để chọn, sau khi chọn thì hiện mã trong ô"): giá trị lưu vẫn là TÊN,
  // danh sách "mã - tên", ô hiện mã (xem nameValueCodeOptions)
  const rawCargoTypes = masterData.rawCargoTypes;
  const availableCargoTypes = useMemo<(string | ComboboxOption)[]>(() => {
    return rawCargoTypes.length
      ? nameValueCodeOptions(rawCargoTypes)
      : cargoTypeValues.length
        ? cargoTypeValues
        : ["Than", "Đá mi bụi", "Đá 2x4", "Đá 4x6", "Đất"];
  }, [rawCargoTypes, cargoTypeValues]);

  // danh mục Vật liệu không có mã → giữ tên; chưa có Vật liệu thì dùng Chủng loại hàng ("mã - tên" như trên)
  const availableMaterials = useMemo(() => {
    return materialValues.length ? materialValues : availableCargoTypes;
  }, [materialValues, availableCargoTypes]);

  // ─── Local dirty edits per row ─────────────────────────────────────────
  const [dirtyRows, setDirtyRows] = useState<Map<string, ReconciliationItem>>(
    new Map(),
  );

  const dirtyRowsRef = useRef(dirtyRows);
  dirtyRowsRef.current = dirtyRows;

  const getDirtyRow = useCallback(
    (item: ReconciliationItem): ReconciliationItem =>
      dirtyRowsRef.current.get(item.id) ?? item,
    [],
  );

  const setDirtyField = useCallback(
    (
      item: ReconciliationItem,
      updater: (draft: ReconciliationItem) => void,
    ) => {
      setDirtyRows((prev) => {
        const next = new Map(prev);
        const current = next.get(item.id) ?? { ...item };
        const draft = JSON.parse(JSON.stringify(current)) as ReconciliationItem;
        updater(draft);
        next.set(item.id, draft);
        return next;
      });
    },
    [],
  );

  const clearDirtyRow = useCallback((id: string) => {
    setDirtyRows((prev) => {
      const next = new Map(prev);
      next.delete(id);
      return next;
    });
  }, []);

  const canEditRecord = useCallback(
    (item: ReconciliationItem): boolean => {
      if (userDepartmentId === null || userDepartmentId === undefined)
        return true;
      if (currentRole === "ROLE_TRANSPORT") {
        const recDeptId = item.transportRecord?.departmentId;
        if (recDeptId === undefined || recDeptId === null) return true;
        return recDeptId === userDepartmentId;
      }
      if (currentRole === "ROLE_MINING") {
        const recDeptId = item.miningRecord?.departmentId;
        if (recDeptId === undefined || recDeptId === null) return true;
        return recDeptId === userDepartmentId;
      }
      return true;
    },
    [currentRole, userDepartmentId],
  );
  // canEditRecord đổi reference khi role/departmentId đổi — không sao, vì nó
  // chỉ được ĐỌC qua metaRef, không còn nằm trong dependency của columns.

  // ─── Cột Chỉnh sửa (2026-12-04): dòng nào đang ở chế độ sửa; quyền sửa theo quyền Sửa ở Nhập liệu từng bên ───
  const [editingIds, setEditingIds] = useState<Set<string>>(new Set());
  const perms = user?.permissions ?? {};
  const canEditSide = (side: "t" | "m") => Boolean(perms[side === "t" ? "transport-reports" : "excavation-reports"]?.u);
  const isEditing = (item: ReconciliationItem) => editingIds.has(item.id);
  // ─── Bổ sung chuyến bên còn thiếu NGAY TRÊN DÒNG (2026-12-04, chủ dự án: "bổ sung thì cho chọn thẳng vào bảng luôn thay vì
  // popup nhé"): bấm +VT/+KT → các ô của bên còn thiếu mở ra (điền sẵn theo bên đã báo), Lưu ở cột Chỉnh sửa → máy chủ tạo
  // chuyến thật ở Nhập liệu bên đó. Popup chỉ còn dùng khi xe chưa có phiếu Vận tải trong ca (cần chọn Thẻ lương lái xe).
  const [supplementing, setSupplementing] = useState<Map<string, "t" | "m">>(new Map());
  const [supplement, setSupplement] = useState<{ item: ReconciliationItem; side: "t" | "m" } | null>(null);
  const supplementMutation = useSupplementTripMutation();
  const canEdit = (item: ReconciliationItem, side: "t" | "m") => {
    if (!isEditing(item)) return false;
    const sup = supplementing.get(item.id);
    if (sup) return sup === side; // đang bổ sung: chỉ mở ô của bên được bổ sung
    return canEditSide(side) && Boolean(side === "t" ? item.transportRecord : item.miningRecord);
  };
  const canEditAnySide = (item: ReconciliationItem) =>
    (canEditSide("t") && Boolean(item.transportRecord)) || (canEditSide("m") && Boolean(item.miningRecord));
  const stopEdit = (id: string) => {
    setEditingIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    setSupplementing((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Map(prev);
      next.delete(id);
      return next;
    });
  };
  const startEdit = (item: ReconciliationItem) => setEditingIds((prev) => new Set(prev).add(item.id));
  const cancelEdit = (item: ReconciliationItem) => {
    clearDirtyRow(item.id);
    stopEdit(item.id);
  };
  const supplementSide = (item: ReconciliationItem): "t" | "m" | null => {
    if ((item.backendRow as { merged?: boolean } | undefined)?.merged) return null;
    if (item.transportRecord && !item.miningRecord && perms["excavation-reports"]?.c) return "m";
    if (item.miningRecord && !item.transportRecord && perms["transport-reports"]?.c) return "t";
    return null;
  };
  const startSupplement = (item: ReconciliationItem) => {
    const side = supplementSide(item);
    if (!side) return;
    // điền sẵn ô bên còn thiếu theo số liệu bên đã báo
    setDirtyField(item, (d) => {
      const src = (side === "m" ? d.transportRecord : d.miningRecord) as Record<string, unknown> | undefined;
      const base = {
        tripCount: src?.tripCount,
        loadStatus: src?.loadStatus,
        loadStatusNote: src?.loadStatusNote,
        receivingPointName: src?.receivingPointName,
        receivingFloor: src?.receivingFloor,
      };
      if (side === "m") d.miningRecord = { ...base, material: src?.cargoType } as unknown as typeof d.miningRecord;
      else d.transportRecord = { ...base, cargoType: src?.material } as unknown as typeof d.transportRecord;
    });
    setSupplementing((prev) => new Map(prev).set(item.id, side));
    startEdit(item);
  };
  const saveSupplement = async (item: ReconciliationItem, side: "t" | "m") => {
    const dirty = dirtyRowsRef.current.get(item.id) ?? item;
    const rec = (side === "m" ? dirty.miningRecord : dirty.transportRecord) as Record<string, unknown> | undefined;
    const b = (item.backendRow ?? {}) as { transportReportTripId?: number; excavationReportTripId?: number };
    const cargoName = String((side === "m" ? rec?.material : rec?.cargoType) ?? "");
    const cargo = (masterData.rawCargoTypes as { id: number; name?: string }[] | undefined)?.find((c) => c.name === cargoName);
    const pointName = String(rec?.receivingPointName ?? "");
    const point = (masterData.rawReceivingPoints as { id: number; name?: string; code?: string }[] | undefined)?.find(
      (p) => p.name === pointName || p.code === pointName,
    );
    const trips = Number(rec?.tripCount);
    if (!Number.isInteger(trips) || trips < 1) {
      toast.error("Số chuyến phải là số nguyên ≥ 1");
      return;
    }
    const lv = loadStatusToLevel(rec?.loadStatus as string | undefined, rec?.loadStatusNote as string | undefined);
    try {
      await supplementMutation.mutateAsync({
        sourceTransportTripId: side === "m" ? b.transportReportTripId : undefined,
        sourceExcavationTripId: side === "t" ? b.excavationReportTripId : undefined,
        cargoTypeId: cargo ? Number(cargo.id) : undefined,
        tripCount: trips,
        loadLevelType: lv.loadLevelType,
        loadLevelCustomValue: lv.loadLevelCustomValue ?? undefined,
        receivingPointId: point ? Number(point.id) : undefined,
        receivingFloor: String(rec?.receivingFloor ?? "").trim() || undefined,
      });
      toast.success(`Đã bổ sung chuyến vào Nhập liệu ${side === "t" ? "Vận tải" : "Khai thác"}`);
      clearDirtyRow(item.id);
      stopEdit(item.id);
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } }; message?: string };
      const msg = e.response?.data?.message || e.message || "lỗi không rõ";
      if (/Thẻ lương/i.test(msg)) {
        // xe chưa có phiếu Vận tải trong ca → cần chọn lái xe: mở form đầy đủ (điền sẵn)
        toast.info(msg);
        setSupplement({ item, side });
        return;
      }
      toast.error(`Bổ sung thất bại: ${msg}`);
    }
  };
  const saveEdit = async (item: ReconciliationItem) => {
    const sup = supplementing.get(item.id);
    if (sup) return saveSupplement(item, sup);
    const dirty = dirtyRowsRef.current.get(item.id);
    if (dirty) await onUpdateItem?.(dirty);
    clearDirtyRow(item.id);
    stopEdit(item.id);
  };
  const rawReceivingPoints = masterData.rawReceivingPoints;
  const receivingPointOptions = useMemo(() => nameValueCodeOptions(rawReceivingPoints ?? []), [rawReceivingPoints]);

  const [internalRowSelection, setInternalRowSelection] = useState<
    Record<string, boolean>
  >({});
  const rowSelection = propRowSelection ?? internalRowSelection;
  const setRowSelection = propOnRowSelectionChange ?? setInternalRowSelection;

  const [requestModalItem, setRequestModalItem] =
    useState<ReconciliationItem | null>(null);

  const isMatched = useCallback((item: ReconciliationItem) => {
    const t = item.transportRecord;
    const m = item.miningRecord;
    if (!t || !m) return false;
    // Dùng ĐÚNG kết quả "khớp" máy chủ tính (Loại hàng + Số chuyến + Roda; 2026-11-27 bỏ so Số thẻ lương) — cùng ReconciliationPage.isMatchedItem
    const backendMatched = (item as { backendRow?: { matched?: boolean } }).backendRow?.matched;
    if (typeof backendMatched === "boolean") return backendMatched;
    const sameTrips = (t.tripCount ?? 0) === (m.tripCount ?? 0);
    const sameCargo =
      (t.cargoType || "").trim().toLowerCase() ===
      (m.material || "").trim().toLowerCase();
    return sameTrips && sameCargo;
  }, []);

  // ─── Sync Scroll Refs ───────────────────────────────────────────────────
  const headerScrollRef = useRef<HTMLDivElement | null>(null);
  const cellScrollRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const syncScroll = useCallback((source: HTMLDivElement) => {
    const left = source.scrollLeft;
    if (headerScrollRef.current && headerScrollRef.current !== source) {
      headerScrollRef.current.scrollLeft = left;
    }
    cellScrollRefs.current.forEach((el) => {
      if (el && el !== source) el.scrollLeft = left;
    });
  }, []);

  const onHeaderScroll = useCallback(
    (e: React.UIEvent<HTMLDivElement>) => syncScroll(e.currentTarget),
    [syncScroll],
  );
  const onCellScroll = useCallback(
    (e: React.UIEvent<HTMLDivElement>) => syncScroll(e.currentTarget),
    [syncScroll],
  );

  // ─── Drag to scroll ─────────────────────────────────────────────────────
  const dragState = useRef<{
    el: HTMLDivElement;
    startX: number;
    startScrollLeft: number;
  } | null>(null);

  const onMouseDown = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (
      target.tagName.toLowerCase() === "input" ||
      target.tagName.toLowerCase() === "button" ||
      target.closest("button") ||
      target.closest("input") ||
      target.getAttribute("role") === "checkbox" ||
      target.closest("[role='checkbox']")
    ) {
      return;
    }

    const el = e.currentTarget;
    dragState.current = {
      el,
      startX: e.clientX,
      startScrollLeft: el.scrollLeft,
    };
    el.style.cursor = "grabbing";
  }, []);

  const onMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!dragState.current) return;
      const dx = e.clientX - dragState.current.startX;
      dragState.current.el.scrollLeft = dragState.current.startScrollLeft - dx;
      syncScroll(dragState.current.el);
    },
    [syncScroll],
  );

  const onMouseUp = useCallback(() => {
    if (!dragState.current) return;
    dragState.current.el.style.cursor = "grab";
    dragState.current = null;
  }, []);

  // dragProps là object literal -> nếu để trong dependency của columns nó
  // sẽ luôn "mới" mỗi render. Giờ nó chỉ sống trong metaRef.
  const dragProps = useMemo(
    () => ({
      onMouseDown,
      onMouseMove,
      onMouseUp,
      onMouseLeave: onMouseUp,
    }),
    [onMouseDown, onMouseMove, onMouseUp],
  );

  // ─── metaRef: nơi DUY NHẤT chứa các giá trị "hay đổi" mà cell cần đọc ───
  // Cập nhật ngay trong thân render (không cần useEffect) nên luôn là giá
  // trị mới nhất tại thời điểm React gọi cell() để vẽ lại UI.
  // Nhóm khớp TỔNG trên toàn bộ dòng đang lọc (không chỉ trang hiện tại) — tick gợi ý ở cột Kết quả (2026-12-04)
  const groupMatched = useMemo(() => groupMatchedIds(items), [items]);
  const metaRef = useRef<ReconciliationColumnsMeta>(null as any);
  metaRef.current = {
    currentRole,
    canEditRecord,
    getDirtyRow,
    setDirtyField,
    clearDirtyRow,
    dirtyRowsRef,
    isMatched,
    onDeleteItem,
    onUpdateItem,
    onApproveItem,
    onResubmitItem,
    setRequestModalItem,
    availableCargoTypes,
    availableMaterials,
    operatorOptions,
    getOperatorDetails,
    headerScrollRef,
    cellScrollRefs,
    onHeaderScroll,
    onCellScroll,
    dragProps,
    canEdit,
    isEditing,
    canEditAnySide,
    startEdit,
    cancelEdit,
    saveEdit,
    receivingPointOptions,
    supplementSide,
    startSupplement,
    isGroupMatched: (item: ReconciliationItem) => groupMatched.has(item.id),
  };

  // ─── Column Definitions ─────────────────────────────────────────────────
  // QUAN TRỌNG: deps = [] — columns chỉ được tạo ĐÚNG 1 LẦN cho vòng đời của
  // component. Mọi dữ liệu động (role, dirty state, master data, callbacks)
  // được đọc qua metaRef bên trong từng cell tại thời điểm render, không làm
  // đổi reference của `columns`. Nhờ vậy react-table/flexRender không bao
  // giờ coi cell là "component khác" -> input không bị unmount -> không còn
  // mất focus / nhảy sang ô khác khi gõ.
  const columns = useMemo<ColumnDef<ReconciliationItem>[]>(
    () => createReconciliationColumns(metaRef),
    [currentRole],
  );

  // ─── 2026-12-04: độ rộng (kéo mép tiêu đề / nút Hiển thị bảng) + ẩn hiện cột — lưu ở trình duyệt, GIỐNG các bảng khác.
  // (Kéo thả tiêu đề đổi chỗ cột đã BỎ cùng ngày — chủ dự án: "khi kéo thả bảng cứ bị giật giật, bỏ cái bàn tay kéo kéo đi",
  // "bạn làm giống các bảng khác ấy"; thứ tự đã lưu ở khoá tk.recon.columnOrder.v1 không còn được dùng.)
  // 2026-12-04 (chủ dự án: "cho cột nó co ngắn lại là được"): cột kéo hẹp được tới 40px (chữ tiêu đề dài tự "…", rê chuột xem đủ)
  const layout = useTanstackLayout("reconciliation", { minWidth: 40 });
  const [columnVisibility, setColumnVisibility] = usePersistentColumnVisibility("tk.recon.columns.v1");

  const table = useReactTable({
    data: items,
    columns,
    getRowId: (row) => row.id,
    state: { rowSelection, columnSizing: layout.columnSizing, columnVisibility },
    initialState: { pagination: { pageSize: 15 } },
    onRowSelectionChange: setRowSelection,
    onColumnSizingChange: layout.setColumnSizing,
    onColumnVisibilityChange: setColumnVisibility,
    enableColumnResizing: true,
    columnResizeMode: "onChange",
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });

  // Gán các hàm chọn tất cả vào metaRef sau khi khởi tạo table
  // Gom nhóm Thông tin chung trên TRANG đang xem (dòng đã xếp theo Số xe → Ngày → Ca → Máy xúc ở trang Đối chiếu)
  const pageRows = table.getRowModel().rows;
  const pageSpans = computeCommonSpans(
    pageRows.map((r) => r.original),
    (it) => {
      const k = it.commonKey;
      return [k.year, k.month, k.day, k.shift, k.vehicleNo, (it.backendRow as { excavatorName?: string } | undefined)?.excavatorName ?? ""].join("|");
    },
    (it, colId) => String(COMMON_SUB_FIELDS.find((f) => f.id === colId)?.render(it) ?? ""),
  );

  metaRef.current.isAllSelected = table.getIsAllRowsSelected();
  metaRef.current.isSomeSelected = table.getIsSomeRowsSelected();
  metaRef.current.onToggleSelectAll = (checked: boolean) =>
    table.toggleAllRowsSelected(checked);

  // ─── 2026-12-05: hai khung Thông tin chung | phần còn lại (xem ghi chú ở JSX) ───
  const inPart = (col: Column<ReconciliationItem, unknown>, part: "left" | "right") => {
    let top = col;
    while (top.parent) top = top.parent;
    return (top.id === "group_common_info") === (part === "left");
  };
  const partLeaves = (part: "left" | "right") => table.getVisibleLeafColumns().filter((c) => inPart(c, part));
  const commonGroupHeader = table.getHeaderGroups()[0]?.headers.find((h) => h.column.id === "group_common_info");
  const leftPaneRef = useRef<HTMLDivElement>(null);
  const rightPaneRef = useRef<HTMLDivElement>(null);
  const [paneMax, setPaneMax] = useState<number | undefined>(undefined);
  // Cuộn dọc khung này → khung kia theo (gán scrollTop bằng nhau thì sự kiện ngược lại không đổi gì nên không lặp)
  const onLeftScroll = () => {
    const l = leftPaneRef.current, r = rightPaneRef.current;
    if (l && r && r.scrollTop !== l.scrollTop) r.scrollTop = l.scrollTop;
  };
  const onRightScroll = () => {
    const l = leftPaneRef.current, r = rightPaneRef.current;
    if (l && r && l.scrollTop !== r.scrollTop) l.scrollTop = r.scrollTop;
  };
  /** Đồng bộ chiều cao TỪNG DÒNG (tiêu đề + thân) hai bảng; nhiều hơn 15 dòng thì khung kéo tới đáy màn hình. */
  const syncPanes = useCallback(() => {
    const lp = leftPaneRef.current, rp = rightPaneRef.current;
    const L = lp?.querySelector<HTMLElement>(":scope > table"), R = rp?.querySelector<HTMLElement>(":scope > table");
    if (!lp || !rp || !L || !R) return;
    const sel = ":scope > thead > tr, :scope > tbody > tr";
    const lr = Array.from(L.querySelectorAll<HTMLElement>(sel));
    const rr = Array.from(R.querySelectorAll<HTMLElement>(sel));
    if (lr.length === rr.length) {
      lr.forEach((tr, i) => { tr.style.height = ""; rr[i].style.height = ""; });
      const hs = lr.map((tr, i) => Math.max(tr.getBoundingClientRect().height, rr[i].getBoundingClientRect().height));
      lr.forEach((tr, i) => { tr.style.height = rr[i].style.height = `${hs[i]}px`; });
    }
    const body = Array.from(R.querySelectorAll<HTMLElement>(":scope > tbody > tr"));
    if (body.length <= 15) return setPaneMax((v) => (v === undefined ? v : undefined));
    let h = R.querySelector<HTMLElement>(":scope > thead")?.offsetHeight ?? 0;
    for (let i = 0; i < 15; i++) h += body[i].offsetHeight;
    const next = fillHeight(rp, h + 18); // 18 = thanh cuộn ngang + viền
    setPaneMax((v) => (v === next ? v : next));
  }, []);
  React.useLayoutEffect(() => {
    syncPanes();
  });
  React.useEffect(() => {
    const tables = [leftPaneRef.current, rightPaneRef.current].map((p) => p?.querySelector(":scope > table")).filter(Boolean) as Element[];
    const ro = new ResizeObserver(() => syncPanes());
    tables.forEach((t) => ro.observe(t));
    window.addEventListener("resize", syncPanes);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", syncPanes);
    };
  });

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-end gap-2">
        <span className="mr-auto text-xs text-gray-500">Kéo mép phải tiêu đề cột để đổi độ rộng · tick các dòng cùng xe rồi bấm Gộp chuyến.</span>
        {layout.button}
        <TanstackColumnToggle
          table={table}
          buttonClassName="inline-flex h-7 w-7 items-center justify-center rounded-md border border-blue-200 bg-white text-blue-700 hover:bg-blue-50 dark:bg-gray-900"
        />
      </div>
      {/* 2026-12-05 (chủ dự án: "cột Thông tin chung đang bị khuất, bạn cho thanh kéo ngang vào đó" → chọn "Khung riêng có thanh
          kéo"): HAI khung cạnh nhau — trái = THÔNG TIN CHUNG (rộng tối đa ~45%, thanh kéo ngang RIÊNG, luôn nhìn thấy), phải = Vận
          tải / Khai thác / Kết quả / Chỉnh sửa (thanh kéo ngang riêng). Cùng một bảng TanStack (chọn, độ rộng, ẩn hiện, lọc, gộp ô
          giữ nguyên); hai khung cuộn dọc cùng nhau, chiều cao từng dòng đồng bộ (syncPanes). */}
      <div ref={layout.containerRef} className={`${layout.rowClass} tks-recon flex items-start border border-[#8fa9cc] dark:border-gray-800 rounded-xl overflow-hidden bg-white dark:bg-gray-900 shadow-sm`}>
        {(["left", "right"] as const).map((part) => (
        <React.Fragment key={part}>
        {/* Thanh kéo GIỮA hai khung = kéo cả nhóm Thông tin chung, các cột giãn/co theo tỷ lệ (2026-12-05, "cho tôi kéo cả cột
            Thông tin chung … khi kéo thì kéo chung cả nhóm bên dưới tỷ lệ thuận") — mép phải của tiêu đề nhóm thường khuất trong khung */}
        {part === "right" && commonGroupHeader && (
          <div
            className="recon-splitter"
            role="separator"
            title="Kéo để đổi độ rộng cả nhóm Thông tin chung — các cột bên dưới giãn / co theo tỷ lệ"
            onMouseDown={commonGroupHeader.getResizeHandler()}
            onTouchStart={commonGroupHeader.getResizeHandler()}
          />
        )}
        <div
          ref={part === "left" ? leftPaneRef : rightPaneRef}
          onScroll={part === "left" ? onLeftScroll : onRightScroll}
          className={`recon-pane recon-pane-${part} ${part === "left" ? "shrink-0" : "min-w-0 flex-1"}`}
          style={{ maxHeight: paneMax, maxWidth: part === "left" ? "45%" : undefined }}
        >
        {/* width (không phải minWidth): bảng rộng ĐÚNG tổng các cột. Trước đây bảng giãn cho đầy khung → kéo cột hẹp lại thì
            bảng lại giãn đều ra, cột không co được (2026-12-04: "bảng đối chiếu vẫn đang không cho gọn được lại") */}
        <table
          data-slot="table"
          className="caption-bottom text-sm border-collapse"
          style={{ width: partLeaves(part).reduce((s, c) => s + c.getSize(), 0), tableLayout: "fixed" }}
        >
          {/* 2026-12-04 LỖI THẬT (chủ dự án: "chỉnh kích thước cột nhỏ bên trong không được", "có cột thì nhảy chữ như cột khu
              vực xúc"): bảng tableLayout fixed lấy độ rộng cột theo HÀNG ĐẦU = hàng VÙNG (colSpan) → chia ĐỀU cho các cột con,
              bỏ qua độ rộng từng cột. <colgroup> khai độ rộng ĐÚNG từng cột con → kéo đổi độ rộng có tác dụng. */}
          <colgroup>
            {partLeaves(part).map((c) => (
              <col key={c.id} style={{ width: c.getSize() }} />
            ))}
          </colgroup>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow
                key={headerGroup.id}
                className="border-b border-gray-200 dark:border-gray-800 text-sm font-bold"
              >
                {headerGroup.headers.filter((h) => inPart(h.column, part)).map((header) => {
                  const isTopLevelGroup = header.depth === 0;
                  const isGroupTransport =
                    header.id === "group_transport_data" ||
                    header.column.parent?.id === "group_transport_data" ||
                    header.id.startsWith("trans");
                  const isGroupMining =
                    header.id === "group_mining_data" ||
                    header.column.parent?.id === "group_mining_data" ||
                    header.id.startsWith("mining");
                  const isGroupAction =
                    header.id === "group_workflow_action" ||
                    header.id === "actions";

                  let headerBg =
                    " dark:bg-gray-800 text-gray-900 dark:text-gray-100";

                  if (isTopLevelGroup) {
                    if (isGroupTransport) {
                      headerBg =
                        "bg-emerald-50/90 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200 border-r border-emerald-200 dark:border-emerald-800";
                    } else if (isGroupMining) {
                      headerBg =
                        "bg-sky-50/90 dark:bg-sky-950/50 text-sky-900 dark:text-sky-200 border-r border-sky-200 dark:border-sky-800";
                    } else if (isGroupAction) {
                      headerBg =
                        "bg-slate-200 dark:bg-slate-800 text-slate-900 dark:text-slate-100";
                    }
                  } else {
                    if (isGroupTransport) {
                      headerBg =
                        "bg-emerald-50/90 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200 border-r border-emerald-200 dark:border-emerald-800";
                    } else if (isGroupMining) {
                      headerBg =
                        "bg-sky-50/90 dark:bg-sky-950/50 text-sky-900 dark:text-sky-200 border-r border-sky-200 dark:border-sky-800";
                    }
                  }

                  const isLeaf = header.colSpan === 1 && !header.isPlaceholder && header.subHeaders.length === 0;
                  const colId = header.column.id;
                  return (
                    <TableHead
                      key={header.id}
                      colSpan={header.colSpan}
                      data-zone={zoneOf(header.column.parent?.id ?? header.column.id)}
                      data-col={isLeaf ? colId : undefined}
                      className={`text-center font-bold text-sm border-r border-gray-200 dark:border-gray-700 last:border-r-0 px-2 py-2.5 whitespace-nowrap ${isLeaf ? "overflow-hidden" : ""} ${headerBg}`}
                      style={{ width: header.getSize(), minWidth: header.getSize(), position: "relative" }}
                    >
                      {header.isPlaceholder
                        ? null
                        : flexRender(
                            header.column.columnDef.header,
                            header.getContext(),
                          )}
                      {isLeaf ? layout.resizer(header) : layout.groupResizer(header)}
                    </TableHead>
                  );
                })}
              </TableRow>
            ))}
          </TableHeader>

          <TableBody>
            {table.getRowModel().rows?.length ? (
              table.getRowModel().rows.map((row, rowIdx) => {
                const item = row.original;
                const isSelected = row.getIsSelected();
                const spanInfo = pageSpans[rowIdx];
                // Màu dòng theo luồng chủ dự án chốt 2026-09-09:
                //   ĐỎ   = đang chờ ĐƠN VỊ sửa (còn ít nhất 1 bên bị yêu cầu sửa)
                //   VÀNG = đang chờ THỐNG KÊ xử lý, gồm CẢ HAI tình huống:
                //          (a) cả 2 bên vừa gửi lần đầu, chờ đối chiếu;
                //          (b) cả 2 bên đã sửa xong gửi lại, chờ duyệt lại.
                //   TRẮNG = đã duyệt xong, hoặc dòng mới có 1 bên (chưa đủ cặp
                //           để đối chiếu nên chưa tính là "chờ Thống kê").
                const isRevisionRequested =
                  item.reconciliationStatus === "REVISION_REQUESTED";
                const isAwaitingReapproval =
                  item.reconciliationStatus === "AWAITING_REAPPROVAL" ||
                  (item.reconciliationStatus === "PENDING" &&
                    item.status === "BOTH");

                let rowBg = "";
                if (isSelected) {
                  rowBg = "bg-blue-100/80 hover:bg-blue-100 dark:bg-blue-900/50 dark:hover:bg-blue-900/60";
                } else if (isRevisionRequested) {
                  rowBg = "bg-red-100 hover:bg-red-200/80 dark:bg-red-950/40 dark:hover:bg-red-900/50";
                } else if (isAwaitingReapproval) {
                  rowBg = "bg-amber-100 hover:bg-amber-200/80 dark:bg-amber-950/40 dark:hover:bg-amber-900/50";
                } else {
                  rowBg = "hover:bg-gray-50/70 dark:hover:bg-gray-800/40";
                }

                return (
                  <TableRow
                    key={row.id}
                    className={`border-b border-gray-100 dark:border-gray-800 transition-colors ${rowBg}`}
                  >
                    {row.getVisibleCells().filter((c) => inPart(c.column, part)).map((cell, cellIdx) => {
                      const colId = cell.column.id;
                      // GOM NHÓM: ô Thông tin chung nằm trong ô gộp của dòng trên → không vẽ
                      const rowSpan = spanInfo?.spans[colId];
                      if (rowSpan === 0) return null;
                      const isFirstCell = cellIdx === 0 && part === "left";
                      const isGroupTransport =
                        colId === "group_transport_data" ||
                        cell.column.parent?.id === "group_transport_data" ||
                        colId.startsWith("trans");
                      const isGroupMining =
                        colId === "group_mining_data" ||
                        cell.column.parent?.id === "group_mining_data" ||
                        colId.startsWith("mining");

                      // Màu TRẠNG THÁI phải thắng màu NHÓM cột: nền tô ở <tr>
                      // bị nền của từng ô (xanh lá cho nhóm Vận tải, xanh dương
                      // cho nhóm Khai thác) phủ kín gần hết bề ngang, nên nhìn
                      // vào bảng gần như không thấy dòng đỏ/vàng. Tô lại ngay ở
                      // cấp ô mới ăn chắc. Chốt 2026-09-09.
                      let cellBg = "";

                      if (isSelected) {
                        cellBg = "bg-blue-100/80 dark:bg-blue-900/50";
                      } else if (isRevisionRequested) {
                        cellBg = "bg-red-100 dark:bg-red-950/40";
                      } else if (isAwaitingReapproval) {
                        cellBg = "bg-amber-100 dark:bg-amber-950/40";
                      } else if (isGroupTransport) {
                        cellBg = "bg-emerald-50/50 dark:bg-emerald-950/25";
                      } else if (isGroupMining) {
                        cellBg = "bg-sky-50/50 dark:bg-sky-950/25";
                      }

                      // Vạch màu đầu dòng: đặt ở Ô ĐẦU TIÊN chứ không phải trên
                      // <tr> — border của <tr> không được render (đo thật:
                      // border-left-width = 0px), nên vạch cũ vô hình.
                      const stripe = isFirstCell
                        ? isRevisionRequested
                          ? "border-l-4 border-l-red-500 dark:border-l-red-400"
                          : isAwaitingReapproval
                            ? "border-l-4 border-l-amber-500 dark:border-l-amber-400"
                            : ""
                        : "";

                      return (
                        <TableCell
                          key={cell.id}
                          data-zone={zoneOf(cell.column.parent?.id ?? cell.column.id)}
                          data-status={isSelected ? "selected" : isRevisionRequested ? "revision" : isAwaitingReapproval ? "reapproval" : undefined}
                          data-col={colId}
                          rowSpan={rowSpan && rowSpan > 1 ? rowSpan : undefined}
                          className={`text-center ${cellBg} ${stripe} px-2 py-2 overflow-hidden ${
                            rowSpan && rowSpan > 1 ? "align-middle font-medium" : ""
                          } ${
                            // vạch đậm cuối nhóm (ô gộp kéo tới dòng cuối nhóm cũng nhận vạch)
                            spanInfo && (spanInfo.groupEnd || (rowSpan && rowIdx + rowSpan - 1 < pageSpans.length && pageSpans[rowIdx + rowSpan - 1].groupEnd))
                              ? "!border-b-2 !border-b-[#9fb6d6]"
                              : ""
                          }`}
                          style={{ width: cell.column.getSize(), minWidth: cell.column.getSize() }}
                        >
                          {flexRender(
                            cell.column.columnDef.cell,
                            cell.getContext(),
                          )}
                        </TableCell>
                      );
                    })}
                  </TableRow>
                );
              })
            ) : (
              <TableRow>
                <TableCell
                  colSpan={Math.max(1, partLeaves(part).length)}
                  className="h-24 text-center text-gray-500"
                >
                  {part === "right" ? "Không có dữ liệu đối chiếu" : ""}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </table>
        </div>
        </React.Fragment>
        ))}
      </div>

      {/* ══ Pagination & Footer Controls ════════════════════════════════ */}
      <div className="flex flex-col sm:flex-row items-center justify-end gap-2 pt-1 text-sm text-gray-600 dark:text-gray-400">
        <RowsPerPage
          value={table.getState().pagination.pageSize}
          onChange={(n) => table.setPageSize(n)}
          from={items.length ? table.getState().pagination.pageIndex * table.getState().pagination.pageSize + 1 : 0}
          to={Math.min((table.getState().pagination.pageIndex + 1) * table.getState().pagination.pageSize, items.length)}
          total={items.length}
        />

        <PageArrows canPrev={table.getCanPreviousPage()} canNext={table.getCanNextPage()} onPrev={() => table.previousPage()} onNext={() => table.nextPage()} onFirst={() => table.setPageIndex(0)} onLast={() => table.setPageIndex(Math.max(0, table.getPageCount() - 1))} />
      </div>

      {/* Modal Yêu Cầu Sửa */}
      <RequestChangeModal
        isOpen={Boolean(requestModalItem)}
        onClose={() => setRequestModalItem(null)}
        items={requestModalItem ? [requestModalItem] : []}
        onSubmit={(requests) => {
          requests.forEach((req) => {
            onRequestChangeSubmit?.(req.rowId, req.note, req.target);
          });
          setRequestModalItem(null);
          toast.success("Đã gửi yêu cầu chỉnh sửa đến đơn vị!");
        }}
      />
      <SupplementTripModal item={supplement?.item ?? null} side={supplement?.side ?? null} onClose={() => setSupplement(null)} />
    </div>
  );
};
