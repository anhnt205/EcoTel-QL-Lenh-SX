package com.ecotel.thong_ke_cao_son.mapper;

import com.ecotel.thong_ke_cao_son.dto.request.ClhMau5aRequest;
import com.ecotel.thong_ke_cao_son.dto.response.ClhMau5aResponse;
import com.ecotel.thong_ke_cao_son.model.ClhMau5a;
import org.mapstruct.Mapper;
import org.mapstruct.MappingTarget;

@Mapper(componentModel = "spring")
public interface ClhMau5aMapper {

    ClhMau5aResponse toResponse(ClhMau5a entity);

    ClhMau5a toEntity(ClhMau5aRequest request);

    void updateEntity(@MappingTarget ClhMau5a entity, ClhMau5aRequest request);
}
