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
                line("10.", 55, "P16.", "2.617", "264", null),   // không có m3 trắc địa → KHÔNG cộng vào số TĐ (2026-12-22, "Để trống, chỉ TĐ")
                line("10.", 55, "P9.", "2.617", "100", "100")));
        assertThat(rows).hasSize(2);
        var p16 = rows.get(0);
        assertThat(p16.m3()).isEqualByComparingTo("550");
        assertThat(p16.ton()).isEqualByComparingTo("1439.350");
        assertThat(p16.m3Td()).isEqualByComparingTo("300");
        assertThat(p16.tonTd()).isEqualByComparingTo("785.100");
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
    void theTrongLaTheTrongTdNenChuyenChuaCoSoTdKhongBiDemLaChuaTinhDuoc() {
        // 2026-12-23: Thể trọng = Thể trọng TĐ của chuyến; tấn TĐ = V TĐ × Thể trọng TĐ. Chuyến chưa có số TĐ thì chưa có cả Thể trọng TĐ.
        var rows = ReportDocumentService.aggregate(List.of(
                line("10.", -140, "U9.", "2.644", "100", "110"),
                line("10.", -140, "U9.", null, "40", null)));
        var td = rows.stream().filter(r -> r.density() != null).findFirst().orElseThrow();
        assertThat(td.density()).isEqualByComparingTo("2.644");
        assertThat(td.tonTd()).isEqualByComparingTo("290.840");
        assertThat(rows.stream().mapToLong(ReportDocumentService.ConveyorRow::pending).sum()).isZero();
    }
}
