package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.enums.ApprovalStatus;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.model.*;
import com.ecotel.thong_ke_cao_son.repository.*;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

import java.time.LocalDate;
import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.*;

/**
 * DUYỆT TAY hàng loạt (2026-12-04, chủ dự án: "user sẽ tự so và duyệt thôi, không cần gộp làm gì, vì sẽ dựa theo từng
 * chuyến của vận tải để tính sản lượng"; "bạn để nút tick duyệt nhé (cho phép duyệt hàng loạt)").
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class ReconciliationManualApproveTest {

    @Mock private TransportReportTripRepository transportReportTripRepository;
    @Mock private ExcavationReportTripRepository excavationReportTripRepository;
    @Mock private ReconciliationDecisionRepository reconciliationDecisionRepository;
    @Mock private ReconciliationDataHistoryRepository reconciliationDataHistoryRepository;
    @Mock private CargoTypeRepository cargoTypeRepository;
    @Mock private UserRepository userRepository;
    @Mock private TransportReportRepository transportReportRepository;
    @Mock private ExcavationReportRepository excavationReportRepository;
    @Mock private ReconciliationEventPublisher reconciliationEventPublisher;

    private static final LocalDate DATE = LocalDate.of(2026, 11, 1);
    private static final Shift SHIFT = new Shift();
    static { SHIFT.setId(1L); SHIFT.setName(1); }

    private ReconciliationService newService() {
        return new ReconciliationService(transportReportTripRepository, excavationReportTripRepository,
                reconciliationDecisionRepository, reconciliationDataHistoryRepository, cargoTypeRepository,
                userRepository, transportReportRepository, excavationReportRepository, reconciliationEventPublisher);
    }

    private static Device device(long id) {
        Device d = new Device();
        d.setId(id);
        d.setCode("D" + id);
        return d;
    }

    private static CargoType cargo() {
        CargoType c = new CargoType();
        c.setId(5L);
        c.setName("Bùn trộn");
        return c;
    }

    private static TransportReportTrip t(long id) {
        return t(id, 2);
    }

    private static TransportReportTrip t(long id, int trips) {
        TransportReport r = new TransportReport();
        r.setReportDate(DATE);
        r.setShift(SHIFT);
        r.setVehicle(device(10));
        TransportReportTrip t = new TransportReportTrip();
        t.setId(id);
        t.setTransportReport(r);
        t.setExcavator(device(20));
        t.setTripCount(trips);
        t.setCargoType(cargo());
        t.setStatus(ApprovalStatus.PENDING);
        return t;
    }

    private static ExcavationReportTrip e(long id) {
        return e(id, 9);
    }

    private static ExcavationReportTrip e(long id, int trips) {
        ExcavationReport r = new ExcavationReport();
        r.setReportDate(DATE);
        r.setShift(SHIFT);
        r.setExcavatorDevice(device(20));
        ExcavationReportTrip e = new ExcavationReportTrip();
        e.setId(id);
        e.setExcavationReport(r);
        e.setVehicle(device(10));
        e.setTripCount(trips);
        e.setCargoType(cargo());
        e.setStatus(ApprovalStatus.PENDING);
        return e;
    }

    @Test
    @DisplayName("Vận tải 2 + 4 + 3 (một dòng có Khai thác 9, hai dòng không) → cả 3 chuyến Vận tải DUYỆT TAY, Khai thác duyệt kèm")
    void approvesTransportTripsEvenWithoutPair() {
        TransportReportTrip t1 = t(1, 2), t2 = t(2, 4), t3 = t(3, 3);
        ExcavationReportTrip e9 = e(9);
        when(transportReportTripRepository.findAllById(anyCollection())).thenReturn(List.of(t1, t2, t3));
        when(excavationReportTripRepository.findAllById(anyCollection())).thenReturn(List.of(e9));
        when(reconciliationDecisionRepository.findByTransportReportTrip_IdIn(anyList())).thenReturn(List.of());
        when(reconciliationDecisionRepository.findByExcavationReportTrip_IdIn(anyList())).thenReturn(List.of());

        int n = newService().manualApprove(List.of(
                new ReconciliationService.ManualApproveRow(1L, 9L),
                new ReconciliationService.ManualApproveRow(2L, null),
                new ReconciliationService.ManualApproveRow(3L, null)));

        assertThat(n).isEqualTo(3);
        assertThat(List.of(t1.getStatus(), t2.getStatus(), t3.getStatus(), e9.getStatus())).containsOnly(ApprovalStatus.APPROVED);
        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<ReconciliationDecision>> cap = ArgumentCaptor.forClass(List.class);
        verify(reconciliationDecisionRepository).saveAll(cap.capture());
        assertThat(cap.getValue()).hasSize(3).allMatch(d -> d.isManual() && d.getStatus() == ApprovalStatus.APPROVED);
        assertThat(cap.getValue().get(0).getExcavationReportTrip()).isSameAs(e9);
        assertThat(cap.getValue().get(1).getExcavationReportTrip()).isNull();
        verify(reconciliationEventPublisher).publishApproved(Set.of(DATE));
    }

    @Test
    @DisplayName("Chuyến Khai thác đã thuộc quyết định của chuyến Vận tải KHÁC → không giành quyết định đó; tổng khớp nên cả hai chuyến được duyệt")
    void doesNotStealExcavationTrip() {
        TransportReportTrip t1 = t(1, 2), other = t(5);
        ExcavationReportTrip e9 = e(9, 2);
        ReconciliationDecision held = new ReconciliationDecision();
        held.setTransportReportTrip(other);
        held.setExcavationReportTrip(e9);
        when(transportReportTripRepository.findAllById(anyCollection())).thenReturn(List.of(t1));
        when(excavationReportTripRepository.findAllById(anyCollection())).thenReturn(List.of(e9));
        when(reconciliationDecisionRepository.findByTransportReportTrip_IdIn(anyList())).thenReturn(List.of());
        when(reconciliationDecisionRepository.findByExcavationReportTrip_IdIn(anyList())).thenReturn(List.of(held));

        newService().manualApprove(List.of(new ReconciliationService.ManualApproveRow(1L, 9L)));

        assertThat(t1.getStatus()).isEqualTo(ApprovalStatus.APPROVED);
        assertThat(e9.getStatus()).isEqualTo(ApprovalStatus.APPROVED);
        assertThat(held.getTransportReportTrip()).isSameAs(other);
        assertThat(held.getStatus()).isNotEqualTo(ApprovalStatus.APPROVED); // quyết định của chuyến khác không bị đụng
    }

    @Test
    @DisplayName("Dòng trống cả hai bên → từ chối")
    void requiresSomeTrip() {
        assertThatThrownBy(() -> newService().manualApprove(List.of(new ReconciliationService.ManualApproveRow(null, null))))
                .isInstanceOf(BadRequestException.class);
    }

    @Test
    @DisplayName("Tổng chuyến cùng loại hàng hai bên LỆCH (2 + 3 vs 9) → KHÔNG duyệt, báo đúng tổng, không đổi gì")
    void refusesUnequalTotals() {
        TransportReportTrip t1 = t(1, 2), t2 = t(2, 3);
        ExcavationReportTrip e9 = e(9, 9);
        when(transportReportTripRepository.findAllById(anyCollection())).thenReturn(List.of(t1, t2));
        when(excavationReportTripRepository.findAllById(anyCollection())).thenReturn(List.of(e9));

        assertThatThrownBy(() -> newService().manualApprove(List.of(
                new ReconciliationService.ManualApproveRow(1L, 9L),
                new ReconciliationService.ManualApproveRow(2L, null))))
                .isInstanceOf(BadRequestException.class).hasMessageContaining("Vận tải 5 ≠ Khai thác 9");
        assertThat(t1.getStatus()).isEqualTo(ApprovalStatus.PENDING);
        verify(reconciliationDecisionRepository, never()).saveAll(anyList());
    }
}
