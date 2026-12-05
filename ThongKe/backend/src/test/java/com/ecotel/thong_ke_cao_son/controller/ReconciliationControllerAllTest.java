package com.ecotel.thong_ke_cao_son.controller;

import com.ecotel.thong_ke_cao_son.service.ReconciliationService;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;

import java.time.LocalDate;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

/**
 * 2026-12-05 — 6883 mở Đối chiếu ~30s: giao diện tải lần lượt 6 trang × 2000 dòng, mỗi trang máy chủ tính lại toàn bộ.
 * all=true phải trả MỌI dòng trong một trang duy nhất (bỏ qua page/size, kể cả giới hạn 2000 của Spring).
 */
class ReconciliationControllerAllTest {

    private final ReconciliationService service = mock(ReconciliationService.class);
    private final ReconciliationController controller = new ReconciliationController(service, null);

    private Pageable searchWith(boolean all, Pageable requested) {
        controller.search(LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 31), null, null, null, null, all, requested);
        ArgumentCaptor<Pageable> cap = ArgumentCaptor.forClass(Pageable.class);
        verify(service).search(any(), cap.capture());
        return cap.getValue();
    }

    @Test
    void allReturnsEverythingInOnePage() {
        Pageable p = searchWith(true, PageRequest.of(3, 2000));
        assertEquals(0, p.getPageNumber());
        assertEquals(Integer.MAX_VALUE, p.getPageSize());
    }

    @Test
    void withoutAllKeepsRequestedPage() {
        Pageable p = searchWith(false, PageRequest.of(2, 500));
        assertEquals(2, p.getPageNumber());
        assertEquals(500, p.getPageSize());
    }
}
