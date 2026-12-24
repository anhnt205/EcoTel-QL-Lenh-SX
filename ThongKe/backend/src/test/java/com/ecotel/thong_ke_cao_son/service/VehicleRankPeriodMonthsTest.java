package com.ecotel.thong_ke_cao_son.service;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.time.YearMonth;

import static org.assertj.core.api.Assertions.assertThat;

/** Danh mục Hạng xe theo thời gian: lưu xong tính lại đúng các tháng bị ảnh hưởng, không tính tháng tương lai, không kéo cả chục năm. */
class VehicleRankPeriodMonthsTest {

    @Test
    @DisplayName("khoảng 15/01 – 10/03 → tính lại 3 tháng 01, 02, 03")
    void monthsOfRange() {
        assertThat(VehicleRankPeriodService.months(LocalDate.of(2026, 1, 15), LocalDate.of(2026, 3, 10)))
                .containsExactly(LocalDate.of(2026, 1, 1), LocalDate.of(2026, 2, 1), LocalDate.of(2026, 3, 1));
    }

    @Test
    @DisplayName("khoảng kéo dài tới tương lai / rất dài → chỉ tới tháng hiện tại, tối đa 36 tháng gần nhất")
    void clipped() {
        var m = VehicleRankPeriodService.months(LocalDate.of(2000, 1, 1), LocalDate.of(2099, 12, 31));
        assertThat(m).hasSize(VehicleRankPeriodService.MAX_RECALC_MONTHS);
        assertThat(m.get(m.size() - 1)).isEqualTo(YearMonth.now().atDay(1));
        assertThat(VehicleRankPeriodService.months(LocalDate.of(2099, 1, 1), LocalDate.of(2099, 2, 1))).isEmpty();
    }
}
