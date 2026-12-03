package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.enums.ApprovalStatus;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.model.*;
import com.ecotel.thong_ke_cao_son.repository.*;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.Mockito.*;

/**
 * GỘP CHUYẾN do người dùng (2026-12-04, chủ dự án: "chỉ cho phép gộp chuyến với các dòng có tổng chuyến bằng nhau, các
 * trường khác cũng phải để khớp…, ví dụ 1 bên 2 3 1 bên là 5"; "người dùng tự gộp chuyến chứ không được gộp tự động").
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class ReconciliationMergeTest {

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

    private static CargoType cargo(long id) {
        CargoType c = new CargoType();
        c.setId(id);
        c.setName("Hàng " + id);
        return c;
    }

    private static TransportReportTrip t(long id, long cargoId, int trips) {
        TransportReport r = new TransportReport();
        r.setReportDate(DATE);
        r.setShift(SHIFT);
        r.setVehicle(device(10));
        TransportReportTrip t = new TransportReportTrip();
        t.setId(id);
        t.setTransportReport(r);
        t.setExcavator(device(20));
        t.setCargoType(cargo(cargoId));
        t.setTripCount(trips);
        t.setStatus(ApprovalStatus.PENDING);
        return t;
    }

    private static ExcavationReportTrip e(long id, long cargoId, int trips) {
        ExcavationReport r = new ExcavationReport();
        r.setReportDate(DATE);
        r.setShift(SHIFT);
        r.setExcavatorDevice(device(20));
        ExcavationReportTrip e = new ExcavationReportTrip();
        e.setId(id);
        e.setExcavationReport(r);
        e.setVehicle(device(10));
        e.setCargoType(cargo(cargoId));
        e.setTripCount(trips);
        e.setStatus(ApprovalStatus.PENDING);
        return e;
    }

    private void stub(List<TransportReportTrip> ts, List<ExcavationReportTrip> es) {
        when(transportReportTripRepository.findAllById(anyCollection())).thenReturn(ts);
        when(excavationReportTripRepository.findAllById(anyCollection())).thenReturn(es);
    }

    @Test
    @DisplayName("Vận tải 2 + 3, Khai thác 5, cùng các ô → gộp được: cả nhóm DUYỆT, cùng mã nhóm, tính lại sản lượng ngày đó")
    void mergesEqualTotals() {
        TransportReportTrip t1 = t(1, 5, 2), t2 = t(2, 5, 3);
        ExcavationReportTrip e1 = e(9, 5, 5);
        stub(List.of(t1, t2), List.of(e1));

        String g = newService().mergeTrips(List.of(1L, 2L), List.of(9L));

        assertThat(g).isNotBlank();
        assertThat(List.of(t1.getMergeGroup(), t2.getMergeGroup(), e1.getMergeGroup())).containsOnly(g);
        assertThat(List.of(t1.getStatus(), t2.getStatus(), e1.getStatus())).containsOnly(ApprovalStatus.APPROVED);
        verify(reconciliationEventPublisher).publishApproved(java.util.Set.of(DATE));
    }

    @Test
    @DisplayName("Tổng lệch (2 + 3 vs 6) → KHÔNG gộp, báo đúng tổng hai bên, không đổi gì")
    void refusesUnequalTotals() {
        TransportReportTrip t1 = t(1, 5, 2), t2 = t(2, 5, 3);
        ExcavationReportTrip e1 = e(9, 5, 6);
        stub(List.of(t1, t2), List.of(e1));

        assertThatThrownBy(() -> newService().mergeTrips(List.of(1L, 2L), List.of(9L)))
                .isInstanceOf(BadRequestException.class).hasMessageContaining("Vận tải 5, Khai thác 6");
        assertThat(t1.getMergeGroup()).isNull();
        assertThat(t1.getStatus()).isEqualTo(ApprovalStatus.PENDING);
        verify(transportReportTripRepository, never()).saveAll(any());
    }

    @Test
    @DisplayName("Tổng bằng nhau nhưng khác Loại hàng → KHÔNG gộp (phải sửa cho khớp trước)")
    void refusesDifferentFields() {
        stub(List.of(t(1, 5, 2), t(2, 6, 3)), List.of(e(9, 5, 5)));
        assertThatThrownBy(() -> newService().mergeTrips(List.of(1L, 2L), List.of(9L)))
                .isInstanceOf(BadRequestException.class).hasMessageContaining("chưa khớp");
    }

    @Test
    @DisplayName("Nhóm gộp bị phá (một chuyến bị sửa số chuyến) → tự tách, các chuyến về PENDING, trả ngày để tính lại")
    void dissolvesBrokenGroup() {
        TransportReportTrip t1 = t(1, 5, 2), t2 = t(2, 5, 4); // trước là 3, vừa sửa thành 4
        ExcavationReportTrip e1 = e(9, 5, 5);
        for (var x : List.of(t1, t2)) { x.setMergeGroup("G"); x.setStatus(ApprovalStatus.APPROVED); }
        e1.setMergeGroup("G");
        e1.setStatus(ApprovalStatus.APPROVED);
        when(transportReportTripRepository.findByMergeGroupIsNotNull()).thenReturn(List.of(t1, t2));
        when(excavationReportTripRepository.findByMergeGroupIsNotNull()).thenReturn(List.of(e1));

        assertThat(newService().dissolveBrokenMergeGroups()).containsExactly(DATE);
        assertThat(List.of(t1.getStatus(), t2.getStatus(), e1.getStatus())).containsOnly(ApprovalStatus.PENDING);
        assertThat(t1.getMergeGroup()).isNull();
        assertThat(e1.getMergeGroup()).isNull();
    }

    @Test
    @DisplayName("Nhóm gộp còn hợp lệ → giữ nguyên; tự duyệt KHÔNG đụng chuyến đã gộp")
    void keepsValidGroup() {
        TransportReportTrip t1 = t(1, 5, 2), t2 = t(2, 5, 3);
        ExcavationReportTrip e1 = e(9, 5, 5);
        for (var x : List.of(t1, t2)) { x.setMergeGroup("G"); x.setStatus(ApprovalStatus.APPROVED); }
        e1.setMergeGroup("G");
        e1.setStatus(ApprovalStatus.APPROVED);
        when(transportReportTripRepository.findByMergeGroupIsNotNull()).thenReturn(List.of(t1, t2));
        when(excavationReportTripRepository.findByMergeGroupIsNotNull()).thenReturn(List.of(e1));

        assertThat(newService().dissolveBrokenMergeGroups()).isEmpty();
        assertThat(t1.getMergeGroup()).isEqualTo("G");
        assertThat(t2.getStatus()).isEqualTo(ApprovalStatus.APPROVED);
    }
}
