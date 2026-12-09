package com.ecotel.thong_ke_cao_son.mapper;

import com.ecotel.thong_ke_cao_son.dto.request.WarehouseExportGroupRequest;
import com.ecotel.thong_ke_cao_son.dto.response.WarehouseExportGroupResponse;
import com.ecotel.thong_ke_cao_son.model.WarehouseExportGroup;
import org.mapstruct.Mapper;
import org.mapstruct.MappingTarget;

@Mapper(componentModel = "spring")
public interface WarehouseExportGroupMapper {

    WarehouseExportGroupResponse toResponse(WarehouseExportGroup entity);

    WarehouseExportGroup toEntity(WarehouseExportGroupRequest request);

    void updateEntity(@MappingTarget WarehouseExportGroup entity, WarehouseExportGroupRequest request);
}
