import React, { useRef, useState } from "react";
import { toast } from "sonner";
import { apiFromDate, apiToDate } from "@/lib/utils";
import type { ConfirmOptions } from "@/components/ui/confirm-dialog";
import { showImportErrors } from "../components/importErrorsDialog";
import { chooseRemovedRows, type PendingDeletes, type RemovedRowsMode } from "../shared/removedRows";

export interface ExcelImportResultData extends PendingDeletes {
  deletedTripCount?: number;
  totalRows?: number;
  successReportCount?: number;
  errorRowCount?: number;
  addedTripCount?: number;
  updatedTripCount?: number;
  skippedTripCount?: number;
  errors?: string[];
}

export interface UseExcelImportExportOptions {
  title: string; // e.g. "Vận tải" or "Khai thác"
  filePrefix: string; // e.g. "Bao-cao-van-tai" or "bao-cao-khai-thac"
  startDate: string;
  endDate: string;
  importFn: (file: File, removed: RemovedRowsMode) => Promise<{ data?: ExcelImportResultData; success?: boolean; message?: string }>;
  /** Hộp hỏi của trang — dùng khi file tải lên đã bị xoá dòng. */
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  exportFn: (params: { fromDate: string; toDate: string }) => Promise<Blob>;
  /** Tải CHỈ các chuyến đang tick (2026-12-05: "khi tôi tick hàng, tôi ấn tải xuống thì tải hàng tôi tick thôi"). */
  exportSelectedFn?: (params: { fromDate: string; toDate: string; tripIds: number[]; all?: boolean }) => Promise<Blob>;
  getSelectedTripIds?: () => number[];
  onSuccess?: () => Promise<any> | void;
}

export function useExcelImportExport({
  title,
  filePrefix,
  startDate,
  endDate,
  importFn,
  confirm,
  exportFn,
  exportSelectedFn,
  getSelectedTripIds,
  onSuccess,
}: UseExcelImportExportOptions) {
  const [isImporting, setIsImporting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const triggerUpload = () => {
    fileInputRef.current?.click();
  };

  const handleDirectFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.name.endsWith(".xlsx") && !file.name.endsWith(".xls")) {
      toast.error("Vui lòng chọn file Excel (.xlsx hoặc .xls)");
      e.target.value = "";
      return;
    }

    setIsImporting(true);
    const toastId = toast.loading(`Đang nạp dữ liệu file Excel ${title} lên máy chủ...`);

    try {
      let response = await importFn(file, "ASK");
      if (response.data?.pendingDeleteCount) {
        // máy chủ CHƯA ghi gì: file đã bị xoá dòng → hỏi người dùng rồi mới nhập
        toast.loading(`File "${file.name}" đã bớt ${response.data.pendingDeleteCount} dòng — chờ bạn chọn…`, { id: toastId });
        const mode = await chooseRemovedRows(response.data, confirm);
        if (!mode) {
          toast.info(`Đã huỷ — chưa nhập gì từ file "${file.name}".`, { id: toastId });
          return;
        }
        toast.loading(`Đang nạp dữ liệu file Excel ${title} lên máy chủ...`, { id: toastId });
        response = await importFn(file, mode);
      }
      const data = response.data;

      if (data) {
        // 2026-12-09: dòng có Mã chuyến = cập nhật, dòng không mã = thêm mới — báo rõ từng loại
        const summary = `File "${file.name}": thêm ${data.addedTripCount ?? 0} chuyến, cập nhật ${data.updatedTripCount ?? 0} chuyến` +
          (data.deletedTripCount ? `, xoá ${data.deletedTripCount} chuyến đã bỏ khỏi file` : "") +
          (data.skippedTripCount ? `; ${data.skippedTripCount} dòng không đổi hoặc đã có nên bỏ qua` : "");
        const problems = [
          data.errors && data.errors.length > 0
            ? `${data.errorRowCount ?? data.errors.length} dòng lỗi:\n${data.errors.slice(0, 3).join("\n")}${data.errors.length > 3 ? "\n… (xem đủ trong hộp lỗi)" : ""}`
            : "",
          data.deleteNote ?? "",
        ].filter(Boolean);
        // 2026-12-20: có dòng lỗi → mở luôn hộp xem ĐỦ lỗi (lọc, sao chép, tải về) thay vì chỉ vài dòng đầu trong thông báo
        if (data.errors && data.errors.length > 0) showImportErrors({ title, summary, errors: data.errors });
        if (problems.length > 0) {
          toast.warning(`${summary}. ${problems.join("\n")}`, { id: toastId, duration: 15000, style: { whiteSpace: "pre-line" } });
        } else {
          toast.success(`${summary}.`, { id: toastId, duration: 6000 });
        }
      } else {
        toast.success(`Đã nạp dữ liệu từ file "${file.name}" thành công!`, {
          id: toastId,
        });
      }

      if (onSuccess) {
        await onSuccess();
      }
    } catch (err: any) {
      console.error(`Lỗi import Excel ${title}:`, err);
      toast.error(
        `Lỗi khi nạp file Excel: ${err.response?.data?.message || err.message || "Lỗi máy chủ"}`,
        { id: toastId },
      );
    } finally {
      setIsImporting(false);
      e.target.value = "";
    }
  };

  /**
   * all=false: "Tải xuống (Danh sách đang chọn)". Có chuyến đang tick → chỉ tải các chuyến đó. 2026-12-07 (chủ dự án: "nếu tôi tick
   * dòng thì tải xuống file mới có dữ liệu, còn không để trống giúp tôi, để tiêu đề cột thôi"): không tick gì → FILE TRỐNG chỉ có tiêu đề.
   * all=true: "Tải xuống (Tất cả)" (2026-12-19) — MỌI chuyến khớp bộ lọc của bảng (không giới hạn trang đang xem / ô tick).
   */
  const runExport = async (all: boolean) => {
    // 2026-12-01: ô ngày trống = xuất TẤT CẢ (không bắt chọn khoảng ngày)
    const tripIds = exportSelectedFn && !all ? (getSelectedTripIds?.() ?? []) : [];
    setIsExporting(true);
    const toastId = toast.loading(
      all
        ? `Đang xuất tất cả chuyến ${title} theo bộ lọc ra file Excel...`
        : tripIds.length > 0
          ? `Đang xuất ${tripIds.length} chuyến ${title} đã chọn ra file Excel...`
          : `Đang tạo file Excel trống ${title}...`,
    );

    try {
      const range = { fromDate: apiFromDate(startDate), toDate: apiToDate(endDate) };
      const blob = exportSelectedFn ? await exportSelectedFn({ ...range, tripIds, ...(all ? { all: true } : {}) }) : await exportFn(range);

      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download =
        all && exportSelectedFn
          ? `${filePrefix}_tat-ca-theo-bo-loc.xlsx`
          : tripIds.length > 0
            ? `${filePrefix}_da-chon-${tripIds.length}-chuyen.xlsx`
            : exportSelectedFn
              ? `${filePrefix}_mau-trong.xlsx`
              : startDate || endDate
                ? `${filePrefix}_${startDate || "dau"}_${endDate || "nay"}.xlsx`
                : `${filePrefix}_tat-ca.xlsx`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);

      toast.success(
        all
          ? `Đã xuất tất cả chuyến ${title} theo bộ lọc ra file Excel!`
          : tripIds.length > 0
            ? `Đã xuất ${tripIds.length} chuyến ${title} đã chọn ra file Excel!`
            : `Chưa chọn dòng nào nên đã tải file trống (chỉ có tiêu đề cột) — tick dòng, hoặc dùng "Tải xuống (Tất cả)".`,
        { id: toastId },
      );
    } catch (err: any) {
      console.error(`Lỗi xuất Excel ${title}:`, err);
      toast.error(
        `Lỗi khi xuất file Excel: ${err.response?.data?.message || err.message || "Lỗi máy chủ"}`,
        { id: toastId },
      );
    } finally {
      setIsExporting(false);
    }
  };
  const handleExportData = () => runExport(false);
  const handleExportAll = () => runExport(true);

  return {
    fileInputRef,
    isImporting,
    isExporting,
    triggerUpload,
    handleDirectFileUpload,
    handleExportData,
    handleExportAll,
  };
}
