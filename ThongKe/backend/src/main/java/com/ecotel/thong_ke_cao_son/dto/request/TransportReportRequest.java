package com.ecotel.thong_ke_cao_son.dto.request;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import lombok.Getter;
import lombok.Setter;

import java.time.LocalDate;
import java.util.List;

@Getter
@Setter
public class TransportReportRequest {

    @NotNull(message = "Thời gian là bắt buộc")
    private LocalDate reportDate;

    @NotNull(message = "Ca là bắt buộc")
    private Long shiftId;

    @NotNull(message = "Số xe là bắt buộc")
    private Long vehicleId;

    // 2026-12-20 (chủ dự án): Số thẻ lương KHÔNG bắt buộc — trống = phiếu chưa gán nhân viên (V49)
    private Long employeeId;

    private Double fuelBeginning;
    private Double fuelEnding;
    private Double fuelReceived;

    @Valid
    @NotNull(message = "Cần ít nhất 1 chuyến")
    private List<TransportReportTripRequest> trips;
}
