package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.DeptDeriveItem;
import com.ecotel.thong_ke_cao_son.dto.response.DeptDeriveResult;
import com.ecotel.thong_ke_cao_son.dto.response.ExcavationTripMetrics;
import com.ecotel.thong_ke_cao_son.model.CargoType;
import com.ecotel.thong_ke_cao_son.model.DensityParameter;
import com.ecotel.thong_ke_cao_son.model.Device;
import com.ecotel.thong_ke_cao_son.model.ExcavationArea;
import com.ecotel.thong_ke_cao_son.repository.CargoTypeRepository;
import com.ecotel.thong_ke_cao_son.repository.DeviceRepository;
import com.ecotel.thong_ke_cao_son.repository.ExcavationAreaRepository;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Cột suy luận của Sàng tuyển: dùng lại công thức Khai thác/Vận tải, tra danh mục bằng MÃ ô chọn. */
class DeptEntryDeriveServiceTest {

    private final ExcavationTripMetricsService metrics = mock(ExcavationTripMetricsService.class);
    private final DensityParameterService density = mock(DensityParameterService.class);
    private final DeviceRepository devices = mock(DeviceRepository.class);
    private final CargoTypeRepository cargos = mock(CargoTypeRepository.class);
    private final ExcavationAreaRepository areas = mock(ExcavationAreaRepository.class);
    private final DeptEntryDeriveService service = new DeptEntryDeriveService(metrics, density, devices, cargos, areas);

    private static <T> T withId(T o, Long id) {
        try {
            o.getClass().getMethod("setId", Long.class).invoke(o, id);
        } catch (ReflectiveOperationException e) {
            throw new IllegalStateException(e);
        }
        return o;
    }

    @Test
    void mapsMetricsAndBothDensitiesFromCodes() {
        Device truck = withId(new Device(), 1L);
        CargoType cargo = withId(new CargoType(), 2L);
        ExcavationArea area = withId(new ExcavationArea(), 3L);
        when(devices.findByCode("473")).thenReturn(Optional.of(truck));
        when(cargos.findByCode("THAN-A")).thenReturn(Optional.of(cargo));
        when(areas.findByCode("CS")).thenReturn(Optional.of(area));
        ExcavationTripMetrics m = new ExcavationTripMetrics();
        m.setModel(new BigDecimal("12.5"));
        m.setTotalTon(new BigDecimal("100.000"));
        m.setTotalM3(new BigDecimal("97.000"));
        m.getWarnings().add("canh bao");
        when(metrics.compute(any(ExcavationTripMetricsService.Input.class), any(ExcavationTripMetricsService.Cache.class))).thenReturn(m);
        DensityParameter dp = new DensityParameter();
        dp.setDensityWet(new BigDecimal("1.40"));
        dp.setDensityDry(new BigDecimal("1.30"));
        when(density.findEffective(eq(2L), eq(3L), eq(LocalDate.of(2026, 12, 10)))).thenReturn(Optional.of(dp));

        List<DeptDeriveResult> out = service.derive(List.of(
                new DeptDeriveItem(LocalDate.of(2026, 12, 10), "THAN-A", "473", null, "CS", 8, new BigDecimal("3"), null, null, null, null)));

        assertThat(out).hasSize(1);
        DeptDeriveResult r = out.get(0);
        assertThat(r.model()).isEqualByComparingTo("12.5");
        assertThat(r.densityQa()).isEqualByComparingTo("1.40");
        assertThat(r.densityNoQa()).isEqualByComparingTo("1.30");
        assertThat(r.totalTonQa()).isEqualByComparingTo("100"); // 2026-12-17: Tổng tấn (QA) = giá trị Vận tải tính (metrics.totalTon)
        assertThat(r.loadTt()).isEqualByComparingTo("17.5"); // Mô hình 12.5 × Tỷ trọng (QA) 1.40
        assertThat(r.tonTt()).isEqualByComparingTo("140"); // KL qua cân trống → Mô hình 12.5 × Tỷ trọng 1.40 × 8 chuyến
        assertThat(r.totalM3()).isEqualByComparingTo("97"); // = metrics.totalM3 (Vận tải)
        assertThat(r.warnings()).containsExactly("canh bao");
    }

    @Test
    void tonTtUsesWeighedTonWhenNonZeroElseModelTimesDensityTimesTrips() {
        Device truck = withId(new Device(), 1L);
        CargoType cargo = withId(new CargoType(), 2L);
        when(devices.findByCode("473")).thenReturn(Optional.of(truck));
        when(cargos.findByCode("THAN-A")).thenReturn(Optional.of(cargo));
        ExcavationTripMetrics m = new ExcavationTripMetrics();
        m.setModel(new BigDecimal("12.5"));
        when(metrics.compute(any(ExcavationTripMetricsService.Input.class), any(ExcavationTripMetricsService.Cache.class))).thenReturn(m);
        DensityParameter dp = new DensityParameter();
        dp.setDensityDry(new BigDecimal("1.30")); // chỉ có Không QA → dùng thay
        when(density.findEffective(eq(2L), eq(null), eq(LocalDate.of(2026, 12, 10)))).thenReturn(Optional.of(dp));
        LocalDate d = LocalDate.of(2026, 12, 10);
        List<DeptDeriveResult> out = service.derive(List.of(
                new DeptDeriveItem(d, "THAN-A", "473", null, null, 8, null, new BigDecimal("55.12345"), null, null, null),
                new DeptDeriveItem(d, "THAN-A", "473", null, null, 8, null, BigDecimal.ZERO, null, null, null),
                new DeptDeriveItem(d, "THAN-A", "473", null, null, null, null, null, null, null, null)));
        assertThat(out.get(0).tonTt()).isEqualByComparingTo("55.123"); // KL qua cân khác 0 → lấy, 3 chữ số
        assertThat(out.get(1).tonTt()).isEqualByComparingTo("130"); // = 0 → 12.5 × 1.30 × 8
        assertThat(out.get(2).tonTt()).isNull(); // thiếu Số chuyến → chưa tính được
    }

    private ExcavationTripMetricsService.Input captureInput() {
        var cap = org.mockito.ArgumentCaptor.forClass(ExcavationTripMetricsService.Input.class);
        verify(metrics).compute(cap.capture(), any(ExcavationTripMetricsService.Cache.class));
        return cap.getValue();
    }

    @Test
    void totalM3AndTotalTonFollowTransportFormulaOnBothTabsIgnoringWeighedTonAndScale() {
        // 2026-12-17: Tổng m3 / Tổng tấn (QA) = đúng kết quả Vận tải (metrics), KL qua cân / Số cân không còn đổi 2 cột này
        Device truck = withId(new Device(), 1L);
        CargoType cargo = withId(new CargoType(), 2L);
        when(devices.findByCode("473")).thenReturn(Optional.of(truck));
        when(cargos.findByCode("DAT-A")).thenReturn(Optional.of(cargo));
        ExcavationTripMetrics m = new ExcavationTripMetrics();
        m.setModel(new BigDecimal("12.5"));
        m.setTotalM3(new BigDecimal("97.000")); // Đất: 12.5 × 8 − 3
        when(metrics.compute(any(ExcavationTripMetricsService.Input.class), any(ExcavationTripMetricsService.Cache.class))).thenReturn(m);
        LocalDate d = LocalDate.of(2026, 12, 10);
        List<DeptDeriveResult> out = service.derive(List.of(
                new DeptDeriveItem(d, "DAT-A", "473", null, null, 8, new BigDecimal("3"), new BigDecimal("50"), new BigDecimal("9"), new BigDecimal("77"), null),
                new DeptDeriveItem(d, "DAT-A", "473", null, null, 8, new BigDecimal("3"), null, null, new BigDecimal("77"), DeptDeriveItem.MODE_THAN_SX)));
        for (DeptDeriveResult r : out) {
            assertThat(r.totalM3()).isEqualByComparingTo("97");
            assertThat(r.totalTonQa()).isNull(); // hàng Đất → Tổng tấn để trống
        }
        assertThat(out.get(1).loadTt()).isNull(); // tab Than SX không có Trọng tải TT / Tấn (TT)
        assertThat(out.get(1).tonTt()).isNull();
    }

    @Test
    void deductionSentToTransportFormulaIsM3ForEarthAndTonForCoal() {
        Device truck = withId(new Device(), 1L);
        CargoType earth = withId(new CargoType(), 2L);
        CargoType coal = withId(new CargoType(), 3L);
        com.ecotel.thong_ke_cao_son.model.AcceptanceProduct dat = new com.ecotel.thong_ke_cao_son.model.AcceptanceProduct();
        dat.setName("Dat_SX");
        earth.setAcceptanceProduct(dat);
        com.ecotel.thong_ke_cao_son.model.AcceptanceProduct than = new com.ecotel.thong_ke_cao_son.model.AcceptanceProduct();
        than.setName("Than_SX");
        coal.setAcceptanceProduct(than);
        when(devices.findByCode("473")).thenReturn(Optional.of(truck));
        when(cargos.findByCode("DAT-A")).thenReturn(Optional.of(earth));
        when(cargos.findByCode("THAN-A")).thenReturn(Optional.of(coal));
        when(metrics.compute(any(ExcavationTripMetricsService.Input.class), any(ExcavationTripMetricsService.Cache.class))).thenReturn(new ExcavationTripMetrics());
        LocalDate d = LocalDate.of(2026, 12, 10);
        service.derive(List.of(new DeptDeriveItem(d, "DAT-A", "473", null, null, 8, new BigDecimal("3"), null, new BigDecimal("9"), null, null)));
        assertThat(captureInput().deduction()).isEqualByComparingTo("3"); // Đất: Trừ vơi (m3)
        org.mockito.Mockito.clearInvocations(metrics);
        service.derive(List.of(new DeptDeriveItem(d, "THAN-A", "473", null, null, 8, new BigDecimal("3"), null, new BigDecimal("9"), null, null)));
        assertThat(captureInput().deduction()).isEqualByComparingTo("9"); // Than: Trừ vơi (tấn)
    }

    @Test
    void loadTtRoundedTo3OnlyForTheThreeKhoCargosOthersKeepFullPrecision() {
        Device truck = withId(new Device(), 1L);
        CargoType kho = withId(new CargoType(), 2L);
        CargoType other = withId(new CargoType(), 3L);
        when(devices.findByCode("473")).thenReturn(Optional.of(truck));
        when(cargos.findByCode("nk2-KHO  ST2-ST1")).thenReturn(Optional.of(kho)); // gõ khác hoa thường / khoảng trắng
        when(cargos.findByCode("Nomin.")).thenReturn(Optional.of(other));
        ExcavationTripMetrics m = new ExcavationTripMetrics();
        m.setModel(new BigDecimal("12.3456"));
        when(metrics.compute(any(ExcavationTripMetricsService.Input.class), any(ExcavationTripMetricsService.Cache.class))).thenReturn(m);
        DensityParameter dp = new DensityParameter();
        dp.setDensityWet(new BigDecimal("1.2345"));
        when(density.findEffective(any(), any(), any())).thenReturn(Optional.of(dp));
        LocalDate d = LocalDate.of(2026, 12, 10);
        BigDecimal exact = new BigDecimal("12.3456").multiply(new BigDecimal("1.2345")); // 15.24064320
        List<DeptDeriveResult> out = service.derive(List.of(
                new DeptDeriveItem(d, "nk2-KHO  ST2-ST1 ", "473", null, null, 1, null, null, null, null, null),
                new DeptDeriveItem(d, "Nomin.", "473", null, null, 1, null, null, null, null, null)));
        assertThat(out.get(0).loadTt()).isEqualTo(exact.setScale(3, java.math.RoundingMode.HALF_UP)); // 15.241
        assertThat(out.get(1).loadTt()).isEqualByComparingTo(exact); // giữ nguyên, không làm tròn
        assertThat(out.get(1).loadTt().scale()).isGreaterThan(3);
    }

    @Test
    void rowWithoutDateOrUnknownCodesGivesEmptyColumnsAndDoesNotCallMetricsForNoDate() {
        List<DeptDeriveResult> out = service.derive(List.of(new DeptDeriveItem(null, "X", "1", null, null, 1, null, null, null, null, null)));
        assertThat(out.get(0).model()).isNull();
        assertThat(out.get(0).totalM3()).isNull();
        verify(metrics, never()).compute(any(ExcavationTripMetricsService.Input.class), any(ExcavationTripMetricsService.Cache.class));
    }

    @Test
    void tooManyItemsAreRejected() {
        List<DeptDeriveItem> many = java.util.Collections.nCopies(DeptEntryDeriveService.MAX_ITEMS + 1, new DeptDeriveItem(null, null, null, null, null, null, null, null, null, null, null));
        assertThatThrownBy(() -> service.derive(many)).isInstanceOf(IllegalArgumentException.class);
    }
}
