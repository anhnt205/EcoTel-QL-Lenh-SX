package com.ecotel.thong_ke_cao_son.dto.request;

import jakarta.validation.constraints.NotBlank;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.Setter;
import lombok.experimental.FieldDefaults;

@Getter
@Setter
@FieldDefaults(level = AccessLevel.PRIVATE)
public class MachineTypeRequest {

    @NotBlank(message = "Mã chủng loại máy là bắt buộc")
    String code;

    @NotBlank(message = "Tên chủng loại máy là bắt buộc")
    String name;

    java.math.BigDecimal fuelNormFactor;

    String note;
}
