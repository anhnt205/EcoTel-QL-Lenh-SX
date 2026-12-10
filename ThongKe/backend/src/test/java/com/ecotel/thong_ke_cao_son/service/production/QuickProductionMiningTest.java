package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.dto.response.ExcavationTripMetrics;
import com.ecotel.thong_ke_cao_son.model.Device;
import com.ecotel.thong_ke_cao_son.model.ExcavationReport;
import com.ecotel.thong_ke_cao_son.model.ExcavationReportTrip;
import com.ecotel.thong_ke_cao_son.model.Shift;
import com.ecotel.thong_ke_cao_son.service.ExcavationTripMetricsService;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * 2026-12-06 — sản lượng NHANH Khai thác theo số Khai thác TỰ NHẬP ("Số KT tự nhập"): mỗi chuyến một dòng, số = cột tự
 * tính của form Khai thác (Tổng m3 Đất / Tổng tấn Than), máy xúc từ phiếu, không có Tkm; chuyến chưa tính được → lý do.
 */
class QuickProductionMiningTest {

    private final ExcavationTripMetricsService metrics = mock(ExcavationTripMetricsService.class);
    private final QuickProductionService service = new QuickProductionService(null, null, null, null, null, metrics);

    {
        // inReadTransaction chỉ bọc giao dịch — ở test chạy thẳng công việc
        when(metrics.inReadTransaction(any())).thenAnswer(i -> ((java.util.function.Supplier<?>) i.getArgument(0)).get());
    }

    private static ExcavationReportTrip trip(long id, int shift, String excavator, String vehicle, int trips) {
        Shift s = new Shift();
        s.setName(shift);
        Device exc = new Device();
        exc.setCode(excavator);
        ExcavationReport h = new ExcavationReport();
        h.setReportDate(LocalDate.of(2026, 12, 1));
        h.setShift(s);
        h.setExcavatorDevice(exc);
        Device v = new Device();
        v.setCode(vehicle);
        ExcavationReportTrip t = new ExcavationReportTrip();
        t.setId(id);
        t.setExcavationReport(h);
        t.setVehicle(v);
        t.setTripCount(trips);
        return t;
    }

    private static ExcavationTripMetrics m(String kind, String m3, String ton, String warning) {
        ExcavationTripMetrics x = new ExcavationTripMetrics();
        x.setKind(kind);
        x.setTotalM3(m3 == null ? null : new BigDecimal(m3));
        x.setTotalTon(ton == null ? null : new BigDecimal(ton));
        if (warning != null) x.getWarnings().add(warning);
        return x;
    }

    @Test
    void ownTripsWithFormMetrics() {
        ExcavationReportTrip earth = trip(1, 1, "P26.", "468", 4);
        ExcavationReportTrip coal = trip(2, 1, "P26.", "468", 2);
        ExcavationReportTrip missing = trip(3, 2, "P11.", "469", 3);
        when(metrics.compute(eq(earth), any())).thenReturn(m("DAT", "130", null, null));
        when(metrics.compute(eq(coal), any())).thenReturn(m("THAN", null, "77.5", null));
        when(metrics.compute(eq(missing), any())).thenReturn(m("DAT", null, null, "Chưa khai Mô hình cho \"Nomin.\""));

        QuickProductionService.Result r = service.computeMining(List.of(earth, coal, missing));

        assertEquals(3, r.rows().size());
        assertEquals("P26.", r.rows().get(0).excavator());
        assertEquals(new BigDecimal("130"), r.rows().get(0).m3());
        assertEquals(new BigDecimal("77.5"), r.rows().get(1).ton());
        assertNull(r.rows().get(0).tkm()); // Khai thác không có cung độ → không có Tkm
        assertEquals(List.of(1, 0, 1), r.rows().stream().map(QuickProductionService.Row::shiftVehicles).toList());
        assertEquals(1, r.failedTrips());
        assertEquals("Chưa khai Mô hình cho \"Nomin.\"", r.issues().get(0).message());
    }
}
