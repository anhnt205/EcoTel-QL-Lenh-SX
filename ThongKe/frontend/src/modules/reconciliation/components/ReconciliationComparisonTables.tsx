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
import { ArrowDownToLine } from "lucide-react";
import { useRoleStore } from "@/stores/useRoleStore";
import { RequestChangeModal } from "./RequestChangeModal";
import { SupplementTripModal } from "./SupplementTripModal";
import { useSupplementTripMutation, useReconciliationEditRights } from "../services/reconciliation.service";
import { loadStatusToLevel } from "@/modules/dataentry/shared/constants";
import { COMMON_SUB_FIELDS } from "../columns/reconciliationColumns";
import { computeCommonSpans } from "../columns/reconSpans";
import { groupMatchedIds } from "../columns/reconGroupMatch";
import { pairMatched } from "../columns/reconResult";
import { balancedDiffCols, mismatchedCols } from "../columns/reconCellDiff";

const NO_DIFF: ReadonlySet<string> = new Set();

/** 5 cột sửa được × 2 bên — bên nào / trường nào của bản ghi mà nút "sao chép cả cột" áp vào. */
const FILL_COLS: Record<string, { side: "t" | "m"; fields: string[]; label: string }> = {
  transCargo: { side: "t", fields: ["cargoType"], label: "Loại hàng" },
  miningCargo: { side: "m", fields: ["material"], label: "Loại hàng" },
  transTrips: { side: "t", fields: ["tripCount"], label: "Số chuyến" },
  miningTrips: { side: "m", fields: ["tripCount"], label: "Số chuyến" },
  transLoadStatus: { side: "t", fields: ["loadStatus", "loadStatusNote"], label: "Roda" },
  miningLoadStatus: { side: "m", fields: ["loadStatus", "loadStatusNote"], label: "Roda" },
  transReceivingPoint: { side: "t", fields: ["receivingPointName"], label: "Nơi nhận tải" },
  miningReceivingPoint: { side: "m", fields: ["receivingPointName"], label: "Nơi nhận tải" },
  transReceivingFloor: { side: "t", fields: ["receivingFloor"], label: "Tầng nhận tải" },
  miningReceivingFloor: { side: "m", fields: ["receivingFloor"], label: "Tầng nhận tải" },
};
import { useAuth } from "@/auth/useAuth";
import { useMasterData } from "@/modules/dataentry/hooks/useMasterData";
import { codeOptions, resolveCatalog } from "@/modules/dataentry/shared/smartEntryLogic";
import type { ComboboxOption } from "@/components/ui/combobox-input";
import {
  createReconciliationColumns,
  type ReconciliationColumnsMeta,
} from "../columns";
import { useTanstackLayout } from "@/components/table/useTanstackLayout";
import { TanstackColumnToggle, usePersistentColumnVisibility } from "@/components/table/ColumnVisibilityPopover";
import { ColumnOrderReset, useFlatColumnOrder } from "@/modules/dataentry/components/FlatColumnOrder";
import { applyColumnOrder } from "@/modules/dataentry/shared/columnOrder";
import { createSelectionStore, type SelectionStore } from "@/components/table/rowSelection";

interface ReconciliationComparisonTablesProps {
  items: ReconciliationItem[];
  /** id dòng khớp tổng nhóm (tính trên mọi dòng trước lọc cột — trang truyền để ô và bộ lọc cột Kết quả dùng chung); không có thì tự tính trên `items` */
  groupMatched?: Set<string>;
  /** Ô lệch của dòng đã khớp tổng chuyến theo Loại hàng (tính trên mọi dòng trước lọc cột, như groupMatched). */
  balancedDiffs?: Map<string, ReadonlySet<string>>;
  onDeleteItem?: (id: string) => void;
  onUpdateItem?: (updatedItem: ReconciliationItem) => void;
  /** Lưu nhiều dòng một lượt ("Lưu tất cả"); trả false khi lỗi → giữ bản nháp */
  onUpdateItems?: (updatedItems: ReconciliationItem[]) => Promise<boolean | void>;
  onRequestChangeSubmit?: (
    rowId: string,
    note: string,
    target: DepartmentTarget,
  ) => void;
  onApproveItem?: (rowId: string) => void;
  onResubmitItem?: (rowId: string) => void;
  /**
   * Kho chọn dòng (2026-12-08, hiệu năng: "200 dòng ấn chọn tất cả là treo" — đo ở Đối chiếu: chọn tất cả ~1 s, tick một ô
   * 0,76 s). Ô tick tự đăng ký id của mình, màu dòng đã chọn bằng CSS → chọn không vẽ lại bảng. Không truyền = kho riêng.
   */
  selection?: SelectionStore;
}

/** * Vùng màu của bảng Đối chiếu (để phân biệt nhanh khi nhìn): Thông tin chung (xanh dương đậm) · Số liệu báo chuyến Vận tải (xanh lá) · * Số liệu báo chuyến Khai thác (xanh da trời) · Kết quả đối chiếu (tím) · Thao tác/Trạng thái (xám xanh). Màu dòng theo trạng thái * (đỏ/vàng/đã chọn) vẫn thắng màu vùng — xem tk-skin.css (`.tks-recon`). */const zoneOf = (id: string): string => {  if (id === "group_transport_data" || id.startsWith("trans")) return "transport";  if (id === "group_mining_data" || id.startsWith("mining")) return "mining";  if (id === "group_reconciliation_result" || id === "result" || id === "matched" || id === "mismatched") return "result";  if (id === "group_workflow_action" || id === "workflowAction" || id === "actions" || id === "group_edit" || id === "editAction") return "action";  return "common";};
/**
 * GHI NHỚ cả bảng (2026-12-08): trang Đối chiếu vẽ lại mỗi lần chọn dòng (đếm số chọn, nút Yêu cầu sửa…) — bảng chỉ vẽ lại khi
 * DỮ LIỆU đổi (items, khớp tổng nhóm, kho chọn). Các hàm xử lý của trang là hàm viết tại chỗ (đổi mỗi lần vẽ) nên gọi qua ref —
 * luôn là bản mới nhất (đọc state mới nhất của trang) mà không làm bảng vẽ lại.
 */
export const ReconciliationComparisonTables = React.memo(
  function ReconciliationComparisonTablesMemo(props: ReconciliationComparisonTablesProps) {
    const latest = useRef(props);
    latest.current = props;
    const handlers = useMemo(
      () => ({
        onDeleteItem: (id: string) => latest.current.onDeleteItem?.(id),
        onUpdateItem: (it: ReconciliationItem) => latest.current.onUpdateItem?.(it),
        onUpdateItems: (its: ReconciliationItem[]) => latest.current.onUpdateItems?.(its) ?? Promise.resolve(),
        onRequestChangeSubmit: (rowId: string, note: string, target: DepartmentTarget) =>
          latest.current.onRequestChangeSubmit?.(rowId, note, target),
        onApproveItem: (rowId: string) => latest.current.onApproveItem?.(rowId),
        onResubmitItem: (rowId: string) => latest.current.onResubmitItem?.(rowId),
      }),
      [],
    );
    return <ReconciliationComparisonTablesInner items={props.items} groupMatched={props.groupMatched} balancedDiffs={props.balancedDiffs} selection={props.selection} {...handlers} />;
  },
  (a, b) => a.items === b.items && a.groupMatched === b.groupMatched && a.balancedDiffs === b.balancedDiffs && a.selection === b.selection,
);

const ReconciliationComparisonTablesInner: React.FC<
  ReconciliationComparisonTablesProps
> = ({
  items,
  groupMatched: propGroupMatched,
  balancedDiffs: propBalancedDiffs,
  onDeleteItem,
  onUpdateItem,
  onUpdateItems,
  onRequestChangeSubmit,
  onApproveItem,
  onResubmitItem,
  selection: propSelection,
}) => {
  const currentRole = useRoleStore((state) => state.currentRole);
  const { user } = useAuth();
  const userDepartmentId = user?.departmentId ?? null;

  const masterData = useMasterData();
  const {
    cargoTypeValues = [],
    operatorOptions = [],
    getOperatorDetails,
  } = masterData;

  // 2026-12-05 (chủ dự án: "combo box hiện mã-tên để chọn, sau khi chọn thì hiện mã trong ô"); 2026-12-08 ("phải tra theo mã
  // chứ, mã là duy nhất"): GIÁ TRỊ = MÃ (trước là tên — hai mục trùng tên thì chỉ còn chọn được mục đầu), nhãn "mã - tên"
  const rawCargoTypes = masterData.rawCargoTypes;
  const availableCargoTypes = useMemo<(string | ComboboxOption)[]>(() => {
    return rawCargoTypes.length
      ? codeOptions(rawCargoTypes)
      : cargoTypeValues.length
        ? cargoTypeValues
        : ["Than", "Đá mi bụi", "Đá 2x4", "Đá 4x6", "Đất"];
  }, [rawCargoTypes, cargoTypeValues]);

  // 2026-12-05 ("dữ liệu ở bảng hiển thị theo mã thôi nhé, có khi chọn thì hiện mã - tên"): Loại hàng bên Khai thác cũng chọn
  // từ danh mục CHỦNG LOẠI HÀNG ("mã - tên", ô hiện mã) — trước lấy danh sách Vật liệu (chỉ tên), trong khi lưu lại tra theo
  // Chủng loại hàng
  const availableMaterials = availableCargoTypes;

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
  // 2026-12-22 (chủ dự án: "dữ liệu ai nhập thì người đó mới được sửa … tránh sửa nhầm"): bên nào do NGƯỜI KHÁC nhập thì không mở ô
  // sửa (máy chủ cũng chặn; tài khoản ADMIN sửa ở Nhập liệu). Chuyến cũ chưa ghi người nhập: như trước.
  const { data: editAll = false } = useReconciliationEditRights(); // ADMIN: sửa được dòng của mọi người (máy chủ cũng cho)
  const myUsername = user?.username ?? "";
  const ownsSide = (item: ReconciliationItem, side: "t" | "m") => {
    const rec = (side === "t" ? item.transportRecord : item.miningRecord) as { enteredByUsername?: string } | undefined;
    if (!rec) return false;
    if (editAll) return true;
    return !rec.enteredByUsername || rec.enteredByUsername === myUsername;
  };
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
    return canEditSide(side) && ownsSide(item, side);
  };
  const canEditAnySide = (item: ReconciliationItem) =>
    (canEditSide("t") && ownsSide(item, "t")) || (canEditSide("m") && ownsSide(item, "m"));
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
  // ─── SAO CHÉP CẢ CỘT (2026-12-19, chủ dự án: "sửa hàng loạt … lọc xong thì kéo cả hàng là tầng 50 chứ không phải từng chuyến",
  // "thêm nút sao chép cả cột ấy, với các trường được sửa thôi"): nút ở ô đang sửa của 5 cột sửa được (Loại hàng, Số chuyến, Roda,
  // Nơi nhận tải, Tầng nhận tải) → chép giá trị ô này cho MỌI dòng đang lọc (cùng bên, bên đó có quyền Sửa). Vào BẢN NHÁP: các
  // dòng chuyển sang chế độ sửa, bấm "Lưu tất cả" mới ghi (hoặc "Hủy tất cả").
  const fillColumn = (colId: string, source: ReconciliationItem) => {
    const spec = FILL_COLS[colId];
    if (!spec) return;
    const { side, fields, label } = spec;
    const recOf = (it: ReconciliationItem) => (side === "t" ? it.transportRecord : it.miningRecord) as Record<string, unknown> | undefined;
    const src = recOf(dirtyRowsRef.current.get(source.id) ?? source);
    if (!src) return;
    const values = fields.map((f) => src[f]);
    const targets = items.filter((it) => {
      if (it.id === source.id || supplementing.has(it.id) || !canEditSide(side) || !ownsSide(it, side) || !canEditRecord(it)) return false;
      if ((it.backendRow as { merged?: boolean } | undefined)?.merged) return false;
      const rec = recOf(dirtyRowsRef.current.get(it.id) ?? it);
      return !!rec && fields.some((f, i) => (rec[f] ?? "") !== (values[i] ?? ""));
    });
    if (!targets.length) {
      toast.info(`Tất cả dòng đang lọc đã có ${label} giống ô này.`);
      return;
    }
    if (targets.length > 1000 && !window.confirm(`Sao chép ${label} sang ${targets.length} dòng đang lọc? (chưa ghi — còn bấm "Lưu tất cả")`)) return;
    setDirtyRows((prev) => {
      const next = new Map(prev);
      for (const it of targets) {
        const draft = JSON.parse(JSON.stringify(next.get(it.id) ?? it)) as ReconciliationItem;
        const rec = recOf(draft);
        if (rec) fields.forEach((f, i) => { rec[f] = values[i]; });
        next.set(it.id, draft);
      }
      return next;
    });
    setEditingIds((prev) => {
      const next = new Set(prev);
      for (const it of targets) next.add(it.id);
      return next;
    });
    toast.success(`Đã sao chép ${label} sang ${targets.length} dòng đang lọc — bấm "Lưu tất cả" để ghi, hoặc "Hủy tất cả".`);
  };
  /** Dòng đang sửa (trừ dòng đang bổ sung chuyến — luồng riêng) */
  const bulkEditIds = useMemo(() => [...editingIds].filter((id) => !supplementing.has(id)), [editingIds, supplementing]);
  const saveAllEdits = async () => {
    const list = bulkEditIds.map((id) => dirtyRowsRef.current.get(id)).filter((x): x is ReconciliationItem => !!x);
    if (list.length && onUpdateItems) {
      const ok = await onUpdateItems(list);
      if (ok === false) return; // lỗi: giữ nguyên bản nháp để sửa tiếp
    }
    for (const id of bulkEditIds) clearDirtyRow(id);
    setEditingIds((prev) => new Set([...prev].filter((id) => supplementing.has(id))));
  };
  const cancelAllEdits = () => {
    for (const id of bulkEditIds) clearDirtyRow(id);
    setEditingIds((prev) => new Set([...prev].filter((id) => supplementing.has(id))));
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
    // 2026-12-08: ô giữ MÃ — tra theo mã, tên chỉ khi duy nhất (resolveCatalog)
    const cargo = resolveCatalog(masterData.rawCargoTypes as { id: number; name: string; code?: string }[] | undefined,
      (side === "m" ? rec?.material : rec?.cargoType) ?? "");
    const point = resolveCatalog(masterData.rawReceivingPoints as { id: number; name: string; code?: string }[] | undefined,
      rec?.receivingPointName ?? "");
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
  const receivingPointOptions = useMemo(() => codeOptions(rawReceivingPoints ?? []), [rawReceivingPoints]);

  const [ownSelection] = useState<SelectionStore>(createSelectionStore);
  const selection = propSelection ?? ownSelection;
  // "chọn tất cả" = mọi dòng đang lọc (như trước: toggleAllRowsSelected), không chỉ trang đang xem
  const allItemIds = useMemo(() => items.map((it) => it.id), [items]);

  const [requestModalItem, setRequestModalItem] =
    useState<ReconciliationItem | null>(null);

  // Dùng ĐÚNG kết quả "khớp" máy chủ tính (Loại hàng + Số chuyến + Roda; 2026-11-27 bỏ so Số thẻ lương) — một nguồn với bộ
  // lọc cột Kết quả (reconResult.pairMatched, 2026-12-08)
  const isMatched = pairMatched;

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
  const ownGroupMatched = useMemo(() => (propGroupMatched ? null : groupMatchedIds(items)), [items, propGroupMatched]);
  const groupMatched = propGroupMatched ?? ownGroupMatched!;
  const ownBalancedDiffs = useMemo(() => (propBalancedDiffs ? null : balancedDiffCols(items)), [items, propBalancedDiffs]);
  const balancedDiffs = propBalancedDiffs ?? ownBalancedDiffs!;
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
    selection,
    allItemIds,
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

  // 2026-12-17 (chủ dự án: "trong phần Đối chiếu cho kéo thả cột"): kéo tiêu đề cột thả lên cột khác CÙNG NHÓM (Thông tin chung / Vận tải / Khai thác / Kết quả) —
  // chỉ hiện vạch xanh, KHÔNG xô dịch bảng khi đang kéo (lỗi "giật giật" 2026-12-04), thứ tự lưu theo TÀI KHOẢN trên máy chủ như các bảng nhập liệu.
  const colOrder = useFlatColumnOrder("recon-columns", true);
  const leafInfo = useMemo(() => {
    const out: { id: string; group: string | null }[] = [];
    const walk = (defs: ColumnDef<ReconciliationItem>[], group: string | null) => {
      for (const d of defs) {
        const id = String(d.id ?? (d as { accessorKey?: string }).accessorKey ?? "");
        if ("columns" in d && d.columns) walk(d.columns as ColumnDef<ReconciliationItem>[], id);
        else out.push({ id, group });
      }
    };
    walk(columns, null);
    return out;
  }, [columns]);
  const columnOrder = useMemo(() => applyColumnOrder(leafInfo.map((l) => l.id), colOrder.saved), [leafInfo, colOrder.saved]);
  const groupOf = useMemo(() => new Map(leafInfo.map((l) => [l.id, l.group])), [leafInfo]);
  const FIXED_COLS = ["select", "stt"]; // ô chọn + STT đứng yên
  const canDragCol = (id: string) => !!groupOf.get(id) && !FIXED_COLS.includes(id);
  const canDropCol = (from: string, to: string) => canDragCol(from) && canDragCol(to) && groupOf.get(from) === groupOf.get(to);

  const table = useReactTable({
    data: items,
    columns,
    getRowId: (row) => row.id,
    state: { columnSizing: layout.columnSizing, columnVisibility, columnOrder },
    initialState: { pagination: { pageSize: 15 } },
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

  // chọn / chọn tất cả: ô tick đọc thẳng kho chọn (meta().selection) — xem components/table/rowSelection.tsx (2026-12-08)

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-end gap-2">
        <span className="mr-auto text-xs text-gray-500">Kéo mép phải tiêu đề cột để đổi độ rộng · kéo tiêu đề thả lên cột cùng nhóm để đổi chỗ · tick các dòng cùng xe rồi bấm Gộp chuyến · bấm Sửa một dòng, rồi nút <ArrowDownToLine className="inline h-3 w-3 align-[-2px]" /> ở ô để sao chép cả cột cho các dòng đang lọc.</span>
        {bulkEditIds.length > 0 && (
          <span className="flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            Đang sửa {bulkEditIds.length} dòng
            <button type="button" onClick={() => void saveAllEdits()} className="rounded bg-blue-600 px-2 py-0.5 text-white hover:bg-blue-700">
              Lưu tất cả
            </button>
            <button type="button" onClick={cancelAllEdits} className="rounded border border-gray-300 bg-white px-2 py-0.5 text-gray-700 hover:bg-gray-50">
              Hủy tất cả
            </button>
          </span>
        )}
        <ColumnOrderReset show={colOrder.isCustom} onReset={colOrder.reset} />
        {layout.button}
        <TanstackColumnToggle
          table={table}
          buttonClassName="inline-flex h-7 w-7 items-center justify-center rounded-md border border-blue-200 bg-white text-blue-700 hover:bg-blue-50 dark:bg-gray-900"
        />
      </div>
      {/* 2026-12-05: thử tách Thông tin chung thành khung riêng có thanh kéo ngang rồi BỎ (chủ dự án: "thôi không cần thanh kéo
          nữa, bạn cho tôi chỉnh được chiều ngang cột thông tin chung là được") — giữ MỘT bảng; kéo mép phải tiêu đề NHÓM (Thông
          tin chung, Vận tải, Khai thác…) để đổi độ rộng cả nhóm, các cột con giãn/co theo tỷ lệ (layout.groupResizer). */}
      <div ref={layout.containerRef} className={`${layout.rowClass} border border-gray-200 dark:border-gray-800 rounded-xl overflow-x-auto  dark:bg-gray-900 shadow-sm`}>
        {/* width (không phải minWidth): bảng rộng ĐÚNG tổng các cột. Trước đây bảng giãn cho đầy khung → kéo cột hẹp lại thì
            bảng lại giãn đều ra, cột không co được (2026-12-04: "bảng đối chiếu vẫn đang không cho gọn được lại") */}
        <Table containerClassName="tks-recon" style={{ width: table.getTotalSize(), tableLayout: "fixed" }}>
          {/* 2026-12-04 LỖI THẬT (chủ dự án: "chỉnh kích thước cột nhỏ bên trong không được", "có cột thì nhảy chữ như cột khu
              vực xúc"): bảng tableLayout fixed lấy độ rộng cột theo HÀNG ĐẦU = hàng VÙNG (colSpan) → chia ĐỀU cho các cột con,
              bỏ qua độ rộng từng cột. <colgroup> khai độ rộng ĐÚNG từng cột con → kéo đổi độ rộng có tác dụng. */}
          <colgroup>
            {table.getVisibleLeafColumns().map((c) => (
              <col key={c.id} style={{ width: c.getSize() }} />
            ))}
          </colgroup>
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
                      className={`text-center font-bold text-sm border-r border-gray-200 dark:border-gray-700 last:border-r-0 px-2 py-2.5 whitespace-nowrap ${isLeaf ? "overflow-hidden" : ""} ${headerBg} ${isLeaf && canDragCol(colId) ? colOrder.thClass(colId) : ""}`}
                      {...(isLeaf && canDragCol(colId) ? colOrder.thProps(colId, columnOrder, canDropCol) : {})}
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
                // màu dòng ĐÃ CHỌN làm bằng CSS theo ô tick (tk-skin.css `.tks-recon tr:has(:checked)`) — chọn không vẽ lại bảng (2026-12-08)
                const isSelected = false;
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

                let rowBg = "";
                if (isSelected) {
                  rowBg = "bg-blue-100/80 hover:bg-blue-100 dark:bg-blue-900/50 dark:hover:bg-blue-900/60";
                } else if (isRevisionRequested) {
                  rowBg = "bg-red-100 hover:bg-red-200/80 dark:bg-red-950/40 dark:hover:bg-red-900/50";
                } else {
                  // 2026-12-19 (chủ dự án: "tô vàng đúng ô lệch dữ liệu thôi, không tô cả dòng"): dòng chờ Thống kê KHÔNG còn tô vàng
                  // cả dòng — chỉ tô các Ô lệch (xem `diffCols` bên dưới).
                  rowBg = "hover:bg-gray-50/70 dark:hover:bg-gray-800/40";
                }
                // Ô lệch giữa hai bên (chỉ dòng chưa duyệt, không khớp tổng nhóm, máy chủ báo chưa khớp)
                const diffCols =
                  item.reconciliationStatus !== "APPROVED" && !isMatched(item) && !groupMatched.has(item.id)
                    ? balancedDiffs.get(item.id) ?? mismatchedCols(item)
                    : NO_DIFF;

                return (
                  <TableRow
                    key={row.id}
                    className={`border-b border-gray-100 dark:border-gray-800 transition-colors ${rowBg}`}
                  >
                    {row.getVisibleCells().map((cell, cellIdx) => {
                      const colId = cell.column.id;
                      // GOM NHÓM: ô Thông tin chung nằm trong ô gộp của dòng trên → không vẽ
                      const rowSpan = spanInfo?.spans[colId];
                      if (rowSpan === 0) return null;
                      const isFirstCell = cellIdx === 0;
                      const fillSpec = FILL_COLS[colId];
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
                      } else if (isGroupTransport) {
                        cellBg = "bg-emerald-50/50 dark:bg-emerald-950/25";
                      } else if (isGroupMining) {
                        cellBg = "bg-sky-50/50 dark:bg-sky-950/25";
                      }

                      // Vạch màu đầu dòng: đặt ở Ô ĐẦU TIÊN chứ không phải trên
                      // <tr> — border của <tr> không được render (đo thật:
                      // border-left-width = 0px), nên vạch cũ vô hình.
                      const stripe = isFirstCell && isRevisionRequested ? "border-l-4 border-l-red-500 dark:border-l-red-400" : "";
                      // ô lệch: nền vàng đậm hơn nền nhóm, thắng cả màu trạng thái
                      if (diffCols.has(colId)) cellBg = "bg-amber-200 font-semibold text-amber-950 dark:bg-amber-800/60 dark:text-amber-50";

                      return (
                        <TableCell
                          key={cell.id}
                          data-zone={zoneOf(cell.column.parent?.id ?? cell.column.id)}
                          data-status={diffCols.has(colId) ? "diff" : isSelected ? "selected" : isRevisionRequested ? "revision" : undefined}
                          data-col={colId}
                          rowSpan={rowSpan && rowSpan > 1 ? rowSpan : undefined}
                          className={`text-center ${cellBg} ${stripe} px-2 py-2 overflow-hidden ${fillSpec && canEdit(item, fillSpec.side) && !supplementing.has(item.id) ? "relative" : ""} ${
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
                          {fillSpec && canEdit(item, fillSpec.side) && !supplementing.has(item.id) && (
                            <button
                              type="button"
                              onClick={() => fillColumn(colId, item)}
                              title={`Sao chép ${fillSpec.label} của ô này cho cả cột (mọi dòng đang lọc)`}
                              aria-label={`Sao chép ${fillSpec.label} cho cả cột`}
                              className="absolute right-0.5 top-0.5 inline-flex h-4 w-4 items-center justify-center rounded bg-blue-600 text-white opacity-80 hover:opacity-100"
                            >
                              <ArrowDownToLine className="h-3 w-3" />
                            </button>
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
