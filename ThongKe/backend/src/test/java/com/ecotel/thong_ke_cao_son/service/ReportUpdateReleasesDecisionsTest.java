package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.mapper.ExcavationReportMapper;
import com.ecotel.thong_ke_cao_son.enums.ApprovalStatus;
import com.ecotel.thong_ke_cao_son.model.ExcavationReportTrip;
import com.ecotel.thong_ke_cao_son.model.ReconciliationDecision;
import com.ecotel.thong_ke_cao_son.repository.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;

import static org.mockito.Mockito.*;

/**
 * Lỗi thật 6883 (2026-12-08): sửa phiếu Khai thác có chuyến ĐÃ KHỚP → "Data integrity violation" vì sửa phiếu xoá chuyến cũ
 * mà quyết định Đối chiếu vẫn trỏ vào. Sửa phiếu giờ gỡ quyết định trước (cặp đã khớp thì mở lại), rồi mới thay chuyến.
 */
@ExtendWith(MockitoExtension.class)
class ReportUpdateReleasesDecisionsTest {

    @Mock private ExcavationReportRepository excavationReportRepository;
    @Mock private ExcavationReportTripRepository excavationReportTripRepository;
    @Mock private ReconciliationDecisionRepository reconciliationDecisionRepository;
    @Mock private ShiftRepository shiftRepository;
    @Mock private DeviceRepository deviceRepository;
    @Mock private LocationRepository locationRepository;
    @Mock private PickupPointRepository pickupPointRepository;
    @Mock private UserRepository userRepository;
    @Mock private CargoTypeRepository cargoTypeRepository;
    @Mock private ExcavationReportMapper excavationReportMapper;
    @Mock private ReconciliationEventPublisher reconciliationEventPublisher;
    @Mock private ReconciliationService reconciliationService;

    private ExcavationReportService service() {
        return new ExcavationReportService(excavationReportRepository, excavationReportTripRepository,
                reconciliationDecisionRepository, shiftRepository, deviceRepository, locationRepository,
                pickupPointRepository, userRepository, cargoTypeRepository, excavationReportMapper,
                reconciliationEventPublisher, reconciliationService);
    }

    private static ExcavationReportTrip trip(Long id) {
        ExcavationReportTrip t = new ExcavationReportTrip();
        t.setId(id);
        return t;
    }

    @Test
    void approvedPairReopenedAndDecisionsDeletedBeforeTripsReplaced() {
        ReconciliationDecision approved = mock(ReconciliationDecision.class);
        when(approved.getStatus()).thenReturn(ApprovalStatus.APPROVED);
        ReconciliationDecision pending = mock(ReconciliationDecision.class);
        when(pending.getStatus()).thenReturn(ApprovalStatus.PENDING);
        when(reconciliationDecisionRepository.findByExcavationReportTrip_IdIn(List.of(16766L, 16768L)))
                .thenReturn(List.of(approved, pending));

        service().releaseDecisions(List.of(trip(16766L), trip(16768L), trip(null)));

        InOrder order = inOrder(reconciliationService, reconciliationDecisionRepository);
        order.verify(reconciliationService).reopenPair(approved);
        order.verify(reconciliationDecisionRepository).deleteAll(List.of(approved, pending));
        order.verify(reconciliationDecisionRepository).flush();
        verify(reconciliationService, never()).reopenPair(pending);
    }

    /** 2026-12-08 "cập nhật tất cả": dòng trùng chuyến đã báo ghi cả nhiên liệu lên phiếu; ô trống giữ nguyên số cũ. */
    @Test
    void fuelFromTripUpdateWritesNonBlankOnly() {
        com.ecotel.thong_ke_cao_son.model.ExcavationReport rep = new com.ecotel.thong_ke_cao_son.model.ExcavationReport();
        rep.setFuelBeginning(100.0);
        rep.setFuelReceived(50.0);
        rep.setFuelEnding(80.0);
        ExcavationReportService.applyFuel(rep, null, 60.0, null);
        org.assertj.core.api.Assertions.assertThat(rep.getFuelBeginning()).isEqualTo(100.0);
        org.assertj.core.api.Assertions.assertThat(rep.getFuelReceived()).isEqualTo(50.0);
        org.assertj.core.api.Assertions.assertThat(rep.getFuelEnding()).isEqualTo(60.0);

        com.ecotel.thong_ke_cao_son.model.TransportReport tr = new com.ecotel.thong_ke_cao_son.model.TransportReport();
        tr.setFuelBeginning(10.0);
        TransportReportService.applyFuel(tr, null, null, null);
        org.assertj.core.api.Assertions.assertThat(tr.getFuelBeginning()).isEqualTo(10.0);
    }

    @Test
    void noDecisionsNothingTouched() {
        when(reconciliationDecisionRepository.findByExcavationReportTrip_IdIn(List.of(1L))).thenReturn(List.of());
        service().releaseDecisions(List.of(trip(1L)));
        verify(reconciliationDecisionRepository, never()).deleteAll(any());
        verifyNoInteractions(reconciliationService);
    }
}
