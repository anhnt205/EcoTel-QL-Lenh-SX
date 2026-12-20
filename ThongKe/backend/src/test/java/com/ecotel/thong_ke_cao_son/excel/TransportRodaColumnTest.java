package com.ecotel.thong_ke_cao_son.excel;

import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** 2026-12-20: «Roda» gõ nhầm vào cột Nâng tải bình quân → hiểu là Mức tải Roda(2/3T). */
class TransportRodaColumnTest {

    private static ExcelImportSupport.Line line(String lift, String load) {
        return new ExcelImportSupport.Line(24, Map.of("nâng tải bình quân", lift, "mức tải", load));
    }

    @Test
    void rodaOCotNangTaiChuyenSangMucTai() {
        ExcelImportSupport.Line l = TransportReportExcelImporter.rodaInLiftColumn(line("Roda", "Đủ tải"));
        assertThat(l.get("Nâng tải bình quân")).isEmpty();
        assertThat(l.get("Mức tải")).isEqualTo("Roda(2/3T)");
        assertThat(l.number()).isEqualTo(24);
        assertThat(TransportReportExcelImporter.rodaInLiftColumn(line(" roda ", "")).get("Mức tải")).isEqualTo("Roda(2/3T)");
    }

    @Test
    void rodaOCotKlQuaCanChuyenSangMucTai() {
        ExcelImportSupport.Line l = TransportReportExcelImporter.rodaInLiftColumn(
                new ExcelImportSupport.Line(24, Map.of("kl qua cân (tấn)", "Roda", "mức tải", "Roda(2/3T)")));
        assertThat(l.get("KL qua cân (tấn)")).isEmpty();
        assertThat(l.get("Mức tải")).isEqualTo("Roda(2/3T)");
    }

    /** 2026-12-21: Số chuyến trống (request null) lưu thành 0 — chữ ký phải coi như nhau, không thì nạp lại file nào cũng thêm trùng. */
    @Test
    void soChuyenTrongGiongSoChuyenKhong() {
        var blank = new com.ecotel.thong_ke_cao_son.dto.request.TransportReportTripRequest();
        var zero = new com.ecotel.thong_ke_cao_son.dto.request.TransportReportTripRequest();
        zero.setTripCount(0);
        assertThat(TransportReportExcelImporter.signature(blank)).isEqualTo(TransportReportExcelImporter.signature(zero));
    }

    @Test
    void soThatThiGiuNguyen() {
        ExcelImportSupport.Line same = line("12.5", "Đủ tải");
        assertThat(TransportReportExcelImporter.rodaInLiftColumn(same)).isSameAs(same);
        assertThat(TransportReportExcelImporter.rodaInLiftColumn(line("", "Đủ tải")).get("Mức tải")).isEqualTo("Đủ tải");
    }
}
