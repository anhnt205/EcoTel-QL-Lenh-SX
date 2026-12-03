package com.ecotel.thong_ke_cao_son.dto.response;

import lombok.Builder;
import lombok.Getter;

import java.time.LocalDate;

/**
 * Đối chiếu TỔNG SỐ CHUYẾN theo Ngày + Ca + Số xe + Máy xúc (chủ dự án 2026-11-30: "1 máy xúc sẽ xúc cho nhiều xe nên sẽ
 * check theo xe - máy xúc, giờ ca"). Mỗi dòng cộng số chuyến của MỌI dòng Vận tải / Khai thác cùng khoá — không phụ thuộc
 * việc ghép từng dòng (xe chở nhiều loại hàng / mức tải trong ca vẫn so được tổng).
 */
@Getter
@Builder
public class ReconciliationVehicleSummaryResponse {
    private LocalDate reportDate;
    private String shiftName;
    private String vehicleCode;
    private String excavatorName;
    /** Tổng số chuyến bên Vận tải (null = Vận tải chưa nhập). */
    private Integer transportTrips;
    /** Tổng số chuyến bên Khai thác (null = Khai thác chưa nhập). */
    private Integer excavationTrips;
    /** Vận tải − Khai thác (bên chưa nhập tính 0). */
    private int difference;
    private int transportRows;
    private int excavationRows;
    /** Chủng loại hàng mỗi bên (gộp, cách nhau dấu phẩy) — để nhìn nhanh lệch hàng. */
    private String transportCargo;
    private String excavationCargo;
    /** Hai bên cùng có và tổng số chuyến bằng nhau. */
    private boolean matched;

    /**
     * Chi tiết từng dòng đã báo của mỗi bên (2026-12-04, chủ dự án: "bên vận tải hiển thị từng chuyến, bên khai thác hiện tổng như
     * họ báo cũng được, bạn bố trí cho tôi xem") — thứ tự như lúc nhập.
     */
    private java.util.List<Line> transportLines;
    private java.util.List<Line> excavationLines;

    @Getter
    @Builder
    public static class Line {
        private Long tripId;
        private String cargo;
        private Integer trips;
        private String roda;
        private String receivingPoint;
        private String receivingFloor;
    }
}
