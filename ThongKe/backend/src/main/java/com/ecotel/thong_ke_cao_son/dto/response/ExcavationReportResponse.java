package com.ecotel.thong_ke_cao_son.dto.response;

import lombok.Builder;
import lombok.Getter;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

@Getter
@Builder
public class ExcavationReportResponse {
    private Long id;
    private LocalDate reportDate;

    private Long shiftId;
    private Integer shiftName;

    private Long excavatorDeviceId;
    private String excavatorDeviceCode;
    private String excavatorDeviceName;
    private String excavatorDeviceDepartmentName;
    /** Mã ĐVQL máy (bảng hiện MÃ — 2026-12-05) */
    private String excavatorDeviceDepartmentCode;

    private String excavationFloor;

    private Long receivingLocationId;
    private String receivingLocationName;

    private Double fuelBeginning;
    private Double fuelEnding;
    private Double fuelReceived;
    private Double fuelUsed;

    private Long employeeId;
    private String employeeSalaryCode;
    private String employeeFullName;
    /** Người nhập nhiên liệu (khác người nhập chuyến). */
    private String fuelEnteredBySalaryCode;
    private String fuelEnteredByFullName;

    private List<ExcavationReportTripResponse> trips;

    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
