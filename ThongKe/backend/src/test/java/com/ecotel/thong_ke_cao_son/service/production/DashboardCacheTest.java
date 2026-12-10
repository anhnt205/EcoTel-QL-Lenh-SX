package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.service.ReconciliationRowsCache;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** 2026-12-10: "dashboard load đang rất chậm" — kết quả theo khoảng ngày chỉ dựng lại khi dữ liệu đổi. */
class DashboardCacheTest {
    private static final LocalDate A = LocalDate.of(2026, 12, 1), B = LocalDate.of(2026, 12, 10);

    private final QuickProductionService service = mock(QuickProductionService.class);
    private final ReconciliationRowsCache tracker = new ReconciliationRowsCache(null, null, null);
    private final DashboardCache cache = new DashboardCache(service, tracker);

    private QuickProductionService.Dashboard dash(String from) {
        return new QuickProductionService.Dashboard(List.of(), 0, from, B.toString());
    }

    @Test
    void sameRangeIsBuiltOnceUntilDataChanges() {
        var d1 = dash("a");
        var d2 = dash("b");
        when(service.transportDashboard(any(), any())).thenReturn(d1, d2);
        assertSame(d1, cache.get(A, B));
        assertSame(d1, cache.get(A, B));
        verify(service, times(1)).transportDashboard(A, B);
        tracker.invalidate(); // dữ liệu đổi
        assertSame(d2, cache.get(A, B));
        verify(service, times(2)).transportDashboard(A, B);
    }

    @Test
    void differentRangesAreCachedSeparately() {
        when(service.transportDashboard(any(), any())).thenAnswer(i -> dash(i.getArgument(0).toString()));
        assertEquals("2026-12-01", cache.get(A, B).fromDate());
        assertEquals("2026-12-05", cache.get(LocalDate.of(2026, 12, 5), B).fromDate());
        cache.get(A, B);
        verify(service, times(2)).transportDashboard(any(), any());
    }

    @Test
    void failedBuildIsNotCached() {
        when(service.transportDashboard(any(), any())).thenThrow(new IllegalStateException("x")).thenReturn(dash("ok"));
        try { cache.get(A, B); } catch (IllegalStateException expected) { /* lần đầu lỗi */ }
        assertEquals("ok", cache.get(A, B).fromDate());
    }
}
