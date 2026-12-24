package com.ecotel.thong_ke_cao_son.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.Setter;
import lombok.experimental.FieldDefaults;

import java.math.BigDecimal;

@Getter
@Setter
@FieldDefaults(level = AccessLevel.PRIVATE)
public class CoalCoefficientRequest {

    /** Cột "Thời gian": {@code MM/yyyy - MM/yyyy}, vd {@code 09/2026 - 12/2026} (từ tháng - đến tháng, bao gồm). */
    @NotBlank(message = "Thời gian là bắt buộc")
    String period;

    /** Loại: "1" = khu vực xúc CS, "2" = khu vực xúc KC. Trống → 1. */
    String type;

    /** Khối lượng than sau khi trừ đá — phần mềm tự lấy (2026-12-24), số gửi lên bị bỏ qua. */
    BigDecimal thanTkeTruDa;

    /** Khối lượng than nhập kho thực tế (tấn) — tự nhập. */
    @NotNull(message = "Khối lượng than nhập kho thực tế là bắt buộc")
    BigDecimal kcs;

    String note;
}
