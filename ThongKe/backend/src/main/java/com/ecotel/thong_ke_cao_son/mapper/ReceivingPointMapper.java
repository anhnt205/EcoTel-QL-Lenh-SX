package com.ecotel.thong_ke_cao_son.mapper;

import com.ecotel.thong_ke_cao_son.dto.request.ReceivingPointRequest;
import com.ecotel.thong_ke_cao_son.dto.response.ReceivingPointResponse;
import com.ecotel.thong_ke_cao_son.model.ReceivingPoint;
import org.mapstruct.Mapper;
import org.mapstruct.Mapping;
import org.mapstruct.MappingTarget;

@Mapper(componentModel = "spring")
public interface ReceivingPointMapper {

    // Bảng hiển thị TÊN nhóm vỉa; chỉ biểu mẫu mới cần id.
    @Mapping(target = "seamGroupId", source = "seamGroup.id")
    @Mapping(target = "seamGroupName", source = "seamGroup.name")
    @Mapping(target = "warehouseExportGroupId", source = "warehouseExportGroup.id")
    @Mapping(target = "warehouseExportGroupName", source = "warehouseExportGroup.name")
    ReceivingPointResponse toResponse(ReceivingPoint entity);

    /** Nhóm vỉa / nhóm kho xuất do service tự resolve từ id. */
    @Mapping(target = "seamGroup", ignore = true)
    @Mapping(target = "warehouseExportGroup", ignore = true)
    @Mapping(target = "id", ignore = true)
    ReceivingPoint toEntity(ReceivingPointRequest request);

    @Mapping(target = "seamGroup", ignore = true)
    @Mapping(target = "warehouseExportGroup", ignore = true)
    @Mapping(target = "id", ignore = true)
    void updateEntity(@MappingTarget ReceivingPoint entity, ReceivingPointRequest request);
}
