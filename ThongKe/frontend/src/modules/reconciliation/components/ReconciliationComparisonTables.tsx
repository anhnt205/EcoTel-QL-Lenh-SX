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
import type { ColumnDef } from "@tanstack/react-table";
import {
  Table,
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
import { useAuth } from "@/auth/useAuth";
import { useMasterData } from "@/modules/dataentry/hooks/useMasterData";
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

/** * Vùng màu của bảng Đối chiếu (để phân biệt nhanh khi nhìn): Thông tin chung (xanh dương đậm) · Số liệu báo chuyến Vận tải (xanh lá) · * Số liệu báo chuyến Khai thác (xanh da trời) · Kết quả đối chiếu (tím) · Thao tác/Trạng thái (xám xanh). Màu dòng theo trạng thái * (đỏ/vàng/đã chọn) vẫn thắng màu vùng — xem tk-skin.css (`.tks-recon`). */const zoneOf = (id: string): string => {  if (id === "group_transport_data" || id.startsWith("trans")) return "transport";  if (id === "group_mining_data" || id.startsWith("mining")) return "mining";  if (id === "group_reconciliation_result" || id === "matched" || id === "mismatched") return "result";  if (id === "group_workflow_action" || id === "workflowAction" || id === "actions" || id === "group_edit" || id === "editAction") return "action";  return "common";};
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

  const availableCargoTypes = useMemo(() => {
    return cargoTypeValues.length
      ? cargoTypeValues
      : ["Than", "Đá mi bụi", "Đá 2x4", "Đá 4x6", "Đất"];
  }, [cargoTypeValues]);

  const availableMaterials = useMemo(() => {
    return materialValues.length
      ? materialValues
      : cargoTypeValues.length
        ? cargoTypeValues
        : ["Than", "Đá mi bụi", "Đá 2x4", "Đá 4x6", "Đất"];
  }, [materialValues, cargoTypeValues]);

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
  const canEdit = (item: ReconciliationItem, side: "t" | "m") =>
    isEditing(item) && canEditSide(side) && Boolean(side === "t" ? item.transportRecord : item.miningRecord);
  const canEditAnySide = (item: ReconciliationItem) =>
    (canEditSide("t") && Boolean(item.transportRecord)) || (canEditSide("m") && Boolean(item.miningRecord));
  const stopEdit = (id: string) =>
    setEditingIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  const startEdit = (item: ReconciliationItem) => setEditingIds((prev) => new Set(prev).add(item.id));
  const cancelEdit = (item: ReconciliationItem) => {
    clearDirtyRow(item.id);
    stopEdit(item.id);
  };
  const saveEdit = async (item: ReconciliationItem) => {
    const dirty = dirtyRowsRef.current.get(item.id);
    if (dirty) await onUpdateItem?.(dirty);
    clearDirtyRow(item.id);
    stopEdit(item.id);
  };
  // ─── Bổ sung chuyến bên còn thiếu (2026-12-04): dòng chỉ có một bên → bên kia (có quyền Thêm ở Nhập liệu) bổ sung ───
  const [supplement, setSupplement] = useState<{ item: ReconciliationItem; side: "t" | "m" } | null>(null);
  const supplementSide = (item: ReconciliationItem): "t" | "m" | null => {
    if ((item.backendRow as { merged?: boolean } | undefined)?.merged) return null;
    if (item.transportRecord && !item.miningRecord && perms["excavation-reports"]?.c) return "m";
    if (item.miningRecord && !item.transportRecord && perms["transport-reports"]?.c) return "t";
    return null;
  };
  const startSupplement = (item: ReconciliationItem) => {
    const side = supplementSide(item);
    if (side) setSupplement({ item, side });
  };
  const receivingPointOptions = useMemo(
    () => ((masterData as { receivingPointValues?: string[] }).receivingPointValues ?? []),
    [masterData],
  );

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

  // ─── 2026-12-04 (chủ dự án: "cho tôi kéo thả các cột, và thêm cho tôi 2 nút tính năng điều chỉnh kích thước + ẩn hiện cột"):
  // độ rộng (kéo mép tiêu đề / nút Hiển thị bảng), ẩn hiện cột, THỨ TỰ cột (kéo thả tiêu đề, trong cùng một vùng) — lưu ở trình duyệt.
  const layout = useTanstackLayout("reconciliation");
  const [columnVisibility, setColumnVisibility] = usePersistentColumnVisibility("tk.recon.columns.v1");
  const ORDER_KEY = "tk.recon.columnOrder.v1";
  const [columnOrder, setColumnOrder] = useState<string[]>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(ORDER_KEY) ?? "null");
      return Array.isArray(v) ? (v as string[]) : [];
    } catch {
      return [];
    }
  });
  const saveOrder = (next: string[]) => {
    setColumnOrder(next);
    try {
      localStorage.setItem(ORDER_KEY, JSON.stringify(next));
    } catch {
      /* bỏ qua */
    }
  };
  const dragCol = useRef<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);

  const table = useReactTable({
    data: items,
    columns,
    getRowId: (row) => row.id,
    state: { rowSelection, columnSizing: layout.columnSizing, columnVisibility, columnOrder },
    initialState: { pagination: { pageSize: 15 } },
    onRowSelectionChange: setRowSelection,
    onColumnSizingChange: layout.setColumnSizing,
    onColumnVisibilityChange: setColumnVisibility,
    enableColumnResizing: true,
    columnResizeMode: "onChange",
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });

  /** Thả cột `src` vào chỗ cột `dst` — chỉ trong CÙNG một vùng (Thông tin chung / Vận tải / Khai thác…) để tiêu đề vùng không vỡ. */
  const moveColumn = (src: string, dst: string) => {
    if (src === dst) return;
    const a = table.getColumn(src);
    const b = table.getColumn(dst);
    if (!a || !b || a.parent?.id !== b.parent?.id) {
      toast.info("Chỉ kéo đổi chỗ cột trong cùng một vùng (Thông tin chung / Vận tải / Khai thác).");
      return;
    }
    const order = table.getAllLeafColumns().map((c) => c.id);
    const from = order.indexOf(src);
    const to = order.indexOf(dst);
    order.splice(from, 1);
    order.splice(to, 0, src);
    saveOrder(order);
  };

  // Gán các hàm chọn tất cả vào metaRef sau khi khởi tạo table
  metaRef.current.isAllSelected = table.getIsAllRowsSelected();
  metaRef.current.isSomeSelected = table.getIsSomeRowsSelected();
  metaRef.current.onToggleSelectAll = (checked: boolean) =>
    table.toggleAllRowsSelected(checked);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-end gap-2">
        <span className="mr-auto text-xs text-gray-500">Kéo tiêu đề cột để đổi chỗ (trong cùng một vùng) · kéo mép phải tiêu đề để đổi độ rộng.</span>
        {layout.button}
        <TanstackColumnToggle
          table={table}
          buttonClassName="inline-flex h-7 w-7 items-center justify-center rounded-md border border-blue-200 bg-white text-blue-700 hover:bg-blue-50 dark:bg-gray-900"
        />
      </div>
      <div ref={layout.containerRef} className={`${layout.rowClass} border border-gray-200 dark:border-gray-800 rounded-xl overflow-x-auto  dark:bg-gray-900 shadow-sm`}>
        <Table containerClassName="tks-recon" style={{ minWidth: table.getTotalSize(), tableLayout: "fixed" }}>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow
                key={headerGroup.id}
                className="border-b border-gray-200 dark:border-gray-800 text-sm font-bold"
              >
                {headerGroup.headers.map((header) => {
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
                      draggable={isLeaf && colId !== "select"}
                      onDragStart={(e) => {
                        if (!isLeaf) return;
                        dragCol.current = colId;
                        e.dataTransfer.effectAllowed = "move";
                      }}
                      onDragOver={(e) => {
                        if (!isLeaf || !dragCol.current) return;
                        e.preventDefault();
                        if (dropTarget !== colId) setDropTarget(colId);
                      }}
                      onDragLeave={() => dropTarget === colId && setDropTarget(null)}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (dragCol.current) moveColumn(dragCol.current, colId);
                        dragCol.current = null;
                        setDropTarget(null);
                      }}
                      onDragEnd={() => {
                        dragCol.current = null;
                        setDropTarget(null);
                      }}
                      className={`text-center font-bold text-sm border-r border-gray-200 dark:border-gray-700 last:border-r-0 px-2 py-2.5 ${headerBg} ${
                        isLeaf && colId !== "select" ? "cursor-grab" : ""
                      } ${dropTarget === colId ? "outline outline-2 -outline-offset-2 outline-blue-500" : ""}`}
                      style={{ width: header.getSize(), minWidth: header.getSize(), position: "relative" }}
                    >
                      {header.isPlaceholder
                        ? null
                        : flexRender(
                            header.column.columnDef.header,
                            header.getContext(),
                          )}
                      {isLeaf && layout.resizer(header)}
                    </TableHead>
                  );
                })}
              </TableRow>
            ))}
          </TableHeader>

          <TableBody>
            {table.getRowModel().rows?.length ? (
              table.getRowModel().rows.map((row) => {
                const item = row.original;
                const isSelected = row.getIsSelected();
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
                    {row.getVisibleCells().map((cell, cellIdx) => {
                      const colId = cell.column.id;
                      const isFirstCell = cellIdx === 0;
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
                          className={`text-center ${cellBg} ${stripe} px-2 py-2 overflow-hidden`}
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
                  colSpan={columns.length + 1}
                  className="h-24 text-center text-gray-500"
                >
                  Không có dữ liệu đối chiếu
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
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
