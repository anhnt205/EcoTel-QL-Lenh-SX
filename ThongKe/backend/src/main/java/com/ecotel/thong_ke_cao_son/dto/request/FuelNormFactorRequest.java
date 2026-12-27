package com.ecotel.thong_ke_cao_son.dto.request;

import jakarta.validation.constraints.NotNull;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.Setter;
import lombok.experimental.FieldDefaults;

import java.math.BigDecimal;

/**
 * Một dòng của bốn danh mục hệ số ĐMNL và danh mục Hệ số BSNL. Cột nào không thuộc nhóm của danh mục đang dùng thì
 * bỏ qua (xem {@code FuelNormFactorService}).
 */
@Getter
@Setter
@FieldDefaults(level = AccessLevel.PRIVATE)
public class FuelNormFactorRequest {

    /** Cột "Thời gian": {@code MM/yyyy - MM/yyyy}, vd {@code 06/2026 - 09/2026}. Bắt buộc ở mọi nhóm TRỪ nhóm theo mùa (kiểm ở service). */
    String period;

    /** Nhóm theo mùa: các tháng trong năm (1..12) cách nhau bằng dấu phẩy, vd {@code 6, 7, 8, 9}. */
    String months;

    /** Loại BSNL — chữ hiện trên giao diện: Roda, Ngày mưa, Bổ túc, SC, BD, Khác, SPNT, Bùn (nhóm BSNL). */
    String bsnlType;

    /** Dạng điều kiện HS Than: "Chủng loại xe", "Khu vực + Hàng + Xe", "Cung độ + Xe" (nhóm HS Than CN-NK). */
    String coalCondition;

    /** SPNT/CN (HS Than): chọn trước các điều kiện; bắt buộc ở nhóm HS Than. */
    Long acceptanceProductId;

    /** Hạng xe/máy (nhóm theo hạng xe). */
    Long vehicleRankId;

    /** Hạng xe/máy theo MÃ — chọn nhiều hạng cách nhau bằng dấu phẩy (thêm mới tách thành mỗi hạng một dòng); dùng khi không gửi vehicleRankId. */
    String vehicleRankName;

    /** Chủng loại xe (HS Than, BSNL): nhiều giá trị cách nhau bằng dấu phẩy, kết thúc {@code *} = bắt đầu bằng. */
    String vehicleType;

    /** Số xe (BSNL). */
    String vehicleCode;

    /** Chủng loại hàng (HS Than, BSNL). */
    String cargo;

    /** Nhóm khu vực xúc CS / KC (HS Than). */
    String areaGroup;

    /** Cung độ toàn tuyến (km) (HS Than). */
    BigDecimal maxDistanceKm;

    /** Dấu so sánh cung độ: "<", "<=", ">", ">=" (HS Than); trống + có km = "<". */
    String distanceOperator;

    /** Thứ tự xét — số nhỏ xét trước (HS Than, BSNL). */
    Integer priority;

    /** Làm tròn kết quả BSNL tới n chữ số thập phân. */
    Integer roundDigits;

    @NotNull(message = "Hệ số là bắt buộc")
    BigDecimal factor;
    /** HSDML: hệ số CS ({@code factor} là KC). */
    BigDecimal factorCs;
    String classification;
    String rankLetter;

    String note;
}
