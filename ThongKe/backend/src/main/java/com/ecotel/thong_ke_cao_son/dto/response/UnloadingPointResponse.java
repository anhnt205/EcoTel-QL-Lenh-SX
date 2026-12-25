package com.ecotel.thong_ke_cao_son.dto.response;

import lombok.AccessLevel;
import lombok.Builder;
import lombok.Getter;
import lombok.experimental.FieldDefaults;

import java.time.LocalDateTime;

@Getter
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class UnloadingPointResponse {
    Long id;
    String code;
    String name;
    Long warehouseImportGroupId;
    String warehouseImportGroupName;
    Long importFloorId;
    String importFloorName;
    String suffix;
    String note;
    LocalDateTime createdAt;
    LocalDateTime updatedAt;
}
