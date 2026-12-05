package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.ReconciliationSearchRequest;
import com.ecotel.thong_ke_cao_son.dto.response.ReconciliationRowResponse;
import com.ecotel.thong_ke_cao_son.model.ProductionResult;
import com.ecotel.thong_ke_cao_son.model.SurveyStandard;
import com.ecotel.thong_ke_cao_son.model.TransportReportTrip;
import com.ecotel.thong_ke_cao_son.security.AppUserDetails;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 2026-12-06 — "Chỗ đối chiếu ấn vào load vẫn chậm mất khoảng 3s… Tăng tốc độ < 1s". */
class ReconciliationRowsCacheTest {

    private final ReconciliationRowsCache cache = new ReconciliationRowsCache(null, null, null);

    @AfterEach
    void stop() {
        cache.shutdown();
    }

    @Test
    void reusesRowsUntilDataChanges() {
        AtomicInteger builds = new AtomicInteger();
        List<ReconciliationRowResponse> first = cache.get("k", () -> {
            builds.incrementAndGet();
            return List.of(ReconciliationRowResponse.builder().vehicleCode("A").build());
        });
        List<ReconciliationRowResponse> again = cache.get("k", () -> {
            builds.incrementAndGet();
            return List.of();
        });
        assertSame(first, again);
        assertEquals(1, builds.get());

        cache.invalidate(); // dữ liệu đổi → dựng lại
        cache.get("k", () -> {
            builds.incrementAndGet();
            return List.of();
        });
        assertEquals(2, builds.get());
    }

    @Test
    void changeWhileBuildingIsNotKept() {
        AtomicInteger builds = new AtomicInteger();
        cache.get("k", () -> {
            builds.incrementAndGet();
            cache.invalidate(); // có người ghi trong lúc đang dựng
            return List.of();
        });
        cache.get("k", () -> {
            builds.incrementAndGet();
            return List.of();
        });
        assertEquals(2, builds.get());
    }

    @Test
    void keySeparatesFiltersAndScope() {
        ReconciliationSearchRequest r = new ReconciliationSearchRequest();
        r.setFromDate(LocalDate.of(2026, 12, 1));
        r.setToDate(LocalDate.of(2026, 12, 31));
        String all = ReconciliationRowsCache.keyOf(r, "ALL");
        r.setShiftIds(List.of(2L, 1L));
        String shifts = ReconciliationRowsCache.keyOf(r, "ALL");
        r.setShiftIds(List.of(1L, 2L));
        assertEquals(shifts, ReconciliationRowsCache.keyOf(r, "ALL")); // thứ tự id không đổi khoá
        assertNotEquals(all, shifts);
        assertNotEquals(ReconciliationRowsCache.keyOf(r, "ALL"), ReconciliationRowsCache.keyOf(r, "D7"));

        AppUserDetails scoped = new AppUserDetails();
        scoped.setDepartmentId(7L);
        scoped.setFullDataScope(false);
        assertEquals("D7", ReconciliationRowsCache.scopeKey(scoped));
        scoped.setFullDataScope(true);
        assertEquals("ALL", ReconciliationRowsCache.scopeKey(scoped));
        assertEquals("ALL", ReconciliationRowsCache.scopeKey(null));
    }

    @Test
    void productionResultsDoNotInvalidate() {
        assertTrue(ReconciliationRowsCache.affectsRows(new TransportReportTrip()));
        assertTrue(ReconciliationRowsCache.affectsRows(new SurveyStandard()));
        assertFalse(ReconciliationRowsCache.affectsRows(new ProductionResult()));
        long v = cache.version();
        cache.invalidate();
        assertNotEquals(v, cache.version());
    }
}
