package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.dto.response.ProductionReportRowResponse;
import com.ecotel.thong_ke_cao_son.model.*;
import com.ecotel.thong_ke_cao_son.repository.ProductionResultRepository;
import com.ecotel.thong_ke_cao_son.repository.ReportPeriodRepository;
import com.ecotel.thong_ke_cao_son.repository.TransportReportTripRepository;
import com.ecotel.thong_ke_cao_son.service.CoalCoefficientService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/** Số "Trước trừ đá" của bảng Sản lượng thống kê (2026-12-22, chủ dự án: "trước trừ đá là than vẫn gồm đá, chưa có daxit"). */
class ProductionReportBeforeRockTest {

    private static final LocalDate DAY = LocalDate.of(2026, 12, 3);

    private static ProductionResult result(String cargoCode, String product, String ton, String tkm, String waste, double km) {
        CargoType c = new CargoType();
        c.setCode(cargoCode);
        TransportReport rep = new TransportReport();
        rep.setReportDate(DAY);
        TransportReportTrip t = new TransportReportTrip();
        t.setTransportReport(rep);
        t.setCargoType(c);
        t.setTotalRouteDistanceKm(km);
        ProductionResult r = new ProductionResult();
        r.setTransportTrip(t);
        r.setProductionDate(DAY);
        r.setAcceptanceProduct(product);
        r.setTotalTon(new BigDecimal(ton));
        r.setTotalTkm(new BigDecimal(tkm));
        r.setWasteRockTon(waste == null ? null : new BigDecimal(waste));
        return r;
    }

    private List<ProductionReportRowResponse> rows(ProductionResult... results) {
        ProductionResultRepository repo = mock(ProductionResultRepository.class);
        when(repo.findAllByProductionDateBetween(any(), any())).thenReturn(List.of(results));
        when(repo.sumTdL1ByKey(any(), any())).thenReturn(List.of());
        AreaApplicationReportService area = mock(AreaApplicationReportService.class);
        when(area.getMonth(anyInt(), anyInt(), any(), any())).thenReturn(List.of());
        CoalCoefficientService coef = mock(CoalCoefficientService.class);
        when(coef.tonMultiplier(org.mockito.ArgumentMatchers.eq(YearMonth.of(2026, 12)), org.mockito.ArgumentMatchers.anyString())).thenReturn(new BigDecimal("0.9"));
        ProductionReportService s = new ProductionReportService(repo, mock(ReportPeriodRepository.class), mock(TransportReportTripRepository.class), area);
        ReflectionTestUtils.setField(s, "coalCoefficientService", coef);
        return s.getRowsByDate(DAY, DAY);
    }

    @Test
    @DisplayName("than sx đã trừ đá: trước trừ đá = tấn + Đá thải × Hệ số than; Tkm = tấn × cung độ; dòng DaXit.NK được đánh dấu")
    void addsRockBack() {
        List<ProductionReportRowResponse> out = rows(
                result("NKSXLĐ", "than_sx", "90", "450", "20", 5.0),
                result("DaXit.NK", "dat_sx", "22", "110", null, 5.0));
        assertThat(out.get(0).getTotalTonBeforeRock()).isEqualByComparingTo("108"); // 90 + 20 × 0,9
        assertThat(out.get(0).getTotalTkmBeforeRock()).isEqualByComparingTo("540");
        assertThat(out.get(0).isDaXitRow()).isFalse();
        assertThat(out.get(1).isDaXitRow()).isTrue();
        assertThat(out.get(1).getTotalTonBeforeRock()).isEqualByComparingTo("22");
    }
}
