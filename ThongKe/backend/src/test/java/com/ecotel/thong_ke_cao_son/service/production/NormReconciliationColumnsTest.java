package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.dto.response.ProductionReportRowResponse;
import com.ecotel.thong_ke_cao_son.model.ProductionResult;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;

/** Cụm cột nhiên liệu sau cột Trắc địa (2026-12-28) — đúng cột EB, ED, EE, EG, EH, EI và hệ số HSDML (EF) của sheet tinh toan. */
class NormReconciliationColumnsTest {

    private static ProductionReportRowResponse fill(String product, String totalTkm, String surveyTkm) {
        ProductionResult r = new ProductionResult();
        r.setAcceptanceProduct(product);
        r.setTotalTkm(new BigDecimal(totalTkm));
        r.setSurveyTkm(surveyTkm == null ? null : new BigDecimal(surveyTkm));
        r.setFuelTotalBeforeAdjustment(new BigDecimal("200"));
        r.setFuelCurrentNorm(new BigDecimal("188"));
        r.setHsdmlFactor(new BigDecimal("1.5"));
        ProductionReportRowResponse row = ProductionReportRowResponse.builder().build();
        ProductionReportService.fillNormReconciliation(row, r);
        return row;
    }

    @Test
    @DisplayName("TyLe = TĐ.Tổng Tkm / Tổng Tkm; các cột sau nhân theo tỷ lệ và HSDML; Đất áp 0,98")
    void earthRow() {
        ProductionReportRowResponse row = fill("Dat_SX", "1000", "980");
        assertThat(row.getTkmSurveyRatio()).isEqualByComparingTo("0.98");
        assertThat(row.getNldmQd1298()).isEqualByComparingTo("196");
        assertThat(row.getNldmAccepted()).isEqualByComparingTo("184.24");
        assertThat(row.getNldmAdjusted()).isEqualByComparingTo("276.36");
        assertThat(row.getNldmAdjustDelta()).isEqualByComparingTo("92.12");
        assertThat(row.getFuelNormReduced()).isEqualByComparingTo("294");
    }

    @Test
    @DisplayName("Than không áp 2%; Tổng Tkm = 0 thì tỷ lệ 1; chưa có số trắc địa thì để trống (riêng Áp 2% vẫn tính)")
    void coalZeroAndNoSurvey() {
        assertThat(fill("Than_SX", "1000", "980").getFuelNormReduced()).isEqualByComparingTo("300");
        assertThat(fill("Dat_SX", "0", null).getTkmSurveyRatio()).isEqualByComparingTo("1");
        ProductionReportRowResponse row = fill("Dat_SX", "1000", null);
        assertThat(row.getTkmSurveyRatio()).isNull();
        assertThat(row.getNldmQd1298()).isNull();
        assertThat(row.getNldmAdjustDelta()).isNull();
        assertThat(row.getFuelNormReduced()).isEqualByComparingTo("294");
    }
}
