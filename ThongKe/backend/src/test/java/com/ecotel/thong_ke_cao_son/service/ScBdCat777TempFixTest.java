package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.FuelNormFactorRequest;
import com.ecotel.thong_ke_cao_son.enums.FuelBsnlType;
import com.ecotel.thong_ke_cao_son.enums.FuelNormFactorKind;
import com.ecotel.thong_ke_cao_son.model.FuelNormFactor;
import com.ecotel.thong_ke_cao_son.repository.FuelNormFactorRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class ScBdCat777TempFixTest {

    private static FuelNormFactor row(long id, String factor, String vehicles) {
        FuelNormFactor r = new FuelNormFactor();
        r.setId(id);
        r.setKind(FuelNormFactorKind.BSNL);
        r.setBsnlType(FuelBsnlType.MAINTENANCE);
        r.setEffectiveFrom(LocalDate.of(2026, 1, 1));
        r.setEffectiveTo(LocalDate.of(2026, 12, 1));
        r.setFactor(new BigDecimal(factor));
        r.setVehicleType(vehicles);
        r.setPriority(0);
        return r;
    }

    @Test
    @DisplayName("Chuyển đúng CAT777 sang dòng 1,5%, giữ CAT777D/E ở 0,5%")
    void movesOnlyCat777() {
        FuelNormFactorRepository repository = mock(FuelNormFactorRepository.class);
        FuelNormFactorService service = mock(FuelNormFactorService.class);
        when(repository.findByKind(FuelNormFactorKind.BSNL)).thenReturn(List.of(
                row(19, "0.005000", "CAT777, CAT777D, CAT777E, HD785-7"), row(20, "0.015000", "HM400-2R, ScaniaP340")));

        new ScBdCat777TempFix(repository, service).onReady();

        ArgumentCaptor<FuelNormFactorRequest> high = ArgumentCaptor.forClass(FuelNormFactorRequest.class);
        ArgumentCaptor<FuelNormFactorRequest> low = ArgumentCaptor.forClass(FuelNormFactorRequest.class);
        var order = inOrder(service);
        order.verify(service).update(eq(FuelNormFactorKind.BSNL), eq(20L), high.capture());
        order.verify(service).update(eq(FuelNormFactorKind.BSNL), eq(19L), low.capture());
        assertThat(high.getValue().getVehicleType()).isEqualTo("HM400-2R, ScaniaP340, CAT777");
        assertThat(low.getValue().getVehicleType()).isEqualTo("CAT777D, CAT777E, HD785-7");
        assertThat(low.getValue().getPeriod()).isEqualTo("01/2026 - 12/2026");
        assertThat(low.getValue().getFactor()).isEqualByComparingTo("0.005");
    }

    @Test
    @DisplayName("Đã chuyển rồi thì không đổi gì")
    void doesNothingWhenAlreadyMoved() {
        FuelNormFactorRepository repository = mock(FuelNormFactorRepository.class);
        FuelNormFactorService service = mock(FuelNormFactorService.class);
        when(repository.findByKind(any())).thenReturn(List.of(
                row(19, "0.005", "CAT777D, CAT777E, HD785-7"), row(20, "0.015", "HM400-2R, CAT777")));

        new ScBdCat777TempFix(repository, service).onReady();

        verifyNoInteractions(service);
    }
}
