import React, { useState, useEffect, useMemo, useDeferredValue } from "react";
import { compareVi, compareViNumeric } from "@/lib/collator";
import { isRodaStatus, loadStatusToLevel } from "@/modules/dataentry/shared/constants";
import { resolveCatalog } from "@/modules/dataentry/shared/smartEntryLogic";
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
import { ReconciliationTabs } from "@/modules/reconciliation/components/ReconciliationTabs";
import { codeNameLabeler } from "@/modules/catalog/design/refLookup";
import {
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  Download,
  Search,
  FileEdit,
  Layers,
  Truck,
  Pickaxe,
} from "lucide-react";
import { ReconciliationComparisonTables } from "../components/ReconciliationComparisonTables";
import { RequestChangeModal } from "../components/RequestChangeModal";
import { excelService } from "@/modules/report/utils/excel-exporter";
import { applyReconFilters, RECON_FILTER_TEXT, ReconFilterContext, type ReconFilters } from "../columns/reconFilters";
import { COMMON_SUB_FIELDS, sideCode } from "../columns/reconciliationColumns";
import { groupMatchedIds, rowCargo } from "../columns/reconGroupMatch";
import { balancedDiffCols } from "../columns/reconCellDiff";
import { createSelectionStore, useSelectedIds, type SelectionStore } from "@/components/table/rowSelection";
import { toast } from "sonner";
import { boundedRange, currentMonthRange, MAX_LIST_DAYS } from "@/lib/utils";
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
  mapRowResponseToReconciliationItem,
} from "../services/reconciliation.service";
import {
  type CardFilterType,
  KpiCard,
  StatCard,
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

/**
 * "Số liệu khớp" của thẻ thống kê (2026-12-05, chủ dự án: "sao chưa khớp và sai lệch khác số nhau thế, để cho tôi các trạng thái
 * sau: Tất cả / Số liệu khớp / Số liệu chưa khớp"): dòng ĐÃ DUYỆT (kể cả hệ thống tự duyệt khi khớp tổng chuyến theo loại hàng)
 * hoặc cặp khớp 1–1 → khớp; còn lại → chưa khớp. Khớp + chưa khớp = Tất cả.
 */
const isKhop = (item: ReconciliationItem) => item.reconciliationStatus === "APPROVED" || isMatchedItem(item);

/** Chữ để TÌM KIẾM của một dòng = chữ đang hiển thị ở MỌI cột của bảng (2026-12-05: "ô tìm kiếm nào cũng cho tìm theo các trường ở bảng"). */
// Nhớ sẵn theo dòng (dòng mới sau mỗi lần tải là object mới → tự tính lại): gõ từng phím không dựng lại chữ của 11.000 dòng
const searchTextCache = new WeakMap<ReconciliationItem, string>();
const searchTextOf = (item: ReconciliationItem): string => {
  let s = searchTextCache.get(item);
  if (s === undefined) {
    s = buildSearchText(item);
    searchTextCache.set(item, s);
  }
  return s;
};
const buildSearchText = (item: ReconciliationItem): string => {
  const parts: string[] = [];
  for (const f of COMMON_SUB_FIELDS) {
    const v = f.render(item);
    if (typeof v === "string" || typeof v === "number") parts.push(String(v));
  }
  for (const get of Object.values(RECON_FILTER_TEXT)) parts.push(get(item));
  parts.push(
    item.transportRecord?.operatorBadgeNo ?? "",
    item.transportRecord?.employeeFullName ?? "",
    item.miningRecord?.operatorBadgeNo ?? "",
    item.miningRecord?.employeeFullName ?? "",
    isKhop(item) ? "khớp" : "chưa khớp",
  );
  return parts.join(" ").toLowerCase();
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
  // 2026-12-08 (chủ dự án: "Đối chiếu trước … Đảm bảo luôn nhanh") THAY chốt 2026-12-01: mặc định THÁNG HIỆN TẠI, ô trống = theo tháng
  // của ô còn lại, tối đa MAX_LIST_DAYS ngày (máy chủ cũng chặn) — không còn dựng/tải toàn bộ Đối chiếu từ trước tới nay.
  const [startDate, setStartDate] = useState(() => currentMonthRange().from);
  const [endDate, setEndDate] = useState(() => currentMonthRange().to);
  const range = useMemo(() => boundedRange(startDate, endDate), [startDate, endDate]);
  const [selectedShifts, setSelectedShifts] = useState<string[]>([]);
  const [selectedVehicles, setSelectedVehicles] = useState<string[]>([]);
  const [searchKeyword, setSearchKeyword] = useState("");
  // 2026-11-30 (chủ dự án: "đối chiếu hiện tất cả"): mở trang hiện TẤT CẢ dòng; lọc lệch qua thẻ "SAI LỆCH".
  const [cardFilter, setCardFilter] = useState<CardFilterType>("all");
  // ô số nhanh «Báo chuyến …»: bấm = chỉ giữ các dòng có chuyến của bên đó
  const [sideFilter, setSideFilter] = useState<"mining" | "transport" | null>(null);
  // 2026-12-04 (chủ dự án: "dùng chung 1 bảng thôi, xếp sẵn theo từng số xe, sau đó user sẽ gộp/ chỉnh sửa"): bỏ 2 phương
  // án (bảng cộng tổng theo xe – máy xúc VehicleTripSummaryTable không còn hiện).
  // (Gộp chuyến 2026-12-04 đã BỎ cùng ngày — chủ dự án: "mỗi chuyến còn liên quan cung độ khác, nên tôi nghĩ user sẽ tự so
  // và duyệt thôi, không cần gộp làm gì, vì sẽ dựa theo từng chuyến của vận tải để tính sản lượng".)

  const [rawItems, setRawItems] = useState<ReconciliationItem[]>([]);
  // 2026-12-08 (hiệu năng: "200 dòng ấn chọn tất cả là treo"): tập chọn ở KHO NGOÀI — ô tick tự cập nhật, bảng không vẽ lại khi
  // chọn (components/table/rowSelection.tsx). `rowSelection[id]` giữ như cũ cho các chỗ đọc (đếm, Yêu cầu sửa, Tải xuống).
  const [selectionStore] = useState<SelectionStore>(createSelectionStore);
  const selectedIdSet = useSelectedIds(selectionStore);
  const rowSelection = useMemo<Record<string, boolean>>(() => {
    const o: Record<string, boolean> = {};
    selectedIdSet.forEach((id) => (o[id] = true));
    return o;
  }, [selectedIdSet]);
  const setRowSelection = (next: Record<string, boolean>) =>
    selectionStore.replace(new Set(Object.keys(next).filter((k) => next[k])));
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

  // 2026-12-05 (tải nhanh): KHÔNG gửi Ca / Số xe lên máy chủ nữa — đổi lọc Ca/Số xe trước đây tải lại TOÀN BỘ dữ liệu.
  // Lọc hai thứ này ở trình duyệt (baseFilteredRaw bên dưới — vốn đã lọc lại y như vậy); khoá ghép cặp chứa Ca + Số xe
  // nên ghép trên toàn bộ rồi lọc cho ra đúng các dòng như khi máy chủ lọc trước.
  const { data: apiResponse, isFetching } = useReconciliationSearchQuery({
    fromDate: range.from,
    toDate: range.to,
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
  // 2026-12-05 (chủ dự án: "combo box hiện mã-tên để chọn, sau khi chọn thì hiện mã"): danh sách "mã - tên", thẻ đã chọn hiện mã
  const vehicleLabel = useMemo(() => codeNameLabeler(rawVehicles ?? []), [rawVehicles]);

  // 2026-12-05: BỎ nút "Duyệt" tay hàng loạt (chủ dự án: "bỏ nút duyệt chuyến đi vì không cần nữa") — chuyến khớp (cặp 1–1
  // hoặc khớp TỔNG theo loại hàng) được hệ thống tự duyệt (ReconciliationService.autoApproveMatched).
  // gõ ô tìm kiếm: ô chữ cập nhật ngay, bảng lọc theo sau (không khoá bàn phím khi nhiều dòng)
  const kw = useDeferredValue(searchKeyword).toLowerCase().trim();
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
      // tìm theo MỌI trường đang hiển thị ở bảng (2026-12-05)
      if (kw && !searchTextOf(item).includes(kw)) return false;
      return true;
    });
  }, [rawItems, selectedShifts, selectedVehicles, kw]);
  // Xếp sẵn theo SỐ XE (so số tự nhiên: 96 < 100 < 101A), trong cùng xe theo Ngày, Ca, Máy xúc; rồi gộp nhóm (trừ khi Xem tách)
  const baseFilteredItems = useMemo(() => {
    const ck = (i: ReconciliationItem) => i.commonKey;
    // 2026-12-05 (tải nhanh): Intl.Collator dùng chung thay localeCompare(…, "vi") — cùng thứ tự, nhanh ~30 lần
    const sorted = [...baseFilteredRaw].sort(
      (a, b) =>
        compareViNumeric(String(ck(a).vehicleNo ?? ""), String(ck(b).vehicleNo ?? "")) ||
        (ck(a).year ?? 0) - (ck(b).year ?? 0) ||
        (ck(a).month ?? 0) - (ck(b).month ?? 0) ||
        (ck(a).day ?? 0) - (ck(b).day ?? 0) ||
        compareViNumeric(String(ck(a).shift ?? ""), String(ck(b).shift ?? "")) ||
        compareViNumeric(
          String((a.backendRow as { excavatorName?: string } | undefined)?.excavatorName ?? ""),
          String((b.backendRow as { excavatorName?: string } | undefined)?.excavatorName ?? "")) ||
        // 2026-12-04 (chủ dự án: "đầu tiên bạn phải gom theo loại hàng trước"): trong nhóm, các dòng CÙNG LOẠI HÀNG liền nhau
        compareVi(rowCargo(a), rowCargo(b)),
    );
    return sorted;
  }, [baseFilteredRaw]);

  // 3 thẻ: Tất cả / Số liệu khớp / Số liệu chưa khớp (2026-12-05) — xem isKhop
  const displayItems = useMemo(() => {
    let list = baseFilteredItems;
    if (sideFilter === "mining") list = list.filter((i) => !!i.miningRecord);
    if (sideFilter === "transport") list = list.filter((i) => !!i.transportRecord);
    if (cardFilter === "matched") return list.filter(isKhop);
    if (cardFilter === "mismatch") return list.filter((i) => !isKhop(i));
    return list;
  }, [baseFilteredItems, cardFilter, sideFilter]);

  // 2026-12-04 (chủ dự án: "thêm cho tôi nút ba chấm lọc ở từng tiêu đề cột bên trong"): lọc kiểu Excel theo từng cột
  const [colFilters, setColFilters] = useState<ReconFilters>({});
  // Khớp tổng nhóm tính trên MỌI dòng trước lọc cột (2026-12-08, lọc cột Kết quả): biểu tượng ở ô và bộ lọc cột Kết quả dùng
  // chung tập này → lọc cột khác (vd Người nhập) không làm mất tick khớp tổng của nhóm.
  const groupMatched = useMemo(() => groupMatchedIds(displayItems), [displayItems]);
  const balancedDiffs = useMemo(() => balancedDiffCols(displayItems), [displayItems]);
  const tableItems = useMemo(
    () => applyReconFilters(displayItems, colFilters, undefined, groupMatched),
    [displayItems, colFilters, groupMatched],
  );
  const reconFilterCtx = useMemo(
    () => ({
      items: displayItems,
      groupMatched,
      filters: colFilters,
      setFilter: (colId: string, values: string[] | null) =>
        setColFilters((prev) => {
          const next = { ...prev };
          if (values == null) delete next[colId];
          else next[colId] = values;
          return next;
        }),
    }),
    [displayItems, colFilters, groupMatched],
  );

  // 3 thẻ đếm theo ĐÚNG dữ liệu bảng bên dưới (2026-12-19, chủ dự án: "phải hiện theo dữ liệu hiển thị bên dưới, lọc xong thì số liệu
  // hiển thị tương ứng"): áp thêm bộ lọc ⋮ theo cột lên tập trước thẻ (không phụ thuộc thẻ đang chọn → vẫn thấy cả 2 con số khớp/chưa khớp).
  const kpiItems = useMemo(
    () => (Object.keys(colFilters).length ? applyReconFilters(baseFilteredItems, colFilters, undefined, groupMatchedIds(baseFilteredItems)) : baseFilteredItems),
    [baseFilteredItems, colFilters],
  );
  const totalAllCount = kpiItems.length;

  const matchedCount = useMemo(() => {
    return kpiItems.filter(isKhop).length;
  }, [kpiItems]);

  const totalRows = kpiItems.length;
  const matchedPct =
    totalRows > 0 ? Math.round((matchedCount / totalRows) * 100) : 0;
  const mismatchCount = totalRows - matchedCount;
  const mismatchPct = totalRows > 0 ? 100 - matchedPct : 0;

  const handleCardClick = (type: CardFilterType) => {
    setCardFilter((prev) => (prev === type ? "all" : type));
  };

  const handleExportExcel = async () => {
    // 2026-12-04: xuất đúng 3 vùng của bảng (Thông tin chung theo Vận tải · Vận tải · Khai thác) + kết quả — trước đây ghi
    // thẳng đối tượng lồng nhau nên ra "[object Object]"
    const p2 = (n?: number) => (n ? String(n).padStart(2, "0") : "");
    // 2026-12-05 ("khi tôi tick hàng, tôi ấn tải xuống thì tải hàng tôi tick thôi thay vì tải hết")
    const ticked = tableItems.filter((it) => rowSelection[it.id]);
    const source = ticked.length > 0 ? ticked : tableItems;
    const rows = source.map((it, i) => {
      const b = ((it as { backendRow?: Record<string, unknown> }).backendRow ?? {}) as Record<string, string | undefined>;
      const t = it.transportRecord;
      const m = it.miningRecord;
      return {
        STT: i + 1,
        Năm: it.commonKey.year ?? "",
        Tháng: p2(it.commonKey.month),
        Ngày: p2(it.commonKey.day),
        Ca: it.commonKey.shift,
        // 2026-12-05: hiện MÃ như bảng (chưa có mã thì tên)
        "Khu vực xúc": b.excavationAreaCode || b.excavationAreaName || "",
        "Số xe": it.commonKey.vehicleNo,
        "ĐVQL xe": b.vehicleUnitCode ?? "",
        "Máy xúc": b.excavatorCode || b.excavatorName || "",
        "ĐVQL máy": b.excavatorUnitCode ?? "",
        "Nơi dỡ tải": b.unloadingPointCode || b.unloadingPointName || "",
        "Tầng dỡ tải": b.unloadingFloor ?? "",
        "Cung độ toàn tuyến (km)": b.totalRouteDistanceKm ?? "",
        "Nâng tải toàn tuyến (m)": b.totalRouteLiftM ?? "",
        "VT - Loại hàng": t ? sideCode(it, "t", "cargo") || t.cargoType || "" : "",
        "VT - Số chuyến": t?.tripCount ?? "",
        "VT - Roda": t?.loadStatus ?? "",
        "VT - Nơi nhận tải": t ? sideCode(it, "t", "receiving") || t.receivingPointName || "" : "",
        "VT - Tầng nhận tải": t?.receivingFloor ?? "",
        "VT - Người nhập": t?.enteredBy ?? "",
        "KT - Loại hàng": m ? sideCode(it, "m", "cargo") || m.material || "" : "",
        "KT - Số chuyến": m?.tripCount ?? "",
        "KT - Roda": m?.loadStatus ?? "",
        "KT - Nơi nhận tải": m ? sideCode(it, "m", "receiving") || m.receivingPointName || "" : "",
        "KT - Tầng nhận tải": m?.receivingFloor ?? "",
        "KT - Người nhập": m?.enteredBy ?? "",
        "Kết quả": isKhop(it) ? "Khớp" : "Chưa khớp",
      };
    });
    await excelService.exportToExcel(rows, "DoiChieu_BaoChuyen", "ĐỐI CHIẾU");
    toast.success(ticked.length > 0 ? `Đã xuất ${ticked.length} dòng đã chọn ra file Excel!` : "Đã xuất báo cáo đối chiếu ra file Excel!");
  };

  const handleDeleteItem = (id: string) => {
    setRawItems((prev) => prev.filter((i) => i.id !== id));
  };

  /**
   * Dựng payload lưu cho MỘT dòng (cả bên Vận tải / Khai thác nếu có ô đổi). `null` = không có backendRow; `[]` = không có gì đổi.
   * Tách riêng (2026-12-19) để "Lưu tất cả" của sao chép cả cột gom nhiều dòng vào MỘT lần gọi máy chủ. Ném Error khi danh mục không khớp.
   */
  const buildUpdatePayload = (updatedItem: ReconciliationItem): any[] | null => {
    const originalItem = rawItems.find((i) => i.id === updatedItem.id);
    const bRow =
      (updatedItem as any).backendRow || (originalItem as any)?.backendRow;

    if (!bRow) {
      console.warn("Không tìm thấy backendRow cho dòng:", updatedItem.id);
      return null;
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
        // 2026-12-08: ô giữ MÃ — tra theo mã, tên chỉ khi duy nhất
        const rp = resolveCatalog(masterData.rawReceivingPoints as { id: number; name: string; code?: string }[] | undefined, now.receivingPointName);
        if (!rp) throw new Error(`Không tìm thấy Nơi nhận tải "${now.receivingPointName}" trong danh mục`);
        out.receivingPointId = Number(rp.id);
      }
      if ((now?.receivingFloor ?? "") !== (before?.receivingFloor ?? "")) out.receivingFloor = now?.receivingFloor ?? "";
      return out;
    };

    if (!isTransportChanged && !isMiningChanged) return [];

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

    {
      const payload: any[] = [];

      if (isTransportChanged) {
        const tRec = updatedItem.transportRecord!;
        const loadInfo = parseLoadLevel(tRec.loadStatus);

        // 2026-12-08 (chủ dự án: "phải tra theo mã chứ, mã là duy nhất"): trước tra theo TÊN → sửa bất kỳ ô nào của dòng cũng
        // có thể đổi ĐĐLT.VIA thành SPNT_UOT.VIA (cùng tên). Giờ ô giữ MÃ, tra theo mã; không ra thì giữ nguyên loại hàng cũ.
        const cargoType = resolveCatalog(masterData.rawCargoTypes, tRec.cargoType || bRow.transportData?.cargoTypeCode);
        if (tRec.cargoType && !cargoType) throw new Error(`Không tìm thấy Loại hàng "${tRec.cargoType}" trong danh mục`);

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

        const cargoType = resolveCatalog(masterData.rawCargoTypes, mRec.material || bRow.excavationData?.cargoTypeCode);
        if (mRec.material && !cargoType) throw new Error(`Không tìm thấy Loại hàng "${mRec.material}" trong danh mục`);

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

      return payload;
    }
  };

  const handleUpdateItem = async (updatedItem: ReconciliationItem) => {
    // Optimistic UI
    const payloadFor = () => buildUpdatePayload(updatedItem);
    setRawItems((prev) =>
      prev.map((i) => (i.id === updatedItem.id ? updatedItem : i)),
    );
    try {
      const payload = payloadFor();
      if (payload == null) return;
      if (payload.length === 0) {
        toast.info("Không có thay đổi dữ liệu cần lưu!");
        return;
      }
      await updateTripsBulkMutation.mutateAsync(payload);
      toast.success("Đã cập nhật chuyến thành công!");
    } catch (err: any) {
      console.error("Lỗi khi cập nhật chuyến:", err);
      const msg =
        err.response?.data?.message || err.message || "Lỗi khi lưu chuyến";
      toast.error(`Cập nhật thất bại: ${msg}`);
    }
  };

  /** Lưu NHIỀU dòng một lượt (nút "Lưu tất cả" sau khi sao chép cả cột): một lần gọi máy chủ cho toàn bộ dòng có ô đổi. */
  const handleUpdateItems = async (updatedItems: ReconciliationItem[]) => {
    try {
      const payload: any[] = [];
      for (const it of updatedItems) payload.push(...(buildUpdatePayload(it) ?? []));
      const changedIds = new Set(updatedItems.map((i) => i.id));
      setRawItems((prev) => prev.map((i) => (changedIds.has(i.id) ? updatedItems.find((u) => u.id === i.id)! : i)));
      if (payload.length === 0) {
        toast.info("Không có thay đổi dữ liệu cần lưu!");
        return true;
      }
      await updateTripsBulkMutation.mutateAsync(payload);
      toast.success(`Đã cập nhật ${updatedItems.length} dòng!`);
      return true;
    } catch (err: any) {
      console.error("Lỗi khi cập nhật nhiều chuyến:", err);
      toast.error(`Cập nhật thất bại: ${err.response?.data?.message || err.message || "Lỗi khi lưu chuyến"}`);
      return false;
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
  // 2 ô số nhanh: tổng Số chuyến báo của từng bên, theo dữ liệu đang lọc (Ca / Số xe / Tìm kiếm)
  const tripsMining = baseFilteredRaw.reduce((s, i) => s + Number(i.miningRecord?.tripCount ?? 0), 0);
  const tripsTransport = baseFilteredRaw.reduce((s, i) => s + Number(i.transportRecord?.tripCount ?? 0), 0);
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
    // 2026-12-05: chỉ còn 3 thẻ — Tất cả / Số liệu khớp / Số liệu chưa khớp (khớp + chưa khớp = tất cả)
    {
      key: "matched",
      label: "SỐ LIỆU KHỚP",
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
      label: "SỐ LIỆU CHƯA KHỚP",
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

      <ReconciliationTabs />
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
          {range.clamped && (
            <span className="pb-2 text-xs text-amber-700 dark:text-amber-400">
              Mỗi lần xem tối đa {MAX_LIST_DAYS} ngày — đang hiện {range.from.split("-").reverse().join("/")} → {range.to.split("-").reverse().join("/")}
            </span>
          )}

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
              itemToStringLabel={vehicleLabel}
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
                  {(item: string) => (
                    <ComboboxItem
                      key={item}
                      value={item}
                      className="text-xs py-1.5"
                    >
                      {vehicleLabel(item)}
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
                placeholder="Tìm kiếm"
                value={searchKeyword}
                onChange={(e) => setSearchKeyword(e.target.value)}
                className="h-9 text-xs pl-8 bg-white dark:bg-gray-900"
              />
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
        {kpiCards.map((card) => (
          <KpiCard
            key={card.key}
            config={card}
            isActive={cardFilter === card.key}
            onClick={() => handleCardClick(card.key)}
          />
        ))}
        <StatCard label="Báo chuyến Khai thác" value={tripsMining} icon={Pickaxe} tone="sky" active={sideFilter === "mining"} onClick={() => setSideFilter((s) => (s === "mining" ? null : "mining"))} />
        <StatCard label="Báo chuyến Vận tải" value={tripsTransport} icon={Truck} tone="emerald" active={sideFilter === "transport"} onClick={() => setSideFilter((s) => (s === "transport" ? null : "transport"))} />
      </div>

      {/* ══ 4. RECONCILIATION TABLE ═══════════════════════════════════════ */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-gray-700 dark:text-gray-300 uppercase tracking-wide">
              Bảng danh sách kết quả đối chiếu
            </span>
          </div>

          <div className="flex items-center gap-2.5 ml-auto">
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

        {isFetching && (
          <div role="status" className="mb-2 text-xs text-blue-700 dark:text-blue-300">
            Đang tải dữ liệu đối chiếu…
          </div>
        )}
        <ReconFilterContext.Provider value={reconFilterCtx}>
        <ReconciliationComparisonTables
          items={tableItems}
          groupMatched={groupMatched}
          balancedDiffs={balancedDiffs}
          selection={selectionStore}
          onDeleteItem={handleDeleteItem}
          onUpdateItem={handleUpdateItem}
          onUpdateItems={handleUpdateItems}
          onApproveItem={handleApproveItem}
          onRequestChangeSubmit={handleRequestChangeSubmit}
          onResubmitItem={handleResubmitItem}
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
