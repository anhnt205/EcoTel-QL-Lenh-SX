package com.ecotel.thong_ke_cao_son.mapper;

import com.ecotel.thong_ke_cao_son.dto.request.MachineTypeRequest;
import com.ecotel.thong_ke_cao_son.dto.response.MachineTypeResponse;
import com.ecotel.thong_ke_cao_son.model.MachineType;
import org.mapstruct.Mapper;
import org.mapstruct.MappingTarget;

@Mapper(componentModel = "spring")
public interface MachineTypeMapper {

    MachineTypeResponse toResponse(MachineType entity);

    MachineType toEntity(MachineTypeRequest request);

    void updateEntity(@MappingTarget MachineType entity, MachineTypeRequest request);
}
