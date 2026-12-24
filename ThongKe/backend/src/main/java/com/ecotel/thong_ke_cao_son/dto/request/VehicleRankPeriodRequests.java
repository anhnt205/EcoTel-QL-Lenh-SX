package com.ecotel.thong_ke_cao_son.dto.request;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import lombok.Getter;
import lombok.Setter;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

/** Danh mục Hạng xe theo thời gian — xem {@link com.ecotel.thong_ke_cao_son.model.VehicleRankPeriod}. */
public final class VehicleRankPeriodRequests {

    private VehicleRankPeriodRequests() {}

    /** Một dòng: Số xe + Hạng xe + Thời gian riêng. {@code id} có = sửa dòng cũ, trống = thêm mới. */
    @Getter
    @Setter
    public static class Row {
        private Long id;
        @NotNull(message = "Số xe là bắt buộc")
        private Long deviceId;
        @NotNull(message = "Hạng xe là bắt buộc")
        private Long vehicleRankId;
        @NotNull(message = "Từ ngày là bắt buộc")
        private LocalDate effectiveFrom;
        @NotNull(message = "Đến ngày là bắt buộc")
        private LocalDate effectiveTo;
        private String note;
    }

    /**
     * Lưu CẢ một lượt trong một giao dịch (Thêm mới / Sửa / Sao chép): xoá {@code removeIds}, rồi sửa/thêm {@code rows} — kiểm chồng ngày
     * sau khi đã tính các thay đổi của chính lượt này (tách/gộp khoảng không bị báo chồng tạm thời).
     */
    @Getter
    @Setter
    public static class Batch {
        @NotNull(message = "Thời gian chung (Từ ngày) là bắt buộc")
        private LocalDate groupFrom;
        @NotNull(message = "Thời gian chung (Đến ngày) là bắt buộc")
        private LocalDate groupTo;
        private List<Long> removeIds = new ArrayList<>();
        @Valid
        private List<Row> rows = new ArrayList<>();
    }
}
