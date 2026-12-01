import React from "react";
import type { RoleType } from "@/modules/dataentry/types/thong-ke.ts";
import { TransportHeaderDetailModal } from "./TransportHeaderDetailModal.tsx";
import { TransportFlatEntryModal } from "./TransportFlatEntryModal.tsx";
import { MiningBatchEntryModal } from "./MiningBatchEntryModal.tsx";
import { MiningFlatEntryModal } from "./MiningFlatEntryModal.tsx";

interface BatchEntryModalProps {
  role: RoleType;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  mode?: "add" | "edit";
}

export const BatchEntryModal: React.FC<BatchEntryModalProps> = ({
  role,
  isOpen,
  onClose,
  onSuccess,
  mode = "add",
}) => {
  if (role === "ROLE_TRANSPORT") {
    // Tạo mới: bảng phẳng nhiều dòng một lúc; Sửa: giữ form phiếu cũ (sửa theo từng phiếu/chuyến đã có)
    if (mode === "add") {
      return <TransportFlatEntryModal isOpen={isOpen} onClose={onClose} onSuccess={onSuccess} />;
    }
    return (
      <TransportHeaderDetailModal
        isOpen={isOpen}
        onClose={onClose}
        onSuccess={onSuccess}
        mode={mode}
      />
    );
  }

  // 2026-11-30 (chủ dự án: "Đồng bộ form Tạo mới/Chỉnh sửa"): Khai thác dùng CÙNG bảng phẳng cho cả Tạo mới và Chỉnh sửa.
  // (MiningBatchEntryModal — form phiếu cũ — không còn được mở; giữ file vì kiểu dữ liệu phiếu vẫn dùng chung.)
  void MiningBatchEntryModal;
  return <MiningFlatEntryModal isOpen={isOpen} onClose={onClose} onSuccess={onSuccess} mode={mode} />;
};
