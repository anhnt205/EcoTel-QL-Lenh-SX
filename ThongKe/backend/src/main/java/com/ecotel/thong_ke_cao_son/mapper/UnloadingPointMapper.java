package com.ecotel.thong_ke_cao_son.mapper;

import com.ecotel.thong_ke_cao_son.dto.request.UnloadingPointRequest;
import com.ecotel.thong_ke_cao_son.dto.response.UnloadingPointResponse;
import com.ecotel.thong_ke_cao_son.model.UnloadingPoint;
import org.mapstruct.Mapper;
import org.mapstruct.Mapping;
import org.mapstruct.MappingTarget;

@Mapper(componentModel = "spring")
public interface UnloadingPointMapper {

    // Bảng hiển thị TÊN nhóm kho nhập / tầng nhập; chỉ biểu mẫu mới cần id.
    @Mapping(target = "warehouseImportGroupId", source = "warehouseImportGroup.id")
    @Mapping(target = "warehouseImportGroupName", source = "warehouseImportGroup.name")
    @Mapping(target = "importFloorId", source = "importFloor.id")
    @Mapping(target = "importFloorName", source = "importFloor.name")
    UnloadingPointResponse toResponse(UnloadingPoint entity);

    /** Nhóm kho nhập / tầng nhập do service tự resolve từ id. */
    @Mapping(target = "warehouseImportGroup", ignore = true)
    @Mapping(target = "importFloor", ignore = true)
    @Mapping(target = "id", ignore = true)
    UnloadingPoint toEntity(UnloadingPointRequest request);

    @Mapping(target = "warehouseImportGroup", ignore = true)
    @Mapping(target = "importFloor", ignore = true)
    @Mapping(target = "id", ignore = true)
    void updateEntity(@MappingTarget UnloadingPoint entity, UnloadingPointRequest request);
}
