package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.exception.BadRequestException;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;

/**
 * Chặn khoảng ngày quá rộng ở các API danh sách lớn (2026-12-08, chủ dự án: "Đổi như bảng lệnh. Đảm bảo luôn nhanh" — xem
 * docs/PERFORMANCE_CONVENTIONS.md quy tắc A1). Trước đây màn Nhập liệu gọi khoảng 2000-01-01..2099-12-31 = tải TOÀN BỘ lịch sử
 * mỗi lần mở/làm mới; dữ liệu càng nhiều càng chậm. Nay mỗi lần xem tối đa {@link #MAX_LIST_DAYS} ngày → chi phí không phụ
 * thuộc số năm dữ liệu đã có. Xuất Excel đi đường riêng, không bị chặn.
 */
public final class DateRangeGuard {

    /** ~3 tháng: đủ xem quý; tháng hiện tại (mặc định) chỉ ~31 ngày. */
    public static final int MAX_LIST_DAYS = 93;

    private DateRangeGuard() {
    }

    /**
     * Màn Nhập liệu (Vận tải / Khai thác / phân xưởng) và các tab Sản lượng — 2026-12-10, chủ dự án: "để ô lọc thời gian mặc định mà
     * hiển thị hết ra" (đổi lại quyết định 2026-12-08): chỉ kiểm hợp lệ, KHÔNG giới hạn số ngày. Ô trống ở giao diện = 2000..2099.
     */
    public static void requireOrdered(LocalDate from, LocalDate to) {
        if (from == null || to == null) {
            throw new BadRequestException("Cần chọn Từ ngày và Đến ngày.");
        }
        if (from.isAfter(to)) {
            throw new BadRequestException("Khoảng ngày không hợp lệ: Từ ngày sau Đến ngày.");
        }
    }

    public static void requireBounded(LocalDate from, LocalDate to) {
        if (from == null || to == null) {
            throw new BadRequestException("Cần chọn Từ ngày và Đến ngày (tối đa " + MAX_LIST_DAYS + " ngày một lần).");
        }
        if (from.isAfter(to)) {
            throw new BadRequestException("Khoảng ngày không hợp lệ: Từ ngày sau Đến ngày.");
        }
        if (ChronoUnit.DAYS.between(from, to) + 1 > MAX_LIST_DAYS) {
            throw new BadRequestException("Chỉ xem tối đa " + MAX_LIST_DAYS
                    + " ngày một lần — thu hẹp Từ ngày / Đến ngày (nếu vừa cập nhật phần mềm, hãy tải lại trang).");
        }
    }
}
