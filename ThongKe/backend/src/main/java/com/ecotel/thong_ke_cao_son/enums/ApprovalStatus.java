package com.ecotel.thong_ke_cao_son.enums;

public enum ApprovalStatus {
    /**
     * Chưa báo — chuyến mới LƯU ở Nhập liệu (tạo/sửa/nhập Excel), CHƯA vào Đối chiếu.
     * Bấm "Báo chuyến" mới chuyển sang PENDING (chủ dự án chốt 2026-11-27: "Lưu là nháp, Báo chuyến mới gửi").
     */
    DRAFT,
    PENDING,           // Chờ duyệt (đã báo chuyến, đang ở Đối chiếu)
    APPROVED,          // Đã duyệt
    REVISION_REQUESTED // Yêu cầu sửa lại
}
