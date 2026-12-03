package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.response.ExcavationTripMetrics;
import com.ecotel.thong_ke_cao_son.enums.LoadLevelType;
import com.ecotel.thong_ke_cao_son.model.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;

/** Cột tự tính của form Nhập liệu Khai thác (2026-11-30) — công thức sheet THAN/ĐẤT của Book3.xlsx. */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class ExcavationTripMetricsServiceTest {

    @Mock private ModelPeriodService modelPeriodService;
    @Mock private DensityParameterService densityService;
    @Mock private WasteRockCoefficientService wasteRockService;
    @Mock private XitCoefficientService xitService;
    @Mock private ShiftNormService shiftNormService;
    @Mock private DdltCoefficientService ddltService;

    private ExcavationTripMetricsService service;
    private Device vehicle;
    private CargoType cargo;
    private static final LocalDate DAY = LocalDate.of(2026, 11, 5);
    private static final YearMonth MONTH = YearMonth.of(2026, 11);

    @BeforeEach
    void setUp() {
        service = new ExcavationTripMetricsService(modelPeriodService, densityService, wasteRockService, xitService,
                shiftNormService, ddltService);
        VehicleType vt = new VehicleType();
        vt.setCode("HD785");
        vt.setName("HD785-7");
        Department dep = new Department();
        dep.setName("Phân xưởng Vận tải 7");
        dep.setCode("VT7");
        vehicle = new Device();
        vehicle.setId(40L);
        vehicle.setCode("40");
        vehicle.setVehicleType(vt);
        vehicle.setDepartment(dep);
        cargo = new CargoType();
        cargo.setId(1L);
        cargo.setName("NK2");
    }

    private void model(String value) {
        ModelPeriod p = new ModelPeriod();
        ModelPeriodValue v = new ModelPeriodValue();
        v.setVehicleKey("HD785");
        v.setValue(new BigDecimal(value));
        p.setValues(List.of(v));
        when(modelPeriodService.findEffective(eq(1L), eq(2L), eq(DAY))).thenReturn(Optional.of(p));
    }

    private ExcavationTripMetrics run(String kind, LoadLevelType load, int trips, Long unloadingPointId) {
        return service.compute(new ExcavationTripMetricsService.Input(DAY, kind, vehicle, 9L, cargo, 2L, unloadingPointId,
                trips, load, null, "+310", null, null, null, null), new ExcavationTripMetricsService.Cache());
    }

    private static BigDecimal r3(BigDecimal x) {
        return x.setScale(3, RoundingMode.HALF_UP);
    }

    @Test
    @DisplayName("THAN, nơi chuyển đến là ST1: Than xít = Số chuyến × Mô hình × Tỷ trọng; Xít (tấn ST1) = × hệ số xít; Than = Than xít − xít; Xít (m3) = ÷ hệ số đá thải")
    void coalSt1() {
        model("32");
        DensityParameter d = new DensityParameter();
        d.setDensityWet(new BigDecimal("1.5"));
        when(densityService.findEffective(1L, 2L, DAY)).thenReturn(Optional.of(d));
        XitCoefficient x = new XitCoefficient();
        x.setSlot("ST1");
        x.setXitTon(new BigDecimal("1245.06"));
        x.setCoalXitTon(new BigDecimal("15624.06"));
        when(xitService.find(7L, MONTH)).thenReturn(Optional.of(x));
        when(wasteRockService.coefficientFor(2L, MONTH)).thenReturn(Optional.of(new BigDecimal("2.617")));

        ExcavationTripMetrics m = run("THAN", LoadLevelType.FULL_LOAD, 2, 7L);

        BigDecimal ratio = new BigDecimal("1245.06").divide(new BigDecimal("15624.06"), 10, RoundingMode.HALF_UP);
        BigDecimal xit = new BigDecimal("96").multiply(ratio);
        assertThat(m.getKind()).isEqualTo("THAN");
        assertThat(m.getModel()).isEqualByComparingTo("32");
        assertThat(m.getCoalXit()).isEqualByComparingTo("96");
        assertThat(m.getCoalXitSt1()).isEqualByComparingTo("96");
        assertThat(m.getCoalXitSt2()).isEqualByComparingTo("0");
        assertThat(m.getXitTonSt1()).isEqualByComparingTo(r3(xit));
        assertThat(m.getXitTon()).isEqualByComparingTo(r3(xit));
        assertThat(m.getCoal()).isEqualByComparingTo(r3(new BigDecimal("96").subtract(xit)));
        assertThat(m.getCoalSurvey()).isEqualByComparingTo(m.getCoal()); // Hệ số TĐ trống = 1
        assertThat(m.getXitM3()).isEqualByComparingTo(xit.divide(new BigDecimal("2.617"), 3, RoundingMode.HALF_UP));
        assertThat(m.getVehicleUnit()).isEqualTo("VT7");
        assertThat(m.getFloorGroup()).isEqualTo(300);
        assertThat(m.getWarnings()).isEmpty();
    }

    @Test
    @DisplayName("THAN Roda: Mô hình × 2/3 MỘT lần; nơi chuyển đến không có hệ số xít → ST1/ST2/xít = 0, Than = Than xít")
    void coalRodaNoXit() {
        model("32");
        DensityParameter d = new DensityParameter();
        d.setDensityWet(new BigDecimal("1.5"));
        when(densityService.findEffective(1L, 2L, DAY)).thenReturn(Optional.of(d));

        ExcavationTripMetrics m = run("THAN", LoadLevelType.RODA_2_3, 3, 8L);

        assertThat(m.getModel()).isEqualByComparingTo("21.3333");
        assertThat(m.getCoalXit()).isEqualByComparingTo(r3(new BigDecimal("21.3333").multiply(new BigDecimal("4.5"))));
        assertThat(m.getXitTon()).isEqualByComparingTo("0");
        assertThat(m.getXitM3()).isEqualByComparingTo("0");
        assertThat(m.getCoal()).isEqualByComparingTo(m.getCoalXit());
    }

    private void mudCargo(String name) {
        CargoGroup g = new CargoGroup();
        g.setCode("DATBU");
        cargo.setName(name);
        cargo.setCargoGroup(g);
    }

    @Test
    @DisplayName("ĐẤT (hàng đất): Tổng m3 = Mô hình × Số chuyến; Bùn NK = Bùn KR = 0; Đất NK = Tổng; Định mức ca theo máy xúc")
    void earth() {
        model("22.4");
        when(shiftNormService.normFor(9L, MONTH)).thenReturn(Optional.of(new BigDecimal("1000")));

        ExcavationTripMetrics m = run("DAT", LoadLevelType.RODA_2_3, 3, null);

        assertThat(m.getKind()).isEqualTo("DAT");
        assertThat(m.getModel()).isEqualByComparingTo("14.93"); // ROUND(22,4 × 2/3; 2)
        assertThat(m.getTotalM3()).isEqualByComparingTo("44.790");
        assertThat(m.getMudBlockM3()).isEqualByComparingTo("0");
        assertThat(m.getMudLooseM3()).isEqualByComparingTo("0");
        assertThat(m.getSoilBlockM3()).isEqualByComparingTo("44.790");
        assertThat(m.getShiftNorm()).isEqualByComparingTo("1000");
        assertThat(m.getVehicleType()).isEqualTo("HD785");
        // Trắc địa (hệ số trống = 1) và Tấn DDLT (chưa khai = 0) — Book3 ĐẤT cột T..Y
        assertThat(m.getSoilBlockSurveyM3()).isEqualByComparingTo("44.790");
        assertThat(m.getTotalSurveyM3()).isEqualByComparingTo("44.790");
        assertThat(m.getDdltTon()).isEqualByComparingTo("0");
    }

    @Test
    @DisplayName("2026-12-04 — HÀNG BÙN: Bùn NK = Bùn KR = Mô hình × Roda × Số chuyến (= Tổng m3); Đất NK = 0")
    void earthMud() {
        model("22.4");
        mudCargo("Bùn trộn");

        ExcavationTripMetrics m = run("DAT", LoadLevelType.RODA_2_3, 3, null);

        assertThat(m.getModel()).isEqualByComparingTo("14.93");
        assertThat(m.getTotalM3()).isEqualByComparingTo("44.790");
        assertThat(m.getMudBlockM3()).isEqualByComparingTo("44.790");
        assertThat(m.getMudLooseM3()).isEqualByComparingTo("44.790");
        assertThat(m.getSoilBlockM3()).isEqualByComparingTo("0");
        assertThat(m.getMudBlockSurveyM3()).isEqualByComparingTo("44.790"); // HS TĐ bùn trống = 1
        assertThat(m.getTotalSurveyM3()).isEqualByComparingTo("44.790");

        // Đủ tải: 22,4 × 1 × 3
        ExcavationTripMetrics full = run("DAT", LoadLevelType.FULL_LOAD, 3, null);
        assertThat(full.getMudBlockM3()).isEqualByComparingTo("67.200");
    }

    @Test
    @DisplayName("Nhận diện hàng bùn: nhóm DATBU hoặc tên bắt đầu 'Bùn'; 'Đất trong PA bùn…' là ĐẤT")
    void mudCargoDetection() {
        CargoType dbChan = new CargoType();
        dbChan.setName("Đất trong PA bùn chặn đuôi xe");
        CargoGroup pa = new CargoGroup();
        pa.setCode("DATPABun");
        dbChan.setCargoGroup(pa);
        assertThat(ExcavationTripMetricsService.isMudCargo(dbChan)).isFalse();

        CargoType bChan = new CargoType();
        bChan.setName("Bùn PA bùn chặn đuôi xe");
        assertThat(ExcavationTripMetricsService.isMudCargo(bChan)).isTrue();

        CargoType byGroup = new CargoType();
        byGroup.setName("B.TRON.CN");
        CargoGroup g = new CargoGroup();
        g.setCode("DATBU");
        byGroup.setCargoGroup(g);
        assertThat(ExcavationTripMetricsService.isMudCargo(byGroup)).isTrue();
        assertThat(ExcavationTripMetricsService.isMudCargo(null)).isFalse();
    }

    @Test
    @DisplayName("ĐẤT trắc địa + DDLT (hàng bùn): TD.Đất NK = HS TĐ đất × Đất NK; TD.Bùn = Bùn × HS TĐ bùn; Td.Tổng = TD.Đất NK + TD.Bùn NK; Tấn DDLT = Tổng m3 × hệ số")
    void earthSurveyAndDdlt() {
        model("20");
        mudCargo("Bùn PA bùn chặn đuôi xe");
        DdltCoefficient d = new DdltCoefficient();
        d.setTonFactor(new BigDecimal("2.282"));
        d.setSurveyTonFactor(new BigDecimal("2.284"));
        when(ddltService.find(1L, MONTH)).thenReturn(Optional.of(d));
        SeamGroup sg = new SeamGroup();
        sg.setName("Vỉa 10");
        sg.setCode("10.");
        ReceivingPoint rp = new ReceivingPoint();
        rp.setSeamGroup(sg);

        ExcavationTripMetrics m = service.compute(new ExcavationTripMetricsService.Input(DAY, "DAT", vehicle, 9L, cargo, 2L, null,
                2, LoadLevelType.FULL_LOAD, null, "-20", null, rp, new BigDecimal("1.1"), new BigDecimal("0.9")),
                new ExcavationTripMetricsService.Cache());

        // Tổng 40; Bùn NK 40 (hàng bùn); Đất NK 0; TD.Đất NK 0; TD.Bùn NK 36; Td.Tổng 36
        assertThat(m.getTotalM3()).isEqualByComparingTo("40");
        assertThat(m.getSoilBlockSurveyM3()).isEqualByComparingTo("0");
        assertThat(m.getMudBlockSurveyM3()).isEqualByComparingTo("36");
        assertThat(m.getTotalSurveyM3()).isEqualByComparingTo("36");
        assertThat(m.getDdltTon()).isEqualByComparingTo("91.28");
        assertThat(m.getDdltSurveyTon()).isEqualByComparingTo("82.224"); // Td.Tổng 36 × 2,284
        assertThat(m.getSeamGroup()).isEqualTo("10.");
        assertThat(m.getFloorGroup()).isEqualTo(-30);
    }

    @Test
    @DisplayName("Thiếu danh mục → ô trống + lời nhắc, không lỗi")
    void missingCatalogs() {
        when(modelPeriodService.findEffective(any(), any(), any())).thenReturn(Optional.empty());
        when(densityService.findEffective(any(), any(), any())).thenReturn(Optional.empty());
        ExcavationTripMetrics m = run("THAN", LoadLevelType.FULL_LOAD, 2, null);
        assertThat(m.getModel()).isNull();
        assertThat(m.getCoalXit()).isNull();
        assertThat(m.getWarnings()).anyMatch(w -> w.contains("Mô hình")).anyMatch(w -> w.contains("Tỷ trọng"));
    }

    @Test
    @DisplayName("Nhóm tầng = IF(K<0; -1+TRUNC((K+1)/15); TRUNC(K/15)) × 15")
    void floorGroup() {
        assertThat(ExcavationTripMetricsService.floorGroup("300")).isEqualTo(300);
        assertThat(ExcavationTripMetricsService.floorGroup("+310")).isEqualTo(300);
        assertThat(ExcavationTripMetricsService.floorGroup("14")).isEqualTo(0);
        assertThat(ExcavationTripMetricsService.floorGroup("-1")).isEqualTo(-15);
        assertThat(ExcavationTripMetricsService.floorGroup("-15")).isEqualTo(-15);
        assertThat(ExcavationTripMetricsService.floorGroup("-16")).isEqualTo(-30);
        assertThat(ExcavationTripMetricsService.floorGroup("")).isNull();
    }

    @Test
    @DisplayName("Loại cột theo Phân loại chọn trên form; chuyến chưa có Phân loại mới suy từ chủng loại hàng (nhóm → Sản phẩm nghiệm thu)")
    void kindFromCargo() {
        AcceptanceProduct dat = new AcceptanceProduct();
        dat.setName("Dat_SX");
        cargo.setAcceptanceProduct(dat);
        // 2026-12-01: Phân loại chọn trên form THẮNG chủng loại hàng (hàng Đất SX nhưng form Than → cột than)
        assertThat(run("THAN", LoadLevelType.FULL_LOAD, 1, null).getKind()).isEqualTo("THAN");
        assertThat(run(null, LoadLevelType.FULL_LOAD, 1, null).getKind()).isEqualTo("DAT"); // chưa có Phân loại → theo hàng
        AcceptanceProduct than = new AcceptanceProduct();
        than.setName("Than_CN");
        cargo.setAcceptanceProduct(than);
        assertThat(run(null, LoadLevelType.FULL_LOAD, 1, null).getKind()).isEqualTo("THAN");
        // chuyến chưa có Phân loại: Phân loại của Nhóm chủng loại hàng thắng Sản phẩm nghiệm thu
        Classification dat2 = new Classification();
        dat2.setCode("DAT");
        CargoGroup g = new CargoGroup();
        g.setClassification(dat2);
        cargo.setCargoGroup(g);
        assertThat(run(null, LoadLevelType.FULL_LOAD, 1, null).getKind()).isEqualTo("DAT");
    }

    @Test
    @DisplayName("Phân loại: THAN → form Than, mã khác (DAT, BK, BUN) → form Đất, trống → không tính riêng")
    void kind() {
        assertThat(ExcavationTripMetricsService.kindOf("THAN")).isEqualTo("THAN");
        assertThat(ExcavationTripMetricsService.kindOf("BUN")).isEqualTo("DAT");
        assertThat(ExcavationTripMetricsService.kindOf(null)).isNull();
    }
}
