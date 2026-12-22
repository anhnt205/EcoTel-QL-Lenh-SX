package com.ecotel.thong_ke_cao_son.dto.request;

import jakarta.validation.constraints.NotNull;
import lombok.Getter;
import lombok.Setter;

import java.time.LocalDate;

/**
 * Một dòng BÁO NHIÊN LIỆU Khai thác — báo RIÊNG, không qua form chuyến (2026-12-04, chủ dự án: "Nhiên liệu của khai thác sẽ báo
 * riêng nhé, dùng bảng hiện tại, thêm nút Thêm mới ở bảng nhiên liệu"). Nhiên liệu nằm ở phiếu máy xúc (Ngày + Ca + Máy xúc
 * [+ Thẻ lương]): phiếu đã có (đã báo chuyến) thì ghi vào đó, chưa có thì tạo phiếu chỉ có nhiên liệu.
 */
@Getter
@Setter
public class ExcavationFuelRequest {

    @NotNull(message = "Thời gian là bắt buộc")
    private LocalDate reportDate;

    @NotNull(message = "Ca là bắt buộc")
    private Long shiftId;

    @NotNull(message = "Máy xúc là bắt buộc")
    private Long excavatorDeviceId;

    /** Thẻ lương người vận hành máy xúc (không bắt buộc) */
    private Long employeeId;

    private Double fuelBeginning;
    private Double fuelReceived;
    private Double fuelEnding;

    /**
     * Chỉnh sửa (2026-12-22, chủ dự án: "sửa xóa như bảng nhập chuyến"): id phiếu đang giữ nhiên liệu của dòng được sửa. Đổi Ngày / Ca / Máy
     * xúc thì nhiên liệu CHUYỂN sang phiếu mới — phiếu cũ bị xoá số nhiên liệu (phiếu chỉ có nhiên liệu thì bỏ luôn). Thêm mới: để trống.
     */
    private Long sourceReportId;
}
