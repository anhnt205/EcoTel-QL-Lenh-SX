package com.ecotel.thong_ke_cao_son.dto.request;

import com.ecotel.thong_ke_cao_son.enums.LoadLevelType;
import jakarta.validation.constraints.Pattern;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class ReconciliationTripUpdateRequest {

    // Đúng 1 trong 2 phải có giá trị — xác định sửa chuyến bên nào
    private Long transportReportTripId;
    private Long excavationReportTripId;

    // Các field dưới đây đều KHÔNG bắt buộc — chỉ field nào có giá trị mới được cập nhật (partial update)
    private Long cargoTypeId;
    private Integer tripCount;
    private LoadLevelType loadLevelType;

    // "2/3T" = nhãn của mức RODA_2_3 (2026-12-01, xem LoadLevel.MARK_2_3T)
    @Pattern(regexp = "^(\\d+/\\d+|2/3T)$", message = "Giá trị mức tải phải dạng x/y, ví dụ 1/2")
    private String loadLevelCustomValue;

    // "Số thẻ lương" — sửa employee ở HEADER của report chứa chuyến này,
    // ảnh hưởng tới TẤT CẢ chuyến khác cùng report (vì employee là field header, không phải trip).
    private Long employeeId;

    /** Nơi nhận tải (danh mục Nơi nhận tải) — Vận tải: "Nơi nhận tải (Vỉa/Kho)"; Khai thác: "Nơi nhận tải (Vỉa xúc)". 2026-12-04 */
    private Long receivingPointId;

    /**
     * Tầng nhận tải — Vận tải: số (vd 310, -75); Khai thác: TẦNG XÚC ở HEADER của báo cáo máy xúc (áp cho mọi chuyến của
     * máy xúc trong ca đó). Chuỗi rỗng = xoá. null = không đổi. 2026-12-04
     */
    private String receivingFloor;

    // ── Sửa từ bảng Thống kê sản lượng (2026-12-12): trường của bên nào thì ghi vào bên đó ──
    /** Số xe — cả hai bên đều có (Vận tải: xe ở phiếu → chuyển chuyến sang phiếu của xe mới; Khai thác: xe của chuyến). */
    private Long vehicleId;
    /** Máy xúc — Vận tải: máy xúc của chuyến; Khai thác: máy xúc ở phiếu → chuyển chuyến sang phiếu của máy xúc mới. */
    private Long excavatorId;
    /** Nơi dỡ tải — cả hai bên đều có. */
    private Long unloadingPointId;
    /** Trừ vơi — cả hai bên đều có. */
    private java.math.BigDecimal deductionAmount;
    // Chỉ chuyến Vận tải có (chuyến Khai thác bỏ qua):
    private String unloadingFloor;
    private Boolean rainyDay;
    private Boolean supplementaryVehicle;
    private java.math.BigDecimal weighedWeightTon;
    private java.math.BigDecimal provisionalModel;
    private java.math.BigDecimal provisionalDensity;
    private java.math.BigDecimal ctnbDeviationCoefficient;
    private java.math.BigDecimal wasteRockTon;
}