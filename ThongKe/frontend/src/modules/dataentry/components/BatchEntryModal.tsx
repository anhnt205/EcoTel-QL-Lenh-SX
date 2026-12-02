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
    // 2026-12-01 (chủ dự án: "đồng bộ form nhập mới và form chỉnh sửa"): Vận tải dùng CÙNG bảng phẳng cho Tạo mới và Chỉnh sửa
    // (giống Khai thác). TransportHeaderDetailModal — form phiếu cũ — không còn được mở; giữ file vì kiểu dữ liệu dùng chung.
    void TransportHeaderDetailModal;
    return <TransportFlatEntryModal isOpen={isOpen} onClose={onClose} onSuccess={onSuccess} mode={mode} />;
  }

  // 2026-11-30 (chủ dự án: "Đồng bộ form Tạo mới/Chỉnh sửa"): Khai thác dùng CÙNG bảng phẳng cho cả Tạo mới và Chỉnh sửa.
  // (MiningBatchEntryModal — form phiếu cũ — không còn được mở; giữ file vì kiểu dữ liệu phiếu vẫn dùng chung.)
  void MiningBatchEntryModal;
  return <MiningFlatEntryModal isOpen={isOpen} onClose={onClose} onSuccess={onSuccess} mode={mode} />;
};
