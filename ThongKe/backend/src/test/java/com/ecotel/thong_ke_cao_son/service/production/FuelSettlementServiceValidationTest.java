package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Kiểm tra đầu vào của báo cáo quyết toán nhiên liệu — chặn TRƯỚC khi chạm CSDL nên không cần DB. */
class FuelSettlementServiceValidationTest {

    private final FuelSettlementService service = new FuelSettlementService(null);

    private static FuelSettlementService.ManualRow row(String section, String name, BigDecimal fuel, Integer shifts) {
        return new FuelSettlementService.ManualRow(null, section, 1, name, null, null, null, null, fuel, null, shifts, false);
    }

    @Test
    void defaultRowsMatchTheSampleReportLayout() {
        var names = FuelSettlementService.DEFAULT_MANUAL.stream().map(d -> d[0] + "|" + d[1]).toList();
        org.assertj.core.api.Assertions.assertThat(names).containsExactly("PXVT6|Xe nước", "PXVT6|Xe phục vụ 1, cứu thương", "PXVT6|Xe cầu, melo",
                "PXVT6|Xe phục vụ 2", "PXVT6|Xe phục vụ 2 (chạy xăng)", "Đội xe VP|Đội xe VP");
        // chỉ dòng "chạy xăng" đánh dấu xăng
        org.assertj.core.api.Assertions.assertThat(FuelSettlementService.DEFAULT_MANUAL.stream().filter(d -> "1".equals(d[2])).map(d -> d[1]).toList())
                .containsExactly("Xe phục vụ 2 (chạy xăng)");
    }

    @Test
    void rejectsBadMonthOrYear() {
        assertThatThrownBy(() -> service.saveActual(2026, 13, "VT1", "A_C", BigDecimal.ONE)).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> service.saveActual(1999, 1, "VT1", "A_C", BigDecimal.ONE)).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> service.report(2026, 0, null, null, null)).isInstanceOf(BadRequestException.class);
    }

    @Test
    void rejectsNegativeLiters() {
        assertThatThrownBy(() -> service.saveActual(2026, 11, "VT1", "A_C", new BigDecimal("-1"))).isInstanceOf(BadRequestException.class);
    }

    @Test
    void rejectsUnknownClassification() {
        assertThatThrownBy(() -> service.report(2026, 11, null, null, "XYZ")).isInstanceOf(BadRequestException.class);
    }

    @Test
    void manualRowNeedsSectionAndName() {
        assertThatThrownBy(() -> service.saveManual(2026, 11, row("", "Xe nước", null, null))).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> service.saveManual(2026, 11, row("PXVT6", "  ", null, null))).isInstanceOf(BadRequestException.class);
    }

    @Test
    void manualRowRejectsNegativeNumbersAndBadShiftCount() {
        assertThatThrownBy(() -> service.saveManual(2026, 11, row("PXVT6", "Xe nước", new BigDecimal("-5"), null))).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> service.saveManual(2026, 11, row("PXVT6", "Xe nước", null, -1))).isInstanceOf(BadRequestException.class);
    }
}
