package com.ecotel.thong_ke_cao_son.service;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

/** Báo cáo "Tổng hợp số liệu thống kê băng tải": cộng m3 theo ngày × máy xúc × chủng loại hàng. */
class ReportDocumentMatrixTest {

    private static ReportDocumentService.MatrixLine line(int day, String exc, String cargo, String m3) {
        return new ReportDocumentService.MatrixLine(LocalDate.of(2026, 9, day), exc, cargo, cargo, "10.", -90, m3 == null ? null : new BigDecimal(m3), "T1");
    }

    @Test
    void congCungNgayMayXucChungLoai_vaTachChungLoaiKhac() {
        var rows = ReportDocumentService.aggregateMatrix(List.of(
                line(3, "P24.", "Nomin.", "2000"), line(3, "P24.", "Nomin.", "2090"), line(3, "P24.", "B.TRON", "100"), line(4, "P24.", "Nomin.", "2714")));
        assertEquals(3, rows.size());
        assertEquals(0, new BigDecimal("4090").compareTo(rows.get(0).m3()));
        assertEquals("B.TRON", rows.get(1).cargoCode());
        assertEquals(LocalDate.of(2026, 9, 4), rows.get(2).date());
    }

    @Test
    void tachTheoTangDoTai() {
        var a = new ReportDocumentService.MatrixLine(LocalDate.of(2026, 9, 3), "P24.", "Nomin.", "Nomin.", "10.", -90, new BigDecimal("10"), "T1");
        var b = new ReportDocumentService.MatrixLine(LocalDate.of(2026, 9, 3), "P24.", "Nomin.", "Nomin.", "10.", -90, new BigDecimal("5"), "T2");
        var rows = ReportDocumentService.aggregateMatrix(List.of(a, b, a));
        assertEquals(2, rows.size());
        assertEquals("T1", rows.get(0).unloadingFloor());
        assertEquals(0, new BigDecimal("20").compareTo(rows.get(0).m3()));
    }

    @Test
    void chuyenChuaTinhDuocVThiDemPendingKhongLamHongBang() {
        var rows = ReportDocumentService.aggregateMatrix(List.of(line(3, "P24.", "Nomin.", null), line(3, "P24.", "Nomin.", "10")));
        assertEquals(1, rows.size());
        assertEquals(1, rows.get(0).pending());
        assertEquals(0, BigDecimal.TEN.compareTo(rows.get(0).m3()));
    }

    @Test
    void khongChonChungLoaiThiLayMoiLoai_chonThiLayDungCacLoai() {
        assertFalse(ReportDocumentService.tripIdsSql(false, true, false, false, false).contains("lower(ct.code)"));
        assertTrue(ReportDocumentService.tripIdsSql(false, false, false, false, false).contains("lower(ct.code) = :cargo"));
        assertTrue(ReportDocumentService.tripIdsSql(true, true, false, false, false).contains("t.cargo_type_id IN (:cargoIds)"));
    }
}
