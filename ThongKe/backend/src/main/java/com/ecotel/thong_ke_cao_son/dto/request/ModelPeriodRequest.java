package com.ecotel.thong_ke_cao_son.dto.request;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.Setter;
import lombok.experimental.FieldDefaults;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Map;

@Getter
@Setter
@FieldDefaults(level = AccessLevel.PRIVATE)
public class ModelPeriodRequest {

    @NotNull(message = "Chủng loại hàng là bắt buộc")
    Long cargoTypeId;

    /** Khu vực xúc; để trống = áp cho mọi khu vực. */
    Long excavationAreaId;

    @NotNull(message = "Từ ngày là bắt buộc")
    LocalDate effectiveFrom;

    @NotNull(message = "Đến ngày là bắt buộc")
    LocalDate effectiveTo;

    String note;

    /** Loại giá trị: MO_HINH (mặc định, để trống cũng là MO_HINH) hoặc BUN_KR — Bùn khối rời (2026-12-03). */
    String valueKind;

    /** Khoá = mã chủng loại xe (không đuôi .CS/.KC từ 2026-11-26; khu vực xúc là trường riêng) → giá trị (m3/chuyến). */
    @NotEmpty(message = "Chưa nhập giá trị cho chủng loại xe nào")
    Map<String, BigDecimal> values;
}
