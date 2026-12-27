package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.dto.response.AreaApplicationRowResponse;
import com.ecotel.thong_ke_cao_son.model.SurveyStandard;
import com.ecotel.thong_ke_cao_son.repository.ProductionResultRepository;
import com.ecotel.thong_ke_cao_son.repository.ReportPeriodRepository;
import com.ecotel.thong_ke_cao_son.repository.SurveyCoefficientRepository;
import com.ecotel.thong_ke_cao_son.repository.SurveyStandardRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class AreaApplicationTkmTest {

    @Test
    @DisplayName("Áp Tkm: HS = STD ÷ Σ TĐ.tanL1 / TĐ.tkmL1 (dòng 9 sheet \"Ap Tkm\"); không có số để chia → 1")
    void matchesSheetRow() {
        SurveyStandard s = new SurveyStandard();
        s.setId(1L);
        s.setCatalogType(SurveyStandard.CatalogType.DAT_SX_THAN_SX);
        s.setSeamGroupExcavatorKey("11._-120_E12._CS");
        s.setExcavator("E12.");
        s.setEarthM3(new BigDecimal("7483"));
        s.setEarthTon(new BigDecimal("19770.086"));
        s.setEarthBulkDensity(new BigDecimal("2.642"));
        s.setEarthTkm(new BigDecimal("171644"));
        s.setCoalM3(BigDecimal.ZERO);
        s.setCoalTon(BigDecimal.ZERO);
        s.setCoalTkm(BigDecimal.ZERO);

        SurveyStandardRepository standards = mock(SurveyStandardRepository.class);
        when(standards.findByEffectiveFromLessThanEqualAndEffectiveToGreaterThanEqual(any(), any())).thenReturn(List.of(s));
        ProductionResultRepository results = mock(ProductionResultRepository.class);
        when(results.sumL1ByKey(LocalDate.of(2026, 11, 1), LocalDate.of(2026, 11, 30))).thenReturn(List.<Object[]>of(new Object[]{
                "11._-120_E12._CS", "Dat_SX", new BigDecimal("7629"), new BigDecimal("19770.086"), new BigDecimal("171653.311715")}));

        List<AreaApplicationRowResponse> rows = new AreaApplicationReportService(
                mock(ReportPeriodRepository.class), mock(SurveyCoefficientRepository.class), standards, results)
                .getMonthTkm(2026, 11, null, null);

        assertThat(rows).hasSize(1);
        AreaApplicationRowResponse r = rows.get(0);
        assertThat(r.getEarthSxTotalTon()).isEqualByComparingTo("19770.086");
        assertThat(r.getEarthSxTotalTkm()).isEqualByComparingTo("171653.311715");
        assertThat(r.getEarthSxHsM3()).isEqualByComparingTo("0.980862");
        assertThat(r.getEarthSxHsTon()).isEqualByComparingTo("1");
        assertThat(r.getEarthSxHsTkm()).isEqualByComparingTo("0.999946");
        assertThat(r.getCoalHsTkm()).isEqualByComparingTo("1"); // than không có chuyến
        assertThat(r.getEarthCnHsTkm()).isNull(); // chưa khai STD Đất CN
    }
}
