package com.ecotel.thong_ke_cao_son.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.Getter;
import lombok.Setter;

import java.math.BigDecimal;

/**
 * Payload của 3 danh mục phục vụ form Nhập liệu Khai thác (chủ dự án 2026-11-30): Hệ số tách bùn theo xe, Định mức ca
 * theo máy xúc, Hệ số xít. "Thời gian" dạng {@code MM/yyyy - MM/yyyy} như các danh mục theo tháng khác.
 */
public final class KhaiThacCatalogRequests {

    private KhaiThacCatalogRequests() {}

    @Getter
    @Setter
    public static class MudSplit {
        @NotBlank(message = "Thời gian là bắt buộc")
        private String period;
        @NotNull(message = "Số xe là bắt buộc")
        private Long vehicleId;
        @NotNull(message = "Chủng loại hàng là bắt buộc")
        private Long cargoTypeId;
        private BigDecimal mudBlock;
        private BigDecimal mudLoose;
        private String note;
    }

    @Getter
    @Setter
    public static class ShiftNormReq {
        @NotBlank(message = "Thời gian là bắt buộc")
        private String period;
        @NotNull(message = "Máy xúc là bắt buộc")
        private Long excavatorId;
        @NotNull(message = "Định mức ca là bắt buộc")
        private BigDecimal norm;
        private String note;
    }

    @Getter
    @Setter
    public static class Ddlt {
        @NotBlank(message = "Thời gian là bắt buộc")
        private String period;
        @NotNull(message = "Chủng loại hàng là bắt buộc")
        private Long cargoTypeId;
        @NotNull(message = "Hệ số Tấn DDLT là bắt buộc")
        private BigDecimal tonFactor;
        @NotNull(message = "Hệ số TD.Tấn ĐLT là bắt buộc")
        private BigDecimal surveyTonFactor;
        private String note;
    }

    @Getter
    @Setter
    public static class ExcavatorProductivityReq {
        @NotBlank(message = "Thời gian là bắt buộc")
        private String period;
        @NotNull(message = "Chủng loại máy xúc là bắt buộc")
        private Long excavatorTypeId;
        private BigDecimal productivityA;
        private BigDecimal productivityB;
        private BigDecimal productivityC;
        private BigDecimal priceA;
        private BigDecimal priceB;
        private BigDecimal priceC;
        private String note;
    }

    @Getter
    @Setter
    public static class Xit {
        @NotBlank(message = "Thời gian là bắt buộc")
        private String period;
        @NotNull(message = "Nơi chuyển đến là bắt buộc")
        private Long unloadingPointId;
        /** "ST1" hoặc "ST2". */
        @NotBlank(message = "Cột ST1/ST2 là bắt buộc")
        private String slot;
        @NotNull(message = "Xít (tấn) là bắt buộc")
        private BigDecimal xitTon;
        @NotNull(message = "Than xít (tấn) là bắt buộc")
        private BigDecimal coalXitTon;
        private String note;
    }
}
