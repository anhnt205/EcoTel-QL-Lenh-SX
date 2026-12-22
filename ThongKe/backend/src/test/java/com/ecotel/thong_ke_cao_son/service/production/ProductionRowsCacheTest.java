package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.dto.response.ProductionReportRowResponse;
import com.ecotel.thong_ke_cao_son.service.ReconciliationRowsCache;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Bộ nhớ đệm dòng Báo cáo thống kê sản lượng (2026-12-22): dùng lại khi dữ liệu không đổi, dựng lại khi kết quả/dữ liệu đổi. */
class ProductionRowsCacheTest {

    private static final LocalDate A = LocalDate.of(2026, 12, 1);
    private static final LocalDate B = LocalDate.of(2026, 12, 7);

    @Test
    void sameRangeBuiltOnceUntilResultsChange() {
        ProductionReportService svc = mock(ProductionReportService.class);
        ReconciliationRowsCache tracker = mock(ReconciliationRowsCache.class);
        when(tracker.version()).thenReturn(1L);
        when(svc.getRowsByDate(A, B)).thenReturn(List.<ProductionReportRowResponse>of());
        ProductionRowsCache cache = new ProductionRowsCache(svc, new ObjectMapper().findAndRegisterModules(), tracker);

        byte[] first = cache.gzipped(A, B);
        byte[] second = cache.gzipped(A, B);
        verify(svc, times(1)).getRowsByDate(A, B);
        assertArrayEquals(first, second);
        assertTrue(new String(ProductionRowsCache.gunzip(first), java.nio.charset.StandardCharsets.UTF_8).contains("\"data\""));

        ProductionRowsCache.bump(); // kết quả sản lượng vừa đổi
        cache.gzipped(A, B);
        verify(svc, times(2)).getRowsByDate(A, B);
    }

    @Test
    void sourceDataChangeInvalidates() {
        ProductionReportService svc = mock(ProductionReportService.class);
        ReconciliationRowsCache tracker = mock(ReconciliationRowsCache.class);
        when(tracker.version()).thenReturn(5L, 6L);
        when(svc.getRowsByDate(A, B)).thenReturn(List.of());
        ProductionRowsCache cache = new ProductionRowsCache(svc, new ObjectMapper().findAndRegisterModules(), tracker);
        cache.gzipped(A, B);
        cache.gzipped(A, B);
        verify(svc, times(2)).getRowsByDate(A, B);
    }

    @Test
    void differentRangesAreSeparateEntries() {
        ProductionReportService svc = mock(ProductionReportService.class);
        ReconciliationRowsCache tracker = mock(ReconciliationRowsCache.class);
        when(tracker.version()).thenReturn(1L);
        when(svc.getRowsByDate(A, B)).thenReturn(List.of());
        when(svc.getRowsByDate(A, A)).thenReturn(List.of());
        ProductionRowsCache cache = new ProductionRowsCache(svc, new ObjectMapper().findAndRegisterModules(), tracker);
        cache.gzipped(A, B);
        cache.gzipped(A, A);
        cache.gzipped(A, B);
        verify(svc, times(1)).getRowsByDate(A, B);
        verify(svc, times(1)).getRowsByDate(A, A);
        assertEquals(1, 1);
    }
}
