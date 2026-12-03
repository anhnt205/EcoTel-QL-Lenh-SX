package com.ecotel.thong_ke_cao_son.mapper;

import com.ecotel.thong_ke_cao_son.dto.request.TransportReportRequest;
import com.ecotel.thong_ke_cao_son.dto.request.TransportReportTripRequest;
import com.ecotel.thong_ke_cao_son.dto.response.TransportReportResponse;
import com.ecotel.thong_ke_cao_son.dto.response.TransportReportTripResponse;
import com.ecotel.thong_ke_cao_son.model.TransportReport;
import com.ecotel.thong_ke_cao_son.model.TransportReportTrip;
import org.mapstruct.Mapper;
import org.mapstruct.Mapping;
import org.mapstruct.MappingTarget;

@Mapper(componentModel = "spring")
public interface TransportReportMapper {
    @Mapping(target = "id", ignore = true)
    @Mapping(target = "shift", ignore = true)
    @Mapping(target = "vehicle", ignore = true)
    @Mapping(target = "employee", ignore = true)
    @Mapping(target = "fuelUsed", ignore = true)
    @Mapping(target = "trips", ignore = true)
    @Mapping(target = "createdAt", ignore = true)
    @Mapping(target = "updatedAt", ignore = true)
    TransportReport toEntity(TransportReportRequest request);

    @Mapping(target = "id", ignore = true)
    @Mapping(target = "shift", ignore = true)
    @Mapping(target = "vehicle", ignore = true)
    @Mapping(target = "employee", ignore = true)
    @Mapping(target = "fuelUsed", ignore = true)
    @Mapping(target = "trips", ignore = true)
    @Mapping(target = "createdAt", ignore = true)
    @Mapping(target = "updatedAt", ignore = true)
    void updateEntity(TransportReportRequest request, @MappingTarget TransportReport report);

    @Mapping(target = "id", ignore = true)
    @Mapping(target = "transportReport", ignore = true)
    @Mapping(target = "excavationArea", ignore = true)
    @Mapping(target = "excavator", ignore = true)
    @Mapping(target = "loadingPoint", ignore = true)
    @Mapping(target = "unloadingPoint", ignore = true)
    @Mapping(target = "cargoType", ignore = true)
    @Mapping(target = "cargoGroup", ignore = true)
    @Mapping(target = "receivingFloorGroup", ignore = true)
    @Mapping(target = "loadLevel", ignore = true)
    @Mapping(target = "createdBy", ignore = true)
    @Mapping(target = "createdAt", ignore = true)
    @Mapping(target = "updatedAt", ignore = true)
    TransportReportTrip toTripEntity(TransportReportTripRequest tripRequest);

    @Mapping(target = "shiftId", source = "shift.id")
    @Mapping(target = "shiftName", source = "shift.name")
    @Mapping(target = "employeeId", source = "employee.id")
    @Mapping(target = "employeeSalaryCode", source = "employee.salaryCode")
    @Mapping(target = "employeeFullName", source = "employee.fullName")
    @Mapping(target = "employeeDepartmentName", source = "employee.department.name")
    @Mapping(target = "employeeDepartmentCode", source = "employee.department.code")
    @Mapping(target = "vehicleId", source = "vehicle.id")
    @Mapping(target = "vehicleCode", source = "vehicle.code")
    @Mapping(target = "vehicleName", source = "vehicle.name")
    @Mapping(target = "vehicleDepartmentName", source = "vehicle.department.name")
    @Mapping(target = "vehicleDepartmentCode", source = "vehicle.department.code")
    @Mapping(target = "vehicleCategoryName", source = "vehicle.category.name")
    // 2026-12-03 (chủ dự án: "cột chủng loại xe bạn phải lấy theo danh mục thiết bị"): Chủng loại xe khai ở danh mục thiết bị
    @Mapping(target = "vehicleTypeName", source = "vehicle.vehicleType.name")
    @Mapping(target = "vehicleMaterialName", source = "vehicle.material.name")
    TransportReportResponse toResponse(TransportReport report);

    @Mapping(target = "excavationAreaId", source = "excavationArea.id")
    @Mapping(target = "excavationAreaName", source = "excavationArea.name")
    @Mapping(target = "excavatorDeviceId", source = "excavator.id")
    @Mapping(target = "excavatorDeviceName", source = "excavator.name")
    @Mapping(target = "loadingPointId", source = "loadingPoint.id")
    @Mapping(target = "loadingPointName", source = "loadingPoint.name")
    @Mapping(target = "unloadingPointId", source = "unloadingPoint.id")
    @Mapping(target = "unloadingPointName", source = "unloadingPoint.name")
    @Mapping(target = "cargoTypeId", source = "cargoType.id")
    @Mapping(target = "cargoTypeName", source = "cargoType.name")
    @Mapping(target = "cargoTypeCode", source = "cargoType.code")
    @Mapping(target = "excavationAreaCode", source = "excavationArea.code")
    @Mapping(target = "excavatorDeviceCode", source = "excavator.code")
    // 2026-12-03 (chủ dự án: "Đơn vị QLTB là đơn vị quản lý máy, Đơn vị là đơn vị quản lý xe")
    @Mapping(target = "excavatorDepartmentName", source = "excavator.department.name")
    @Mapping(target = "excavatorDepartmentCode", source = "excavator.department.code")
    @Mapping(target = "loadingPointCode", source = "loadingPoint.code")
    @Mapping(target = "unloadingPointCode", source = "unloadingPoint.code")
    @Mapping(target = "cargoGroupId", source = "cargoGroup.id")
    @Mapping(target = "cargoGroupName", source = "cargoGroup.name")
    @Mapping(target = "loadLevelType", source = "loadLevel.type")
    @Mapping(target = "loadLevelCustomValue", source = "loadLevel.customValue")
    @Mapping(target = "seamGroupName", source = "loadingPoint.seamGroup.name")
    @Mapping(target = "createdBySalaryCode", source = "createdBy.salaryCode")
    @Mapping(target = "createdByFullName", source = "createdBy.fullName")
    @Mapping(target = "canModify", ignore = true)
    TransportReportTripResponse toTripResponse(TransportReportTrip trip);
}
