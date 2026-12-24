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
public class CoalWarehouseCoefficientRequest {

    /** Cột "Thời gian": {@code MM/yyyy - MM/yyyy}, vd {@code 12/2026 - 12/2026}. */
    @NotBlank(message = "Thời gian là bắt buộc")
    String period;

    @NotNull(message = "Khối lượng than nhập kho là bắt buộc")
    BigDecimal warehouseTon;

    String note;
}
