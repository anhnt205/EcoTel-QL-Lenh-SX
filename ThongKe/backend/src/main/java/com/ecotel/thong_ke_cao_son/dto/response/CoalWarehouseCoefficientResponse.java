package com.ecotel.thong_ke_cao_son.dto.response;

import lombok.AccessLevel;
import lombok.Builder;
import lombok.Getter;
import lombok.experimental.FieldDefaults;
import java.math.BigDecimal;
import java.time.LocalDateTime;

@Getter
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class CoalWarehouseCoefficientResponse {
    Long id;
    /** Cột "Thời gian": {@code MM/yyyy - MM/yyyy}. */
    String period;
    /** Tổng KLVC (tấn) NKSXLĐ sau trừ đá trong khoảng thời gian — tự lấy từ Thống kê sản lượng; null nếu chưa có số. */
    BigDecimal coalTonAfterRock;
    /** Khối lượng than nhập kho (tấn, tự nhập). */
    BigDecimal warehouseTon;
    /** Hệ số than nhập kho = Tổng tấn NKSXLĐ sau trừ đá ÷ Khối lượng than nhập kho; null nếu thiếu số / nhập kho bằng 0. */
    BigDecimal coefficient;
    String note;
    LocalDateTime createdAt;
    LocalDateTime updatedAt;
}
