import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useConfirmDialog } from "@/components/ui/confirm-dialog";
import { useRowSelection } from "./useRowSelection";
import { useExcelImportExport, type ExcelImportResultData } from "./useExcelImportExport";
import type { RemovedRowsMode } from "../shared/removedRows";
import { draftsForSelectedTrips } from "../shared/selectedTripDrafts";

export interface UseEntryPageLogicOptions<
  TRow extends { id?: string | number; status?: string },
  TResponse = any,
  TDraft = any
> {
  // Domain / Service config
  title: string;
  filePrefix: string;
  startDate: string;
  endDate: string;
  tripRows: TRow[];
  fuelRows: TRow[];

  // API operations
  fetchReportById: (id: number) => Promise<{ data?: TResponse; success?: boolean }>;
  /** Nhiều phiếu trong MỘT yêu cầu (2026-12-08) — có thì "Chỉnh sửa" nhiều dòng dùng hàm này thay cho N lần fetchReportById */
  fetchReportsByIds?: (ids: number[]) => Promise<TResponse[]>;
  mapReportResponseToDraft: (data: TResponse) => TDraft;
  fetchTripById?: (tripId: number) => Promise<{ data?: any; success?: boolean }>;
  mapTripResponseToDraft?: (data: any, baseRecord?: TRow) => TDraft;
  bulkDeleteReport: (ids: number[]) => Promise<{ data?: { deletedCount?: number } } | any>;
  bulkDeleteTrips?: (ids: number[]) => Promise<{ data?: { deletedCount?: number } } | any>;
  /** Bảng báo nhiên liệu: xoá SỐ NHIÊN LIỆU của các ca (theo mã ca), chuyến giữ nguyên — có thì dòng nhiên liệu không còn xoá cả ca (2026-12-22) */
  clearFuel?: (reportIds: number[]) => Promise<{ data?: { deletedCount?: number } } | any>;
  refetch: () => Promise<any> | void;

  // Import / Export
  importReports: (file: File, removed: RemovedRowsMode) => Promise<{ data?: ExcelImportResultData; success?: boolean; message?: string }>;
  exportReports: (params: { fromDate: string; toDate: string }) => Promise<Blob>;
  /** Tải chỉ các chuyến đang tick (2026-12-05). */
  exportSelectedReports?: (params: { fromDate: string; toDate: string; tripIds: number[]; all?: boolean }) => Promise<Blob>;

  // Store actions
  loadSessionsForEdit: (drafts: TDraft[]) => void;
  initDrafts?: () => void;

  // Confirm dialog customization
  deleteDialogTitle?: string;
  deleteDialogDescription?: (count: number) => string;
}

/**
 * Nút Xoá làm gì với các dòng đang chọn (2026-12-22): chỉ bảng nhiên liệu → xoá số nhiên liệu ("fuel"); chọn ở cả hai bảng khi trang có xoá
 * nhiên liệu riêng → yêu cầu bỏ chọn một bên ("mixed"); chỉ bảng chuyến → xoá chuyến ("trips"); còn lại → xoá báo cáo ca như cũ ("reports").
 */
export function deleteMode(trips: number, fuel: number, hasClearFuel: boolean, hasDeleteTrips: boolean): "fuel" | "mixed" | "trips" | "reports" {
  if (hasClearFuel && fuel > 0 && trips === 0) return "fuel";
  if (hasClearFuel && fuel > 0 && trips > 0) return "mixed";
  if (trips > 0 && fuel === 0 && hasDeleteTrips) return "trips";
  return "reports";
}

/**
 * Thông báo "Đang tải…" CHỈ hiện khi phải chờ quá 400 ms (2026-12-09, hiệu năng): tải nhanh thì mở thẳng form, không dựng rồi gỡ
 * thông báo (đo bản dev: riêng việc đó ~150 ms). Gọi `cancel()` khi xong.
 */
function slowToast(message: string) {
  const id = `slow-${Date.now()}`;
  const timer = setTimeout(() => toast.loading(message, { id }), 400);
  return { id, cancel: () => clearTimeout(timer) };
}

export function useEntryPageLogic<
  TRow extends { id?: string | number; status?: string },
  TResponse = any,
  TDraft = any
>({
  title,
  filePrefix,
  startDate,
  endDate,
  tripRows,
  fuelRows,
  fetchReportById,
  fetchReportsByIds,
  mapReportResponseToDraft,
  fetchTripById,
  mapTripResponseToDraft,
  bulkDeleteReport,
  bulkDeleteTrips,
  clearFuel,
  refetch,
  importReports,
  exportReports,
  exportSelectedReports,
  loadSessionsForEdit,
  initDrafts,
  deleteDialogTitle = "Xác nhận xóa bản ghi",
  deleteDialogDescription,
}: UseEntryPageLogicOptions<TRow, TResponse, TDraft>) {
  const [isEntryModalOpen, setIsEntryModalOpen] = useState(false);
  const [entryModalMode, setEntryModalMode] = useState<"add" | "edit">("add");

  // Selection hooks for 2 tables
  const tripSelection = useRowSelection(tripRows);
  const fuelSelection = useRowSelection(fuelRows);

  const selectedCount = tripSelection.selectedIds.size + fuelSelection.selectedIds.size;

  // 2026-12-08 (bảng phân trang máy chủ): `tripRows`/`fuelRows` chỉ là TRANG đang xem — nhớ mọi dòng đã thấy để Sửa / Xoá / Tải xuống
  // vẫn biết các dòng đã tick ở trang khác.
  const knownRef = useRef(new Map<string, TRow>());
  for (const r of tripRows) if (r.id != null) knownRef.current.set(String(r.id), r);
  for (const r of fuelRows) if (r.id != null) knownRef.current.set(String(r.id), r);
  const knownOf = (ids: Set<string>): TRow[] =>
    Array.from(ids).map((id) => knownRef.current.get(id)).filter((r): r is TRow => r !== undefined);
  const selectedTripRows = knownOf(tripSelection.selectedIds);
  const selectedFuelRows = knownOf(fuelSelection.selectedIds);

  const clearAllSelection = () => {
    tripSelection.clearSelection();
    fuelSelection.clearSelection();
    knownRef.current.clear();
  };
  // 2026-12-09: đổi khoảng ngày thì bỏ tick — dòng ngoài khoảng không còn thấy mà vẫn bị Sửa/Xoá, tải xuống thiếu dòng
  const rangeRef = useRef(`${startDate}|${endDate}`);
  useEffect(() => {
    const range = `${startDate}|${endDate}`;
    if (rangeRef.current === range) return;
    rangeRef.current = range;
    clearAllSelection();
  });

  const { confirm, ConfirmDialogComponent } = useConfirmDialog();

  // Excel import / export hook
  const excel = useExcelImportExport({
    confirm,
    title,
    filePrefix,
    startDate,
    endDate,
    importFn: importReports,
    exportFn: exportReports,
    exportSelectedFn: exportSelectedReports,
    // mã CHUYẾN của các dòng đang tick ở bảng chuyến (dòng chưa có mã chuyến thì bỏ qua)
    getSelectedTripIds: () =>
      knownOf(tripSelection.selectedIds)
        .map((r) => Number((r as { tripId?: number | string }).tripId))
        .filter((n) => Number.isFinite(n) && n > 0),
    onSuccess: async () => {
      await refetch();
    },
  });

  // Open modal for Add
  const handleAddNew = () => {
    if (initDrafts) {
      initDrafts();
    }
    setEntryModalMode("add");
    setIsEntryModalOpen(true);
  };

  // 2026-12-03 (chủ dự án: "Thêm mới bỏ F3"): bỏ phím tắt F3 mở form Thêm mới ở trang Nhập liệu Vận tải / Khai thác.

  // Tải chi tiết 1 chuyến (Bảng 1) và mở modal sửa — dùng chung cho cả
  // "Chỉnh sửa" ở header (yêu cầu chọn đúng 1 dòng qua checkbox) VÀ nút bút
  // chì sửa nhanh theo từng dòng (không cần chọn checkbox trước).
  // Trả về `false` nếu API chưa hỗ trợ sửa theo chuyến (thiếu fetchTripById/
  // mapTripResponseToDraft) để nơi gọi tự quyết định fallback.
  const editTripByRow = async (
    selectedTripRow: TRow | undefined,
  ): Promise<boolean> => {
    if (!fetchTripById || !mapTripResponseToDraft) {
      return false;
    }
    if (!selectedTripRow) {
      toast.warning("Không tìm thấy chuyến để chỉnh sửa!");
      return true;
    }

    // 2026-11-30 (chủ dự án: "cho phép user chỉnh sửa"): chuyến đã khớp cũng sửa được — máy chủ mở lại cặp để so lại;
    // chỉ tháng đã khoá sổ (cài đặt Khoá sổ hằng tháng) mới bị máy chủ từ chối.

    const tripId =
      (selectedTripRow as any)?.tripId ??
      (typeof selectedTripRow.id === "number"
        ? selectedTripRow.id
        : Number(String(selectedTripRow.id).replace(/\D/g, "")));

    if (!tripId || isNaN(tripId)) {
      toast.warning("Không tìm thấy mã chuyến để chỉnh sửa!");
      return true;
    }

    const slow = slowToast("Đang tải dữ liệu chi tiết chuyến...");
    const toastId = slow.id;
    try {
      const res = await fetchTripById(tripId);
      if (!res?.data) {
        toast.error("Không tải được thông tin chi tiết của chuyến!", {
          id: toastId,
        });
        return true;
      }

      const draft = mapTripResponseToDraft(res.data, selectedTripRow);
      toast.dismiss(toastId);
      loadSessionsForEdit([draft]);
      setEntryModalMode("edit");
      setIsEntryModalOpen(true);
    } catch (err: any) {
      console.error("[Fetch Trip Detail Error]", err);
      toast.error(
        `Không thể tải chi tiết chuyến: ${err.message || "Lỗi máy chủ"}`,
        { id: toastId },
      );
    } finally {
      slow.cancel();
    }
    return true;
  };

  // Sửa nhanh 1 dòng từ nút bút chì đầu dòng — không cần chọn checkbox
  // trước, gọi thẳng đúng chuyến của dòng đó.
  const handleEditRow = async (row: TRow) => {
    const handled = await editTripByRow(row);
    if (!handled) {
      toast.warning("Chức năng sửa nhanh theo dòng chưa được hỗ trợ!");
    }
  };

  // Edit selected records
  const handleEditSelected = async () => {
    // 1. Nếu chỉ chọn đúng 1 chuyến ở Bảng 1 (Chuyến) và có cung cấp API fetch chi tiết chuyến
    const isSingleTripSelected =
      tripSelection.selectedIds.size === 1 &&
      fuelSelection.selectedIds.size === 0 &&
      Boolean(fetchTripById) &&
      Boolean(mapTripResponseToDraft);

    if (isSingleTripSelected) {
      const selectedTripRow = selectedTripRows[0];
      await editTripByRow(selectedTripRow);
      return;
    }
    const selectedRows = [...selectedTripRows, ...selectedFuelRows];

    const selectedIdsArray = Array.from(
      new Set(
        selectedRows
          .map(
            (r: any) =>
              r.reportId ??
              (typeof r.id === "number"
                ? r.id
                : Number(String(r.id).replace(/\D/g, ""))),
          )
          .filter((id) => Boolean(id) && !isNaN(id)),
      ),
    );

    if (selectedIdsArray.length === 0) {
      toast.warning("Vui lòng chọn bản ghi để chỉnh sửa!");
      return;
    }

    // 2026-11-30: chuyến đã khớp cũng sửa được (máy chủ chỉ chặn tháng đã khoá sổ)

    const slow = slowToast(
      selectedIdsArray.length === 1
        ? "Đang tải dữ liệu chi tiết báo cáo..."
        : `Đang tải dữ liệu ${selectedIdsArray.length} báo cáo...`,
    );
    const toastId = slow.id;

    try {
      // 2026-12-08 (chủ dự án: "chọn 200 dòng ấn chỉnh sửa thì bị treo và giật"): MỘT yêu cầu cho mọi phiếu (POST /by-ids) thay
      // cho N lần GET /{id} (trình duyệt chỉ chạy ~6 yêu cầu song song → 200 phiếu = hàng chục lượt chờ nối tiếp)
      const datas: TResponse[] = fetchReportsByIds
        ? await fetchReportsByIds(selectedIdsArray)
        : (
            await Promise.all(
              selectedIdsArray.map((id) =>
                fetchReportById(id).catch((err) => {
                  console.error(`Lỗi tải báo cáo #${id}:`, err);
                  return null;
                }),
              ),
            )
          )
            .map((res) => res?.data)
            .filter((d): d is TResponse => Boolean(d));

      // 2026-12-23 (chủ dự án: "ấn chỉnh sửa không đúng dữ liệu đã chọn"): chỉ tick dòng ở bảng CHUYẾN → mở đúng các chuyến đã
      // tick, mỗi chuyến một dòng sửa theo chuyến (như sửa 1 chuyến). Trước đây mở cả PHIẾU chứa chuyến → hiện cả các chuyến
      // khác của phiếu (máy xúc / nơi nhận khác) mà người dùng không chọn. Tick ở bảng nhiên liệu vẫn sửa theo phiếu.
      const tripOnly = selectedFuelRows.length === 0 && selectedTripRows.length > 0;
      const drafts = tripOnly
        ? draftsForSelectedTrips(datas, selectedTripRows, mapReportResponseToDraft)
        : datas.map((d) => mapReportResponseToDraft(d));

      if (drafts.length === 0) {
        toast.error("Không tải được thông tin chi tiết của bản ghi nào!", {
          id: toastId,
        });
        return;
      }

      toast.dismiss(toastId);
      loadSessionsForEdit(drafts);
      setEntryModalMode("edit");
      setIsEntryModalOpen(true);
    } catch (err: any) {
      console.error("[Fetch Detail Error]", err);
      toast.error(
        `Không thể tải chi tiết báo cáo: ${err.message || "Lỗi máy chủ"}`,
        { id: toastId },
      );
    } finally {
      slow.cancel();
    }
  };

  // Delete selected records
  const handleDeleteSelected = async () => {
    // 2026-12-22 (chủ dự án: "xóa nhiên liệu thì xóa nhiên liệu của xe thôi"): dòng Bảng báo nhiên liệu chỉ xoá số nhiên liệu của ca đó —
    // trước đây rơi xuống nhánh "xoá báo cáo ca" bên dưới và mất luôn mọi chuyến của xe trong ca (lỗi thật 6883: 2 lần xoá mất 86 chuyến).
    if (deleteMode(tripSelection.selectedIds.size, fuelSelection.selectedIds.size, !!clearFuel, !!bulkDeleteTrips) === "fuel") {
      const reportIds = Array.from(new Set(selectedFuelRows.map((r: any) => Number(r.reportId)).filter((id) => Number.isFinite(id) && id > 0)));
      if (reportIds.length === 0) {
        toast.warning("Vui lòng chọn ít nhất 1 dòng nhiên liệu để xoá!");
        return;
      }
      const ok = await confirm({
        title: "Xác nhận xoá số nhiên liệu",
        description: `Xoá số nhiên liệu (tồn đầu, lĩnh, tồn cuối, sử dụng) của ${reportIds.length} xe-ca đã chọn? Các chuyến của xe vẫn giữ nguyên.`,
        confirmText: "Xoá nhiên liệu",
        cancelText: "Hủy bỏ",
        variant: "destructive",
      });
      if (!ok) return;
      const toastId = toast.loading("Đang xoá số nhiên liệu...");
      try {
        const res = await clearFuel!(reportIds);
        fuelSelection.clearSelection();
        toast.success(`Đã xoá số nhiên liệu của ${res?.data?.deletedCount ?? reportIds.length} xe-ca.`, { id: toastId });
        await refetch();
      } catch (err: any) {
        toast.error(`Xoá thất bại: ${err.response?.data?.message || err.message || "Lỗi khi xoá nhiên liệu"}`, { id: toastId });
      }
      return;
    }
    if (deleteMode(tripSelection.selectedIds.size, fuelSelection.selectedIds.size, !!clearFuel, !!bulkDeleteTrips) === "mixed") {
      toast.warning("Đang chọn ở cả hai bảng — bỏ chọn một bảng rồi xoá (chuyến và nhiên liệu xoá riêng).");
      return;
    }
    const isOnlyTripSelected =
      tripSelection.selectedIds.size > 0 &&
      fuelSelection.selectedIds.size === 0 &&
      Boolean(bulkDeleteTrips);

    if (isOnlyTripSelected) {
      // Xóa ở cấp độ Chuyến xe (Bảng 1)
      const selectedTrips = selectedTripRows;

      const tripIds = Array.from(
        new Set(
          selectedTrips
            .map(
              (r: any) =>
                r.tripId ??
                (typeof r.id === "number"
                  ? r.id
                  : Number(String(r.id).replace(/\D/g, ""))),
            )
            .filter((id) => Boolean(id) && !isNaN(id)),
        ),
      );

      if (tripIds.length === 0) {
        toast.warning("Vui lòng chọn ít nhất 1 chuyến để xóa!");
        return;
      }

      // 2026-11-30: chuyến đã khớp cũng xoá được (máy chủ mở lại bên kia của cặp; chỉ chặn tháng đã khoá sổ)

      const description = deleteDialogDescription
        ? deleteDialogDescription(tripIds.length)
        : `Bạn có chắc chắn muốn xóa ${tripIds.length} chuyến xe đã chọn? Hành động này không thể hoàn tác trên CSDL.`;

      const isConfirmed = await confirm({
        title: deleteDialogTitle || "Xác nhận xóa chuyến",
        description,
        confirmText: "Xóa chuyến",
        cancelText: "Hủy bỏ",
        variant: "destructive",
      });

      if (isConfirmed) {
        const toastId = toast.loading("Đang xóa các chuyến đã chọn...");
        try {
          const res = await bulkDeleteTrips!(tripIds);
          tripSelection.clearSelection();
          const deletedCount = res?.data?.deletedCount ?? tripIds.length;
          toast.success(`Đã xóa thành công ${deletedCount} chuyến từ CSDL!`, {
            id: toastId,
          });
          await refetch();
        } catch (err: any) {
          console.error("[Delete Trip Error]", err);
          const msg =
            err.response?.data?.message || err.message || "Lỗi khi xóa chuyến";
          toast.error(`Xóa thất bại: ${msg}`, { id: toastId });
        }
      }
      return;
    }

    // Xóa ở cấp độ Báo cáo ca (Bảng 2 hoặc fallback)
    const selectedRows = [...selectedTripRows, ...selectedFuelRows];

    const selectedIdsArray = Array.from(
      new Set(
        selectedRows
          .map(
            (r: any) =>
              r.reportId ??
              (typeof r.id === "number"
                ? r.id
                : Number(String(r.id).replace(/\D/g, ""))),
          )
          .filter((id) => Boolean(id) && !isNaN(id)),
      ),
    );

    if (selectedIdsArray.length === 0) {
      toast.warning("Vui lòng chọn ít nhất 1 dòng để xóa!");
      return;
    }

    // 2026-11-30: chuyến đã khớp cũng xoá được (máy chủ chỉ chặn tháng đã khoá sổ)

    const description = deleteDialogDescription
      ? deleteDialogDescription(selectedIdsArray.length)
      : `Bạn có chắc chắn muốn xóa ${selectedIdsArray.length} báo cáo đã chọn? Hành động này không thể hoàn tác trên CSDL.`;

    const isConfirmed = await confirm({
      title: deleteDialogTitle,
      description,
      confirmText: "Xóa báo cáo",
      cancelText: "Hủy bỏ",
      variant: "destructive",
    });

    if (isConfirmed) {
      const toastId = toast.loading("Đang xóa các báo cáo đã chọn...");
      try {
        const res = await bulkDeleteReport(selectedIdsArray);
        tripSelection.clearSelection();
        fuelSelection.clearSelection();
        const deletedCount = res?.data?.deletedCount ?? selectedIdsArray.length;
        toast.success(`Đã xóa thành công ${deletedCount} báo cáo từ CSDL!`, {
          id: toastId,
        });
        await refetch();
      } catch (err: any) {
        console.error("[Delete Report Error]", err);
        const msg =
          err.response?.data?.message || err.message || "Lỗi khi xóa báo cáo";
        toast.error(`Xóa thất bại: ${msg}`, { id: toastId });
      }
    }
  };

  // 2026-12-09: sửa phiếu = máy chủ tạo lại chuyến (mã mới) nên tick cũ trỏ vào chuyến không còn → lưu xong thì bỏ tick
  const handleSaved = () => {
    if (entryModalMode === "edit") clearAllSelection();
    setIsEntryModalOpen(false);
    void refetch();
  };

  return {
    isEntryModalOpen,
    handleSaved,
    entryModalMode,
    setIsEntryModalOpen,
    setEntryModalMode,
    handleAddNew,
    handleEditSelected,
    handleEditRow,
    handleDeleteSelected,
    tripSelection,
    fuelSelection,
    selectedCount,
    /** dòng đang tick (kể cả ở trang khác) — để tính khoá Sửa/Xoá */
    selectedTripRows,
    excel,
    ConfirmDialogComponent,
  };
}
