package com.ecotel.thong_ke_cao_son.dto.request;

import com.ecotel.thong_ke_cao_son.enums.LoadLevelType;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class TransportReportTripRequest {

    private Boolean rainyDay = false;
    private Boolean supplementaryVehicle = false;

    /** Ca xe: 1, 2 hoặc 3; để trống được (2026-12-01). */
    @jakarta.validation.constraints.Min(value = 1, message = "Ca xe chỉ được chọn 1, 2 hoặc 3")
    @jakarta.validation.constraints.Max(value = 3, message = "Ca xe chỉ được chọn 1, 2 hoặc 3")
    private Short vehicleShift;

    @NotNull(message = "Khu vực xúc là bắt buộc")
    private Long excavationAreaId;

    /** Không bắt buộc (2026-12-10, chủ dự án: "máy xúc không bắt buộc nhập") — để trống = chuyến chưa gán Máy xúc. */
    private Long excavatorDeviceId;

    @NotNull(message = "Nơi nhận tải là bắt buộc")
    private Long loadingPointId;

    private Integer receivingFloor;
    private String unloadingFloor;

    private Double totalRouteDistanceKm;
    private Double totalRouteLiftM;
    private Double localSlopeDistanceKm;
    private Double localSlopeM;

    @NotNull(message = "Nơi dỡ tải là bắt buộc")
    private Long unloadingPointId;

    @NotNull(message = "Loại hàng là bắt buộc")
    private Long cargoTypeId;

    @NotNull(message = "Số chuyến là bắt buộc")
    @Min(value = 1, message = "Số chuyến phải >= 1")
    private Integer tripCount;

    // Sáu trường "(Báo chuyến)" phục vụ tính sản lượng (B5). Để trống được;
    // trống KHÁC 0 — xem ghi chú ở TransportReportTrip.
    // Nâng tải bình quân (2026-12-03): chỉ theo dõi, không tham gia tính.
    private java.math.BigDecimal averageLift;
    private java.math.BigDecimal weighedWeightTon;
    private java.math.BigDecimal provisionalModel;
    private java.math.BigDecimal provisionalDensity;
    private java.math.BigDecimal ctnbDeviationCoefficient;
    private java.math.BigDecimal deductionAmount;
    private java.math.BigDecimal wasteRockTon;

    @NotNull(message = "Mức tải là bắt buộc")
    private LoadLevelType loadLevelType;

    // "2/3T" = nhãn của mức RODA_2_3 (2026-12-01, xem LoadLevel.MARK_2_3T)
    @Pattern(regexp = "^(\\d+/[1-9]\\d*|2/3T)$", message = "Giá trị mức tải phải dạng x/y (y >= 1), ví dụ 1/2")
    private String loadLevelCustomValue;
}
