package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.RockDeductionCoefficientRequest;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.model.RockDeductionCoefficient;
import com.ecotel.thong_ke_cao_son.repository.RockDeductionCoefficientRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.HashMap;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;

/**
 * Hệ số trừ đá (2026-12-23) = Số tự nhập ÷ Tổng tấn NKSXLĐ TRƯỚC trừ đá — tổng lấy như tab "Sản lượng thống kê (Trước trừ đá)":
 * Tổng KLVC (tấn) + Đá thải (tấn) × Hệ số than (chỉ than_sx).
 */
@ExtendWith(MockitoExtension.class)
class RockDeductionCoefficientServiceTest {

    @Mock private RockDeductionCoefficientRepository repository;
    @Mock private CoalCoefficientService coalCoefficientService;

    private static final LocalDate FROM = LocalDate.of(2026, 12, 1);
    private static final LocalDate TO = LocalDate.of(2026, 12, 31);

    @Test
    @DisplayName("tổng tấn trước trừ đá = Σ Tổng KLVC + Σ Đá thải × Hệ số than (than_sx), dòng không phải than_sx cộng đá thải nguyên")
    void coalTonBeforeRockAddsRockBack() {
        when(repository.sumTonByMonth(eq("NKSXLĐ"), eq(FROM), eq(TO))).thenReturn(List.of(
                new Object[] {2026, 12, "CS", "CS", true, new BigDecimal("1000"), new BigDecimal("100")},
                new Object[] {2026, 12, "CS", "CS", false, new BigDecimal("50"), new BigDecimal("10")},
                new Object[] {2026, 12, "CS", "CS", true, new BigDecimal("200"), BigDecimal.ZERO}));
        when(coalCoefficientService.tonMultiplier(YearMonth.of(2026, 12), "1")).thenReturn(new BigDecimal("1.1"));

        BigDecimal total = new RockDeductionCoefficientService(repository, coalCoefficientService).coalTonBeforeRock(FROM, TO, new HashMap<>());

        // 1000 + 100 × 1,1 + 50 + 10 + 200
        assertThat(total).isEqualByComparingTo("1370");
    }

    @Test
    @DisplayName("không có kết quả sản lượng nào → tổng trống, hệ số trống (không chia cho 0)")
    void emptyGivesNull() {
        when(repository.sumTonByMonth(any(), any(), any())).thenReturn(List.of());

        BigDecimal total = new RockDeductionCoefficientService(repository, coalCoefficientService).coalTonBeforeRock(FROM, TO, new HashMap<>());

        assertThat(total).isNull();
        assertThat(RockDeductionCoefficientService.ratio(new BigDecimal("5"), total)).isNull();
        assertThat(RockDeductionCoefficientService.ratio(new BigDecimal("5"), BigDecimal.ZERO)).isNull();
    }

    @Test
    @DisplayName("hệ số = số tự nhập ÷ tổng tấn, 6 số lẻ")
    void ratioSixDecimals() {
        assertThat(RockDeductionCoefficientService.ratio(new BigDecimal("3.76313"), new BigDecimal("38.144")))
                .isEqualByComparingTo("0.098656");
    }

    @Test
    @DisplayName("hai dòng chồng lấn thời gian → từ chối")
    void overlapRejected() {
        RockDeductionCoefficient other = new RockDeductionCoefficient();
        other.setEffectiveFrom(LocalDate.of(2026, 11, 1));
        other.setEffectiveTo(LocalDate.of(2026, 12, 1));
        when(repository.findOverlapping(any(), any(), any())).thenReturn(List.of(other));
        RockDeductionCoefficientRequest req = new RockDeductionCoefficientRequest();
        req.setPeriod("12/2026 - 12/2026");
        req.setRockTon(new BigDecimal("10"));

        assertThatThrownBy(() -> new RockDeductionCoefficientService(repository, coalCoefficientService).create(req))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("chồng lấn");
    }
}
