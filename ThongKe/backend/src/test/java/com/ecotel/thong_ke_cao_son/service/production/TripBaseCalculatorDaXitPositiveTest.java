package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.model.CargoType;
import com.ecotel.thong_ke_cao_son.model.TransportReportTrip;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;

/** Trừ vơi dòng DaXit.NK nhập SỐ DƯƠNG (2026-12-22, chủ dự án: "trừ vơi để số dương cho tôi, bạn lấy đâu ra số âm thế"). */
class TripBaseCalculatorDaXitPositiveTest {

    private static TransportReportTrip trip(String code) {
        CargoType c = new CargoType();
        c.setCode(code);
        TransportReportTrip t = new TransportReportTrip();
        t.setCargoType(c);
        return t;
    }

    @Test
    @DisplayName("DaXit.NK: nhập 12,5 hay −12,5 đều đưa −12,5 vào công thức (m³ = +12,5) — số T11 nhập âm không đổi")
    void daXitUsesMagnitude() {
        assertThat(TripBaseCalculator.rockSignedDeduction(trip("DaXit.NK"), new BigDecimal("12.5"))).isEqualByComparingTo("-12.5");
        assertThat(TripBaseCalculator.rockSignedDeduction(trip("DaXit.NK"), new BigDecimal("-12.5"))).isEqualByComparingTo("-12.5");
        assertThat(TripBaseCalculator.rockSignedDeduction(trip("DaXit.NK"), BigDecimal.ZERO)).isEqualByComparingTo("0");
    }

    @Test
    @DisplayName("chuyến khác giữ nguyên Trừ vơi như người dùng nhập")
    void otherCargoUnchanged() {
        assertThat(TripBaseCalculator.rockSignedDeduction(trip("NKSXLĐ"), new BigDecimal("7"))).isEqualByComparingTo("7");
        assertThat(TripBaseCalculator.rockSignedDeduction(trip("DAT"), new BigDecimal("-3"))).isEqualByComparingTo("-3");
    }
}
