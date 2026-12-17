package com.ecotel.thong_ke_cao_son.service.production;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.ecotel.thong_ke_cao_son.event.ReconciliationApprovedEvent;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.exception.PeriodNotFullyApprovedException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.slf4j.LoggerFactory;

import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/**
 * {@code ProductionAutoRecalculateListener} — từ 2026-11-30 tính theo THÁNG, KHÔNG dùng Kỳ báo cáo (chủ dự án: "xoá hết
 * logic kỳ"). Kiểm: mỗi tháng tính đúng 1 lần, không đụng tới kỳ, mức log đúng theo loại lỗi (lỗi thật phải thấy được,
 * "chưa có chuyến duyệt" chỉ debug).
 */
@ExtendWith(MockitoExtension.class)
class ProductionAutoRecalculateListenerTest {

    @Mock private ProductionCalculationService productionCalculationService;

    private ListAppender<ILoggingEvent> logAppender;

    @BeforeEach
    void attachLogAppender() {
        logAppender = new ListAppender<>();
        logAppender.start();
        listenerLogger().setLevel(Level.DEBUG);
        listenerLogger().addAppender(logAppender);
    }

    @AfterEach
    void detachLogAppender() {
        listenerLogger().detachAppender(logAppender);
        listenerLogger().setLevel(null);
    }

    private static Logger listenerLogger() {
        return (Logger) LoggerFactory.getLogger(ProductionAutoRecalculateListener.class);
    }

    private ProductionAutoRecalculateListener newListener() {
        ProductionAutoRecalculateListener l = new ProductionAutoRecalculateListener(productionCalculationService, null);
        l.inline = true;
        return l;
    }

    @Test
    @DisplayName("Lưu chuyến/duyệt KHÔNG chờ tính sản lượng: trả về ngay, tính trên luồng nền (lỗi 499 ngày 2026-12-17)")
    void approvalDoesNotBlockTheCallingThread() throws Exception {
        java.util.concurrent.CountDownLatch release = new java.util.concurrent.CountDownLatch(1);
        when(productionCalculationService.calculateMonth(YearMonth.of(2026, 12))).thenAnswer(inv -> {
            release.await(5, java.util.concurrent.TimeUnit.SECONDS);
            return null;
        });
        ProductionAutoRecalculateListener l = new ProductionAutoRecalculateListener(productionCalculationService, null);
        try {
            long t0 = System.nanoTime();
            l.onApproved(new ReconciliationApprovedEvent(this, Set.of(LocalDate.of(2026, 12, 17))));
            assertThat((System.nanoTime() - t0) / 1_000_000).isLessThan(500);
            release.countDown();
            verify(productionCalculationService, timeout(5000)).calculateMonth(YearMonth.of(2026, 12));
        } finally {
            release.countDown();
            l.shutdown();
        }
    }

    @Test
    @DisplayName("Nhiều lần lưu liên tiếp cùng tháng -> gom lại, tính tháng đó MỘT lần")
    void rapidSavesAreCoalesced() throws Exception {
        ProductionAutoRecalculateListener l = new ProductionAutoRecalculateListener(productionCalculationService, null);
        try {
            for (int i = 1; i <= 5; i++) {
                l.onApproved(new ReconciliationApprovedEvent(this, Set.of(LocalDate.of(2026, 12, i))));
            }
            verify(productionCalculationService, timeout(5000)).calculateMonth(YearMonth.of(2026, 12));
            Thread.sleep(ProductionAutoRecalculateListener.COALESCE_MS + 500);
            verify(productionCalculationService, times(1)).calculateMonth(YearMonth.of(2026, 12));
        } finally {
            l.shutdown();
        }
    }

    @Test
    @DisplayName("Duyệt xong -> tính THÁNG chứa ngày duyệt (không cần kỳ), log INFO, không lỗi")
    void approvalRecalculatesTheMonthWithoutAnyPeriod() {
        newListener().onApproved(new ReconciliationApprovedEvent(this, Set.of(LocalDate.of(2026, 11, 1))));

        verify(productionCalculationService, times(1)).calculateMonth(YearMonth.of(2026, 11));
        verify(productionCalculationService, never()).calculatePeriod(any(), anyBoolean());
        assertThat(logAppender.list).noneMatch(e -> e.getLevel() == Level.ERROR);
    }

    @Test
    @DisplayName("Nhiều ngày cùng tháng -> tính tháng đó đúng 1 lần; ngày ở 2 tháng -> 2 tháng")
    void datesAreGroupedByMonth() {
        newListener().onApproved(new ReconciliationApprovedEvent(this, Set.of(
                LocalDate.of(2026, 11, 1), LocalDate.of(2026, 11, 20), LocalDate.of(2026, 10, 31))));

        verify(productionCalculationService, times(1)).calculateMonth(YearMonth.of(2026, 11));
        verify(productionCalculationService, times(1)).calculateMonth(YearMonth.of(2026, 10));
    }

    @Test
    @DisplayName("Tháng chưa có chuyến nào đã duyệt (PeriodNotFullyApprovedException) -> chỉ log DEBUG")
    void nothingApprovedYetIsDebugOnly() {
        doThrow(new PeriodNotFullyApprovedException("chưa có chuyến đã duyệt"))
                .when(productionCalculationService).calculateMonth(YearMonth.of(2026, 9));

        newListener().onApproved(new ReconciliationApprovedEvent(this, Set.of(LocalDate.of(2026, 9, 1))));

        assertThat(logAppender.list).noneMatch(e -> e.getLevel() == Level.ERROR);
        assertThat(logAppender.list).anyMatch(e -> e.getLevel() == Level.DEBUG);
    }

    @Test
    @DisplayName("Lỗi nghiệp vụ/dữ liệu thật (vd thiếu STD) -> log ERROR, không ném ra ngoài")
    void genuineBusinessErrorIsLoggedAtError() {
        doThrow(new BadRequestException("Chưa khai báo STD"))
                .when(productionCalculationService).calculateMonth(YearMonth.of(2026, 9));

        newListener().onApproved(new ReconciliationApprovedEvent(this, Set.of(LocalDate.of(2026, 9, 1))));

        assertThat(logAppender.list).anyMatch(e -> e.getLevel() == Level.ERROR
                && e.getFormattedMessage().contains("lỗi nghiệp vụ"));
    }

    @Test
    @DisplayName("Lỗi ở một tháng không chặn các tháng khác")
    void errorInOneMonthDoesNotStopOthers() {
        doThrow(new RuntimeException("lỗi lạ"))
                .when(productionCalculationService).calculateMonth(YearMonth.of(2026, 10));

        newListener().onApproved(new ReconciliationApprovedEvent(this, Set.of(
                LocalDate.of(2026, 10, 5), LocalDate.of(2026, 11, 5))));

        verify(productionCalculationService).calculateMonth(YearMonth.of(2026, 11));
        assertThat(logAppender.list).anyMatch(e -> e.getLevel() == Level.ERROR);
    }

    @Test
    @DisplayName("Tính bù lúc khởi động: tháng ĐÃ có kết quả (bộ lọc trả false) -> KHÔNG tính lại / ghi đè")
    void catchUpFilterSkipsMonthsThatAlreadyHaveResults() {
        newListener().recalculateForDates(List.of(LocalDate.of(2026, 11, 1)), month -> false);

        verifyNoInteractions(productionCalculationService);
    }
}
