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

/**
 * 2026-12-08 (hiệu năng, "200 dòng ấn chọn tất cả là treo"): form Tạo mới/Chỉnh sửa luôn được dựng (đóng vẫn giữ bản nháp) nên
 * mỗi lần trang Nhập liệu vẽ lại (vd tick một dòng) nó cũng vẽ lại theo. Ghi nhớ theo (role, isOpen, mode); onClose / onSuccess là
 * hàm viết tại chỗ ở trang (đổi mỗi lần vẽ) nên đọc qua ref — luôn gọi bản mới nhất mà không làm form vẽ lại.
 */
export const BatchEntryModal = React.memo(function BatchEntryModal(props: BatchEntryModalProps) {
  const handlers = React.useRef(props);
  handlers.current = props;
  const onClose = React.useCallback(() => handlers.current.onClose(), []);
  const onSuccess = React.useCallback(() => handlers.current.onSuccess(), []);
  return <BatchEntryModalInner role={props.role} isOpen={props.isOpen} mode={props.mode} onClose={onClose} onSuccess={onSuccess} />;
}, (a, b) => a.role === b.role && a.isOpen === b.isOpen && a.mode === b.mode);

const BatchEntryModalInner: React.FC<BatchEntryModalProps> = ({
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
