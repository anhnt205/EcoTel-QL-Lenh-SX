package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.ExcavationFuelRequest;
import com.ecotel.thong_ke_cao_son.dto.response.ExcavationReportResponse;
import com.ecotel.thong_ke_cao_son.mapper.ExcavationReportMapper;
import com.ecotel.thong_ke_cao_son.model.*;
import com.ecotel.thong_ke_cao_son.permission.PermissionDto;
import com.ecotel.thong_ke_cao_son.repository.*;
import com.ecotel.thong_ke_cao_son.security.AppUserDetails;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** 2026-12-04 — "Nhiên liệu của khai thác sẽ báo riêng": ghi vào phiếu máy xúc đã có, chưa có thì tạo phiếu chỉ có nhiên liệu. */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class ExcavationFuelSaveTest {

    @Mock ExcavationReportRepository excavationReportRepository;
    @Mock ExcavationReportTripRepository excavationReportTripRepository;
    @Mock ReconciliationDecisionRepository reconciliationDecisionRepository;
    @Mock ShiftRepository shiftRepository;
    @Mock DeviceRepository deviceRepository;
    @Mock LocationRepository locationRepository;
    @Mock PickupPointRepository pickupPointRepository;
    @Mock UserRepository userRepository;
    @Mock CargoTypeRepository cargoTypeRepository;
    @Mock ExcavationReportMapper excavationReportMapper;
    @Mock ReconciliationEventPublisher reconciliationEventPublisher;
    @Mock ReconciliationService reconciliationService;

    private static final LocalDate DAY = LocalDate.of(2026, 12, 3);
    private ExcavationReportService service;
    private Device excavator;

    @BeforeEach
    void setUp() {
        service = new ExcavationReportService(excavationReportRepository, excavationReportTripRepository,
                reconciliationDecisionRepository, shiftRepository, deviceRepository, locationRepository,
                pickupPointRepository, userRepository, cargoTypeRepository, excavationReportMapper,
                reconciliationEventPublisher, reconciliationService);
        AppUserDetails user = AppUserDetails.builder()
                .permissions(Map.of("excavation-reports", PermissionDto.builder().r(true).c(true).u(true).build()))
                .fullDataScope(true)
                .build();
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(user, null, user.getAuthorities()));
        Shift shift = new Shift();
        shift.setId(1L);
        excavator = new Device();
        excavator.setId(20L);
        when(shiftRepository.findById(1L)).thenReturn(Optional.of(shift));
        when(deviceRepository.findById(20L)).thenReturn(Optional.of(excavator));
        when(excavationReportRepository.save(any())).thenAnswer(i -> i.getArgument(0));
        when(excavationReportMapper.toResponse(any())).thenReturn(org.mockito.Mockito.mock(ExcavationReportResponse.class));
    }

    @AfterEach
    void clear() {
        SecurityContextHolder.clearContext();
    }

    private static ExcavationFuelRequest req() {
        ExcavationFuelRequest r = new ExcavationFuelRequest();
        r.setReportDate(DAY);
        r.setShiftId(1L);
        r.setExcavatorDeviceId(20L);
        r.setFuelBeginning(100.0);
        r.setFuelReceived(50.0);
        r.setFuelEnding(30.0);
        return r;
    }

    @Test
    void phieuMayXucDaCo_thiGhiNhienLieuVaoPhieuDo() {
        ExcavationReport existing = new ExcavationReport();
        existing.setId(7L);
        existing.setReportDate(DAY);
        existing.setExcavatorDevice(excavator);
        when(excavationReportRepository.findByReportDateAndShiftIdAndExcavatorDeviceIdAndEmployeeIsNull(DAY, 1L, 20L))
                .thenReturn(List.of(existing));

        service.saveFuel(List.of(req()));

        assertThat(existing.getFuelBeginning()).isEqualTo(100.0);
        assertThat(existing.getFuelEnding()).isEqualTo(30.0);
        assertThat(existing.getFuelUsed()).isEqualTo(120.0); // 100 + 50 − 30
        verify(excavationReportRepository).save(existing);
    }

    @Test
    void chuaCoPhieu_thiTaoPhieuChiCoNhienLieu() {
        when(excavationReportRepository.findByReportDateAndShiftIdAndExcavatorDeviceIdAndEmployeeIsNull(DAY, 1L, 20L))
                .thenReturn(List.of());

        service.saveFuel(List.of(req()));

        ArgumentCaptor<ExcavationReport> c = ArgumentCaptor.forClass(ExcavationReport.class);
        verify(excavationReportRepository).save(c.capture());
        ExcavationReport created = c.getValue();
        assertThat(created.getId()).isNull();
        assertThat(created.getReportDate()).isEqualTo(DAY);
        assertThat(created.getExcavatorDevice()).isSameAs(excavator);
        assertThat(created.getTrips()).isEmpty();
        assertThat(created.getFuelUsed()).isEqualTo(120.0);
    }
}
