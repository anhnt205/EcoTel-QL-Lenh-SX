package com.ecotel.thong_ke_cao_son.dto.request;

import jakarta.validation.constraints.NotBlank;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.Setter;
import lombok.experimental.FieldDefaults;

@Getter
@Setter
@FieldDefaults(level = AccessLevel.PRIVATE)
public class ExcavatorTypeRequest {

    @NotBlank(message = "Mã chủng loại máy xúc là bắt buộc")
    String code;

    @NotBlank(message = "Tên chủng loại máy xúc là bắt buộc")
    String name;

    java.math.BigDecimal bucketCapacity;

    String note;
}
