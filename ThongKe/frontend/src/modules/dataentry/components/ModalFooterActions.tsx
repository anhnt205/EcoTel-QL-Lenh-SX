import React from "react";
import { Plus, Save, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

interface ModalFooterActionsProps {
  mode: "add" | "edit";
  sessionsCount: number;
  isSaving?: boolean;
  onCancel: () => void;
  onSaveAndNew: () => void;
  onSave: () => void;
  /** true = ẩn nút "Lưu & Thêm mới" (form Vận tải 2026-12-03). */
  hideSaveAndNew?: boolean;
  /** Nhãn nút lưu chính thay cho "Lưu" (form Vận tải 2026-12-03: "Xác nhận"). */
  saveLabel?: string;
  /** false = không ghi "(F5)" trên nút lưu chính (Vận tải + Khai thác 2026-12-03: "Xác nhận thôi, bỏ F5 đi"). */
  showSaveHotkey?: boolean;
}

export const ModalFooterActions: React.FC<ModalFooterActionsProps> = ({
  mode,
  sessionsCount,
  isSaving = false,
  onCancel,
  onSaveAndNew,
  onSave,
  hideSaveAndNew = false,
  saveLabel = "Xác nhận",
  showSaveHotkey = true,
}) => {
  return (
    <>
      <Button
        variant="outline"
        onClick={onCancel}
        className="h-9 text-sm px-4 gap-1.5 border-gray-300 text-gray-600 hover:bg-gray-100"
      >
        <XCircle className="w-4 h-4" />
        Hủy
      </Button>

      {mode === "add" && !hideSaveAndNew && (
        <Button
          variant="outline"
          disabled={isSaving}
          onClick={onSaveAndNew}
          className="h-9 text-sm px-4 gap-1.5 border-blue-500 text-blue-700 hover:bg-blue-50 font-semibold"
        >
          <Plus className="w-4 h-4" />
          {isSaving
            ? "Đang lưu..."
            : sessionsCount > 1
              ? `Lưu & Thêm mới (${sessionsCount} bản ghi) (F2)`
              : "Lưu & Thêm mới (F2)"}
        </Button>
      )}

      <Button
        disabled={isSaving}
        onClick={onSave}
        className="h-9 text-sm px-6 gap-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold shadow-md transition-all"
      >
        <Save className="w-4 h-4" />
        {/* (2026-11-27) Lưu ở màn nhập liệu CHỈ LÀ NHÁP (Chưa báo) — bấm "Báo chuyến" ở danh sách mới gửi sang Đối chiếu. Ghi chú cũ: lưu từng LUÔN là "gửi đi đối chiếu" (chuyến về
            trạng thái Chờ duyệt), nên nhãn thống nhất "Lưu và gửi" cho cả thêm
            mới lẫn chỉnh sửa — trước đây chế độ sửa ghi "Lưu bản ghi" gây hiểu
            nhầm là chỉ lưu nháp. Chốt 2026-09-09. */}
        {isSaving
          ? "Đang lưu..."
          : sessionsCount > 1
            ? `${saveLabel} (${sessionsCount} bản ghi)${showSaveHotkey ? " (F5)" : ""}`
            : `${saveLabel}${showSaveHotkey ? " (F5)" : ""}`}
      </Button>
    </>
  );
};
