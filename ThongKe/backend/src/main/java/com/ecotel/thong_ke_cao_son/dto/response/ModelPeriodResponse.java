package com.ecotel.thong_ke_cao_son.dto.response;

import lombok.AccessLevel;
import lombok.Builder;
import lombok.Getter;
import lombok.experimental.FieldDefaults;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Map;

@Getter
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class ModelPeriodResponse {

    Long id;

    Long cargoTypeId;
    String cargoTypeCode;
    String cargoTypeName;

    /** Null = áp cho mọi khu vực; {@code excavationAreaName} khi đó là "Tất cả khu vực". */
    Long excavationAreaId;
    String excavationAreaName;

    LocalDate effectiveFrom;
    LocalDate effectiveTo;
    String note;

    /** Loại giá trị: MO_HINH (mặc định, để trống cũng là MO_HINH) hoặc BUN_KR — Bùn khối rời (2026-12-03). */
    String valueKind;

    /** Khoá = mã chủng loại xe (không đuôi .CS/.KC từ 2026-11-26; khu vực xúc là trường riêng) → giá trị (m3/chuyến). */
    Map<String, BigDecimal> values;

    LocalDateTime createdAt;
    LocalDateTime updatedAt;
}
