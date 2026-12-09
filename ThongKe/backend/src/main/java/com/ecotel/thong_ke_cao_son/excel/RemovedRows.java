package com.ecotel.thong_ke_cao_son.excel;

/**
 * Cách xử lý chuyến mà người dùng đã XOÁ DÒNG khỏi file tải xuống (2026-12-09, chủ dự án: "khi tôi tải lên, id dòng nào bị
 * xóa thì ở pm cũng sẽ bị xóa"). KEEP = giữ nguyên; ASK = có dòng bị bỏ thì CHƯA ghi gì, trả danh sách để hỏi; DELETE = xoá.
 */
public enum RemovedRows {
    KEEP, ASK, DELETE
}
