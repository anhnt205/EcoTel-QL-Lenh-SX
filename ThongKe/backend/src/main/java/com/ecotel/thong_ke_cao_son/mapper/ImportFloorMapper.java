package com.ecotel.thong_ke_cao_son.mapper;

import com.ecotel.thong_ke_cao_son.dto.request.ImportFloorRequest;
import com.ecotel.thong_ke_cao_son.dto.response.ImportFloorResponse;
import com.ecotel.thong_ke_cao_son.model.ImportFloor;
import org.mapstruct.Mapper;
import org.mapstruct.MappingTarget;

@Mapper(componentModel = "spring")
public interface ImportFloorMapper {

    ImportFloorResponse toResponse(ImportFloor entity);

    ImportFloor toEntity(ImportFloorRequest request);

    void updateEntity(@MappingTarget ImportFloor entity, ImportFloorRequest request);
}
