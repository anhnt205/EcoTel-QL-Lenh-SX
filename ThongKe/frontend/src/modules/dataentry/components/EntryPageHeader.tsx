import React from "react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  Upload,
  Download,
  Plus,
  Pencil,
  Trash2,
  FileSpreadsheet,
  Send,
  ChevronDown,
} from "lucide-react";

export interface EntryPageHeaderProps {
  title: string;
  /** Dòng mô tả nhỏ dưới tiêu đề. Bỏ trống thì không hiển thị gì (giữ nguyên
   *  bố cục cũ cho các trang chưa dùng tới). */
  subtitle?: string;
  icon?: React.ReactNode;
  fileInputRef?: React.RefObject<HTMLInputElement | null>;
  onFileInputChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onUpload?: () => void;
  onExport: () => void;
  /** Có thì «Tải xuống (Excel)» thành menu: (Danh sách đang chọn) → onExport · (Tất cả) → onExportAll (2026-12-19). */
  onExportAll?: () => void;
  onAddNew: () => void;
  onEdit: () => void;
  onDelete: () => void;
  selectedCount: number;
  isImporting?: boolean;
  isExporting?: boolean;
  /** "Báo chuyến": gửi các chuyến CHƯA BÁO (đang chọn, hoặc tất cả đang hiển thị) sang Đối chiếu. Không truyền = không hiện nút. */
  onSubmitTrips?: () => void;
  /** Số chuyến chưa báo đang có trong bảng (hiện trên nút). */
  draftCount?: number;
  isSubmitting?: boolean;
  /** Khác rỗng = đang chọn chuyến của người khác → làm mờ Chỉnh sửa / Xóa, di chuột thấy lý do (2026-12-03). */
  lockedReason?: string;
  /** Ẩn các nút (Thêm mới, Chỉnh sửa, Xóa, Excel) — tab "Sản lượng" (2026-12-06). */
  hideActions?: boolean;
  /** Ẩn nút «Tải lên (Excel)» (màn không có Tải lên — Thẻ kho) */
  hideUpload?: boolean;
  /** Bộ nút riêng của màn (vd EntryActionBar nhiều bảng) đặt thay hàng nút mặc định, ở góc phải đầu trang (2026-12-19). */
  actionsSlot?: React.ReactNode;
}

/**
 * Đầu trang Nhập liệu. Tên và vị trí nút ĐỒNG BỘ với mọi màn danh mục của phần mềm:
 *   Thêm mới · Chỉnh sửa · Xóa   |   Tải lên (Excel) · Tải xuống (Excel)
 */
export const EntryPageHeader: React.FC<EntryPageHeaderProps> = ({
  title,
  subtitle,
  icon,
  fileInputRef,
  onFileInputChange,
  onUpload,
  onExport,
  onExportAll,
  onAddNew,
  onEdit,
  onDelete,
  selectedCount,
  isImporting = false,
  isExporting = false,
  onSubmitTrips,
  draftCount = 0,
  isSubmitting = false,
  lockedReason,
  hideActions = false,
  hideUpload = false,
  actionsSlot,
}) => {
  const handleUploadClick = () => {
    if (onUpload) {
      onUpload();
    } else if (fileInputRef?.current) {
      fileInputRef.current.click();
    }
  };

  // Bố cục (2026-12-08, chủ dự án: "Khi ấn tích chọn thì nút tải excel bị nhảy xuống … xem responsive cho chuẩn"): trước đây
  // tiêu đề và hàng nút chia nhau một hàng, hàng nút tự xuống dòng → "Xóa" thành "Xóa (1)" là nút cuối rơi xuống dòng dưới.
  // Nay đo theo bề rộng KHUNG NỘI DUNG (container query — đúng cả khi có thanh menu hay nhúng trong Điều phối), không theo cửa
  // sổ: khung ≥ 1180px thì tiêu đề trái + hàng nút phải KHÔNG xuống dòng; hẹp hơn thì tiêu đề ở trên, hàng nút trọn một hàng
  // bên dưới (chỉ điện thoại mới xuống dòng). Nút Xóa giữ bề rộng tối thiểu để hiện số chọn không xô các nút khác.
  return (
    <div className="@container">
    <div className="flex flex-col @min-[1180px]:flex-row @min-[1180px]:items-center justify-between gap-3 @min-[1180px]:gap-6 pb-2 dark:border-gray-800">
      {/* Title & Icon */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="tks-heading-icon shrink-0 p-2.5 rounded-xl bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400">
          {icon ?? <FileSpreadsheet className="w-7 h-7" />}
        </div>
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-gray-900 dark:text-gray-100 tracking-tight leading-tight">
            {title}
          </h1>
          {subtitle && (
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              {subtitle}
            </p>
          )}
        </div>
      </div>

      {/* Nút chức năng — cùng thứ tự/tên với các màn danh mục. Ẩn ở tab "Sản lượng" (nút chỉ dùng cho Báo chuyến). */}
      {actionsSlot && <div className="flex flex-col gap-1 @min-[1180px]:items-end shrink-0">{actionsSlot}</div>}
      <div className={hideActions || actionsSlot ? "hidden" : "flex flex-col gap-1 @min-[1180px]:items-end shrink-0"}>
      <div className="flex flex-wrap @min-[1180px]:flex-nowrap items-center gap-2.5">
        {/* Hidden Excel file input if provided */}
        {fileInputRef && onFileInputChange && (
          <input
            type="file"
            ref={fileInputRef}
            accept=".xlsx,.xls"
            onChange={onFileInputChange}
            className="hidden"
          />
        )}

        <Button
          onClick={onAddNew}
          className="h-9 text-xs gap-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold shadow-sm"
        >
          <Plus className="w-4 h-4" />
          Thêm mới
        </Button>

        <Button
          variant="outline"
          size="sm"
          onClick={onEdit}
          disabled={!!lockedReason}
          title={lockedReason}
          className="h-9 text-xs gap-1.5 border-gray-300 text-blue-700 hover:bg-blue-50 font-bold"
        >
          <Pencil className="w-3.5 h-3.5" />
          Chỉnh sửa
        </Button>

        <Button
          variant="outline"
          size="sm"
          onClick={onDelete}
          disabled={!!lockedReason}
          title={lockedReason}
          className="h-9 min-w-[92px] justify-center tabular-nums text-xs gap-1.5 border-red-200 text-red-600 hover:bg-red-50 hover:border-red-300 dark:border-red-950 dark:hover:bg-red-950/30 font-bold"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Xóa {selectedCount > 0 ? `(${selectedCount})` : ""}
        </Button>

        {/* Báo chuyến: Lưu chỉ là NHÁP (Chưa báo); bấm nút này mới gửi sang Đối chiếu (chốt 2026-11-27) */}
        {onSubmitTrips && (
          <Button
            onClick={onSubmitTrips}
            disabled={isSubmitting}
            title="Gửi các chuyến Chưa báo (đang chọn, hoặc tất cả đang hiển thị) sang Đối chiếu"
            className="h-9 text-xs gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-sm"
          >
            <Send className="w-4 h-4" />
            {isSubmitting ? "Đang báo…" : `Báo chuyến${draftCount > 0 ? ` (${draftCount} chưa báo)` : ""}`}
          </Button>
        )}

        <span className="mx-1 hidden h-6 w-px bg-gray-300 sm:inline-block" aria-hidden />

        {!hideUpload && (
        <Button
          variant="outline"
          size="sm"
          onClick={handleUploadClick}
          disabled={isImporting}
          className="h-9 text-xs gap-1.5 border-gray-300 text-blue-700 hover:bg-blue-50 font-bold dark:border-gray-700"
        >
          <Upload className="w-3.5 h-3.5" />
          Tải lên (Excel)
        </Button>
        )}

        {onExportAll ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                disabled={isExporting}
                className="h-9 text-xs gap-1.5 border-gray-300 text-blue-700 hover:bg-blue-50 font-bold dark:border-gray-700"
              >
                <Download className="w-3.5 h-3.5" />
                Tải xuống (Excel)
                <ChevronDown className="w-3.5 h-3.5 opacity-70" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={onExport} className="cursor-pointer whitespace-nowrap text-sm font-medium">
                Tải xuống (Danh sách đang chọn)
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onExportAll} className="cursor-pointer whitespace-nowrap text-sm font-medium">
                Tải xuống (Tất cả)
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <Button
            variant="outline"
            size="sm"
            onClick={onExport}
            disabled={isExporting}
            className="h-9 text-xs gap-1.5 border-gray-300 text-blue-700 hover:bg-blue-50 font-bold dark:border-gray-700"
          >
            <Download className="w-3.5 h-3.5" />
            Tải xuống (Excel)
          </Button>
        )}
      </div>
        {/* lý do khoá Chỉnh sửa/Xóa: dòng riêng dưới hàng nút — không chen vào giữa làm nút xô lệch */}
        {lockedReason && (
          <span className="text-xs text-amber-700 dark:text-amber-400 @min-[1180px]:text-right">{lockedReason}</span>
        )}
      </div>
    </div>
    </div>
  );
};
