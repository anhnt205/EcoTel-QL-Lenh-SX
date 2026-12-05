package com.ecotel.thong_ke_cao_son.controller;

import com.ecotel.thong_ke_cao_son.dto.response.PageResponse;
import com.ecotel.thong_ke_cao_son.dto.response.ReconciliationRowResponse;
import com.ecotel.thong_ke_cao_son.service.ReconciliationRowsCache;
import com.ecotel.thong_ke_cao_son.service.ReconciliationService;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.PageRequest;

import java.time.LocalDate;
import java.util.List;
import java.util.stream.IntStream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * 2026-12-05 — 6883 mở Đối chiếu ~30s: giao diện tải lần lượt 6 trang × 2000 dòng, mỗi trang máy chủ tính lại toàn bộ.
 * all=true phải trả MỌI dòng trong một trang duy nhất (bỏ qua page/size, kể cả giới hạn 2000 của Spring).
 * 2026-12-06 — dòng lấy qua ReconciliationRowsCache (dựng một lần, dùng lại tới khi dữ liệu đổi).
 */
class ReconciliationControllerAllTest {

    private final ReconciliationService service = mock(ReconciliationService.class);
    private final ReconciliationRowsCache cache = mock(ReconciliationRowsCache.class);
    private final ReconciliationController controller = new ReconciliationController(service, cache, null);

    private PageResponse<ReconciliationRowResponse> search(boolean all, int page, int size) {
        List<ReconciliationRowResponse> rows = IntStream.range(0, 5000)
                .mapToObj(i -> ReconciliationRowResponse.builder().vehicleCode("X" + i).build()).toList();
        when(cache.rows(any())).thenReturn(rows);
        return controller.search(LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 31), null, null, null, null, all,
                PageRequest.of(page, size)).getData();
    }

    @Test
    void allReturnsEverythingInOnePage() {
        PageResponse<ReconciliationRowResponse> p = search(true, 3, 2000);
        assertEquals(5000, p.getContent().size());
        assertEquals(5000, p.getTotalElements());
    }

    @Test
    void withoutAllKeepsRequestedPage() {
        PageResponse<ReconciliationRowResponse> p = search(false, 2, 500);
        assertEquals(500, p.getContent().size());
        assertEquals("X1000", p.getContent().get(0).getVehicleCode());
    }
}
