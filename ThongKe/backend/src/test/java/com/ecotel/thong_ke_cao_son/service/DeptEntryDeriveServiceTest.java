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
        m.getWarnings().add("canh bao");
        when(metrics.compute(any(ExcavationTripMetricsService.Input.class), any(ExcavationTripMetricsService.Cache.class))).thenReturn(m);
        DensityParameter dp = new DensityParameter();
        dp.setDensityWet(new BigDecimal("1.40"));
        dp.setDensityDry(new BigDecimal("1.30"));
        when(density.findEffective(eq(2L), eq(3L), eq(LocalDate.of(2026, 12, 10)))).thenReturn(Optional.of(dp));

        List<DeptDeriveResult> out = service.derive(List.of(
                new DeptDeriveItem(LocalDate.of(2026, 12, 10), "THAN-A", "473", null, "CS", 8, new BigDecimal("3"))));

        assertThat(out).hasSize(1);
        DeptDeriveResult r = out.get(0);
        assertThat(r.model()).isEqualByComparingTo("12.5");
        assertThat(r.densityQa()).isEqualByComparingTo("1.40");
        assertThat(r.densityNoQa()).isEqualByComparingTo("1.30");
        assertThat(r.totalTonQa()).isEqualByComparingTo("100");
        assertThat(r.loadTt()).isEqualByComparingTo("17.5"); // Mô hình 12.5 × Tỷ trọng (QA) 1.40
        assertThat(r.totalM3()).isNull(); // hàng THAN: Tổng m3 để trống như Vận tải
        assertThat(r.warnings()).containsExactly("canh bao");
    }

    @Test
    void rowWithoutDateOrUnknownCodesGivesEmptyColumnsAndDoesNotCallMetricsForNoDate() {
        List<DeptDeriveResult> out = service.derive(List.of(new DeptDeriveItem(null, "X", "1", null, null, 1, null)));
        assertThat(out.get(0).model()).isNull();
        assertThat(out.get(0).totalM3()).isNull();
        verify(metrics, never()).compute(any(ExcavationTripMetricsService.Input.class), any(ExcavationTripMetricsService.Cache.class));
    }

    @Test
    void tooManyItemsAreRejected() {
        List<DeptDeriveItem> many = java.util.Collections.nCopies(DeptEntryDeriveService.MAX_ITEMS + 1, new DeptDeriveItem(null, null, null, null, null, null, null));
        assertThatThrownBy(() -> service.derive(many)).isInstanceOf(IllegalArgumentException.class);
    }
}
