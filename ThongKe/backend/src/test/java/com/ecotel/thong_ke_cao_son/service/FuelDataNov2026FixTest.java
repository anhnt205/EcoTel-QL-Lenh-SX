package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.FuelNormFactorRequest;
import com.ecotel.thong_ke_cao_son.dto.request.ReconciliationTripUpdateRequest;
import com.ecotel.thong_ke_cao_son.dto.request.VehicleRankPeriodRequests;
import com.ecotel.thong_ke_cao_son.enums.FuelBsnlType;
import com.ecotel.thong_ke_cao_son.enums.FuelNormFactorKind;
import com.ecotel.thong_ke_cao_son.model.CargoType;
import com.ecotel.thong_ke_cao_son.model.Device;
import com.ecotel.thong_ke_cao_son.model.FuelNormFactor;
import com.ecotel.thong_ke_cao_son.model.TransportReport;
import com.ecotel.thong_ke_cao_son.model.TransportReportTrip;
import com.ecotel.thong_ke_cao_son.model.VehicleRank;
import com.ecotel.thong_ke_cao_son.model.VehicleRankPeriod;
import com.ecotel.thong_ke_cao_son.repository.FuelNormFactorRepository;
import com.ecotel.thong_ke_cao_son.repository.TransportReportTripRepository;
import com.ecotel.thong_ke_cao_son.repository.VehicleRankPeriodRepository;
import com.ecotel.thong_ke_cao_son.repository.VehicleRankRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.transaction.PlatformTransactionManager;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class FuelDataNov2026FixTest {

    private final VehicleRankPeriodRepository periods = mock(VehicleRankPeriodRepository.class);
    private final VehicleRankRepository ranks = mock(VehicleRankRepository.class);
    private final VehicleRankPeriodService periodService = mock(VehicleRankPeriodService.class);
    private final FuelNormFactorRepository factors = mock(FuelNormFactorRepository.class);
    private final FuelNormFactorService factorService = mock(FuelNormFactorService.class);
    private final TransportReportTripRepository trips = mock(TransportReportTripRepository.class);
    private final ReconciliationService reconciliation = mock(ReconciliationService.class);

    private FuelDataNov2026Fix fix() {
        return new FuelDataNov2026Fix(periods, ranks, periodService, factors, factorService, trips, reconciliation,
                mock(PlatformTransactionManager.class));
    }

    private static VehicleRank rank(long id, String code) {
        VehicleRank r = new VehicleRank();
        r.setId(id);
        r.setCode(code);
        return r;
    }

    private static VehicleRankPeriod period(long id, String vehicle, VehicleRank rank) {
        Device d = new Device();
        d.setId(id + 1000);
        d.setCode(vehicle);
        VehicleRankPeriod p = new VehicleRankPeriod();
        p.setId(id);
        p.setDevice(d);
        p.setVehicleRank(rank);
        p.setEffectiveFrom(LocalDate.of(2026, 1, 1));
        p.setEffectiveTo(LocalDate.of(2026, 12, 31));
        p.setGroupFrom(LocalDate.of(2026, 1, 1));
        p.setGroupTo(LocalDate.of(2026, 12, 31));
        return p;
    }

    @Test
    @DisplayName("Đổi đúng hạng 139/140, bỏ làm tròn + thêm bùn công nghệ vào dòng bùn trộn, bỏ mưa đúng dòng DaXit.NK")
    void appliesTheThreeChanges() {
        VehicleRank c2 = rank(105, "C2");
        when(ranks.findByCode("C1")).thenReturn(Optional.of(rank(104, "C1")));
        when(periods.findAll()).thenReturn(List.of(period(136, "139", c2), period(137, "140", c2), period(138, "141", c2)));

        FuelNormFactor mud = new FuelNormFactor();
        mud.setId(154L);
        mud.setKind(FuelNormFactorKind.BSNL);
        mud.setBsnlType(FuelBsnlType.MUD);
        mud.setEffectiveFrom(LocalDate.of(2026, 1, 1));
        mud.setEffectiveTo(LocalDate.of(2026, 12, 1));
        mud.setFactor(new BigDecimal("0.15"));
        mud.setCargo("Bùn trộn, Đất bùn trộn");
        mud.setRoundDigits(1);
        when(factors.findByKind(FuelNormFactorKind.BSNL)).thenReturn(List.of(mud));

        CargoType daxit = new CargoType();
        daxit.setCode("DaXit.NK");
        TransportReport report = new TransportReport();
        report.setReportDate(LocalDate.of(2026, 11, 7));
        TransportReportTrip trip = new TransportReportTrip();
        trip.setCargoType(daxit);
        trip.setTransportReport(report);
        trip.setRainyDay(true);
        when(trips.findById(FuelDataNov2026Fix.RAINY_TWIN_TRIP_ID)).thenReturn(Optional.of(trip));

        fix().onReady();

        ArgumentCaptor<VehicleRankPeriodRequests.Batch> batch = ArgumentCaptor.forClass(VehicleRankPeriodRequests.Batch.class);
        verify(periodService, org.mockito.Mockito.times(2)).saveBatch(batch.capture());
        assertThat(batch.getAllValues()).allSatisfy(b -> {
            assertThat(b.getRemoveIds()).isEmpty();
            assertThat(b.getRows()).singleElement().satisfies(r -> assertThat(r.getVehicleRankId()).isEqualTo(104L));
        });
        assertThat(batch.getAllValues()).extracting(b -> b.getRows().get(0).getId()).containsExactly(136L, 137L);

        ArgumentCaptor<FuelNormFactorRequest> request = ArgumentCaptor.forClass(FuelNormFactorRequest.class);
        verify(factorService).update(eq(FuelNormFactorKind.BSNL), eq(154L), request.capture());
        assertThat(request.getValue().getRoundDigits()).isNull();
        assertThat(request.getValue().getCargo()).isEqualTo("Bùn trộn, Đất bùn trộn, Bùn trộn công nghệ, Đất bùn trộn CN");
        assertThat(request.getValue().getFactor()).isEqualByComparingTo("0.15");

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<ReconciliationTripUpdateRequest>> update = ArgumentCaptor.forClass(List.class);
        verify(reconciliation).updateTrips(update.capture());
        assertThat(update.getValue()).singleElement().satisfies(u -> {
            assertThat(u.getTransportReportTripId()).isEqualTo(FuelDataNov2026Fix.RAINY_TWIN_TRIP_ID);
            assertThat(u.getRainyDay()).isFalse();
            assertThat(u.getCargoTypeId()).isNull();
        });
    }

    @Test
    @DisplayName("Dữ liệu đã đổi rồi thì không ghi gì")
    void doesNothingWhenAlreadyDone() {
        when(ranks.findByCode("C1")).thenReturn(Optional.of(rank(104, "C1")));
        when(periods.findAll()).thenReturn(List.of(period(136, "139", rank(104, "C1"))));
        when(factors.findByKind(any())).thenReturn(List.of());
        when(trips.findById(any())).thenReturn(Optional.empty());

        fix().onReady();

        verifyNoInteractions(periodService, factorService, reconciliation);
    }
}
