package com.ecotel.thong_ke_cao_son.dto.response;

import lombok.AccessLevel;
import lombok.Builder;
import lombok.Getter;
import lombok.experimental.FieldDefaults;

import java.time.LocalDateTime;

@Getter
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class CargoTypeResponse {
    Long id;
    String name;
    String code;
    String description;
    Long acceptanceProductId;
    /** Tên — bảng danh mục hiển thị theo quy ước "<khoá bỏ Id>Name". */
    String acceptanceProductName;
    Long ttlClhId;
    String ttlClhName;
    Long clhMau4aId;
    String clhMau4aName;
    Long clhMau5aId;
    String clhMau5aName;
    Long mudMarkId;
    String mudMarkName;
    Long cargoGroupId;
    String cargoGroupName;
    String suffix;
    LocalDateTime createdAt;
    LocalDateTime updatedAt;
}
