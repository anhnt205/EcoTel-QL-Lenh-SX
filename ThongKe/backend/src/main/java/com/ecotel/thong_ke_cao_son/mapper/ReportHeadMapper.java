package com.ecotel.thong_ke_cao_son.mapper;

import com.ecotel.thong_ke_cao_son.dto.request.ReportHeadRequest;
import com.ecotel.thong_ke_cao_son.dto.response.ReportHeadResponse;
import com.ecotel.thong_ke_cao_son.model.ReportHead;
import org.mapstruct.Mapper;
import org.mapstruct.MappingTarget;

@Mapper(componentModel = "spring")
public interface ReportHeadMapper {

    ReportHeadResponse toResponse(ReportHead entity);

    ReportHead toEntity(ReportHeadRequest request);

    void updateEntity(@MappingTarget ReportHead entity, ReportHeadRequest request);
}
