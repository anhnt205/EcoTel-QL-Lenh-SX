package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.model.*;
import com.ecotel.thong_ke_cao_son.service.CoalCoefficientService;
import com.ecotel.thong_ke_cao_son.service.DensityParameterService;
import com.ecotel.thong_ke_cao_son.service.MatrixCatalogService;
import com.ecotel.thong_ke_cao_son.service.WasteRockCoefficientService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

/**
 * Tách đá lẫn than nguyên khai (2026-12-22): tấn của NKSXLĐ được TRỪ phần đá của dòng DaXit.NK cùng phiếu / cùng chữ ký chuyến;
 * dòng DaXit.NK tính như công thức Đất sẵn có (Số chuyến 0 → m³ = −Trừ vơi, tấn = m³ × tỷ trọng).
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class TripBaseCalculatorDaXitNetTest {

    @Mock private DensityParameterService densityService;
    @Mock private MatrixCatalogService matrixService;
    @Mock private CoalCoefficientService coalCoefficientService;
    @Mock private WasteRockCoefficientService wasteRockCoefficientService;

    private TripBaseCalculator calculator() {
        DensityParameter d = new DensityParameter();
        d.setDensityWet(new BigDecimal("2"));
        d.setDensityDry(new BigDecimal("1.9"));
        when(densityService.findEffective(any(), any(), any())).thenReturn(Optional.of(d));
        when(coalCoefficientService.tonMultiplier(any(), any())).thenReturn(BigDecimal.ONE);
        when(wasteRockCoefficientService.coefficientFor(any(), any())).thenReturn(Optional.of(new BigDecimal("2.617")));
        return new TripBaseCalculator(densityService, matrixService, coalCoefficientService, wasteRockCoefficientService, null);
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

    private TransportReport report(LocalDate day, int coalTrips, String deduction, boolean withTwin) {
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
        coal.setTripCount(coalTrips);
        coal.setProvisionalModel(new BigDecimal("30"));
        r.getTrips().add(coal);

        if (withTwin) {
            TransportReportTrip twin = new TransportReportTrip();
            twin.setId(2L);
            twin.setTransportReport(r);
            twin.setCargoType(cargo(2L, "DaXit.NK", "DaMatGhi", "Than_SX")); // danh mục ghi Than SX, công thức ép Đất SX ở CS
            twin.setExcavationArea(cs);
            twin.setExcavator(excavator);
            twin.setUnloadingPoint(dump);
            twin.setTripCount(0);
            twin.setDeductionAmount(new BigDecimal(deduction));
            r.getTrips().add(twin);
        }
        return r;
    }

    @Test
    @DisplayName("NKSXLĐ + DaXit.NK cùng chữ ký: tấn than = m3 × tỷ trọng − tấn đá (Trừ vơi −10 m3 × 2 = 20 tấn); Đá thải (tấn) hiện đúng 20")
    void coalTonIsNetOfRock() {
        TransportReport r = report(LocalDate.of(2026, 12, 5), 10, "-10", true);
        TripBaseCalculator calc = calculator();

        TripBaseResult coal = calc.calculate(r.getTrips().get(0));
        TripBaseResult rock = calc.calculate(r.getTrips().get(1));

        assertThat(rock.getTotalM3()).isEqualByComparingTo("10");   // 0 chuyến → m3 = −(−10)
        assertThat(rock.getTotalTon()).isEqualByComparingTo("20");  // × tỷ trọng 2
        assertThat(coal.getTonOriginalBeforeWaste()).isEqualByComparingTo("600"); // vẫn là số gộp "chưa trừ đá"
        assertThat(coal.getWasteRockTon()).isEqualByComparingTo("20");
        assertThat(coal.getTotalTon()).isEqualByComparingTo("580"); // 300 × 2 − 20
    }

    @Test
    @DisplayName("Tổng m3 dòng đá làm tròn 3 chữ số (cột AL); đá trừ khỏi than vẫn lấy số chưa làm tròn")
    void rockM3RoundedButCoalUsesExactRock() {
        TransportReport r = report(LocalDate.of(2026, 11, 5), 10, "-1.437956", true);
        TripBaseCalculator calc = calculator();

        TripBaseResult rock = calc.calculate(r.getTrips().get(1));
        TripBaseResult coal = calc.calculate(r.getTrips().get(0));

        assertThat(rock.getTotalM3()).isEqualByComparingTo("1.438");
        assertThat(rock.getTotalTon()).isEqualByComparingTo("2.876");
        assertThat(coal.getWasteRockTon()).isEqualByComparingTo("2.875912");
        assertThat(coal.getTotalTon()).isEqualByComparingTo("597.124088");
    }

    @Test
    @DisplayName("Chưa nhập Trừ vơi cho dòng đá → đá = 0 → tấn than giữ nguyên")
    void emptyDeductionLeavesCoal() {
        TransportReport r = report(LocalDate.of(2026, 12, 5), 10, "0", true);
        assertThat(calculator().calculate(r.getTrips().get(0)).getTotalTon()).isEqualByComparingTo("600");
    }

    @Test
    @DisplayName("Không có dòng DaXit.NK đi kèm → NKSXLĐ tính như cũ")
    void noTwinNoChange() {
        TransportReport r = report(LocalDate.of(2026, 12, 5), 10, "-10", false);
        assertThat(calculator().calculate(r.getTrips().get(0)).getTotalTon()).isEqualByComparingTo("600");
    }

    @Test
    @DisplayName("Tháng 11 (trước 01/12) cũng trừ đá — 2026-12-22 chủ dự án: \"tính lại công thức chỗ này … công thức như nhau\"")
    void novemberAlsoNetOfRock() {
        TransportReport r = report(LocalDate.of(2026, 11, 20), 10, "-10", true);
        TripBaseResult coal = calculator().calculate(r.getTrips().get(0));
        assertThat(coal.getTotalTon()).isEqualByComparingTo("580");
        assertThat(coal.getWasteRockTon()).isEqualByComparingTo("20");
    }
}
