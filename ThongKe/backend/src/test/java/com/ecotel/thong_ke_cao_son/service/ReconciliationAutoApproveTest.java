package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.enums.ApprovalStatus;
import com.ecotel.thong_ke_cao_son.model.*;
import com.ecotel.thong_ke_cao_son.repository.*;
import org.junit.jupiter.api.BeforeEach;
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
import java.util.Optional;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/**
 * {@code ReconciliationService.autoApproveMatched()} — 2026-11-30, chủ dự án: "bỏ phần duyệt; Đối chiếu hiển thị sai
 * lệch là được, chuyến nào không sai lệch sẽ tự động được tính sản lượng". Chỉ cặp ghép chắc chắn + khớp + cả hai bên đã
 * báo (PENDING) được tự duyệt; cặp lệch / thiếu một bên / chưa báo giữ nguyên để xử lý ở Đối chiếu.
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class ReconciliationAutoApproveTest {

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

    private static CargoType cargo(long id) {
        CargoType c = new CargoType();
        c.setId(id);
        c.setName("Hàng " + id);
        return c;
    }

    private static final Shift SHIFT = new Shift();
    static { SHIFT.setId(1L); SHIFT.setName(1); }

    private static TransportReportTrip tTrip(long id, long vehicleId, long excavatorId, long cargoId, int trips,
                                             ApprovalStatus status) {
        TransportReport r = new TransportReport();
        r.setReportDate(DATE);
        r.setShift(SHIFT);
        r.setVehicle(device(vehicleId));
        TransportReportTrip t = new TransportReportTrip();
        t.setId(id);
        t.setTransportReport(r);
        t.setExcavator(device(excavatorId));
        t.setCargoType(cargo(cargoId));
        t.setTripCount(trips);
        t.setStatus(status);
        return t;
    }

    private static ExcavationReportTrip eTrip(long id, long vehicleId, long excavatorId, long cargoId, int trips,
                                              ApprovalStatus status) {
        ExcavationReport r = new ExcavationReport();
        r.setReportDate(DATE);
        r.setShift(SHIFT);
        r.setExcavatorDevice(device(excavatorId));
        ExcavationReportTrip e = new ExcavationReportTrip();
        e.setId(id);
        e.setExcavationReport(r);
        e.setVehicle(device(vehicleId));
        e.setCargoType(cargo(cargoId));
        e.setTripCount(trips);
        e.setStatus(status);
        return e;
    }

    @BeforeEach
    void dates() {
        when(transportReportTripRepository.findDistinctPendingReportDates()).thenReturn(List.of(DATE));
        when(excavationReportTripRepository.findDistinctPendingReportDates()).thenReturn(List.of(DATE));
        when(reconciliationDecisionRepository.findByTransportReportTrip_Id(any())).thenReturn(Optional.empty());
        when(reconciliationDecisionRepository.findByExcavationReportTrip_Id(any())).thenReturn(Optional.empty());
    }

    private void stubTrips(List<TransportReportTrip> t, List<ExcavationReportTrip> e) {
        when(transportReportTripRepository.findForReconciliation(DATE, DATE, null, null)).thenReturn(t);
        when(excavationReportTripRepository.findForReconciliation(DATE, DATE, null, null)).thenReturn(e);
    }

    @Test
    @DisplayName("Cặp KHỚP (cùng ngày/ca/xe/máy xúc, cùng loại hàng/số chuyến/roda) -> tự duyệt cả hai bên + quyết định APPROVED")
    void matchedPairIsApproved() {
        TransportReportTrip t = tTrip(1, 10, 20, 5, 3, ApprovalStatus.PENDING);
        ExcavationReportTrip e = eTrip(2, 10, 20, 5, 3, ApprovalStatus.PENDING);
        stubTrips(List.of(t), List.of(e));

        Set<LocalDate> approved = newService().autoApproveMatched();

        assertThat(approved).containsExactly(DATE);
        assertThat(t.getStatus()).isEqualTo(ApprovalStatus.APPROVED);
        assertThat(e.getStatus()).isEqualTo(ApprovalStatus.APPROVED);
        ArgumentCaptor<ReconciliationDecision> d = ArgumentCaptor.forClass(ReconciliationDecision.class);
        verify(reconciliationDecisionRepository).save(d.capture());
        assertThat(d.getValue().getStatus()).isEqualTo(ApprovalStatus.APPROVED);
        assertThat(d.getValue().getTransportReportTrip()).isSameAs(t);
        assertThat(d.getValue().getExcavationReportTrip()).isSameAs(e);
    }

    @Test
    @DisplayName("Cặp LỆCH (khác số chuyến) -> KHÔNG duyệt, ở lại Đối chiếu")
    void mismatchedPairStays() {
        TransportReportTrip t = tTrip(1, 10, 20, 5, 3, ApprovalStatus.PENDING);
        ExcavationReportTrip e = eTrip(2, 10, 20, 5, 4, ApprovalStatus.PENDING);
        stubTrips(List.of(t), List.of(e));

        assertThat(newService().autoApproveMatched()).isEmpty();
        assertThat(t.getStatus()).isEqualTo(ApprovalStatus.PENDING);
        verify(reconciliationDecisionRepository, never()).save(any());
    }

    @Test
    @DisplayName("Chỉ có 1 bên (không cùng khoá) / bên kia đang chờ sửa -> KHÔNG duyệt")
    void oneSidedOrRevisionStays() {
        TransportReportTrip alone = tTrip(1, 10, 20, 5, 3, ApprovalStatus.PENDING);
        ExcavationReportTrip otherVehicle = eTrip(2, 11, 20, 5, 3, ApprovalStatus.PENDING);
        TransportReportTrip t = tTrip(3, 12, 20, 5, 3, ApprovalStatus.PENDING);
        ExcavationReportTrip revision = eTrip(4, 12, 20, 5, 3, ApprovalStatus.REVISION_REQUESTED);
        stubTrips(List.of(alone, t), List.of(otherVehicle, revision));

        assertThat(newService().autoApproveMatched()).isEmpty();
        verify(reconciliationDecisionRepository, never()).save(any());
    }

    @Test
    @DisplayName("Hai chuyến đang gắn với HAI quyết định khác nhau -> không tự gộp")
    void conflictingDecisionsAreLeftForHumans() {
        TransportReportTrip t = tTrip(1, 10, 20, 5, 3, ApprovalStatus.PENDING);
        ExcavationReportTrip e = eTrip(2, 10, 20, 5, 3, ApprovalStatus.PENDING);
        stubTrips(List.of(t), List.of(e));
        ReconciliationDecision d1 = new ReconciliationDecision();
        d1.setId(100L);
        ReconciliationDecision d2 = new ReconciliationDecision();
        d2.setId(200L);
        when(reconciliationDecisionRepository.findByTransportReportTrip_Id(1L)).thenReturn(Optional.of(d1));
        when(reconciliationDecisionRepository.findByExcavationReportTrip_Id(2L)).thenReturn(Optional.of(d2));

        assertThat(newService().autoApproveMatched()).isEmpty();
        assertThat(t.getStatus()).isEqualTo(ApprovalStatus.PENDING);
    }

    @Test
    @DisplayName("Ngày chỉ có chuyến chờ ở MỘT bên -> không quét (không có cặp nào để duyệt)")
    void datesNeedPendingOnBothSides() {
        when(excavationReportTripRepository.findDistinctPendingReportDates()).thenReturn(List.of());

        assertThat(newService().autoApproveMatched()).isEmpty();
        verify(transportReportTripRepository, never()).findForReconciliation(any(), any(), any(), any());
    }

    // 2026-12-05 — "phần chuyến nếu khớp tổng chuyến của vận tải và chuyến của khai thác thì tự động duyệt"
    @Test
    @DisplayName("Khớp TỔNG theo loại hàng (VT 2 + 4 + 3 = KT 9) -> tự duyệt tất cả, quyết định manual")
    void matchedTotalsAreApproved() {
        TransportReportTrip t1 = tTrip(1, 10, 20, 5, 2, ApprovalStatus.PENDING);
        TransportReportTrip t2 = tTrip(2, 10, 20, 5, 4, ApprovalStatus.PENDING);
        TransportReportTrip t3 = tTrip(3, 10, 20, 5, 3, ApprovalStatus.PENDING);
        ExcavationReportTrip e = eTrip(9, 10, 20, 5, 9, ApprovalStatus.PENDING);
        stubTrips(List.of(t1, t2, t3), List.of(e));

        assertThat(newService().autoApproveMatched()).containsExactly(DATE);
        assertThat(List.of(t1.getStatus(), t2.getStatus(), t3.getStatus(), e.getStatus()))
                .containsOnly(ApprovalStatus.APPROVED);
        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<ReconciliationDecision>> saved = ArgumentCaptor.forClass(List.class);
        verify(reconciliationDecisionRepository).saveAll(saved.capture());
        assertThat(saved.getValue()).hasSize(3).allMatch(d -> d.isManual()
                && d.getStatus() == ApprovalStatus.APPROVED);
        assertThat(saved.getValue().get(0).getExcavationReportTrip()).isSameAs(e);
    }

    // 2026-12-05 — "cho phép chỉnh sửa đã chuyến đã khớp số"
    @Test
    @DisplayName("Sửa 1 chuyến của nhóm duyệt theo KHỚP TỔNG -> mở lại MỌI chuyến đã duyệt cùng ngày/ca/xe/máy xúc (xe khác giữ nguyên)")
    void reopeningManualDecisionReopensWholeGroup() {
        TransportReportTrip t1 = tTrip(1, 10, 20, 5, 2, ApprovalStatus.APPROVED);
        TransportReportTrip t2 = tTrip(2, 10, 20, 5, 7, ApprovalStatus.APPROVED);
        TransportReportTrip otherVehicle = tTrip(3, 11, 20, 5, 9, ApprovalStatus.APPROVED);
        ExcavationReportTrip e = eTrip(9, 10, 20, 5, 9, ApprovalStatus.APPROVED);
        stubTrips(List.of(t1, t2, otherVehicle), List.of(e));
        ReconciliationDecision d = new ReconciliationDecision();
        d.setManual(true);
        d.setStatus(ApprovalStatus.APPROVED);
        d.setTransportReportTrip(t1);
        d.setExcavationReportTrip(e);

        newService().reopenPair(d);

        assertThat(List.of(t1.getStatus(), t2.getStatus(), e.getStatus())).containsOnly(ApprovalStatus.PENDING);
        assertThat(otherVehicle.getStatus()).isEqualTo(ApprovalStatus.APPROVED);
    }

    @Test
    @DisplayName("Tổng LỆCH (VT 2 + 4 ≠ KT 9) hoặc khác loại hàng -> KHÔNG duyệt")
    void unequalTotalsStay() {
        TransportReportTrip t1 = tTrip(1, 10, 20, 5, 2, ApprovalStatus.PENDING);
        TransportReportTrip t2 = tTrip(2, 10, 20, 5, 4, ApprovalStatus.PENDING);
        TransportReportTrip other = tTrip(3, 10, 20, 6, 3, ApprovalStatus.PENDING);
        ExcavationReportTrip e = eTrip(9, 10, 20, 5, 9, ApprovalStatus.PENDING);
        stubTrips(List.of(t1, t2, other), List.of(e));

        assertThat(newService().autoApproveMatched()).isEmpty();
        assertThat(e.getStatus()).isEqualTo(ApprovalStatus.PENDING);
        verify(reconciliationDecisionRepository, never()).saveAll(any());
    }
}
