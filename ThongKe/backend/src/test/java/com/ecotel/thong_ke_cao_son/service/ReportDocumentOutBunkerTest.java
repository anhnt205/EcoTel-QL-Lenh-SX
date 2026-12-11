package com.ecotel.thong_ke_cao_son.service;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

/** Báo cáo "Đá xúc ra khỏi bunke băng tải": cộng số chuyến và V theo ngày × máy xúc × PXVT × số xe. */
class ReportDocumentOutBunkerTest {

    private static ReportDocumentService.OutLine line(int day, String exc, String unit, String veh, long trips, String m3) {
        return new ReportDocumentService.OutLine(LocalDate.of(2026, 1, day), exc, unit, veh, trips, m3 == null ? null : new BigDecimal(m3));
    }

    @Test
    void congCungXeCungNgay_vaGiuXeKhacTach() {
        var rows = ReportDocumentService.aggregateOut(List.of(
                line(16, "HT6.", "VT5", "101", 12, "264"),
                line(16, "HT6.", "VT5", "101", 8, "176"),
                line(16, "HT6.", "VT9", "69", 2, "44"),
                line(17, "HT6.", "VT9", "69", 10, "220")));
        assertEquals(3, rows.size());
        assertEquals(20, rows.get(0).trips());
        assertEquals(0, new BigDecimal("440").compareTo(rows.get(0).m3()));
        assertEquals("69", rows.get(1).vehicle());
        assertEquals(LocalDate.of(2026, 1, 17), rows.get(2).date());
    }

    @Test
    void chuyenChuaTinhDuocVThiVanTinhSoChuyenVaDemPending() {
        var rows = ReportDocumentService.aggregateOut(List.of(line(16, "HT6.", "VT5", "101", 5, null), line(16, "HT6.", "VT5", "101", 3, "66")));
        assertEquals(1, rows.size());
        assertEquals(8, rows.get(0).trips());
        assertEquals(0, new BigDecimal("66").compareTo(rows.get(0).m3()));
        assertEquals(1, rows.get(0).pending());
    }
}
