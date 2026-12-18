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
    @DisplayName("Dòng chưa rõ Than/Đất vẫn hiện Tỷ trọng lấy từ danh mục (2026-12-05: \"cột tỷ trọng đang trống\")")
    void densityShownForUnclassifiedRow() {
        DensityParameter d = new DensityParameter();
        d.setDensityWet(new BigDecimal("2.617"));
        when(densityService.findEffective(1L, 2L, DAY)).thenReturn(Optional.of(d));

        ExcavationTripMetrics m = run(null, LoadLevelType.FULL_LOAD, 2, null);

        assertThat(m.getKind()).isNull();
        assertThat(m.getDensity()).isEqualByComparingTo("2.617");
        // chỉ để XEM — không cảnh báo về Tỷ trọng (cảnh báo thiếu Mô hình của dòng thử này không liên quan)
        assertThat(m.getWarnings()).noneMatch(w -> w.contains("Tỷ trọng"));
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

    @Test
    @DisplayName("ĐẤT: Tổng m3 = Mô hình × Số chuyến; Bùn NK/KR = 0 (2026-12-07 bỏ Hệ số tách bùn theo xe); Đất NK = Tổng; Định mức ca theo máy xúc")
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
        assertThat(m.getMudLooseSurveyM3()).isEqualByComparingTo("0");
        assertThat(m.getDdltTon()).isEqualByComparingTo("0");
        assertThat(m.getWarnings()).noneMatch(w -> w.contains("tách bùn"));
    }

    @Test
    @DisplayName("ĐẤT trắc địa + DDLT: TD.Đất NK = HS TĐ đất × Đất NK; TD.Bùn = Bùn × HS TĐ bùn; Td.Tổng = TD.Đất NK + TD.Bùn NK; Tấn DDLT = Tổng m3 × hệ số")
    void earthSurveyAndDdlt() {
        model("20");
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

        // Tổng 40; Bùn NK 0 (bỏ tách bùn 2026-12-07); Đất NK 40; TD.Đất NK 44; TD.Bùn NK 0; Td.Tổng 44
        assertThat(m.getTotalM3()).isEqualByComparingTo("40");
        assertThat(m.getSoilBlockSurveyM3()).isEqualByComparingTo("44");
        assertThat(m.getMudBlockSurveyM3()).isEqualByComparingTo("0");
        assertThat(m.getTotalSurveyM3()).isEqualByComparingTo("44");
        assertThat(m.getDdltTon()).isEqualByComparingTo("91.28");
        assertThat(m.getDdltSurveyTon()).isEqualByComparingTo("100.496"); // 44 × 2,284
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

    @Test
    @DisplayName("Tổng m3 / Tổng tấn (2026-12-05): Đất → Tổng m3 = Mô hình × Số chuyến (không có tấn); Than → Tổng tấn = Mô hình × Số chuyến × Tỷ trọng (= Than xít, không có m3)")
    void totalsPerKind() {
        model("32");
        DensityParameter d = new DensityParameter();
        d.setDensityWet(new BigDecimal("1.5"));
        when(densityService.findEffective(1L, 2L, DAY)).thenReturn(Optional.of(d));

        ExcavationTripMetrics coal = run("THAN", LoadLevelType.FULL_LOAD, 2, null);
        assertThat(coal.getTotalTon()).isEqualByComparingTo("96");
        assertThat(coal.getTotalTon()).isEqualByComparingTo(coal.getCoalXit());
        assertThat(coal.getTotalM3()).isEqualByComparingTo("64"); // 2026-12-18: bù theo công thức Vận tải = Mô hình × Số chuyến

        ExcavationTripMetrics earth = run("DAT", LoadLevelType.FULL_LOAD, 2, null);
        assertThat(earth.getTotalM3()).isEqualByComparingTo("64");
        assertThat(earth.getTotalTon()).isEqualByComparingTo("96"); // 2026-12-18: bù = Tổng m3 × Tỷ trọng
    }

    @Test
    @DisplayName("Trừ vơi (2026-12-05, đất-m3, than-tấn): Than: Tổng tấn = Than xít = N×D×TT − vơi; Đất: Tổng m3 = N×D − vơi")
    void deductionBothKinds() {
        model("32");
        DensityParameter d = new DensityParameter();
        d.setDensityWet(new BigDecimal("1.5"));
        when(densityService.findEffective(1L, 2L, DAY)).thenReturn(Optional.of(d));
        java.util.function.Function<String, ExcavationTripMetrics> runWith = kind -> service.compute(
                new ExcavationTripMetricsService.Input(DAY, kind, vehicle, 9L, cargo, 2L, null, 2, LoadLevelType.FULL_LOAD, null,
                        "+310", null, null, null, null, new BigDecimal("6")),
                new ExcavationTripMetricsService.Cache());

        ExcavationTripMetrics coal = runWith.apply("THAN");
        assertThat(coal.getTotalTon()).isEqualByComparingTo("90");   // 2×32×1,5 − 6
        assertThat(coal.getCoalXit()).isEqualByComparingTo("90");

        ExcavationTripMetrics earth = runWith.apply("DAT");
        assertThat(earth.getTotalM3()).isEqualByComparingTo("58");       // 2×32 − 6 (m3)
        assertThat(earth.getTotalTon()).isEqualByComparingTo("87");       // 58 × 1,5
        assertThat(coal.getTotalM3()).isEqualByComparingTo("64");        // Than: m3 = Mô hình × Số chuyến (vơi tính theo tấn)
    }

    private static ModelPeriodValue mv(String key, String value) {
        ModelPeriodValue v = new ModelPeriodValue();
        v.setVehicleKey(key);
        v.setValue(new BigDecimal(value));
        return v;
    }

    @Test
    @DisplayName("Mô hình theo CHỦNG LOẠI XE (2026-12-10): tra chủng loại xe của Số xe; cột theo số xe KHÔNG còn được dùng; xe chưa khai chủng loại → cảnh báo")
    void modelPerVehicleType() {
        ModelPeriod p = new ModelPeriod();
        p.setValues(List.of(mv(" hd785 ", "30"), mv("40", "35"))); // "40" là SỐ XE — không còn được tra
        when(modelPeriodService.findEffective(eq(1L), eq(2L), eq(DAY))).thenReturn(Optional.of(p));
        // xe 40 chủng loại HD785 → lấy cột chủng loại (không lấy cột "40")
        assertThat(run("THAN", LoadLevelType.FULL_LOAD, 1, null).getModel()).isEqualByComparingTo("30");

        vehicle.setCode("41"); // xe khác cùng chủng loại HD785 → cùng giá trị
        assertThat(run("THAN", LoadLevelType.FULL_LOAD, 1, null).getModel()).isEqualByComparingTo("30");

        vehicle.getVehicleType().setCode("CAT777"); // chủng loại chưa có cột → cảnh báo nêu chủng loại
        ExcavationTripMetrics m = run("THAN", LoadLevelType.FULL_LOAD, 1, null);
        assertThat(m.getModel()).isNull();
        assertThat(m.getWarnings()).anyMatch(w -> w.contains("chủng loại xe \"CAT777\""));

        vehicle.setVehicleType(null); // chưa khai chủng loại xe: có cột số xe "40" cũng không dùng
        vehicle.setCode("40");
        ExcavationTripMetrics none = run("THAN", LoadLevelType.FULL_LOAD, 1, null);
        assertThat(none.getModel()).isNull();
        assertThat(none.getWarnings()).anyMatch(w -> w.contains("chưa khai Chủng loại xe"));
    }
}
