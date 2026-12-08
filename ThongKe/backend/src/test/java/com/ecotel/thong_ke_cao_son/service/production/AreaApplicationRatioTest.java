package com.ecotel.thong_ke_cao_son.service.production;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;

/** QĐ-31 (2026-12-08): khoá chưa có STD → HSTĐ TRỐNG (không phải 0,000000). */
class AreaApplicationRatioTest {
    @Test
    void missingStdGivesBlankHs() {
        assertThat(AreaApplicationReportService.ratio(null, new BigDecimal("100"))).isNull();
        assertThat(AreaApplicationReportService.ratio(new BigDecimal("50"), BigDecimal.ZERO)).isEqualByComparingTo("0");
        assertThat(AreaApplicationReportService.ratio(new BigDecimal("50"), new BigDecimal("100"))).isEqualByComparingTo("0.5");
    }
}
