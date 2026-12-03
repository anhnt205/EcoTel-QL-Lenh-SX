package com.ecotel.thong_ke_cao_son.dto.request;

import com.ecotel.thong_ke_cao_son.enums.LoadLevelType;
import jakarta.validation.constraints.Min;
import lombok.Getter;
import lombok.Setter;

/**
 * BỔ SUNG CHUYẾN TỪ ĐỐI CHIẾU (2026-12-04). Đúng MỘT chuyến nguồn: {@code sourceTransportTripId} → tạo chuyến bên Khai thác;
 * {@code sourceExcavationTripId} → tạo chuyến bên Vận tải. Các ô còn lại để trống thì lấy theo chuyến nguồn.
 */
@Getter
@Setter
public class ReconciliationSupplementRequest {
    private Long sourceTransportTripId;
    private Long sourceExcavationTripId;

    private Long cargoTypeId;
    @Min(value = 1, message = "Số chuyến phải >= 1")
    private Integer tripCount;
    private LoadLevelType loadLevelType;
    private String loadLevelCustomValue;
    /** Nơi nhận tải (Vận tải: loadingPoint; Khai thác: receivingPoint). */
    private Long receivingPointId;
    /** Tầng nhận tải (Vận tải: receivingFloor; Khai thác: Tầng xúc ở phiếu). */
    private String receivingFloor;
    private Long excavationAreaId;
    private Long unloadingPointId;
    private String unloadingFloor;
    /** Thẻ lương lái xe — chỉ cần khi bổ sung bên Vận tải mà xe chưa có phiếu Vận tải trong ca đó. */
    private Long employeeId;
}
