package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.enums.ApprovalStatus;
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
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Chủ dự án chốt 2026-11-16: mỗi chuyến tính m3/tấn/tkm → cộng theo khoá (bảng Áp trắc địa) → ba hệ số
 * → áp ngược đúng hệ số tương ứng cho từng chuyến, nên Thống kê sản lượng và Áp trắc địa là MỘT dữ liệu:
 * tổng m3/tấn/tkm trắc địa của các chuyến cùng khoá phải BẰNG số trắc địa (STD) của khoá đó — cả ba chỉ tiêu.
 */
@ExtendWith(MockitoExtension.class)
class ProductionCalculationSurveyTotalsTest {

    @Mock private ReportPeriodRepository periodRepository;
    @Mock private TransportReportTripRepository tripRepository;
    @Mock private SurveyStandardRepository surveyStandardRepository;
    @Mock private SurveyCoefficientRepository coefficientRepository;
    @Mock private ProductionResultRepository resultRepository;
    @Mock private ReconciliationDecisionRepository reconciliationDecisionRepository;
    @Mock private TripBaseCalculator baseCalculator;
    @Mock private FuelCalculator fuelCalculator;
    @Mock private MatrixCatalogService matrixService;

    private static final LocalDate FROM = LocalDate.of(2026, 9, 1);
    private static final LocalDate TO = LocalDate.of(2026, 9, 30);
    private static final String KEY = "VIA1_MX01";

    private static TransportReportTrip trip(long id) {
        Device vehicle = new Device();
        vehicle.setId(100L);
        vehicle.setCode("XE" + id);
        TransportReport report = new TransportReport();
        report.setReportDate(FROM);
        report.setVehicle(vehicle);
        TransportReportTrip t = new TransportReportTrip();
        t.setId(id);
        t.setTransportReport(report);
        t.setStatus(ApprovalStatus.APPROVED);
        t.setTotalRouteDistanceKm(5.0);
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

    private static TripBaseResult base(TransportReportTrip t, String m3, String ton, String tkm) {
        return TripBaseResult.builder()
                .trip(t)
                .productionDate(FROM)
                .seamGroupExcavatorKey(KEY)
                .acceptanceProduct("Dat_CN")
                .density(new BigDecimal("1.8"))
                .model(BigDecimal.ONE)
                .totalM3(new BigDecimal(m3))
                .totalTon(new BigDecimal(ton))
                .totalTkm(new BigDecimal(tkm))
                .build();
    }

    @Test
    @DisplayName("2026-12-23: TĐ.tanL1 = TĐ.m3 × Thể trọng, tkmL1 = tanL1 × Cung độ, HS.Tdia = STD ÷ Σ L1 → tổng tấn/tkm trắc địa của khoá = STD")
    void surveyTotalsPerKeyEqualStdForAllThreeMeasures() {
        ReportPeriod period = new ReportPeriod();
        period.setId(1L);
        period.setYear(2026);
        period.setMonth(9);
        period.setPeriodIndex(1);
        period.setFromDate(FROM);
        period.setToDate(TO);
        period.setLocked(false);
        period.setDisplayName("Kỳ 01");
        when(periodRepository.findById(1L)).thenReturn(Optional.of(period));
        when(periodRepository.findByYearAndMonthOrderByPeriodIndexAsc(2026, 9)).thenReturn(List.of(period));

        TransportReportTrip t1 = trip(1L);
        TransportReportTrip t2 = trip(2L);
        when(tripRepository.findByReportDateBetween(FROM, TO)).thenReturn(List.of(t1, t2));
        when(reconciliationDecisionRepository.findByTransportReportTrip_IdIn(List.of(1L, 2L)))
                .thenReturn(List.of(approvedDecision(t1), approvedDecision(t2)));

        // Hai chuyến cùng khoá: tổng m3 = 100, tấn = 180, tkm = 900.
        when(baseCalculator.calculate(t1)).thenReturn(base(t1, "40", "72", "360"));
        when(baseCalculator.calculate(t2)).thenReturn(base(t2, "60", "108", "540"));

        // Σ TĐ.m3 = 1000 → Σ tanL1 = 1000 × 1,8 = 1800, Σ tkmL1 = 1800 × 5 = 9000. STD tấn 1980 → HS.Tdia.Tan = 1,1; STD tkm 9900 → 1,1.
        SurveyStandard std = new SurveyStandard();
        std.setEarthM3(new BigDecimal("1000"));
        std.setEarthTon(new BigDecimal("1980"));
        std.setEarthTkm(new BigDecimal("9900"));
        std.setEarthBulkDensity(new BigDecimal("1.8"));
        when(surveyStandardRepository.findEffective(any(SurveyStandard.CatalogType.class), any(), any()))
                .thenReturn(Optional.of(std));

        // Lưới nhiên liệu chưa khai: ở chế độ onlyApproved chỉ để trống nhiên liệu, không chặn sản lượng.
        when(matrixService.getGridAt(any(), any())).thenThrow(new RuntimeException("chưa khai"));

        new ProductionCalculationService(periodRepository, tripRepository, surveyStandardRepository,
                coefficientRepository, resultRepository, reconciliationDecisionRepository,
                baseCalculator, fuelCalculator, matrixService)
                .calculatePeriod(1L, true);

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<ProductionResult>> captor = ArgumentCaptor.forClass(List.class);
        verify(resultRepository).saveAll(captor.capture());
        List<ProductionResult> results = captor.getValue();
        assertThat(results).hasSize(2);

        BigDecimal sumM3 = results.stream().map(ProductionResult::getSurveyM3).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal sumTon = results.stream().map(ProductionResult::getSurveyTon).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal sumTkm = results.stream().map(ProductionResult::getSurveyTkm).reduce(BigDecimal.ZERO, BigDecimal::add);
        assertThat(sumM3).isCloseTo(new BigDecimal("1000"), org.assertj.core.data.Offset.offset(new BigDecimal("0.001")));
        assertThat(sumTon).isCloseTo(new BigDecimal("1980"), org.assertj.core.data.Offset.offset(new BigDecimal("0.001")));
        assertThat(sumTkm).isCloseTo(new BigDecimal("9900"), org.assertj.core.data.Offset.offset(new BigDecimal("0.001")));

        // Chuyến 1: TĐ.m3 = 40 × 10 = 400 → tanL1 = 720 → tkmL1 = 3600 → TĐ tấn = 720 × 1,1 = 792, TĐ Tkm = 3600 × 1,1 = 3960.
        ProductionResult r1 = results.get(0);
        assertThat(r1.getSurveyM3()).isEqualByComparingTo("400");
        assertThat(r1.getTdTonL1()).isEqualByComparingTo("720");
        assertThat(r1.getTdTkmL1()).isEqualByComparingTo("3600");
        assertThat(r1.getHsTon()).isEqualByComparingTo("1.1");
        assertThat(r1.getHsTkm()).isEqualByComparingTo("1.1");
        assertThat(r1.getSurveyTon()).isEqualByComparingTo("792");
        assertThat(r1.getSurveyTkm()).isEqualByComparingTo("3960");
    }

    @Test
    @DisplayName("2026-12-08: chưa có STD vẫn tính + lưu — cột theo STD để trống, m3/tấn/tkm vẫn có, thông báo liệt kê khoá thiếu")
    void missingStdDoesNotBlockMonth() {
        ReportPeriod period = new ReportPeriod();
        period.setId(1L);
        period.setYear(2026);
        period.setMonth(9);
        period.setPeriodIndex(1);
        period.setFromDate(FROM);
        period.setToDate(TO);
        period.setLocked(false);
        period.setDisplayName("Kỳ 01");
        when(periodRepository.findById(1L)).thenReturn(Optional.of(period));
        when(periodRepository.findByYearAndMonthOrderByPeriodIndexAsc(2026, 9)).thenReturn(List.of(period));

        TransportReportTrip t1 = trip(1L);
        when(tripRepository.findByReportDateBetween(FROM, TO)).thenReturn(List.of(t1));
        when(reconciliationDecisionRepository.findByTransportReportTrip_IdIn(List.of(1L))).thenReturn(List.of(approvedDecision(t1)));
        when(baseCalculator.calculate(t1)).thenReturn(base(t1, "40", "72", "360"));
        when(surveyStandardRepository.findEffective(any(SurveyStandard.CatalogType.class), any(), any())).thenReturn(Optional.empty());
        when(matrixService.getGridAt(any(), any())).thenThrow(new RuntimeException("chưa khai"));

        var summary = new ProductionCalculationService(periodRepository, tripRepository, surveyStandardRepository,
                coefficientRepository, resultRepository, reconciliationDecisionRepository,
                baseCalculator, fuelCalculator, matrixService)
                .calculatePeriod(1L, true);

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<ProductionResult>> captor = ArgumentCaptor.forClass(List.class);
        verify(resultRepository).saveAll(captor.capture());
        ProductionResult r = captor.getValue().get(0);
        assertThat(r.getTotalM3()).isEqualByComparingTo("40");
        assertThat(r.getTotalTon()).isEqualByComparingTo("72");
        assertThat(r.getSurveyM3()).isNull();
        assertThat(r.getSurveyTon()).isNull();
        assertThat(r.getHsM3()).isNull();
        assertThat(summary.getWarnings()).anyMatch(n -> n.contains("Chưa có STD cho"));
    }

    @Test
    @DisplayName("2026-12-23: nhóm hàng TCN → tanL1 = Tổng tấn × HS CTNB, tkmL1 = tanL1 × Cung độ, HS.Tdia = 1 nên TĐ tấn/Tkm = tanL1/tkmL1")
    void tcnGroupUsesTonTimesCtnbFactorAndHsOne() {
        ReportPeriod period = new ReportPeriod();
        period.setId(1L);
        period.setYear(2026);
        period.setMonth(9);
        period.setPeriodIndex(1);
        period.setFromDate(FROM);
        period.setToDate(TO);
        period.setLocked(false);
        period.setDisplayName("Kỳ 01");
        when(periodRepository.findById(1L)).thenReturn(Optional.of(period));
        when(periodRepository.findByYearAndMonthOrderByPeriodIndexAsc(2026, 9)).thenReturn(List.of(period));

        TransportReportTrip t1 = trip(1L);
        CargoGroup tcn = new CargoGroup();
        tcn.setName("TCN.SPNT");
        t1.setCargoGroup(tcn);
        t1.setCtnbDeviationCoefficient(new BigDecimal("0.95"));
        when(tripRepository.findByReportDateBetween(FROM, TO)).thenReturn(List.of(t1));
        when(reconciliationDecisionRepository.findByTransportReportTrip_IdIn(List.of(1L))).thenReturn(List.of(approvedDecision(t1)));
        when(baseCalculator.calculate(t1)).thenReturn(base(t1, "40", "72", "360"));
        SurveyStandard std = new SurveyStandard();
        std.setEarthM3(new BigDecimal("1000"));
        std.setEarthTon(new BigDecimal("1980"));
        std.setEarthTkm(new BigDecimal("9900"));
        std.setEarthBulkDensity(new BigDecimal("1.8"));
        when(surveyStandardRepository.findEffective(any(SurveyStandard.CatalogType.class), any(), any())).thenReturn(Optional.of(std));
        when(matrixService.getGridAt(any(), any())).thenThrow(new RuntimeException("chưa khai"));

        new ProductionCalculationService(periodRepository, tripRepository, surveyStandardRepository,
                coefficientRepository, resultRepository, reconciliationDecisionRepository,
                baseCalculator, fuelCalculator, matrixService)
                .calculatePeriod(1L, true);

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<ProductionResult>> captor = ArgumentCaptor.forClass(List.class);
        verify(resultRepository).saveAll(captor.capture());
        ProductionResult r = captor.getValue().get(0);
        // TĐ.m3 = 40 × 0,95 = 38; tanL1 = 72 × 0,95 = 68,4; tkmL1 = 68,4 × 5 = 342; HS = 1.
        assertThat(r.getSurveyM3()).isEqualByComparingTo("38");
        assertThat(r.getTdTonL1()).isEqualByComparingTo("68.4");
        assertThat(r.getTdTkmL1()).isEqualByComparingTo("342");
        assertThat(r.getHsTon()).isEqualByComparingTo("1");
        assertThat(r.getHsTkm()).isEqualByComparingTo("1");
        assertThat(r.getSurveyTon()).isEqualByComparingTo("68.4");
        assertThat(r.getSurveyTkm()).isEqualByComparingTo("342");
    }

    @Test
    @DisplayName("2026-12-23: TĐ.Tổng m3 làm tròn 3 chữ số thập phân; TĐ.tanL1 tính từ số đã làm tròn")
    void surveyM3RoundedToThreeDecimals() {
        ReportPeriod period = new ReportPeriod();
        period.setId(1L);
        period.setYear(2026);
        period.setMonth(9);
        period.setPeriodIndex(1);
        period.setFromDate(FROM);
        period.setToDate(TO);
        period.setLocked(false);
        period.setDisplayName("Kỳ 01");
        when(periodRepository.findById(1L)).thenReturn(Optional.of(period));
        when(periodRepository.findByYearAndMonthOrderByPeriodIndexAsc(2026, 9)).thenReturn(List.of(period));

        TransportReportTrip t1 = trip(1L);
        when(tripRepository.findByReportDateBetween(FROM, TO)).thenReturn(List.of(t1));
        when(reconciliationDecisionRepository.findByTransportReportTrip_IdIn(List.of(1L))).thenReturn(List.of(approvedDecision(t1)));
        when(baseCalculator.calculate(t1)).thenReturn(base(t1, "40.123", "72", "360"));
        SurveyStandard std = new SurveyStandard();
        std.setEarthM3(new BigDecimal("1000"));
        std.setEarthTon(new BigDecimal("1980"));
        std.setEarthTkm(new BigDecimal("9900"));
        std.setEarthBulkDensity(new BigDecimal("1.8"));
        when(surveyStandardRepository.findEffective(any(SurveyStandard.CatalogType.class), any(), any())).thenReturn(Optional.of(std));
        when(matrixService.getGridAt(any(), any())).thenThrow(new RuntimeException("chưa khai"));

        new ProductionCalculationService(periodRepository, tripRepository, surveyStandardRepository,
                coefficientRepository, resultRepository, reconciliationDecisionRepository,
                baseCalculator, fuelCalculator, matrixService)
                .calculatePeriod(1L, true);

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<ProductionResult>> captor = ArgumentCaptor.forClass(List.class);
        verify(resultRepository).saveAll(captor.capture());
        ProductionResult r = captor.getValue().get(0);
        // 2026-12-25 (chủ dự án: "hiển thị 3 chữ số thập phân nhưng khi nhân thì nhân số nguyên bản"): HSTĐ (m3) = 1000 ÷ 40,123 giữ
        // nguyên bản (24,9233606660…), KHÔNG làm tròn 24,923 trước khi nhân. 40,123 × 24,9233606660 = 1000,0000 → TĐ.Tổng m3 làm tròn
        // 3 số lẻ (2026-12-23) = 1000,000; tanL1 = 1000 × 1,8 = 1800.
        assertThat(r.getHsM3()).isEqualByComparingTo("24.9233606660");
        assertThat(r.getSurveyM3()).isEqualByComparingTo("1000.000");
        assertThat(r.getSurveyM3().stripTrailingZeros().scale()).isLessThanOrEqualTo(3);
        assertThat(r.getTdTonL1()).isEqualByComparingTo("1800");
    }

    /** Khoá PASutLun2026_10._-195_P27._D.uot_CS: STD có tấn 171816 + cung độ 8,094 nhưng trống tkm → tkm = tấn × cung độ (không còn 0). */
    @Test
    void emptyStdTkmFallsBackToTonTimesHaulDistance() {
        assertThat(ProductionCalculationService.effectiveStdTkm(null, new BigDecimal("171816"), new BigDecimal("8.094"))).isEqualByComparingTo("1390678.704");
        assertThat(ProductionCalculationService.effectiveStdTkm(new BigDecimal("649089"), new BigDecimal("73593"), new BigDecimal("8.82"))).isEqualByComparingTo("649089");
        assertThat(ProductionCalculationService.effectiveStdTkm(null, null, new BigDecimal("8.1"))).isNull();
        assertThat(ProductionCalculationService.effectiveStdTkm(null, new BigDecimal("100"), null)).isNull();
    }

    /** Thiếu số hoặc không có gì để chia thì TRỐNG (null), không phải 0 — 0 làm cả khoá hiện 0 như đã tính xong (khoá D.uot_CS: HS.Tdia.Tkm = 0). */
    @Test
    void ratioIsBlankNotZeroWhenInputMissingOrNothingToDivide() {
        assertThat(ProductionCalculationService.ratio(null, new BigDecimal("10"))).isNull();
        assertThat(ProductionCalculationService.ratio(new BigDecimal("86"), BigDecimal.ZERO)).isNull();
        assertThat(ProductionCalculationService.ratio(new BigDecimal("86"), null)).isNull();
        assertThat(ProductionCalculationService.ratio(BigDecimal.ZERO, BigDecimal.ZERO)).isEqualByComparingTo("0");
        assertThat(ProductionCalculationService.ratio(new BigDecimal("110"), new BigDecimal("100"))).isEqualByComparingTo("1.1");
    }

    private static com.ecotel.thong_ke_cao_son.model.SurveyStandard std(
            com.ecotel.thong_ke_cao_son.model.SurveyStandard.CatalogType type, String key, String m3, String density, String ton) {
        var s = new com.ecotel.thong_ke_cao_son.model.SurveyStandard();
        s.setCatalogType(type);
        s.setSeamGroupExcavatorKey(key);
        s.setEarthM3(new BigDecimal(m3));
        s.setEarthBulkDensity(new BigDecimal(density));
        s.setEarthTon(ton == null ? null : new BigDecimal(ton));
        return s;
    }

    @Test
    void earthStdTonKeepsDecimalsLikeTheWorkbook() {
        var cn = com.ecotel.thong_ke_cao_son.model.SurveyStandard.CatalogType.DAT_CN;
        var sx = com.ecotel.thong_ke_cao_son.model.SurveyStandard.CatalogType.DAT_SX_THAN_SX;
        // 282 × 2,639 = 744,198 dù ô tấn lưu số làm tròn 744
        assertThat(ProductionCalculationService.earthStdTon(std(cn, "13-1._30_P12._CS", "282", "2.639", "744"))).isEqualByComparingTo("744.198");
        // khoá SX đuôi BK / SPNT: bảng tính làm tròn
        assertThat(ProductionCalculationService.earthStdTon(std(sx, "13-1._30_P12._CS_BK", "282", "2.639", null))).isEqualByComparingTo("744");
        assertThat(ProductionCalculationService.earthStdTon(std(sx, "13-1._30_P12._CS_SPNT", "282", "2.639", "744"))).isEqualByComparingTo("744");
        // khai tấn khác hẳn phép nhân thì theo số khai
        assertThat(ProductionCalculationService.earthStdTon(std(cn, "13-1._30_P12._CS", "282", "2.639", "800"))).isEqualByComparingTo("800");
    }

    @Test
    void emptyStdTonFallsBackToM3TimesBulkDensity() {
        assertThat(ProductionCalculationService.effectiveStdTon(null, new BigDecimal("65057"), new BigDecimal("2.641"))).isEqualByComparingTo("171815.537");
        assertThat(ProductionCalculationService.effectiveStdTon(new BigDecimal("171816"), new BigDecimal("65057"), new BigDecimal("2.641"))).isEqualByComparingTo("171816");
        assertThat(ProductionCalculationService.effectiveStdTon(null, null, new BigDecimal("2.6"))).isNull();
    }
}
