package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.enums.ApprovalStatus;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.model.*;
import com.ecotel.thong_ke_cao_son.repository.*;
import com.ecotel.thong_ke_cao_son.service.MatrixCatalogService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * QĐ-26 (chủ dự án chốt 2026-12-19): "dữ liệu báo cáo hãy lấy theo thông tin của nhập liệu vận tải" — tính theo tháng gồm
 * cả chuyến Vận tải đã báo (không nháp) chưa duyệt, đánh dấu tạm tính; chuyến chưa duyệt thiếu dữ liệu chỉ bị bỏ riêng.
 */
@ExtendWith(MockitoExtension.class)
class ProductionCalculationProvisionalTest {

    @Mock private ReportPeriodRepository periodRepository;
    @Mock private TransportReportTripRepository tripRepository;
    @Mock private SurveyStandardRepository surveyStandardRepository;
    @Mock private SurveyCoefficientRepository coefficientRepository;
    @Mock private ProductionResultRepository resultRepository;
    @Mock private ReconciliationDecisionRepository reconciliationDecisionRepository;
    @Mock private TripBaseCalculator baseCalculator;
    @Mock private FuelCalculator fuelCalculator;
    @Mock private MatrixCatalogService matrixService;

    private static final LocalDate FROM = LocalDate.of(2026, 11, 1);
    private static final LocalDate TO = LocalDate.of(2026, 11, 30);

    private ProductionCalculationService service() {
        return new ProductionCalculationService(periodRepository, tripRepository, surveyStandardRepository,
                coefficientRepository, resultRepository, reconciliationDecisionRepository,
                baseCalculator, fuelCalculator, matrixService);
    }

    private static TransportReportTrip trip(long id, ApprovalStatus status) {
        Device vehicle = new Device();
        vehicle.setId(100L);
        vehicle.setCode("XE" + id);
        TransportReport report = new TransportReport();
        report.setReportDate(FROM);
        report.setVehicle(vehicle);
        TransportReportTrip t = new TransportReportTrip();
        t.setId(id);
        t.setTransportReport(report);
        t.setStatus(status);
        return t;
    }

    private static ReconciliationDecision approvedDecision(TransportReportTrip tt) {
        ExcavationReportTrip et = new ExcavationReportTrip();
        et.setId(tt.getId() + 1000);
        et.setStatus(ApprovalStatus.APPROVED);
        ReconciliationDecision d = new ReconciliationDecision();
        d.setTransportReportTrip(tt);
        d.setExcavationReportTrip(et);
        d.setStatus(ApprovalStatus.APPROVED);
        return d;
    }

    private static TripBaseResult base(TransportReportTrip t, String m3) {
        BigDecimal v = new BigDecimal(m3);
        return TripBaseResult.builder()
                .trip(t).productionDate(FROM).seamGroupExcavatorKey("VIA1_MX01").acceptanceProduct("Dat_CN")
                .density(new BigDecimal("1.8")).model(BigDecimal.ONE)
                .totalM3(v).totalTon(v.multiply(new BigDecimal("1.8"))).totalTkm(v.multiply(BigDecimal.TEN))
                .build();
    }

    @Test
    @DisplayName("tháng: chuyến chưa duyệt (đã báo) được tạm tính + đánh dấu, nháp bị bỏ, chuyến chưa duyệt lỗi dữ liệu chỉ bỏ riêng; tổng TĐ vẫn = STD")
    void pendingTripsAreProvisionalAndShareTheSurvey() {
        TransportReportTrip approved = trip(1L, ApprovalStatus.APPROVED);
        TransportReportTrip pending = trip(2L, ApprovalStatus.PENDING);
        TransportReportTrip draft = trip(3L, ApprovalStatus.DRAFT);
        TransportReportTrip broken = trip(4L, ApprovalStatus.PENDING);
        when(tripRepository.findByReportDateBetween(FROM, TO)).thenReturn(List.of(approved, pending, draft, broken));
        when(reconciliationDecisionRepository.findByTransportReportTrip_IdIn(List.of(1L, 2L, 3L, 4L)))
                .thenReturn(List.of(approvedDecision(approved)));
        when(baseCalculator.calculate(approved)).thenReturn(base(approved, "40"));
        when(baseCalculator.calculate(pending)).thenReturn(base(pending, "60"));
        when(baseCalculator.calculate(broken)).thenThrow(new BadRequestException("Chuyến id=4: thiếu Số xe"));

        SurveyStandard std = new SurveyStandard();
        std.setEarthM3(new BigDecimal("1000"));
        std.setEarthTon(new BigDecimal("1800"));
        std.setEarthTkm(new BigDecimal("10000"));
        std.setEarthBulkDensity(new BigDecimal("1.8"));
        when(surveyStandardRepository.findEffective(any(SurveyStandard.CatalogType.class), any(), any())).thenReturn(Optional.of(std));
        when(matrixService.getGridAt(any(), any())).thenThrow(new RuntimeException("chưa khai"));

        var summary = service().calculateMonth(YearMonth.of(2026, 11));

        verify(baseCalculator, never()).calculate(draft);
        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<ProductionResult>> captor = ArgumentCaptor.forClass(List.class);
        verify(resultRepository).saveAll(captor.capture());
        List<ProductionResult> results = captor.getValue();
        assertThat(results).extracting(r -> r.getTransportTrip().getId()).containsExactly(1L, 2L);
        assertThat(results).extracting(ProductionResult::isProvisional).containsExactly(false, true);

        // Cả hai chuyến cùng chia số trắc địa của khoá: 40/100 và 60/100 của 1000.
        assertThat(results.get(0).getSurveyM3()).isEqualByComparingTo("400");
        assertThat(results.get(1).getSurveyM3()).isEqualByComparingTo("600");

        assertThat(summary.getTripCount()).isEqualTo(2);
        assertThat(summary.getExcludedTripCount()).isEqualTo(2); // nháp + chuyến lỗi dữ liệu
        assertThat(summary.getWarnings()).anyMatch(n -> n.contains("tạm tính theo nhập liệu vận tải"));
        assertThat(summary.getWarnings()).anyMatch(n -> n.contains("chưa tạm tính được") && n.contains("thiếu Số xe (1 chuyến)"));
    }

    @Test
    @DisplayName("tháng chưa duyệt chuyến nào nhưng đã báo chuyến → vẫn tính (toàn bộ tạm tính), không còn bị bỏ trống")
    void monthWithOnlyPendingTripsIsCalculated() {
        TransportReportTrip pending = trip(2L, ApprovalStatus.PENDING);
        when(tripRepository.findByReportDateBetween(FROM, TO)).thenReturn(List.of(pending));
        when(reconciliationDecisionRepository.findByTransportReportTrip_IdIn(List.of(2L))).thenReturn(List.of());
        when(baseCalculator.calculate(pending)).thenReturn(base(pending, "60"));
        when(surveyStandardRepository.findEffective(any(SurveyStandard.CatalogType.class), any(), any())).thenReturn(Optional.empty());
        when(matrixService.getGridAt(any(), any())).thenThrow(new RuntimeException("chưa khai"));

        service().calculateMonth(YearMonth.of(2026, 11));

        verify(resultRepository).deleteByProductionDateBetween(FROM, TO);
        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<ProductionResult>> captor = ArgumentCaptor.forClass(List.class);
        verify(resultRepository).saveAll(captor.capture());
        assertThat(captor.getValue()).singleElement().satisfies(r -> {
            assertThat(r.isProvisional()).isTrue();
            assertThat(r.getTotalM3()).isEqualByComparingTo("60");
        });
    }
}
