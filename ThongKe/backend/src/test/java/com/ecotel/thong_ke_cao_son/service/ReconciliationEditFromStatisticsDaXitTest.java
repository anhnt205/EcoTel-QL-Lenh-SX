package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.ReconciliationTripUpdateRequest;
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
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * Sửa "Trừ vơi" của dòng DaXit.NK ở bảng Thống kê sản lượng (2026-12-22, chủ dự án: "trừ vơi của daxit.nk sẽ nhập ở bảng nhập liệu
 * hoặc nhập ở thống kê sản lượng và đồng bộ ngược về nhập liệu, dữ liệu 2 chiều"). Dòng đá chỉ có bên Vận tải và có CÙNG khoá
 * Ngày–Ca–Xe–Máy xúc với chuyến than NKSXLĐ → không được ghi sang chuyến Khai thác của than.
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class ReconciliationEditFromStatisticsDaXitTest {

    @Mock private TransportReportTripRepository transportReportTripRepository;
    @Mock private ExcavationReportTripRepository excavationReportTripRepository;
    @Mock private ReconciliationDecisionRepository reconciliationDecisionRepository;
    @Mock private ReconciliationDataHistoryRepository reconciliationDataHistoryRepository;
    @Mock private CargoTypeRepository cargoTypeRepository;
    @Mock private UserRepository userRepository;
    @Mock private TransportReportRepository transportReportRepository;
    @Mock private ExcavationReportRepository excavationReportRepository;
    @Mock private ReconciliationEventPublisher reconciliationEventPublisher;
    @Mock private ProductionResultRepository productionResultRepository;

    private ReconciliationService spyService() {
        ReconciliationService s = spy(new ReconciliationService(transportReportTripRepository, excavationReportTripRepository,
                reconciliationDecisionRepository, reconciliationDataHistoryRepository, cargoTypeRepository,
                userRepository, transportReportRepository, excavationReportRepository, reconciliationEventPublisher));
        ReflectionTestUtils.setField(s, "productionResultRepository", productionResultRepository);
        doNothing().when(s).updateTrips(anyList());
        return s;
    }

    private static TransportReportTrip trip(long id, String cargoCode) {
        CargoType c = new CargoType();
        c.setId(id + 100);
        c.setCode(cargoCode);
        TransportReport r = new TransportReport();
        r.setReportDate(LocalDate.of(2026, 12, 3));
        Shift sh = new Shift();
        sh.setId(1L);
        r.setShift(sh);
        Device v = new Device();
        v.setId(10L);
        r.setVehicle(v);
        TransportReportTrip t = new TransportReportTrip();
        t.setId(id);
        t.setTransportReport(r);
        t.setCargoType(c);
        return t;
    }

    @Test
    @DisplayName("dòng DaXit.NK: chỉ ghi Trừ vơi vào chuyến Vận tải, không tra / không ghi chuyến Khai thác")
    @SuppressWarnings("unchecked")
    void daXitRowWritesTransportOnly() {
        ReconciliationService s = spyService();
        ProductionResult pr = new ProductionResult();
        pr.setTransportTrip(trip(7L, "DaXit.NK"));
        when(productionResultRepository.findById(1L)).thenReturn(Optional.of(pr));

        ReconciliationTripUpdateRequest changes = new ReconciliationTripUpdateRequest();
        changes.setDeductionAmount(new BigDecimal("-12.5"));
        String msg = s.editFromStatistics(1L, changes);

        ArgumentCaptor<List<ReconciliationTripUpdateRequest>> cap = ArgumentCaptor.forClass(List.class);
        verify(s).updateTrips(cap.capture());
        assertThat(cap.getValue()).hasSize(1);
        assertThat(cap.getValue().get(0).getTransportReportTripId()).isEqualTo(7L);
        assertThat(cap.getValue().get(0).getExcavationReportTripId()).isNull();
        assertThat(cap.getValue().get(0).getDeductionAmount()).isEqualByComparingTo("-12.5");
        verifyNoInteractions(excavationReportTripRepository, reconciliationDecisionRepository);
        assertThat(msg).contains("DaXit.NK");
    }

    @Test
    @DisplayName("chuyến thường (NKSXLĐ) vẫn tìm chuyến Khai thác ghép cặp như trước")
    void coalRowStillLooksUpExcavationPair() {
        ReconciliationService s = spyService();
        ProductionResult pr = new ProductionResult();
        pr.setTransportTrip(trip(8L, "NKSXLĐ"));
        when(productionResultRepository.findById(2L)).thenReturn(Optional.of(pr));
        when(reconciliationDecisionRepository.findByTransportReportTrip_Id(8L)).thenReturn(Optional.empty());
        when(excavationReportTripRepository.findForReconciliation(any(), any(), any(), any())).thenReturn(List.of());

        s.editFromStatistics(2L, new ReconciliationTripUpdateRequest());

        verify(reconciliationDecisionRepository).findByTransportReportTrip_Id(8L);
    }
}
