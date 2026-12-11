package com.ecotel.thong_ke_cao_son.service;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** Báo cáo Băng tải lấy số theo Khai thác (2026-12-12): cộng theo vỉa → tầng → máy xúc → tỷ trọng. */
class ReportDocumentServiceAggregateTest {

    private static ReportDocumentService.Line line(String seam, Integer floor, String ex, String density, String m3, String m3Td) {
        return new ReportDocumentService.Line(seam, floor, ex, density == null ? null : new BigDecimal(density),
                m3 == null ? null : new BigDecimal(m3), m3Td == null ? null : new BigDecimal(m3Td));
    }

    @Test
    void sumsLinesOfTheSameKeyAndMultipliesByDensity() {
        var rows = ReportDocumentService.aggregate(List.of(
                line("10.", 55, "P16.", "2.617", "286", "300"),
                line("10.", 55, "P16.", "2.617", "264", null),   // không có m3 trắc địa → dùng m3
                line("10.", 55, "P9.", "2.617", "100", "100")));
        assertThat(rows).hasSize(2);
        var p16 = rows.get(0);
        assertThat(p16.m3()).isEqualByComparingTo("550");
        assertThat(p16.ton()).isEqualByComparingTo("1439.350");
        assertThat(p16.m3Td()).isEqualByComparingTo("564");
        assertThat(p16.tonTd()).isEqualByComparingTo("1475.988");
        assertThat(p16.pending()).isZero();
    }

    @Test
    void tripsMissingModelOrDensityAreCountedAsPendingNotAsZero() {
        var rows = ReportDocumentService.aggregate(List.of(
                line("10.", 55, "P16.", "2.617", null, null),
                line("10.", 55, "P16.", "2.617", "100", "100"),
                line("10.", 55, "P9.", null, "50", "50")));
        var p16 = rows.stream().filter(r -> "P16.".equals(r.excavator())).findFirst().orElseThrow();
        assertThat(p16.pending()).isEqualTo(1);
        assertThat(p16.m3()).isEqualByComparingTo("100");
        var p9 = rows.stream().filter(r -> "P9.".equals(r.excavator())).findFirst().orElseThrow();
        assertThat(p9.pending()).isEqualTo(1);
        assertThat(p9.ton()).isNull();
        assertThat(p9.m3()).isEqualByComparingTo("50");
    }

    @Test
    void floorTextBecomesNumber() {
        assertThat(ReportDocumentService.floorNumber("55")).isEqualTo(55);
        assertThat(ReportDocumentService.floorNumber("+310")).isEqualTo(310);
        assertThat(ReportDocumentService.floorNumber("-90")).isEqualTo(-90);
        assertThat(ReportDocumentService.floorNumber("tầng A")).isNull();
        assertThat(ReportDocumentService.floorNumber(null)).isNull();
    }
}
