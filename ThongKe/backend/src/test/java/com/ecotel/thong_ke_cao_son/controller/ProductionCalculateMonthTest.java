package com.ecotel.thong_ke_cao_son.controller;

import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.service.production.ProductionCalculationService;
import org.junit.jupiter.api.Test;

import java.time.YearMonth;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

/** 2026-12-05 — "Chỗ sản lượng thêm nút tính. Ấn vào đó để chủ động tính": POST /api/production/calculate-month?month=yyyy-MM. */
class ProductionCalculateMonthTest {

    private final ProductionCalculationService service = mock(ProductionCalculationService.class);
    private final ProductionCalculationController controller = new ProductionCalculationController(service, null, null, null);

    @Test
    void calculatesTheRequestedMonth() {
        controller.calculateMonth("2026-12");
        verify(service).calculateMonth(YearMonth.of(2026, 12));
    }

    @Test
    void rejectsBadMonth() {
        assertThrows(BadRequestException.class, () -> controller.calculateMonth("12/2026"));
        verify(service, never()).calculateMonth(any());
    }
}
