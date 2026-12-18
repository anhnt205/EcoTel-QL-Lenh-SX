import React from "react";
import { Button } from "@/components/ui/button";
import { Upload, Download, Plus, Pencil, Trash2 } from "lucide-react";

/**
 * Hàng nút chức năng đặt NGAY TRÊN bảng (2026-12-18, chủ dự án: "để giống mẫu sau", "cả 2 dòng đều để bên trên bảng chứ không phải
 * trên cùng nữa"): Thêm mới · Chỉnh sửa · Xóa | Tải lên (Excel) · Tải xuống (Excel). Cùng kiểu nút với đầu trang các màn Nhập liệu
 * (EntryPageHeader) — dùng cho từng bảng riêng (Báo chuyến, Nhiên liệu) để mỗi bảng có bộ nút của mình.
 */
export const EntryActionBar: React.FC<{
  onAddNew: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onUpload: () => void;
  onExport: () => void;
  selectedCount: number;
  isImporting?: boolean;
  isExporting?: boolean;
  /** Khác rỗng = làm mờ Chỉnh sửa / Xóa (chuyến của người khác), di chuột thấy lý do */
  lockedReason?: string;
  busy?: boolean;
  /** input file ẩn của Tải lên (nếu bảng có) */
  fileInput?: React.ReactNode;
}> = ({ onAddNew, onEdit, onDelete, onUpload, onExport, selectedCount, isImporting, isExporting, lockedReason, busy, fileInput }) => (
  <div className="flex flex-col gap-1">
    <div className="flex flex-wrap items-center gap-2.5">
      {fileInput}
      <Button onClick={onAddNew} disabled={busy} className="h-9 text-xs gap-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold shadow-sm">
        <Plus className="w-4 h-4" />
        Thêm mới
      </Button>
      <Button
        variant="outline"
        size="sm"
        onClick={onEdit}
        disabled={!!lockedReason || busy}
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
        disabled={!!lockedReason || busy}
        title={lockedReason}
        className="h-9 min-w-[92px] justify-center tabular-nums text-xs gap-1.5 border-red-200 bg-red-50/60 text-red-600 hover:bg-red-50 hover:border-red-300 dark:border-red-950 dark:hover:bg-red-950/30 font-bold"
      >
        <Trash2 className="w-3.5 h-3.5" />
        Xóa {selectedCount > 0 ? `(${selectedCount})` : ""}
      </Button>
      <span className="mx-1 hidden h-6 w-px bg-gray-300 sm:inline-block" aria-hidden />
      <Button
        variant="outline"
        size="sm"
        onClick={onUpload}
        disabled={isImporting || busy}
        className="h-9 text-xs gap-1.5 border-gray-300 text-blue-700 hover:bg-blue-50 font-bold dark:border-gray-700"
      >
        <Upload className="w-3.5 h-3.5" />
        Tải lên (Excel)
      </Button>
      <Button
        variant="outline"
        size="sm"
        onClick={onExport}
        disabled={isExporting || busy}
        className="h-9 text-xs gap-1.5 border-gray-300 text-blue-700 hover:bg-blue-50 font-bold dark:border-gray-700"
      >
        <Download className="w-3.5 h-3.5" />
        Tải xuống (Excel)
      </Button>
    </div>
    {lockedReason && <span className="text-xs text-amber-700 dark:text-amber-400">{lockedReason}</span>}
  </div>
);
