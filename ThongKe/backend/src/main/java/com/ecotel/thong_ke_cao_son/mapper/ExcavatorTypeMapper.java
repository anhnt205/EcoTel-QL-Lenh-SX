package com.ecotel.thong_ke_cao_son.mapper;

import com.ecotel.thong_ke_cao_son.dto.request.ExcavatorTypeRequest;
import com.ecotel.thong_ke_cao_son.dto.response.ExcavatorTypeResponse;
import com.ecotel.thong_ke_cao_son.model.ExcavatorType;
import org.mapstruct.Mapper;
import org.mapstruct.MappingTarget;

@Mapper(componentModel = "spring")
public interface ExcavatorTypeMapper {

    ExcavatorTypeResponse toResponse(ExcavatorType entity);

    ExcavatorType toEntity(ExcavatorTypeRequest request);

    void updateEntity(@MappingTarget ExcavatorType entity, ExcavatorTypeRequest request);
}
