package com.ecotel.thong_ke_cao_son.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import jakarta.validation.constraints.NotNull;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.Setter;
import lombok.experimental.FieldDefaults;

/** Chủng loại hàng — theo QĐ-09 (đã hợp nhất phần của Material vào đây). */
@Getter
@Setter
@FieldDefaults(level = AccessLevel.PRIVATE)
public class CargoTypeRequest {

    @NotBlank(message = "Mã chủng loại hàng là bắt buộc")
    String code;

    @NotBlank(message = "Tên chủng loại hàng là bắt buộc")
    String name;

    @NotNull(message = "Nhóm chủng loại hàng là bắt buộc")
    Long cargoGroupId;

    Long acceptanceProductId;

    Long ttlClhId;
    Long clhMau4aId;
    Long clhMau5aId;

    /** Ký hiệu bùn (tuỳ chọn): id trong danh mục Ký hiệu bùn. */
    Long mudMarkId;

    /** Hậu tố nối vào khoá "Nhóm vỉa + Máy xúc"; để trống = quy tắc cố định. */
    @Size(max = 30)
    String suffix;

    /** Ghi chú. */
    String description;
}
