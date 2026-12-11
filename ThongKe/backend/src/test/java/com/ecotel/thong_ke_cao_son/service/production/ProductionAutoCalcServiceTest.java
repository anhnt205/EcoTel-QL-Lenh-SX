package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.model.DensityParameter;
import com.ecotel.thong_ke_cao_son.model.ProductionResult;
import com.ecotel.thong_ke_cao_son.model.SurveyCoefficient;
import com.ecotel.thong_ke_cao_son.model.SurveyStandard;
import com.ecotel.thong_ke_cao_son.model.TransportReport;
import com.ecotel.thong_ke_cao_son.model.TransportReportTrip;
import com.ecotel.thong_ke_cao_son.repository.TransportReportTripRepository;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * 2026-12-05 — "Bỏ nút: Tính sản lượng … cho tính tự động. Mọi thứ được cập nhật tự động tính. Thêm icon (refresh)
 * tương đương chính là nút tính sản lượng".
 */
class ProductionAutoCalcServiceTest {

    private final ProductionAutoRecalculateListener recalculator = mock(ProductionAutoRecalculateListener.class);
    private final TransportReportTripRepository trips = mock(TransportReportTripRepository.class);
    private final ProductionAutoCalcService service = new ProductionAutoCalcService(recalculator, trips, null);

    @Test
    void onlyInputCatalogsTriggerRecalc() {
        assertTrue(ProductionAutoCalcService.isInput(new SurveyStandard()));
        assertTrue(ProductionAutoCalcService.isInput(new DensityParameter()));
        // kết quả tính + chuyến: KHÔNG kích hoạt (tránh tự gọi lại chính mình; chuyến chỉ vào sản lượng khi duyệt)
        assertFalse(ProductionAutoCalcService.isInput(new ProductionResult()));
        assertFalse(ProductionAutoCalcService.isInput(new SurveyCoefficient()));
        assertFalse(ProductionAutoCalcService.isInput(new TransportReportTrip()));
        assertFalse(ProductionAutoCalcService.isInput(null));
    }

    @Test
    void refreshRecalculatesApprovedMonthsInRange() {
        when(trips.findDistinctReportedReportDates()).thenReturn(List.of(
                LocalDate.of(2026, 11, 30), LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 15), LocalDate.of(2027, 1, 2)));
        service.recalculateRange(LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 31));
        verify(recalculator, times(1)).recalculateQuietly(YearMonth.of(2026, 12));
        verify(recalculator, never()).recalculateQuietly(YearMonth.of(2026, 11));

        service.recalculateRange(null, null);
        verify(recalculator).recalculateQuietly(YearMonth.of(2026, 11));
        verify(recalculator).recalculateQuietly(YearMonth.of(2027, 1));
        verify(recalculator, times(2)).recalculateQuietly(YearMonth.of(2026, 12));
    }

    @Test
    void tripEntryRecalculatesOnlyThatMonth() {
        service.markMonth(LocalDate.of(2026, 12, 3));
        service.markMonth(LocalDate.of(2026, 12, 20));
        service.markMonth(LocalDate.of(2026, 11, 14));
        service.runPending();
        verify(recalculator, times(1)).recalculateQuietly(YearMonth.of(2026, 12));
        verify(recalculator, times(1)).recalculateQuietly(YearMonth.of(2026, 11));
        verify(recalculator, never()).recalculateQuietly(YearMonth.of(2027, 1));
        verify(trips, never()).findDistinctReportedReportDates(); // không quét lại mọi tháng
        service.shutdown();
    }

    @Test
    void draftTripsAndUnrelatedEntitiesDoNotTrigger() {
        TransportReport report = new TransportReport();
        report.setReportDate(LocalDate.of(2026, 12, 3));
        TransportReportTrip draft = new TransportReportTrip();
        draft.setTransportReport(report);
        draft.setStatus(com.ecotel.thong_ke_cao_son.enums.ApprovalStatus.DRAFT);
        service.onTripData(draft, null, null);
        service.onTripData(new ProductionResult(), null, null);
        service.runPending();
        verify(recalculator, never()).recalculateQuietly(any());

        TransportReportTrip sent = new TransportReportTrip();
        sent.setTransportReport(report);
        sent.setStatus(com.ecotel.thong_ke_cao_son.enums.ApprovalStatus.PENDING);
        service.onTripData(sent, null, null);
        service.runPending();
        verify(recalculator, times(1)).recalculateQuietly(YearMonth.of(2026, 12));
        service.shutdown();
    }

    @Test
    void movingAReportToAnotherMonthRecalculatesBoth() {
        TransportReport report = new TransportReport();
        report.setReportDate(LocalDate.of(2026, 12, 1));
        service.onTripData(report, new Object[]{LocalDate.of(2026, 11, 30)}, new String[]{"reportDate"});
        service.runPending();
        verify(recalculator, times(1)).recalculateQuietly(YearMonth.of(2026, 12));
        verify(recalculator, times(1)).recalculateQuietly(YearMonth.of(2026, 11));
        service.shutdown();
    }

    @Test
    void pendingRunRecalculatesOnceAndClearsFlag() {
        when(trips.findDistinctReportedReportDates()).thenReturn(List.of(LocalDate.of(2026, 12, 1)));
        service.runPending(); // chưa đánh dấu → không tính
        verify(recalculator, never()).recalculateQuietly(any());

        service.markDirty();
        service.runPending(); // chạy tay thay cho lịch 10 giây
        verify(recalculator, times(1)).recalculateQuietly(YearMonth.of(2026, 12));
        assertEquals(1, org.mockito.Mockito.mockingDetails(recalculator).getInvocations().size());
        service.shutdown();
    }
}
