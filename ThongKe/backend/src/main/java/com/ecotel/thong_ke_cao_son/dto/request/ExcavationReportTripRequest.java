package com.ecotel.thong_ke_cao_son.dto.request;

import com.ecotel.thong_ke_cao_son.enums.LoadLevelType;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class ExcavationReportTripRequest {

    @NotNull(message = "Số xe là bắt buộc")
    private Long vehicleId;

    private Integer tripCount;

    @NotNull(message = "Loại hàng là bắt buộc")
    private Long cargoTypeId;

    @NotNull(message = "Tải trọng là bắt buộc")
    private LoadLevelType loadLevelType;

    // "2/3T" = nhãn của mức RODA_2_3 (2026-12-01, xem LoadLevel.MARK_2_3T)
    @Pattern(regexp = "^(\\d+/\\d+|2/3T)$", message = "Giá trị mức tải phải dạng x/y, ví dụ 1/2")
    private String loadLevelCustomValue;

    // ── 2026-11-30: form Khai thác theo Phân loại (Than/Đất) — đều không bắt buộc (phiếu cũ không có) ──
    private Long classificationId;
    private Long excavationAreaId;
    /** Nơi dỡ tải (vỉa/kho) — danh mục Nơi nhận tải. */
    private Long receivingPointId;
    /** Nơi chuyển đến — danh mục Nơi dỡ tải. */
    private Long unloadingPointId;
    private java.math.BigDecimal surveyFactor;
    private java.math.BigDecimal surveyFactorSoil;
    private java.math.BigDecimal surveyFactorMud;
    /** Trừ vơi (tấn, chỉ dòng Than) — 2026-12-05. */
    private java.math.BigDecimal deductionAmount;
}
