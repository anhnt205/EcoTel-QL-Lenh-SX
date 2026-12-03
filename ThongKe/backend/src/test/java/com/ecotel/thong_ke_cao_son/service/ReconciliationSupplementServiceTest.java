package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.ExcavationReportRequest;
import com.ecotel.thong_ke_cao_son.dto.request.ReconciliationSupplementRequest;
import com.ecotel.thong_ke_cao_son.dto.request.TransportReportRequest;
import com.ecotel.thong_ke_cao_son.enums.LoadLevelType;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.model.*;
import com.ecotel.thong_ke_cao_son.repository.ExcavationReportTripRepository;
import com.ecotel.thong_ke_cao_son.repository.TransportReportRepository;
import com.ecotel.thong_ke_cao_son.repository.TransportReportTripRepository;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** Bổ sung chuyến bên còn thiếu từ Đối chiếu (2026-12-04) — ghi ngược vào Nhập liệu bên đó, thông tin chung theo chuyến nguồn. */
class ReconciliationSupplementServiceTest {

    private final TransportReportTripRepository tTrips = mock(TransportReportTripRepository.class);
    private final ExcavationReportTripRepository eTrips = mock(ExcavationReportTripRepository.class);
    private final TransportReportRepository tReports = mock(TransportReportRepository.class);
    private final TransportReportService tService = mock(TransportReportService.class);
    private final ExcavationReportService eService = mock(ExcavationReportService.class);
    private final ReconciliationSupplementService svc = new ReconciliationSupplementService(tTrips, eTrips, tReports, tService, eService);

    private static <T> T withId(T e, long id) {
        try {
            var f = e.getClass().getDeclaredField("id");
            f.setAccessible(true);
            f.set(e, id);
        } catch (ReflectiveOperationException ex) {
            throw new RuntimeException(ex);
        }
        return e;
    }

    private static Shift shift() { return withId(new Shift(), 1L); }

    private static Device device(long id, String code) {
        Device d = withId(new Device(), id);
        d.setCode(code);
        return d;
    }

    private ExcavationReportTrip ktTrip() {
        ExcavationReport r = new ExcavationReport();
        r.setReportDate(LocalDate.of(2026, 11, 1));
        r.setShift(shift());
        r.setExcavatorDevice(device(30, "P30."));
        r.setExcavationFloor("+40");
        ExcavationReportTrip e = withId(new ExcavationReportTrip(), 9L);
        e.setExcavationReport(r);
        e.setVehicle(device(975, "975"));
        e.setTripCount(9);
        e.setCargoType(withId(new CargoType(), 5L));
        e.setExcavationArea(withId(new ExcavationArea(), 7L));
        e.setReceivingPoint(withId(new ReceivingPoint(), 13L));
        e.setUnloadingPoint(withId(new UnloadingPoint(), 21L));
        LoadLevel l = new LoadLevel();
        l.setType(LoadLevelType.FULL_LOAD);
        e.setLoadLevel(l);
        return e;
    }

    @Test
    void khaiThacCoVanTaiThieu_layLaiXeTheoPhieuDaCo_vaThongTinTheoChuyenKhaiThac() {
        when(eTrips.findById(9L)).thenReturn(Optional.of(ktTrip()));
        TransportReport existing = new TransportReport();
        existing.setEmployee(withId(new User(), 44L));
        when(tReports.findByReportDateAndShiftIdAndVehicleId(LocalDate.of(2026, 11, 1), 1L, 975L)).thenReturn(List.of(existing));

        ReconciliationSupplementRequest req = new ReconciliationSupplementRequest();
        req.setSourceExcavationTripId(9L);
        svc.supplement(req);

        ArgumentCaptor<TransportReportRequest> cap = ArgumentCaptor.forClass(TransportReportRequest.class);
        verify(tService).create(cap.capture());
        TransportReportRequest q = cap.getValue();
        assertEquals(975L, q.getVehicleId());
        assertEquals(44L, q.getEmployeeId());
        var t = q.getTrips().get(0);
        assertEquals(30L, t.getExcavatorDeviceId());
        assertEquals(13L, t.getLoadingPointId());
        assertEquals(21L, t.getUnloadingPointId());
        assertEquals(40, t.getReceivingFloor());
        assertEquals(9, t.getTripCount());
        assertEquals(LoadLevelType.FULL_LOAD, t.getLoadLevelType());
    }

    @Test
    void xeChuaCoPhieuVanTai_khongChonLaiXe_baoLoiRo() {
        when(eTrips.findById(9L)).thenReturn(Optional.of(ktTrip()));
        when(tReports.findByReportDateAndShiftIdAndVehicleId(any(), any(), any())).thenReturn(List.of());
        ReconciliationSupplementRequest req = new ReconciliationSupplementRequest();
        req.setSourceExcavationTripId(9L);
        BadRequestException ex = assertThrows(BadRequestException.class, () -> svc.supplement(req));
        assertTrue(ex.getMessage().contains("Thẻ lương"));
        verify(tService, never()).create(any());
    }

    @Test
    void vanTaiCoKhaiThacThieu_taoChuyenKhaiThac_suaSoChuyen() {
        TransportReport r = new TransportReport();
        r.setReportDate(LocalDate.of(2026, 11, 1));
        r.setShift(shift());
        r.setVehicle(device(975, "975"));
        TransportReportTrip t = withId(new TransportReportTrip(), 3L);
        t.setTransportReport(r);
        t.setExcavator(device(30, "P30."));
        t.setTripCount(2);
        t.setCargoType(withId(new CargoType(), 5L));
        t.setLoadingPoint(withId(new ReceivingPoint(), 13L));
        t.setReceivingFloor(40);
        when(tTrips.findById(3L)).thenReturn(Optional.of(t));

        ReconciliationSupplementRequest req = new ReconciliationSupplementRequest();
        req.setSourceTransportTripId(3L);
        req.setTripCount(4);
        svc.supplement(req);

        ArgumentCaptor<ExcavationReportRequest> cap = ArgumentCaptor.forClass(ExcavationReportRequest.class);
        verify(eService).createOrAppend(cap.capture());
        ExcavationReportRequest q = cap.getValue();
        assertEquals(30L, q.getExcavatorDeviceId());
        assertEquals("40", q.getExcavationFloor());
        assertEquals(975L, q.getTrips().get(0).getVehicleId());
        assertEquals(4, q.getTrips().get(0).getTripCount());
        assertEquals(13L, q.getTrips().get(0).getReceivingPointId());
    }

    @Test
    void tangSoTheoSo() {
        assertEquals("310", ExcavationReportService.floorKey("+310"));
        assertEquals("310", ExcavationReportService.floorKey("310"));
        assertEquals(-130, ReconciliationSupplementService.parseFloor("-130"));
    }
}
