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
public class RockDeductionCoefficientResponse {
    Long id;
    /** Cột "Thời gian": {@code MM/yyyy - MM/yyyy}. */
    String period;
    /** Khối lượng KCS (tấn, tự nhập). */
    BigDecimal kcsTon;
    /** Tổng tấn NKSXLĐ trước trừ đá trong khoảng thời gian — tự lấy từ Thống kê sản lượng; null nếu chưa có số. */
    BigDecimal coalTonBeforeRock;
    /** Hệ số trừ đá = Khối lượng KCS ÷ Tổng tấn NKSXLĐ trước trừ đá; null nếu tổng tấn trống / bằng 0. */
    BigDecimal coefficient;
    String note;
    LocalDateTime createdAt;
    LocalDateTime updatedAt;
}
