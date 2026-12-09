package com.ecotel.thong_ke_cao_son.dto.request;

import jakarta.validation.constraints.NotBlank;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.Setter;
import lombok.experimental.FieldDefaults;

@Getter
@Setter
@FieldDefaults(level = AccessLevel.PRIVATE)
public class UnloadingPointRequest {

    @NotBlank(message = "Mã nơi dỡ tải là bắt buộc")
    String code;

    @NotBlank(message = "Tên nơi dỡ tải là bắt buộc")
    String name;

    /** Nhóm kho nhập — chọn từ combobox, có thể để trống. */
    Long warehouseImportGroupId;

    /** Tầng nhập — chọn từ combobox, có thể để trống. */
    Long importFloorId;

    String note;
}
