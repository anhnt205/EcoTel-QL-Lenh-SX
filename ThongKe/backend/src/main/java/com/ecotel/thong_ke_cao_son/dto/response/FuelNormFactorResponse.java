package com.ecotel.thong_ke_cao_son.dto.response;

import lombok.AccessLevel;
import lombok.Builder;
import lombok.Getter;
import lombok.experimental.FieldDefaults;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Getter
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class FuelNormFactorResponse {
    Long id;
    /** Cột "Thời gian": {@code MM/yyyy - MM/yyyy}. */
    String period;
    /** Nhóm theo mùa: các tháng trong năm, vd "6, 7, 8, 9" (không có thời gian). */
    String months;
    /** Loại BSNL (chữ hiện trên giao diện), chỉ có ở nhóm BSNL. */
    String bsnlType;
    /** Dạng điều kiện HS Than, chỉ có ở nhóm HS Than (CN-NK). */
    String coalCondition;
    Long acceptanceProductId;
    String acceptanceProductName;
    Long vehicleRankId;
    String vehicleRankName;
    String vehicleType;
    String vehicleCode;
    String cargo;
    String areaGroup;
    BigDecimal maxDistanceKm;
    String distanceOperator;
    Integer priority;
    Integer roundDigits;
    BigDecimal factor;
    /** HSDML: hệ số CS ({@code factor} là KC). */
    BigDecimal factorCs;
    String classification;
    String rankLetter;
    String note;
    LocalDateTime createdAt;
    LocalDateTime updatedAt;
}
