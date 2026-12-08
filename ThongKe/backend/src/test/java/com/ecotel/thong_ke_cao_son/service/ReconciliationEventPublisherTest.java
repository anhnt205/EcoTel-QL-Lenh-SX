package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.event.ReconciliationApprovedEvent;
import com.ecotel.thong_ke_cao_son.event.ReconciliationChangedEvent;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.LocalDate;
import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

/**
 * Lỗi thật 6883 (2026-12-08): lưu hàng loạt mất 234 giây — mỗi phiếu trong cùng giao dịch phát một sự kiện "đã đổi" → sau
 * commit chạy N lượt tự duyệt + N tín hiệu realtime. Nay một giao dịch chỉ phát MỘT "đã đổi" và MỘT "đã duyệt" (gộp ngày).
 */
class ReconciliationEventPublisherTest {

    private final ApplicationEventPublisher events = mock(ApplicationEventPublisher.class);
    private final ReconciliationEventPublisher publisher = new ReconciliationEventPublisher(events);

    @AfterEach
    void cleanup() {
        if (TransactionSynchronizationManager.isSynchronizationActive()) TransactionSynchronizationManager.clearSynchronization();
    }

    @Test
    void oneChangedEventPerTransaction() {
        TransactionSynchronizationManager.initSynchronization();
        publisher.publishChanged();
        publisher.publishChanged();
        publisher.publishChanged();
        verify(events, times(1)).publishEvent(any(ReconciliationChangedEvent.class));
    }

    @Test
    void approvedDatesMergedIntoFirstEvent() {
        TransactionSynchronizationManager.initSynchronization();
        publisher.publishApproved(Set.of(LocalDate.of(2026, 12, 1)));
        publisher.publishApproved(Set.of(LocalDate.of(2026, 12, 5)));
        ArgumentCaptor<org.springframework.context.ApplicationEvent> cap = ArgumentCaptor.forClass(org.springframework.context.ApplicationEvent.class);
        verify(events, times(1)).publishEvent(cap.capture());
        assertThat(((ReconciliationApprovedEvent) cap.getValue()).getReportDates())
                .containsExactlyInAnyOrder(LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 5));
    }

    @Test
    void nestedTransactionStillPublishesItsOwnEvent() {
        TransactionSynchronizationManager.initSynchronization();
        publisher.publishChanged();
        // giao dịch lồng REQUIRES_NEW: Spring tạm cất danh sách đồng bộ của giao dịch ngoài, cấp danh sách mới
        var outer = TransactionSynchronizationManager.getSynchronizations();
        TransactionSynchronizationManager.clearSynchronization();
        TransactionSynchronizationManager.initSynchronization();
        publisher.publishChanged();
        verify(events, times(2)).publishEvent(any(ReconciliationChangedEvent.class));
        assertThat(outer).hasSize(1);
    }

    @Test
    void withoutTransactionEveryCallPublishes() {
        publisher.publishChanged();
        publisher.publishChanged();
        verify(events, times(2)).publishEvent(any(ReconciliationChangedEvent.class));
        assertThat(List.of()).isEmpty();
    }
}
