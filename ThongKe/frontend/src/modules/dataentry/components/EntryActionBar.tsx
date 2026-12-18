import React from "react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Upload, Download, Plus, Pencil, Trash2, ChevronDown } from "lucide-react";

export type EntryAction = { label: string; onClick: () => void };

/**
 * Hàng nút chức năng DÙNG CHUNG cho các bảng của một màn Nhập liệu, đặt NGAY TRÊN bảng (2026-12-19, chủ dự án: "bạn đổi nút chung
 * đi" — một bộ nút cho Báo chuyến + Báo nhiên liệu): Thêm mới · Chỉnh sửa · Xóa | Tải lên (Excel) · Tải xuống (Excel).
 * Thêm mới / Tải lên / Tải xuống nhận DANH SÁCH lựa chọn (mỗi bảng một mục); danh sách 1 mục thì bấm là chạy luôn.
 */
const ActionButton: React.FC<{ actions: EntryAction[]; disabled?: boolean; className: string; children: React.ReactNode; variant?: "outline" }> = ({
  actions, disabled, className, children, variant,
}) => {
  const btn = (
    <Button variant={variant} size={variant ? "sm" : undefined} disabled={disabled} className={className} onClick={actions.length === 1 ? actions[0].onClick : undefined}>
      {children}
      {actions.length > 1 && <ChevronDown className="w-3.5 h-3.5 opacity-70" />}
    </Button>
  );
  if (actions.length <= 1) return btn;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{btn}</DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {actions.map((a) => (
          <DropdownMenuItem key={a.label} onSelect={a.onClick} className="cursor-pointer whitespace-nowrap text-sm font-medium">
            {a.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export const EntryActionBar: React.FC<{
  addActions: EntryAction[];
  uploadActions: EntryAction[];
  exportActions: EntryAction[];
  onEdit: () => void;
  onDelete: () => void;
  selectedCount: number;
  isImporting?: boolean;
  isExporting?: boolean;
  /** Khác rỗng = làm mờ Chỉnh sửa / Xóa (chuyến của người khác), di chuột thấy lý do */
  lockedReason?: string;
  /** input file ẩn của các Tải lên */
  fileInputs?: React.ReactNode;
}> = ({ addActions, uploadActions, exportActions, onEdit, onDelete, selectedCount, isImporting, isExporting, lockedReason, fileInputs }) => (
  <div className="flex flex-col gap-1">
    <div className="flex flex-wrap items-center gap-2.5">
      {fileInputs}
      <ActionButton actions={addActions} className="h-9 text-xs gap-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold shadow-sm">
        <Plus className="w-4 h-4" />
        Thêm mới
      </ActionButton>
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
        className="h-9 min-w-[92px] justify-center tabular-nums text-xs gap-1.5 border-red-200 bg-red-50/60 text-red-600 hover:bg-red-50 hover:border-red-300 dark:border-red-950 dark:hover:bg-red-950/30 font-bold"
      >
        <Trash2 className="w-3.5 h-3.5" />
        Xóa {selectedCount > 0 ? `(${selectedCount})` : ""}
      </Button>
      <span className="mx-1 hidden h-6 w-px bg-gray-300 sm:inline-block" aria-hidden />
      <ActionButton
        variant="outline"
        actions={uploadActions}
        disabled={isImporting}
        className="h-9 text-xs gap-1.5 border-gray-300 text-blue-700 hover:bg-blue-50 font-bold dark:border-gray-700"
      >
        <Upload className="w-3.5 h-3.5" />
        Tải lên (Excel)
      </ActionButton>
      <ActionButton
        variant="outline"
        actions={exportActions}
        disabled={isExporting}
        className="h-9 text-xs gap-1.5 border-gray-300 text-blue-700 hover:bg-blue-50 font-bold dark:border-gray-700"
      >
        <Download className="w-3.5 h-3.5" />
        Tải xuống (Excel)
      </ActionButton>
    </div>
    {lockedReason && <span className="text-xs text-amber-700 dark:text-amber-400">{lockedReason}</span>}
  </div>
);
