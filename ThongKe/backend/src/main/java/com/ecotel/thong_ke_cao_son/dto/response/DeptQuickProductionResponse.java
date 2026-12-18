package com.ecotel.thong_ke_cao_son.dto.response;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/**
 * Tab "Sản lượng" của Nhập liệu Sàng tuyển tiêu thụ — cùng hình dạng với sản lượng nhanh Vận tải / Khai thác ({rows, issues, failedTrips}):
 * MỖI dòng nhập = một {@link Row}; giao diện tự lọc / gom / cộng tổng. Không có "chuyến bị báo" nên issues luôn rỗng.
 */
public record DeptQuickProductionResponse(List<Row> rows, List<Object> issues, int failedTrips) {

    /** Khoá cột trùng {@code QuickProductionRow} ở giao diện: pxvt = ĐVQL xe, deviceManager = ĐVQL máy, area = Khu vực xúc. */
    public record Row(Long tripId, LocalDate date, String shift, String entryType, String excavator, String deviceManager, String pxvt,
                      String vehicleCode, String vehicleTypeRank, String area, String cargoType, String fromPoint, String toPoint,
                      BigDecimal trips, BigDecimal m3, BigDecimal tonQa, BigDecimal tonTt,
                      BigDecimal model, BigDecimal densityQa, BigDecimal densityNoQa) {
    }
}
