package com.ecotel.thong_ke_cao_son.mapper;

import com.ecotel.thong_ke_cao_son.dto.request.WarehouseImportGroupRequest;
import com.ecotel.thong_ke_cao_son.dto.response.WarehouseImportGroupResponse;
import com.ecotel.thong_ke_cao_son.model.WarehouseImportGroup;
import org.mapstruct.Mapper;
import org.mapstruct.MappingTarget;

@Mapper(componentModel = "spring")
public interface WarehouseImportGroupMapper {

    WarehouseImportGroupResponse toResponse(WarehouseImportGroup entity);

    WarehouseImportGroup toEntity(WarehouseImportGroupRequest request);

    void updateEntity(@MappingTarget WarehouseImportGroup entity, WarehouseImportGroupRequest request);
}
