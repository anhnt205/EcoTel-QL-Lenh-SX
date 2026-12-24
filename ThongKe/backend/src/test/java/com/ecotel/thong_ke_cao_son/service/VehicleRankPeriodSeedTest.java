package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.enums.DeviceGroup;
import com.ecotel.thong_ke_cao_son.model.Device;
import com.ecotel.thong_ke_cao_son.model.DeviceType;
import com.ecotel.thong_ke_cao_son.model.VehicleRank;
import com.ecotel.thong_ke_cao_son.model.VehicleRankPeriod;
import com.ecotel.thong_ke_cao_son.repository.DeviceRepository;
import com.ecotel.thong_ke_cao_son.repository.SystemSettingRepository;
import com.ecotel.thong_ke_cao_son.repository.VehicleRankPeriodRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.*;

/** Chép một lần Hạng xe trên màn Xe sang danh mục Hạng xe theo thời gian cho cả năm 2026 (chủ dự án 2026-12-24). */
class VehicleRankPeriodSeedTest {

    private static Device device(long id, DeviceGroup group, String rank) {
        DeviceType t = new DeviceType();
        t.setGroup(group);
        Device d = new Device();
        d.setId(id);
        d.setCategory(t);
        if (rank != null) {
            VehicleRank r = new VehicleRank();
            r.setCode(rank);
            d.setVehicleRank(r);
        }
        return d;
    }

    @Test
    @DisplayName("xe có hạng → một dòng 01/01–31/12/2026 đúng hạng đó; máy, xe chưa có hạng, xe đã có dòng năm 2026 → bỏ qua; đánh dấu đã chạy")
    void seedsOncePerTruck() {
        SystemSettingRepository settings = mock(SystemSettingRepository.class);
        DeviceRepository devices = mock(DeviceRepository.class);
        VehicleRankPeriodRepository repo = mock(VehicleRankPeriodRepository.class);
        when(devices.findAll()).thenReturn(List.of(device(1, DeviceGroup.XE, "A"), device(2, DeviceGroup.MAY, "B"),
                device(3, DeviceGroup.XE, null), device(4, DeviceGroup.XE, "C")));
        when(repo.findOverlapping(anyLong(), any(), any(), any())).thenAnswer(i ->
                ((Long) i.getArgument(0)) == 4L ? List.of(new VehicleRankPeriod()) : List.of());

        new VehicleRankPeriodSeed(settings, devices, repo).onReady();

        ArgumentCaptor<VehicleRankPeriod> saved = ArgumentCaptor.forClass(VehicleRankPeriod.class);
        verify(repo, times(1)).save(saved.capture());
        VehicleRankPeriod p = saved.getValue();
        assertThat(p.getVehicleRank().getCode()).isEqualTo("A");
        assertThat(p.getEffectiveFrom()).isEqualTo(VehicleRankPeriodSeed.FROM);
        assertThat(p.getEffectiveTo()).isEqualTo(VehicleRankPeriodSeed.TO);
        assertThat(p.getGroupFrom()).isEqualTo(VehicleRankPeriodSeed.FROM);
        assertThat(p.getGroupTo()).isEqualTo(VehicleRankPeriodSeed.TO);
        verify(settings).save(any());
    }

    @Test
    @DisplayName("đã chạy rồi (user có thể đã xoá/sửa) → không chép lại")
    void notAgain() {
        SystemSettingRepository settings = mock(SystemSettingRepository.class);
        DeviceRepository devices = mock(DeviceRepository.class);
        VehicleRankPeriodRepository repo = mock(VehicleRankPeriodRepository.class);
        when(settings.existsById(VehicleRankPeriodSeed.DONE_KEY)).thenReturn(true);

        new VehicleRankPeriodSeed(settings, devices, repo).onReady();

        verifyNoInteractions(devices, repo);
    }
}
