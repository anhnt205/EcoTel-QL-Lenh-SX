import React, { useState, useEffect, useMemo } from "react";
import { isRodaStatus, loadStatusToLevel } from "@/modules/dataentry/shared/constants";
import { useAuthStore } from "@/stores/authStore";
import type {
  ReconciliationItem,
  DepartmentTarget,
} from "@/modules/dataentry/types/thong-ke";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from "@/components/ui/combobox";
import { DatePickerString } from "@/components/common/DatePickerString";
import {
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  Download,
  Search,
  Clock,
  CheckCheck,
  FileEdit,
  Layers,
  XCircle,
  Merge,
  Undo2,
  Save,
} from "lucide-react";
import { ReconciliationComparisonTables } from "../components/ReconciliationComparisonTables";
import { RequestChangeModal } from "../components/RequestChangeModal";
import { excelService } from "@/modules/report/utils/excel-exporter";
import { applyReconFilters, ReconFilterContext, type ReconFilters } from "../columns/reconFilters";
import { groupMergedItems, mergeProblem } from "../columns/reconMerge";
import { toast } from "sonner";
import { apiFromDate, apiToDate } from "@/lib/utils";
import { useConfirmDialog } from "@/components/ui/confirm-dialog";

import { useMasterData } from "@/modules/dataentry/hooks/useMasterData";
import { useRoleStore } from "@/stores/useRoleStore";
import { useReconciliationLiveUpdates } from "../hooks/useReconciliationLiveUpdates";
import {
  useReconciliationSearchQuery,
  useSaveReconciliationDecisionMutation,
  useSaveReconciliationDecisionsBulkMutation,
  useUpdateReconciliationTripsBulkMutation,
  useResubmitReconciliationTripsMutation,
  useMergeTripsMutation,
  useUnmergeTripsMutation,
  mapRowResponseToReconciliationItem,
} from "../services/reconciliation.service";
import {
  type CardFilterType,
  KpiCard,
  type KpiCardConfig,
} from "@/modules/reconciliation/components/StaticCard.tsx";

const isMatchedItem = (item: ReconciliationItem) => {
  const t = item.transportRecord;
  const m = item.miningRecord;
  if (!t || !m) return false;
  // Dùng ĐÚNG kết quả "khớp" máy chủ tính (Loại hàng + Số chuyến + Roda — 2026-11-27 bỏ so Số thẻ lương), để nút Duyệt
  // sáng đúng những cặp máy chủ cho duyệt (trước đây FE tự so khác BE → nút sáng nhưng bấm bị từ chối).
  const backendMatched = (item as { backendRow?: { matched?: boolean } }).backendRow?.matched;
  if (typeof backendMatched === "boolean") return backendMatched;
  return (
    (t.tripCount ?? 0) === (m.tripCount ?? 0) &&
    (t.cargoType || "").trim().toLowerCase() ===
      (m.material || "").trim().toLowerCase()
  );
};

// Cặp ghép KHÔNG xác định rõ ràng (backend đã từ chối duyệt/yêu cầu sửa cho
// cặp này ở API) — dùng ở CẢ nút đơn lẻ (reconciliationColumns.tsx) LẪN
// hàng loạt ở đây, để "Duyệt/Yêu cầu sửa hàng loạt" không lách được điều
// kiện đã chặn ở nút đơn lẻ. Quality Gate lượt 4 của Codex, 2026-09-15.
const isPairingAmbiguousItem = (item: ReconciliationItem) =>
  !!(item as any).backendRow?.pairingAmbiguous;

export const ReconciliationPage: React.FC = () => {
  // Tự cập nhật khi Vận tải/Khai thác sửa dữ liệu, hoặc khi Thống kê
  // duyệt/yêu cầu sửa/gửi lại — không cần bấm tải lại trang (chốt 2026-09-10).
  useReconciliationLiveUpdates();

  const shiftAnchorRef = useComboboxAnchor();
  const vehicleAnchorRef = useComboboxAnchor();

  const masterData = useMasterData();
  const { rawShifts = [], rawVehicles = [] } = masterData;

  // Mặc định = tháng hiện tại (trước đây cứng "2026-08-01".."2026-08-31" —
  // dữ liệu ở tháng khác "biến mất" khỏi màn đối chiếu; cùng lỗi thật vừa
  // gặp ở màn Khai thác, 2026-09-08).
  // 2026-12-01 (chủ dự án: "bộ lọc để hiện tất cả, không fix lọc thời gian theo tháng hiện tại"): mặc định TẤT CẢ (ô trống)
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [selectedShifts, setSelectedShifts] = useState<string[]>([]);
  const [selectedVehicles, setSelectedVehicles] = useState<string[]>([]);
  const [searchKeyword, setSearchKeyword] = useState("");
  // 2026-11-30 (chủ dự án: "đối chiếu hiện tất cả"): mở trang hiện TẤT CẢ dòng; lọc lệch qua thẻ "SAI LỆCH".
  const [cardFilter, setCardFilter] = useState<CardFilterType>("all");
  // 2026-12-04 (chủ dự án: "dùng chung 1 bảng thôi, xếp sẵn theo từng số xe, sau đó user sẽ gộp/ chỉnh sửa"): bỏ 2 phương
  // án (bảng cộng tổng theo xe – máy xúc VehicleTripSummaryTable không còn hiện).
  // GỘP THỬ → TÁCH (hoàn tác) → LƯU (chủ dự án: "ấn tách chuyến thì hiện nút gộp, ấn gộp hiện tách như undo thôi", "cho thêm
  // nút lưu nhé"): Gộp chuyến chỉ gộp TRÊN BẢNG (chưa lưu), Tách chuyến hoàn tác lần gộp gần nhất, Lưu mới ghi lên máy chủ.
  const [pendingMerges, setPendingMerges] = useState<
    { rowIds: string[]; transportTripIds: number[]; excavationTripIds: number[] }[]
  >([]);

  const [rawItems, setRawItems] = useState<ReconciliationItem[]>([]);
  const [rowSelection, setRowSelection] = useState<Record<string, boolean>>({});
  const [isBulkRequestModalOpen, setIsBulkRequestModalOpen] = useState(false);
  const { currentRole, setRole } = useRoleStore();

  // 2026-11-30 (chủ dự án: "bỏ dòng đóng vai đi, giờ bạn theo phân quyền đi"): bên được SỬA ở Đối chiếu lấy theo
  // PHÂN QUYỀN — có quyền Sửa ở Nhập liệu Vận tải (transport-reports:u) thì sửa cột Vận tải, ở Nhập liệu Khai thác
  // (excavation-reports:u) thì sửa cột Khai thác (máy chủ chặn đúng như vậy). Có cả hai hoặc không có cái nào → chế độ
  // Thống kê (xem, yêu cầu sửa). Phạm vi dòng vẫn theo đơn vị.
  const permissions = useAuthStore((s) => s.user?.permissions);
  const canEditTransport = Boolean(permissions?.["transport-reports"]?.u);
  const canEditMining = Boolean(permissions?.["excavation-reports"]?.u);
  const permissionRole =
    canEditTransport && !canEditMining
      ? "ROLE_TRANSPORT"
      : canEditMining && !canEditTransport
        ? "ROLE_MINING"
        : "ROLE_STATISTICIAN";
  useEffect(() => {
    if (currentRole !== permissionRole) setRole(permissionRole);
  }, [permissionRole, currentRole, setRole]);

  // ponytail: confirm dialog for single & bulk approvals
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();

  const saveDecisionMutation = useSaveReconciliationDecisionMutation();
  const saveDecisionsBulkMutation =
    useSaveReconciliationDecisionsBulkMutation();
  const updateTripsBulkMutation = useUpdateReconciliationTripsBulkMutation();
  const resubmitTripsMutation = useResubmitReconciliationTripsMutation();

  // Map selected Shift names to Shift IDs for API
  const shiftIds = useMemo(() => {
    if (selectedShifts.length === 0) return undefined;
    return rawShifts
      .filter(
        (s) =>
          selectedShifts.includes(`Ca ${s.name}`) ||
          selectedShifts.includes(String(s.name)),
      )
      .map((s) => s.id);
  }, [selectedShifts, rawShifts]);

  // Map selected Vehicle numbers to Device IDs for API
  const deviceIds = useMemo(() => {
    if (selectedVehicles.length === 0) return undefined;
    return rawVehicles
      .filter(
        (v) =>
          selectedVehicles.includes(v.code) ||
          (v.vehicleNumber && selectedVehicles.includes(v.vehicleNumber)),
      )
      .map((v) => v.id);
  }, [selectedVehicles, rawVehicles]);

  const { data: apiResponse } = useReconciliationSearchQuery({
    fromDate: apiFromDate(startDate),
    toDate: apiToDate(endDate),
    shiftIds,
    deviceIds,
  });

  useEffect(() => {
    if (apiResponse?.content) {
      // ponytail: map status accurately from backend decision
      const mapped = apiResponse.content.map((row, idx) => {
        return mapRowResponseToReconciliationItem(row, idx);
      });
      setRawItems(mapped);
    }
  }, [apiResponse]);

  const availableShifts = useMemo(() => {
    const set = new Set<string>();
    if (rawShifts && rawShifts.length > 0) {
      rawShifts.forEach((s) => set.add(`Ca ${s.name}`));
    } else {
      ["Ca 1", "Ca 2", "Ca 3"].forEach((s) => set.add(s));
    }
    rawItems.forEach((i) => {
      if (i.commonKey.shift) set.add(i.commonKey.shift);
    });
    return Array.from(set);
  }, [rawShifts, rawItems]);

  const availableVehicles = useMemo(() => {
    const set = new Set<string>();
    if (rawVehicles && rawVehicles.length > 0) {
      rawVehicles.forEach((v) => {
        if (v.code) set.add(v.code);
        if (v.vehicleNumber) set.add(v.vehicleNumber);
      });
    }
    rawItems.forEach((i) => {
      if (i.commonKey.vehicleNo) set.add(i.commonKey.vehicleNo);
    });
    return Array.from(set);
  }, [rawVehicles, rawItems]);

  // 2026-12-04 GỘP CHUYẾN do NGƯỜI DÙNG (chủ dự án: "người dùng tự gộp chuyến chứ không được gộp tự động"; "chỉ cho phép
  // gộp chuyến với các dòng có tổng chuyến bằng nhau, các trường khác cũng phải để khớp…"): tick chọn dòng → nút Gộp chuyến.
  // Nhóm đã gộp (máy chủ ghi mã nhóm + duyệt) hiện MỘT dòng — xem reconMerge.ts.
  const mergeMutation = useMergeTripsMutation();
  const unmergeMutation = useUnmergeTripsMutation();
  const baseFilteredRaw = useMemo(() => {
    return rawItems.filter((item) => {
      if (selectedShifts.length > 0) {
        const itemShift = item.commonKey.shift || "";
        if (!selectedShifts.includes(itemShift)) return false;
      }
      if (selectedVehicles.length > 0) {
        const itemVehicle = item.commonKey.vehicleNo || "";
        if (!selectedVehicles.includes(itemVehicle)) return false;
      }
      const v = (item.commonKey.vehicleNo || "").toLowerCase();
      const badge = (
        item.transportRecord?.operatorBadgeNo ||
        item.miningRecord?.operatorBadgeNo ||
        ""
      ).toLowerCase();
      const kw = searchKeyword.toLowerCase().trim();
      if (kw && !v.includes(kw) && !badge.includes(kw)) {
        return false;
      }
      return true;
    });
  }, [rawItems, selectedShifts, selectedVehicles, searchKeyword]);
  // Xếp sẵn theo SỐ XE (so số tự nhiên: 96 < 100 < 101A), trong cùng xe theo Ngày, Ca, Máy xúc; rồi gộp nhóm (trừ khi Xem tách)
  const baseFilteredItems = useMemo(() => {
    const ck = (i: ReconciliationItem) => i.commonKey;
    const sorted = [...baseFilteredRaw].sort(
      (a, b) =>
        String(ck(a).vehicleNo ?? "").localeCompare(String(ck(b).vehicleNo ?? ""), "vi", { numeric: true }) ||
        (ck(a).year ?? 0) - (ck(b).year ?? 0) ||
        (ck(a).month ?? 0) - (ck(b).month ?? 0) ||
        (ck(a).day ?? 0) - (ck(b).day ?? 0) ||
        String(ck(a).shift ?? "").localeCompare(String(ck(b).shift ?? ""), "vi", { numeric: true }) ||
        String((a.backendRow as { excavatorName?: string } | undefined)?.excavatorName ?? "").localeCompare(
          String((b.backendRow as { excavatorName?: string } | undefined)?.excavatorName ?? ""), "vi", { numeric: true }),
    );
    // nhóm gộp THỬ (chưa lưu) gắn mã tạm "pending-n" → hiện một dòng như nhóm đã lưu, cột Chỉnh sửa ghi "Chưa lưu"
    const pendingOf = new Map<string, number>();
    pendingMerges.forEach((p, n) => p.rowIds.forEach((id) => pendingOf.set(id, n)));
    const tagged = pendingOf.size
      ? sorted.map((it) =>
          pendingOf.has(it.id)
            ? ({ ...it, backendRow: { ...(it.backendRow ?? {}), mergeGroup: `pending-${pendingOf.get(it.id)}` } } as ReconciliationItem)
            : it,
        )
      : sorted;
    return groupMergedItems(tagged);
  }, [baseFilteredRaw, pendingMerges]);

  /** Gộp THỬ các dòng đã tick (kiểm đủ điều kiện, chưa ghi máy chủ). */
  const handleMergeSelected = () => {
    const staged = new Set(pendingMerges.flatMap((p) => p.rowIds));
    const selected = rawItems.filter((i) => rowSelection[i.id]);
    if (selected.some((i) => staged.has(i.id))) {
      toast.error("Có dòng đã gộp (chưa lưu) — bấm Tách chuyến để hoàn tác hoặc Lưu trước.");
      return;
    }
    const { problem, transportTripIds, excavationTripIds } = mergeProblem(selected);
    if (problem) {
      toast.error(`Chưa gộp được: ${problem}`);
      return;
    }
    setPendingMerges((prev) => [...prev, { rowIds: selected.map((i) => i.id), transportTripIds, excavationTripIds }]);
    setRowSelection({});
  };

  /** Tách chuyến = hoàn tác lần gộp thử gần nhất. */
  const handleUndoMerge = () => setPendingMerges((prev) => prev.slice(0, -1));

  /** Lưu các nhóm gộp thử lên máy chủ (máy chủ kiểm lại; nhóm nào lỗi thì giữ lại để sửa). */
  const handleSaveMerges = async () => {
    const failed: typeof pendingMerges = [];
    const errors: string[] = [];
    for (const p of pendingMerges) {
      try {
        await mergeMutation.mutateAsync({ transportTripIds: p.transportTripIds, excavationTripIds: p.excavationTripIds });
      } catch (err) {
        const e = err as { response?: { data?: { message?: string } }; message?: string };
        failed.push(p);
        errors.push(e.response?.data?.message || e.message || "lỗi không rõ");
      }
    }
    setPendingMerges(failed);
    const ok = pendingMerges.length - failed.length;
    if (ok) toast.success(`Đã lưu ${ok} nhóm gộp — khớp, đã duyệt`);
    if (failed.length) toast.error(`${failed.length} nhóm chưa lưu được: ${errors.join("; ")}`);
  };

  const handleUnmerge = async (group: string) => {
    try {
      await unmergeMutation.mutateAsync(group);
      toast.success("Đã bỏ gộp — các chuyến về đối chiếu từng dòng");
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } }; message?: string };
      toast.error(`Bỏ gộp thất bại: ${e.response?.data?.message || e.message || "lỗi không rõ"}`);
    }
  };

  const displayItems = useMemo(() => {
    if (cardFilter === "pending") {
      // "Chờ đối soát" gộp cả AWAITING_REAPPROVAL (vàng nhạt — đã gửi lại,
      // đang chờ thống kê viên xem lại) vào chung nhóm "cần thống kê viên
      // xử lý", không tách card riêng.
      return baseFilteredItems.filter(
        (i) =>
          !i.reconciliationStatus ||
          i.reconciliationStatus === "PENDING" ||
          i.reconciliationStatus === "AWAITING_REAPPROVAL",
      );
    }
    if (cardFilter === "approved") {
      return baseFilteredItems.filter(
        (i) => i.reconciliationStatus === "APPROVED",
      );
    }
    if (cardFilter === "not_approved") {
      return baseFilteredItems.filter(
        (i) => i.reconciliationStatus === "REVISION_REQUESTED",
      );
    }
    if (cardFilter === "matched") {
      return baseFilteredItems.filter(isMatchedItem);
    }
    if (cardFilter === "mismatch") {
      return baseFilteredItems.filter((i) => !isMatchedItem(i));
    }
    return baseFilteredItems;
  }, [baseFilteredItems, cardFilter]);

  // 2026-12-04 (chủ dự án: "thêm cho tôi nút ba chấm lọc ở từng tiêu đề cột bên trong"): lọc kiểu Excel theo từng cột
  const [colFilters, setColFilters] = useState<ReconFilters>({});
  const tableItems = useMemo(() => applyReconFilters(displayItems, colFilters), [displayItems, colFilters]);
  const reconFilterCtx = useMemo(
    () => ({
      items: displayItems,
      filters: colFilters,
      setFilter: (colId: string, values: string[] | null) =>
        setColFilters((prev) => {
          const next = { ...prev };
          if (values == null) delete next[colId];
          else next[colId] = values;
          return next;
        }),
    }),
    [displayItems, colFilters],
  );

  const totalAllCount = baseFilteredItems.length;

  const pendingCount = useMemo(() => {
    return baseFilteredItems.filter(
      (i) =>
        !i.reconciliationStatus ||
        i.reconciliationStatus === "PENDING" ||
        i.reconciliationStatus === "AWAITING_REAPPROVAL",
    ).length;
  }, [baseFilteredItems]);

  const approvedCount = useMemo(() => {
    return baseFilteredItems.filter(
      (i) => i.reconciliationStatus === "APPROVED",
    ).length;
  }, [baseFilteredItems]);

  const notApprovedCount = useMemo(() => {
    return baseFilteredItems.filter(
      (i) => i.reconciliationStatus === "REVISION_REQUESTED",
    ).length;
  }, [baseFilteredItems]);

  const matchedCount = useMemo(() => {
    return baseFilteredItems.filter(isMatchedItem).length;
  }, [baseFilteredItems]);

  const totalRows = baseFilteredItems.length;
  const matchedPct =
    totalRows > 0 ? Math.round((matchedCount / totalRows) * 100) : 0;
  const mismatchCount = totalRows - matchedCount;
  const mismatchPct = totalRows > 0 ? 100 - matchedPct : 0;

  const handleCardClick = (type: CardFilterType) => {
    setCardFilter((prev) => (prev === type ? "all" : type));
  };

  const handleExportExcel = () => {
    // 2026-12-04: xuất đúng 3 vùng của bảng (Thông tin chung theo Vận tải · Vận tải · Khai thác) + kết quả — trước đây ghi
    // thẳng đối tượng lồng nhau nên ra "[object Object]"
    const p2 = (n?: number) => (n ? String(n).padStart(2, "0") : "");
    const rows = tableItems.map((it, i) => {
      const b = ((it as { backendRow?: Record<string, unknown> }).backendRow ?? {}) as Record<string, string | undefined>;
      const t = it.transportRecord;
      const m = it.miningRecord;
      return {
        STT: i + 1,
        Năm: it.commonKey.year ?? "",
        Tháng: p2(it.commonKey.month),
        Ngày: p2(it.commonKey.day),
        Ca: it.commonKey.shift,
        "Khu vực xúc": b.excavationAreaName ?? "",
        "Số xe": it.commonKey.vehicleNo,
        "Máy xúc": b.excavatorName ?? "",
        "Nơi dỡ tải": b.unloadingPointName ?? "",
        "Tầng dỡ tải": b.unloadingFloor ?? "",
        "VT - Loại hàng": t?.cargoType ?? "",
        "VT - Số chuyến": t?.tripCount ?? "",
        "VT - Roda": t?.loadStatus ?? "",
        "VT - Nơi nhận tải": t?.receivingPointName ?? "",
        "VT - Tầng nhận tải": t?.receivingFloor ?? "",
        "KT - Loại hàng": m?.material ?? "",
        "KT - Số chuyến": m?.tripCount ?? "",
        "KT - Roda": m?.loadStatus ?? "",
        "KT - Nơi nhận tải": m?.receivingPointName ?? "",
        "KT - Tầng nhận tải": m?.receivingFloor ?? "",
        "Kết quả": isMatchedItem(it) ? "Khớp" : "Sai lệch",
      };
    });
    excelService.exportToExcel(rows, "DoiChieu_BaoChuyen", "ĐỐI CHIẾU");
    toast.success("Đã xuất báo cáo đối chiếu ra file Excel!");
  };

  const handleDeleteItem = (id: string) => {
    setRawItems((prev) => prev.filter((i) => i.id !== id));
  };

  const handleUpdateItem = async (updatedItem: ReconciliationItem) => {
    // Optimistic UI
    setRawItems((prev) =>
      prev.map((i) => (i.id === updatedItem.id ? updatedItem : i)),
    );

    const originalItem = rawItems.find((i) => i.id === updatedItem.id);
    const bRow =
      (updatedItem as any).backendRow || (originalItem as any)?.backendRow;

    if (!bRow) {
      console.warn("Không tìm thấy backendRow cho dòng:", updatedItem.id);
      return;
    }

    // 2026-12-04 (cột Chỉnh sửa): bên nào có ô bị đổi thì gửi bên đó — không theo vai trò (người có quyền sửa cả 2 bên sửa
    // được cả 2 trên cùng dòng; máy chủ vẫn kiểm quyền Sửa + đơn vị từng bên)
    const isTransportChanged =
      Boolean(bRow.transportReportTripId) &&
      Boolean(updatedItem.transportRecord) &&
      JSON.stringify(updatedItem.transportRecord) !== JSON.stringify(originalItem?.transportRecord);

    const isMiningChanged =
      Boolean(bRow.excavationReportTripId) &&
      Boolean(updatedItem.miningRecord) &&
      JSON.stringify(updatedItem.miningRecord) !== JSON.stringify(originalItem?.miningRecord);
    // Nơi nhận tải (tên → id danh mục) / Tầng nhận tải: chỉ gửi khi thật sự đổi (Tầng xúc Khai thác nằm ở header — tránh ghi đè thừa)
    const receivingExtras = (now?: { receivingPointName?: string; receivingFloor?: string }, before?: { receivingPointName?: string; receivingFloor?: string }) => {
      const out: { receivingPointId?: number; receivingFloor?: string } = {};
      if ((now?.receivingPointName ?? "") !== (before?.receivingPointName ?? "") && now?.receivingPointName) {
        const rp = (masterData.rawReceivingPoints as { id: number; name?: string; code?: string }[] | undefined)?.find(
          (p) => p.name === now.receivingPointName || p.code === now.receivingPointName,
        );
        if (!rp) throw new Error(`Không tìm thấy Nơi nhận tải "${now.receivingPointName}" trong danh mục`);
        out.receivingPointId = Number(rp.id);
      }
      if ((now?.receivingFloor ?? "") !== (before?.receivingFloor ?? "")) out.receivingFloor = now?.receivingFloor ?? "";
      return out;
    };

    if (!isTransportChanged && !isMiningChanged) {
      toast.info("Không có thay đổi dữ liệu cần lưu!");
      return;
    }

    const parseLoadLevel = (loadStatus?: string) => {
      if (!loadStatus || loadStatus === "Đủ tải") {
        return { type: "FULL_LOAD" as const, custom: undefined };
      }
      if (isRodaStatus(loadStatus)) {
        // Roda / 2/3T (và chữ cũ "Roda (2/3)") — 2/3T giữ nhãn qua giá trị phụ (2026-12-01)
        return { type: "RODA_2_3" as const, custom: loadStatusToLevel(loadStatus).loadLevelCustomValue ?? undefined };
      }
      const match = loadStatus.match(/Khác\s*\((.*)\)/);
      const customVal = match
        ? match[1]
        : loadStatus.replace(/^Khác\s*/, "") || undefined;
      return {
        type: "OTHER" as const,
        custom: customVal,
      };
    };

    try {
      const payload: any[] = [];

      if (isTransportChanged) {
        const tRec = updatedItem.transportRecord!;
        const loadInfo = parseLoadLevel(tRec.loadStatus);

        const cargoType = masterData.rawCargoTypes?.find(
          (c: any) =>
            c.name === tRec.cargoType ||
            String(c.id) === String(tRec.cargoType) ||
            c.name === bRow.transportData?.cargoTypeName,
        );

        const employee = masterData.rawUsers?.find(
          (u: any) =>
            (u.salaryCode && u.salaryCode === tRec.operatorBadgeNo) ||
            (u.username && u.username === tRec.operatorBadgeNo) ||
            (u.fullName && u.fullName === tRec.operatorName) ||
            String(u.id) === String(tRec.operatorBadgeNo),
        );

        payload.push({
          transportReportTripId: bRow.transportReportTripId,
          excavationReportTripId: undefined, // chỉ sửa bên vận tải
          cargoTypeId: cargoType?.id ? Number(cargoType.id) : undefined,
          tripCount: Number(
            tRec.tripCount ?? bRow.transportData?.tripCount ?? 1,
          ),
          loadLevelType: loadInfo.type,
          loadLevelCustomValue: loadInfo.custom,
          employeeId: employee?.id ? Number(employee.id) : undefined,
          ...receivingExtras(tRec, originalItem?.transportRecord),
        });
      }

      if (isMiningChanged) {
        const mRec = updatedItem.miningRecord!;
        const loadInfo = parseLoadLevel(mRec.loadStatus);

        const cargoType = masterData.rawCargoTypes?.find(
          (c: any) =>
            c.name === mRec.material ||
            String(c.id) === String(mRec.material) ||
            c.name === bRow.excavationData?.cargoTypeName,
        );

        const employee = masterData.rawUsers?.find(
          (u: any) =>
            (u.salaryCode && u.salaryCode === mRec.operatorBadgeNo) ||
            (u.username && u.username === mRec.operatorBadgeNo) ||
            (u.fullName && u.fullName === mRec.operatorName) ||
            String(u.id) === String(mRec.operatorBadgeNo),
        );

        payload.push({
          transportReportTripId: undefined,
          excavationReportTripId: bRow.excavationReportTripId,
          cargoTypeId: cargoType?.id ? Number(cargoType.id) : undefined,
          tripCount: Number(
            mRec.tripCount ?? bRow.excavationData?.tripCount ?? 1,
          ),
          loadLevelType: loadInfo.type,
          loadLevelCustomValue: loadInfo.custom,
          employeeId: employee?.id ? Number(employee.id) : undefined,
          ...receivingExtras(mRec, originalItem?.miningRecord),
        });
      }

      if (payload.length > 0) {
        await updateTripsBulkMutation.mutateAsync(payload);
        toast.success("Đã cập nhật chuyến thành công!");
      }
    } catch (err: any) {
      console.error("Lỗi khi cập nhật chuyến:", err);
      const msg =
        err.response?.data?.message || err.message || "Lỗi khi lưu chuyến";
      toast.error(`Cập nhật thất bại: ${msg}`);
    }
  };

  const handleApproveItem = async (rowId: string) => {
    const targetItem = rawItems.find((i) => i.id === rowId);
    if (!targetItem) return;

    if (targetItem.reconciliationStatus === "APPROVED") {
      toast.info("Bản ghi này đã được phê duyệt!");
      return;
    }

    const vehicleText = targetItem.commonKey?.vehicleNo
      ? `xe ${targetItem.commonKey.vehicleNo}`
      : "bản ghi này";

    // ponytail: xác nhận trước khi duyệt bản ghi đơn lẻ
    const isConfirmed = await confirm({
      title: "Xác nhận duyệt bản ghi đối chiếu",
      description: `Bạn có chắc chắn muốn phê duyệt kết quả đối chiếu cho ${vehicleText}?`,
      confirmText: "Phê duyệt",
      cancelText: "Hủy bỏ",
      variant: "primary",
      icon: "info",
    });

    if (!isConfirmed) return;

    // Optimistic update
    setRawItems((prev) =>
      prev.map((item) =>
        item.id === rowId
          ? { ...item, reconciliationStatus: "APPROVED" }
          : item,
      ),
    );

    const bRow =
      (targetItem as any)?.backendRow ||
      rawItems.find((i) => i.id === rowId)?.backendRow;
    if (!bRow) {
      toast.success("Đã duyệt bản ghi thành công!");
      return;
    }

    try {
      await saveDecisionMutation.mutateAsync({
        transportReportTripId: bRow.transportReportTripId,
        excavationReportTripId: bRow.excavationReportTripId,
        status: "APPROVED",
        // note không bắt buộc khi duyệt
      });
      toast.success("Đã duyệt bản ghi thành công!");
    } catch (err: any) {
      console.error("Lỗi khi duyệt chuyến:", err);
      toast.error("Duyệt thất bại!");
      // Revert optimistic update
      setRawItems((prev) =>
        prev.map((item) =>
          item.id === rowId
            ? { ...item, reconciliationStatus: targetItem.reconciliationStatus }
            : item,
        ),
      );
    }
  };

  const handleRequestChangeSubmit = async (
    rowId: string,
    note: string,
    target: DepartmentTarget,
  ) => {
    const targetRow = rawItems.find((i) => i.id === rowId);
    setRawItems((prev) =>
      prev.map((item) => {
        if (item.id === rowId) {
          return {
            ...item,
            reconciliationStatus: "REVISION_REQUESTED",
            requestNote: note,
            targetDepartment: target,
            requestedAt: new Date().toLocaleTimeString("vi-VN", {
              hour: "2-digit",
              minute: "2-digit",
            }),
          };
        }
        return item;
      }),
    );

    if (targetRow && (targetRow as any).backendRow) {
      const bRow = (targetRow as any).backendRow;
      let transportReportTripId = bRow.transportReportTripId;
      let excavationReportTripId = bRow.excavationReportTripId;

      if (target === "TRANSPORT") {
        excavationReportTripId = undefined;
      } else if (target === "MINING") {
        transportReportTripId = undefined;
      }

      try {
        await saveDecisionMutation.mutateAsync({
          transportReportTripId,
          excavationReportTripId,
          status: "REVISION_REQUESTED",
          note,
        });
      } catch (err: any) {
        console.error("Lỗi khi lưu quyết định yêu cầu chỉnh sửa:", err);
      }
    }
  };

  const handleResubmitItem = async (rowId: string) => {
    const targetItem = rawItems.find((i) => i.id === rowId);
    if (!targetItem) return;

    const bRow = (targetItem as any).backendRow;
    if (!bRow) return;

    // CHỈ gửi id của ĐÚNG BÊN vai trò đang đăng nhập, VÀ chỉ khi bên đó thật
    // sự đang REVISION_REQUESTED. Hai điều kiện đều bắt buộc — xác nhận thật
    // qua kiểm thử sống (2026-09-08): nếu chỉ lọc theo trạng thái mà không
    // lọc theo vai trò, bấm "Gửi lại" bên Vận tải khi CẢ 2 bên đang đỏ sẽ vô
    // tình gửi lại LUÔN cả bên Khai thác — sai, vì người bấm không hề chạm gì
    // tới dữ liệu Khai thác. Không gửi cả 2 id với status:PENDING như code cũ
    // (lỗi gốc: làm sai decision.status, xoá tín hiệu "đang chờ duyệt lại"
    // của bên kia). Không optimistic-update reconciliationStatus ở đây — kết
    // quả thật (đỏ/vàng/trắng) phụ thuộc CẢ 2 bên, để React Query
    // invalidate/refetch tự cập nhật đúng ngay sau khi mutation thành công.
    try {
      await resubmitTripsMutation.mutateAsync({
        transportReportTripId:
          currentRole === "ROLE_TRANSPORT" &&
          bRow.transportStatus === "REVISION_REQUESTED"
            ? bRow.transportReportTripId
            : undefined,
        excavationReportTripId:
          currentRole === "ROLE_MINING" &&
          bRow.excavationStatus === "REVISION_REQUESTED"
            ? bRow.excavationReportTripId
            : undefined,
      });
    } catch (err: any) {
      console.error("Lỗi khi gửi lại chuyến:", err);
    }
  };

  const selectedCount = useMemo(() => {
    return Object.values(rowSelection).filter(Boolean).length;
  }, [rowSelection]);

  const handleBulkRequestChangeSubmit = async (
    requests: {
      rowId: string;
      item: ReconciliationItem;
      note: string;
      target: DepartmentTarget;
    }[],
  ) => {
    // ponytail: update local state immediately
    setRawItems((prev) =>
      prev.map((item) => {
        const req = requests.find((r) => r.rowId === item.id);
        if (req) {
          return {
            ...item,
            reconciliationStatus: "REVISION_REQUESTED",
            requestNote: req.note,
            targetDepartment: req.target,
            requestedAt: new Date().toLocaleTimeString("vi-VN", {
              hour: "2-digit",
              minute: "2-digit",
            }),
          };
        }
        return item;
      }),
    );

    // target="BOTH" gửi CẢ HAI id cùng lúc -> backend coi đây là thao tác
    // trên 1 CẶP và từ chối nếu pairing không chắc chắn (Quality Gate lượt 4
    // của Codex, 2026-09-15) — chặn ở FE trước để không gửi request vô ích
    // và người dùng hiểu ngay lý do, thay vì chỉ thấy lỗi 400 chung chung.
    // target="TRANSPORT"/"MINING" chỉ gửi 1 id (xem bên dưới) nên KHÔNG bị
    // chặn — không giả định gì về pairing.
    const ambiguousBothTargets = requests.filter(
      (req) =>
        req.target === "BOTH" && isPairingAmbiguousItem(req.item),
    );
    const eligibleRequests = requests.filter(
      (req) => !ambiguousBothTargets.includes(req),
    );

    const decisions = eligibleRequests
      .filter((req) => (req.item as any).backendRow)
      .map((req) => {
        const bRow = (req.item as any).backendRow;
        let transportReportTripId = bRow.transportReportTripId;
        let excavationReportTripId = bRow.excavationReportTripId;

        if (req.target === "TRANSPORT") {
          excavationReportTripId = undefined;
        } else if (req.target === "MINING") {
          transportReportTripId = undefined;
        }

        return {
          transportReportTripId,
          excavationReportTripId,
          status: "REVISION_REQUESTED" as const,
          note: req.note,
        };
      });

    if (ambiguousBothTargets.length > 0) {
      toast.warning(
        `Bỏ qua ${ambiguousBothTargets.length} dòng ghép cặp không chắc chắn — cần làm rõ dữ liệu trước khi yêu cầu sửa cả 2 bên.`,
      );
    }

    if (decisions.length > 0) {
      try {
        await saveDecisionsBulkMutation.mutateAsync({ decisions });
        toast.success(
          `Đã gửi yêu cầu chỉnh sửa cho ${decisions.length} bản ghi!`,
        );
      } catch (err: any) {
        console.error("Lỗi khi gửi yêu cầu sửa hàng loạt:", err);
        toast.error("Không thể lưu yêu cầu chỉnh sửa lên máy chủ!");
      }
    }
    setRowSelection({});
    setIsBulkRequestModalOpen(false);
  };
  const kpiCards: KpiCardConfig[] = [
    {
      key: "all",
      label: "TẤT CẢ",
      icon: Layers,
      value: totalAllCount,
      colorClasses: {
        active:
          "bg-slate-100/90 dark:bg-slate-800/80 border-slate-500 ring-2 ring-slate-500/40 shadow-md scale-[1.01]",
        iconBg:
          "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300",
        label: "text-slate-800 dark:text-slate-200",
        value: "text-slate-900 dark:text-slate-100",
        hover: "hover:border-slate-400 hover:shadow-md",
      },
    },
    {
      key: "pending",
      label: "CHƯA KHỚP",
      icon: Clock,
      value: pendingCount,
      colorClasses: {
        active:
          "bg-blue-50/90 dark:bg-blue-950/70 border-blue-500 ring-2 ring-blue-500/40 shadow-md scale-[1.01]",
        iconBg:
          "bg-blue-100 dark:bg-blue-900/60 text-blue-600 dark:text-blue-400",
        label: "text-blue-900 dark:text-blue-300",
        value: "text-blue-700 dark:text-blue-300",
        hover: "hover:border-blue-400 hover:shadow-md",
      },
    },
    {
      key: "approved",
      label: "ĐÃ TÍNH SẢN LƯỢNG",
      icon: CheckCheck,
      value: approvedCount,
      colorClasses: {
        active:
          "bg-emerald-50/90 dark:bg-emerald-950/70 border-emerald-500 ring-2 ring-emerald-500/40 shadow-md scale-[1.01]",
        iconBg:
          "bg-emerald-100 dark:bg-emerald-900/60 text-emerald-600 dark:text-emerald-400",
        label: "text-emerald-900 dark:text-emerald-300",
        value: "text-emerald-700 dark:text-emerald-300",
        hover: "hover:border-emerald-400 hover:shadow-md",
      },
    },
    {
      key: "not_approved",
      label: "CHỜ CHỈNH SỬA",
      icon: XCircle,
      value: notApprovedCount,
      colorClasses: {
        active:
          "bg-rose-50/90 dark:bg-rose-950/70 border-rose-500 ring-2 ring-rose-500/40 shadow-md scale-[1.01]",
        iconBg:
          "bg-rose-100 dark:bg-rose-900/60 text-rose-600 dark:text-rose-400",
        label: "text-rose-900 dark:text-rose-300",
        value: "text-rose-700 dark:text-rose-300",
        hover: "hover:border-rose-400 hover:shadow-md",
      },
    },
    {
      key: "matched",
      label: "KHỚP SỐ LIỆU",
      icon: CheckCircle2,
      value: matchedCount,
      suffix: `(${matchedPct}%)`,
      colorClasses: {
        active:
          "bg-teal-50/90 dark:bg-teal-950/70 border-teal-600 ring-2 ring-teal-600/40 shadow-md scale-[1.01]",
        iconBg:
          "bg-teal-100 dark:bg-teal-900/60 text-teal-600 dark:text-teal-400",
        label: "text-teal-900 dark:text-teal-300",
        value: "text-teal-700 dark:text-teal-300",
        hover: "hover:border-teal-400 hover:shadow-md",
      },
    },
    {
      key: "mismatch",
      label: "SAI LỆCH",
      icon: AlertTriangle,
      value: mismatchCount,
      suffix: `(${mismatchPct}%)`,
      colorClasses: {
        active:
          "bg-amber-50/90 dark:bg-amber-950/70 border-amber-600 ring-2 ring-amber-600/40 shadow-md scale-[1.01]",
        iconBg:
          "bg-amber-100 dark:bg-amber-900/60 text-amber-600 dark:text-amber-400",
        label: "text-amber-900 dark:text-amber-300",
        value: "text-amber-600 dark:text-amber-400",
        hover: "hover:border-amber-400 hover:shadow-md",
      },
    },
  ];
  return (
    <div className="p-6 space-y-5 bg-slate-50/50 min-h-screen">
      {/* ══ 1. TOP HEADER BAR ═════════════════════════════════════════════ */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400">
            <FileSpreadsheet className="w-7 h-7" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#1e293b] dark:text-gray-100 tracking-tight">
              ĐỐI CHIẾU & TỔNG HỢP DỮ LIỆU BÁO CHUYẾN
            </h1>
          </div>
        </div>

      </div>

      {/* ══ 2. TOP FILTER BAR ═════════════════════════════════════════════ */}
      <div className="bg-white dark:bg-gray-900 p-4 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm">
        <div className="flex flex-wrap items-end gap-3 text-xs">
          <div className="flex flex-col gap-1">
            <span className="font-medium text-gray-600 dark:text-gray-400">
              Thời gian bắt đầu
            </span>
            <DatePickerString
              value={startDate}
              onChange={(v) => setStartDate(v)}
              className="w-36"
            />
          </div>

          <span className="pb-2 text-gray-400 font-bold">-</span>

          <div className="flex flex-col gap-1">
            <span className="font-medium text-gray-600 dark:text-gray-400">
              Thời gian kết thúc
            </span>
            <DatePickerString
              value={endDate}
              onChange={(v) => setEndDate(v)}
              className="w-36"
            />
          </div>

          <div className="flex flex-col gap-1 min-w-52.5 max-w-85">
            <span className="font-medium text-gray-600 dark:text-gray-400">
              Ca
            </span>
            <Combobox
              items={availableShifts}
              multiple
              value={selectedShifts}
              onValueChange={setSelectedShifts}
            >
              <ComboboxChips
                ref={shiftAnchorRef}
                className="min-h-9 bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 text-xs py-1"
              >
                <ComboboxValue placeholder="Tất cả ca">
                  {selectedShifts.map((item) => (
                    <ComboboxChip key={item} className="text-xs py-0.5">
                      {item}
                    </ComboboxChip>
                  ))}
                </ComboboxValue>
                <ComboboxChipsInput
                  placeholder={selectedShifts.length === 0 ? "Chọn ca..." : ""}
                  className="text-xs"
                />
              </ComboboxChips>
              <ComboboxContent
                anchor={shiftAnchorRef}
                sideOffset={4}
                align="start"
              >
                <ComboboxEmpty className="text-xs py-2 text-gray-400">
                  Không tìm thấy ca
                </ComboboxEmpty>
                <ComboboxList>
                  {(item) => (
                    <ComboboxItem
                      key={item}
                      value={item}
                      className="text-xs py-1.5"
                    >
                      {item}
                    </ComboboxItem>
                  )}
                </ComboboxList>
              </ComboboxContent>
            </Combobox>
          </div>

          <div className="flex flex-col gap-1 min-w-52.5 max-w-85">
            <span className="font-medium text-gray-600 dark:text-gray-400">
              Số xe
            </span>
            <Combobox
              items={availableVehicles}
              multiple
              value={selectedVehicles}
              onValueChange={setSelectedVehicles}
            >
              <ComboboxChips
                ref={vehicleAnchorRef}
                className="min-h-9 bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 text-xs py-1"
              >
                <ComboboxValue placeholder="Tất cả xe">
                  {selectedVehicles.map((item) => (
                    <ComboboxChip key={item} className="text-xs py-0.5">
                      {item}
                    </ComboboxChip>
                  ))}
                </ComboboxValue>
                <ComboboxChipsInput
                  placeholder={
                    selectedVehicles.length === 0 ? "Chọn số xe..." : ""
                  }
                  className="text-xs"
                />
              </ComboboxChips>
              <ComboboxContent
                anchor={vehicleAnchorRef}
                sideOffset={4}
                align="start"
              >
                <ComboboxEmpty className="text-xs py-2 text-gray-400">
                  Không tìm thấy xe
                </ComboboxEmpty>
                <ComboboxList>
                  {(item) => (
                    <ComboboxItem
                      key={item}
                      value={item}
                      className="text-xs py-1.5"
                    >
                      {item}
                    </ComboboxItem>
                  )}
                </ComboboxList>
              </ComboboxContent>
            </Combobox>
          </div>

          <div className="flex flex-col gap-1 flex-1 min-w-45">
            <span className="font-medium text-gray-600 dark:text-gray-400">
              Tìm kiếm
            </span>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-gray-400" />
              <Input
                placeholder="Nhập số xe, thẻ lương..."
                value={searchKeyword}
                onChange={(e) => setSearchKeyword(e.target.value)}
                className="h-9 text-xs pl-8 bg-white dark:bg-gray-900"
              />
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {kpiCards.map((card) => (
          <KpiCard
            key={card.key}
            config={card}
            isActive={cardFilter === card.key}
            onClick={() => handleCardClick(card.key)}
          />
        ))}
      </div>

      {/* ══ 4. RECONCILIATION TABLE ═══════════════════════════════════════ */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-gray-700 dark:text-gray-300 uppercase tracking-wide">
              Bảng danh sách kết quả đối chiếu
            </span>
            {/* 2026-12-04 (chủ dự án: "dùng chung 1 bảng thôi, xếp sẵn theo từng số xe, sau đó user sẽ gộp/ chỉnh sửa"): bỏ 2
                phương án; "cho nút gộp chuyến/tách chuyến để người dùng xem lại được" → nút chuyển XEM GỘP (một dòng/nhóm đã gộp) /
                XEM TÁCH (từng chuyến trong nhóm) — chỉ đổi cách xem, không đổi dữ liệu (bỏ gộp thật ở cột Chỉnh sửa). */}
          </div>

          <div className="flex items-center gap-2.5 ml-auto">
            {(canEditTransport || canEditMining) && (
              <>
                {selectedCount >= 2 && (
                  <Button
                    onClick={handleMergeSelected}
                    title="Gộp THỬ các dòng đã tick (chưa lưu): cùng Ngày, Ca, Số xe, Máy xúc; Loại hàng, Roda, Nơi nhận tải, Tầng nhận tải giống nhau; tổng số chuyến hai bên bằng nhau (VD Vận tải 2 + 3, Khai thác 5)"
                    className="h-9 px-4 text-xs font-bold gap-2 shadow-xs bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                  >
                    <Merge className="w-4 h-4" />
                    Gộp chuyến ({selectedCount})
                  </Button>
                )}
                {pendingMerges.length > 0 && (
                  <>
                    <Button
                      onClick={handleUndoMerge}
                      variant="outline"
                      title="Hoàn tác lần gộp gần nhất (chưa lưu)"
                      className="h-9 px-4 text-xs font-bold gap-2 border-amber-400 text-amber-700 hover:bg-amber-50 cursor-pointer"
                    >
                      <Undo2 className="w-4 h-4" />
                      Tách chuyến
                    </Button>
                    <Button
                      onClick={() => void handleSaveMerges()}
                      disabled={mergeMutation.isPending}
                      title="Lưu các nhóm đã gộp — cả nhóm khớp, được duyệt và tính sản lượng"
                      className="h-9 px-4 text-xs font-bold gap-2 shadow-xs bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
                    >
                      <Save className="w-4 h-4" />
                      Lưu ({pendingMerges.length})
                    </Button>
                  </>
                )}
              </>
            )}
            {/* 2026-11-30: Thống kê CHỈ XEM — không có thao tác hàng loạt */}
            {selectedCount > 0 && currentRole !== "ROLE_STATISTICIAN" && (
              <>
                {/* 2026-11-30: bỏ "Duyệt các dòng đã chọn" — cặp khớp được hệ thống tự duyệt + tự tính sản lượng */}
                <Button
                  onClick={() => {
                    const eligible = rawItems.filter(
                      (i) =>
                        rowSelection[i.id] &&
                        i.reconciliationStatus !== "REVISION_REQUESTED",
                    );
                    if (eligible.length === 0) {
                      toast.warning(
                        "Tất cả các dòng đã chọn đều đang chờ đơn vị chỉnh sửa lại!",
                      );
                      return;
                    }
                    setIsBulkRequestModalOpen(true);
                  }}
                  disabled={saveDecisionsBulkMutation.isPending}
                  className="h-9 px-4 text-xs font-bold gap-2 shadow-xs bg-blue-600 hover:bg-blue-700 text-white cursor-pointer transition-all animate-in fade-in zoom-in-95 duration-200"
                >
                  <FileEdit className="w-4 h-4" />
                  Yêu cầu sửa ({selectedCount})
                </Button>
              </>
            )}

            <Button
              onClick={handleExportExcel}
              className="h-9 px-5 text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white gap-2 shadow-xs cursor-pointer"
            >
              <Download className="w-4 h-4" />
              Tải xuống (Excel)
            </Button>
          </div>
        </div>

        <ReconFilterContext.Provider value={reconFilterCtx}>
        <ReconciliationComparisonTables
          items={tableItems}
          rowSelection={rowSelection}
          onRowSelectionChange={setRowSelection}
          onDeleteItem={handleDeleteItem}
          onUpdateItem={handleUpdateItem}
          onApproveItem={handleApproveItem}
          onRequestChangeSubmit={handleRequestChangeSubmit}
          onResubmitItem={handleResubmitItem}
          onUnmerge={canEditTransport || canEditMining ? (g) => void handleUnmerge(g) : undefined}
        />
        </ReconFilterContext.Provider>

        {/* Modal Yêu cầu sửa hàng loạt — bỏ qua các dòng ĐANG chờ đơn vị sửa
            (gửi lại lần nữa là thừa). Dòng ĐÃ DUYỆT vẫn gửi được: theo QĐ-17
            đó là con đường DUY NHẤT để sửa lại số liệu đã duyệt. */}
        <RequestChangeModal
          isOpen={isBulkRequestModalOpen}
          onClose={() => setIsBulkRequestModalOpen(false)}
          items={rawItems.filter(
            (i) =>
              rowSelection[i.id] &&
              i.reconciliationStatus !== "REVISION_REQUESTED",
          )}
          onSubmit={handleBulkRequestChangeSubmit}
        />
        {ConfirmDialogComponent}
      </div>
    </div>
  );
};
