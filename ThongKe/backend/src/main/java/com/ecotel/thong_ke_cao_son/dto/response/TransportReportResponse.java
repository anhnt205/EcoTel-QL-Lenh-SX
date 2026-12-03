package com.ecotel.thong_ke_cao_son.dto.response;

import lombok.Builder;
import lombok.Getter;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

@Getter
@Builder
public class TransportReportResponse {
    private Long id;
    private LocalDate reportDate;

    private Long shiftId;
    private Integer shiftName;

    private Long employeeId;
    private String employeeSalaryCode;
    private String employeeFullName;
    /** Đơn vị của người theo Số thẻ lương (2026-12-01: cột "Đơn vị" ở bảng Vận tải trước đây luôn trống) */
    private String employeeDepartmentName;
    private String employeeDepartmentCode;

    private Long vehicleId;
    private String vehicleCode;
    private String vehicleName;
    private String vehicleDepartmentName;
    // Đơn vị = đơn vị quản lý XE (2026-12-03)
    private String vehicleDepartmentCode;
    private String vehicleCategoryName;
    // Chủng loại xe theo danh mục thiết bị (Device.vehicleType); dữ liệu cũ chưa khai thì dùng vật liệu (Device.material) — 2026-12-03
    private String vehicleTypeName;
    private String vehicleMaterialName;

    private Double fuelBeginning;
    private Double fuelEnding;
    private Double fuelReceived;
    private Double fuelUsed;

    private List<TransportReportTripResponse> trips;

    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
