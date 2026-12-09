package com.ecotel.thong_ke_cao_son.mapper;

import com.ecotel.thong_ke_cao_son.dto.request.DrillingPointRequest;
import com.ecotel.thong_ke_cao_son.dto.response.DrillingPointResponse;
import com.ecotel.thong_ke_cao_son.model.DrillingPoint;
import org.mapstruct.Mapper;
import org.mapstruct.MappingTarget;

@Mapper(componentModel = "spring")
public interface DrillingPointMapper {

    DrillingPointResponse toResponse(DrillingPoint entity);

    DrillingPoint toEntity(DrillingPointRequest request);

    void updateEntity(@MappingTarget DrillingPoint entity, DrillingPointRequest request);
}
