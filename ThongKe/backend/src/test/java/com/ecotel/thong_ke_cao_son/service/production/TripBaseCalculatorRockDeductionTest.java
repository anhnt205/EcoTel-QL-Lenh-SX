package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.model.*;
import com.ecotel.thong_ke_cao_son.service.CoalCoefficientService;
import com.ecotel.thong_ke_cao_son.service.DensityParameterService;
import com.ecotel.thong_ke_cao_son.service.MatrixCatalogService;
import com.ecotel.thong_ke_cao_son.service.RockDeductionCoefficientService;
import com.ecotel.thong_ke_cao_son.service.WasteRockCoefficientService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

/**
 * Công thức chủ dự án (2026-12-23, định nghĩa lại 2026-12-24): Hệ số trừ đá (thay KCS:TKE) = Khối lượng KCS ÷ Tổng tấn NKSXLĐ trước trừ đá;
 * Nhóm CLH = THANV, Khu vực xúc = CS → Đá thải (tấn) = Hệ số trừ đá × Tổng KLVC TKE ban đầu chưa trừ đá (công thức chủ dự án gửi lại 2026-12-24);
 * Đá thải (m3) = Đá thải (tấn) ÷ Hệ số đá thải; Trừ vơi của dòng DaXit.NK tự lấy số Đá thải (m3).
 * Số liệu: NKSXLĐ 10 chuyến × mô hình 30 × tỷ trọng 2 = 600 tấn; Hệ số trừ đá 0,1 → đá 60 tấn → 60 ÷ 2,617 = 22,927 m3.
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class TripBaseCalculatorRockDeductionTest {

    @Mock private DensityParameterService densityService;
    @Mock private MatrixCatalogService matrixService;
    @Mock private CoalCoefficientService coalCoefficientService;
    @Mock private WasteRockCoefficientService wasteRockCoefficientService;
    @Mock private RockDeductionCoefficientService rockService;

    @AfterEach
    void clear() {
        TripBaseCalculator.clearRockCoefficients();
    }

    private TripBaseCalculator calculator() {
        DensityParameter d = new DensityParameter();
        d.setDensityWet(new BigDecimal("2"));
        d.setDensityDry(new BigDecimal("1.9"));
        when(densityService.findEffective(any(), any(), any())).thenReturn(Optional.of(d));
        when(coalCoefficientService.tonMultiplier(any(), any())).thenReturn(BigDecimal.ONE);
        when(wasteRockCoefficientService.coefficientFor(any(), any())).thenReturn(Optional.of(new BigDecimal("2.617")));
        TripBaseCalculator c = new TripBaseCalculator(densityService, matrixService, coalCoefficientService, wasteRockCoefficientService, null);
        c.setRockDeductionService(rockService);
        return c;
    }

    private static CargoType cargo(long id, String code, String group, String product) {
        CargoGroup g = new CargoGroup();
        g.setName(group);
        AcceptanceProduct p = new AcceptanceProduct();
        p.setName(product);
        CargoType c = new CargoType();
        c.setId(id);
        c.setCode(code);
        c.setName(code);
        c.setCargoGroup(g);
        c.setAcceptanceProduct(p);
        return c;
    }

    /** Phiếu có 1 chuyến NKSXLĐ (10 chuyến) và — nếu {@code withTwin} — dòng DaXit.NK cùng chữ ký với Trừ vơi {@code typed}. */
    private TransportReport report(LocalDate day, boolean withTwin, String typed) {
        ExcavationArea cs = new ExcavationArea();
        cs.setId(5L);
        cs.setCode("CS");
        Device excavator = new Device();
        excavator.setId(3L);
        UnloadingPoint dump = new UnloadingPoint();
        dump.setId(4L);
        TransportReport r = new TransportReport();
        r.setReportDate(day);

        TransportReportTrip coal = new TransportReportTrip();
        coal.setId(1L);
        coal.setTransportReport(r);
        coal.setCargoType(cargo(1L, "NKSXLĐ", "THANV", "Than_SX"));
        coal.setExcavationArea(cs);
        coal.setExcavator(excavator);
        coal.setUnloadingPoint(dump);
        coal.setTripCount(10);
        coal.setProvisionalModel(new BigDecimal("30"));
        r.getTrips().add(coal);

        if (withTwin) {
            TransportReportTrip twin = new TransportReportTrip();
            twin.setId(2L);
            twin.setTransportReport(r);
            twin.setCargoType(cargo(2L, "DaXit.NK", "DaMatGhi", "Than_SX"));
            twin.setExcavationArea(cs);
            twin.setExcavator(excavator);
            twin.setUnloadingPoint(dump);
            twin.setTripCount(0);
            twin.setDeductionAmount(typed == null ? null : new BigDecimal(typed));
            r.getTrips().add(twin);
        }
        return r;
    }

    @Test
    @DisplayName("Tổng Tkm (2026-12-24, chủ dự án): KL qua cân ≠ 0 → KL qua cân × Cung độ toàn tuyến, làm tròn 4 chữ số thập phân")
    void weighedTkmRoundedToFour() {
        TransportReport r = report(LocalDate.of(2026, 12, 5), false, null);
        TransportReportTrip coal = r.getTrips().get(0);
        coal.setWeighedWeightTon(new BigDecimal("12.34567"));
        coal.setTotalRouteDistanceKm(3.333);

        assertThat(calculator().calculate(coal).getTotalTkm()).isEqualByComparingTo("41.1481"); // 41.14811811 → 4 số lẻ
    }

    @Test
    @DisplayName("Tổng Tkm DaXit.NK (không qua cân) = Tổng KLVC (tấn) × Cung độ toàn tuyến, làm tròn 4 chữ số thập phân")
    void daXitTkmRoundedToFour() {
        TripBaseCalculator.useRockCoefficients(Map.of(YearMonth.of(2026, 12), Optional.of(new BigDecimal("0.1"))));
        TransportReport r = report(LocalDate.of(2026, 12, 5), true, null);
        r.getTrips().forEach(t -> t.setTotalRouteDistanceKm(3.333));

        TripBaseResult rock = calculator().calculate(r.getTrips().get(1));
        assertThat(rock.getTotalTon()).isEqualByComparingTo("45.854032");
        assertThat(rock.getTotalTkm()).isEqualByComparingTo("152.8315"); // 45.854032 × 3,333 = 152.83148866
    }

    @Test
    @DisplayName("CS, có Hệ số trừ đá 0,1: Đá thải (tấn) = 0,1 × 600 = 60, Đá thải (m3) = 60 ÷ 2,617; tấn than = 600 − 60")
    void wasteRockFromCatalog() {
        when(rockService.coefficientFor(YearMonth.of(2026, 12))).thenReturn(Optional.of(new BigDecimal("0.1")));
        TransportReport r = report(LocalDate.of(2026, 12, 5), false, null);

        TripBaseResult coal = calculator().calculate(r.getTrips().get(0));

        assertThat(coal.getWasteRockTon()).isEqualByComparingTo("60");
        assertThat(coal.getWasteRockM3()).isEqualByComparingTo("22.927016");
        assertThat(coal.getTotalTon()).isEqualByComparingTo("540");
    }

    @Test
    @DisplayName("Trừ vơi DaXit.NK tự lấy Đá thải (m3) = 22,927 (bỏ qua số đã nhập); tấn than trừ đúng tấn của dòng đá")
    void twinDeductionIsWasteRockM3() {
        TripBaseCalculator.useRockCoefficients(Map.of(YearMonth.of(2026, 12), Optional.of(new BigDecimal("0.1"))));
        TransportReport r = report(LocalDate.of(2026, 12, 5), true, "5");
        TripBaseCalculator calc = calculator();

        assertThat(calc.autoRockDeduction(r.getTrips().get(1))).isEqualByComparingTo("22.927016"); // không làm tròn 3 số lẻ (2026-12-24)
        TripBaseResult rock = calc.calculate(r.getTrips().get(1));
        assertThat(rock.getTotalM3()).isEqualByComparingTo("22.927016"); // không làm tròn 3 số lẻ (2026-12-24)
        assertThat(rock.getTotalTon()).isEqualByComparingTo("45.854032"); // × tỷ trọng DaXit (2 trong test)
        TripBaseResult coal = calc.calculate(r.getTrips().get(0));
        assertThat(coal.getWasteRockTon()).isEqualByComparingTo("45.854032");
        assertThat(coal.getTotalTon()).isEqualByComparingTo("554.145968");
    }

    @Test
    @DisplayName("Tháng chưa khai Hệ số trừ đá → giữ Trừ vơi đã nhập, Đá thải theo giá trị tự nhập như cũ")
    void noCatalogKeepsTyped() {
        when(rockService.coefficientFor(any())).thenReturn(Optional.empty());
        TransportReport r = report(LocalDate.of(2026, 12, 5), true, "-10");
        TripBaseCalculator calc = calculator();

        assertThat(calc.autoRockDeduction(r.getTrips().get(1))).isNull();
        assertThat(calc.calculate(r.getTrips().get(0)).getTotalTon()).isEqualByComparingTo("580"); // 600 − 10 m3 × 2
    }

    @Test
    @DisplayName("Tháng 11 có Hệ số trừ đá → Trừ vơi DaXit.NK cũng lấy theo công thức, bỏ số nhập tay (2026-12-24: \"số trừ vơi nhập tay thì bỏ đi nhé\")")
    void novemberUsesFormula() {
        when(rockService.coefficientFor(any())).thenReturn(Optional.of(new BigDecimal("0.1")));
        TransportReport r = report(LocalDate.of(2026, 11, 20), true, "-10");
        assertThat(calculator().autoRockDeduction(r.getTrips().get(1))).isEqualByComparingTo("22.927016"); // không làm tròn 3 số lẻ (2026-12-24)
    }

    @Test
    @DisplayName("Nhóm có 2 dòng DaXit.NK → chia đều đá của nhóm, không tính 2 lần (2026-12-24: T11 thừa 194 m3): mỗi dòng 22,927 ÷ 2")
    void duplicateTwinsShareTheRock() {
        when(rockService.coefficientFor(any())).thenReturn(Optional.of(new BigDecimal("0.1")));
        TransportReport r = report(LocalDate.of(2026, 11, 20), true, "-10");
        TransportReportTrip first = r.getTrips().get(1);
        TransportReportTrip second = new TransportReportTrip();
        second.setId(3L);
        second.setTransportReport(r);
        second.setCargoType(first.getCargoType());
        second.setExcavationArea(first.getExcavationArea());
        second.setExcavator(first.getExcavator());
        second.setUnloadingPoint(first.getUnloadingPoint());
        second.setTripCount(0);
        second.setDeductionAmount(new BigDecimal("-5"));
        r.getTrips().add(second);
        TripBaseCalculator calc = calculator();
        BigDecimal a = calc.autoRockDeduction(first);
        BigDecimal b = calc.autoRockDeduction(second);
        assertThat(a).isEqualByComparingTo("11.463508");
        assertThat(b).isEqualByComparingTo("11.463508");
    }

    @Test
    @DisplayName("Tháng có Hệ số trừ đá vẫn nhân Hệ số than nhập kho (2026-12-24): (600 − 0,1 × 600) × 1,1 = 594, tấn chưa nhân = 540; tháng chưa có Hệ số trừ đá = 660")
    void coalWarehouseCoefficientAppliesAfterRock() {
        TripBaseCalculator calc = calculator();
        when(coalCoefficientService.tonMultiplier(any(), any())).thenReturn(new BigDecimal("1.1"));

        when(rockService.coefficientFor(any())).thenReturn(Optional.of(new BigDecimal("0.1")));
        TripBaseResult rock = calc.calculate(report(LocalDate.of(2026, 12, 5), false, null).getTrips().get(0));
        assertThat(rock.getTotalTon()).isEqualByComparingTo("594");
        assertThat(rock.getTotalTonBeforeCoal()).isEqualByComparingTo("540");

        when(rockService.coefficientFor(any())).thenReturn(Optional.empty());
        assertThat(calc.calculate(report(LocalDate.of(2026, 12, 5), false, null).getTrips().get(0)).getTotalTon()).isEqualByComparingTo("660");
    }

    @Test
    @DisplayName("Lượt tính đặt sẵn Hệ số than nhập kho của tháng (tháng|loại) → dùng số đó thay vì tra danh mục")
    void preparedCoalCoefficientWins() {
        TripBaseCalculator calc = calculator();
        when(rockService.coefficientFor(any())).thenReturn(Optional.of(new BigDecimal("0.1")));
        TripBaseCalculator.useCoalCoefficients(java.util.Map.of("2026-12|1", new BigDecimal("1.5")));
        try {
            assertThat(calc.calculate(report(LocalDate.of(2026, 12, 5), false, null).getTrips().get(0)).getTotalTon()).isEqualByComparingTo("810");
        } finally {
            TripBaseCalculator.clearRockCoefficients();
        }
    }

    @Test
    @DisplayName("Hệ số trừ đá > 1 (KCS lớn hơn tổng trước trừ đá) → coi = 1: đá = cả 600 tấn, than = 0, không ra số âm")
    void coefficientAboveOneGivesNoRock() {
        when(rockService.coefficientFor(any())).thenReturn(Optional.of(new BigDecimal("1.05")));
        TripBaseResult coal = calculator().calculate(report(LocalDate.of(2026, 12, 5), false, null).getTrips().get(0));
        assertThat(coal.getWasteRockTon()).isEqualByComparingTo("600");
        assertThat(coal.getTotalTon()).isEqualByComparingTo("0");
    }

    @Test
    @DisplayName("Tấn trước trừ đá (mẫu số Hệ số trừ đá) không phụ thuộc Đá thải: 600 dù có Hệ số trừ đá")
    void beforeRockIndependent() {
        TripBaseCalculator.useRockCoefficients(Map.of(YearMonth.of(2026, 12), Optional.of(new BigDecimal("0.1"))));
        TransportReport r = report(LocalDate.of(2026, 12, 5), true, null);
        assertThat(calculator().coalTonBeforeRock(r.getTrips().get(0))).isEqualByComparingTo("600");
    }
}
