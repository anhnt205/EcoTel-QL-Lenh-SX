package com.ecotel.thong_ke_cao_son.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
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

    /** Hậu tố nối vào khoá "Nhóm vỉa + Máy xúc"; để trống = quy tắc cố định. */
    @Size(max = 30)
    String suffix;
    String note;
}
