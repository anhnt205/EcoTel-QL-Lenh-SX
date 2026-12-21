package com.ecotel.thong_ke_cao_son.mapper;

import com.ecotel.thong_ke_cao_son.dto.request.ClhMau4aRequest;
import com.ecotel.thong_ke_cao_son.dto.response.ClhMau4aResponse;
import com.ecotel.thong_ke_cao_son.model.ClhMau4a;
import org.mapstruct.Mapper;
import org.mapstruct.MappingTarget;

@Mapper(componentModel = "spring")
public interface ClhMau4aMapper {

    ClhMau4aResponse toResponse(ClhMau4a entity);

    ClhMau4a toEntity(ClhMau4aRequest request);

    void updateEntity(@MappingTarget ClhMau4a entity, ClhMau4aRequest request);
}
