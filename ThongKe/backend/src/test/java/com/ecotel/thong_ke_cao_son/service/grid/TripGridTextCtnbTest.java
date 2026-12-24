package com.ecotel.thong_ke_cao_son.service.grid;

import com.ecotel.thong_ke_cao_son.dto.response.TransportReportResponse;
import com.ecotel.thong_ke_cao_son.dto.response.TransportReportTripResponse;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Bảng Nhập liệu Vận tải (2026-12-24, chủ dự án): có cột "Hệ số chênh lệch CTNB" sau Ngày mưa; Trừ vơi hiện đủ 6 số lẻ,
 * không làm tròn 3 — chữ dùng để lọc phải khớp đúng số đang hiện.
 */
class TripGridTextCtnbTest {

    private static Map<String, String> cells(TransportReportTripResponse t) {
        return TripGridText.transportTripCells(TransportReportResponse.builder().reportDate(LocalDate.of(2026, 12, 24)).build(), t);
    }

    @Test
    @DisplayName("Hệ số chênh lệch CTNB có trong ô lọc, đứng ngay sau Ngày mưa; trống thì để trống")
    void ctnbAfterRainyDay() {
        Map<String, String> c = cells(TransportReportTripResponse.builder().ctnbDeviationCoefficient(new BigDecimal("1.0525")).build());
        assertThat(c.get("ctnbDeviationCoefficient")).isEqualTo("1,0525");
        java.util.List<String> keys = new java.util.ArrayList<>(c.keySet());
        assertThat(keys.indexOf("ctnbDeviationCoefficient")).isEqualTo(keys.indexOf("isRainyDay") + 1);
        assertThat(cells(TransportReportTripResponse.builder().build()).get("ctnbDeviationCoefficient")).isEmpty();
    }

    @Test
    @DisplayName("Trừ vơi không làm tròn 3 số lẻ: 22,927016 giữ nguyên")
    void deductionKeepsSixDecimals() {
        Map<String, String> c = cells(TransportReportTripResponse.builder().deductionAmount(new BigDecimal("22.927016")).build());
        assertThat(c.get("deductionAmount")).isEqualTo("22,927016");
    }
}
