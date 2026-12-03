package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.DeviceRequest;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.mapper.DeviceMapper;
import com.ecotel.thong_ke_cao_son.model.Device;
import com.ecotel.thong_ke_cao_son.repository.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * 2026-12-03 — MÃ thiết bị = SỐ XE ("bạn lấy mã id là mã số xe luôn"). Trước đó sửa Số xe không đổi mã, nên xe 101A còn mã
 * ẩn "101" và thêm xe 101 bị báo trùng dù màn Danh mục không có xe 101 nào.
 */
@ExtendWith(MockitoExtension.class)
class DeviceServiceCodeTest {

    @Mock DeviceRepository deviceRepository;
    @Mock DeviceMapper deviceMapper;
    @Mock DeviceTypeRepository deviceTypeRepository;
    @Mock DeviceModelRepository deviceModelRepository;
    @Mock DepartmentRepository departmentRepository;
    @Mock VehicleFuelClassRepository fuelClassRepository;
    @Mock VehicleCategoryClassRepository categoryClassRepository;
    @Mock VehicleTypeRepository vehicleTypeRepository;
    @Mock MachineTypeRepository machineTypeRepository;
    @Mock ExcavatorTypeRepository excavatorTypeRepository;
    @Mock VehicleCategoryClassService categoryClassService;
    @Mock VehicleRankRepository vehicleRankRepository;
    @Mock ExcavatorBucketRepository bucketRepository;
    @InjectMocks DeviceService service;

    private static DeviceRequest req(String number) {
        DeviceRequest r = new DeviceRequest();
        r.setVehicleNumber(number);
        return r;
    }

    private static Device device(long id, String code, String number) {
        Device d = new Device();
        d.setId(id);
        d.setCode(code);
        d.setVehicleNumber(number);
        return d;
    }

    @Test
    void themMoi_maBangSoXe() {
        when(deviceRepository.existsByCode("101")).thenReturn(false);
        when(deviceRepository.existsByDisplayNumber("101", null)).thenReturn(false);
        when(deviceRepository.save(any())).thenAnswer(i -> i.getArgument(0));

        service.create(req(" 101 "));

        ArgumentCaptor<Device> c = ArgumentCaptor.forClass(Device.class);
        verify(deviceRepository).save(c.capture());
        assertThat(c.getValue().getCode()).isEqualTo("101");
        assertThat(c.getValue().getVehicleNumber()).isEqualTo("101");
    }

    @Test
    void themMoi_soXeDaCo_baoTrung() {
        when(deviceRepository.existsByCode("101A")).thenReturn(false);
        when(deviceRepository.existsByDisplayNumber("101A", null)).thenReturn(true);
        assertThatThrownBy(() -> service.create(req("101A")))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("Số xe / số máy đã tồn tại: 101A");
    }

    @Test
    void sua_doiSoXe_thiMaDoiTheo() {
        Device d = device(5L, "101", "101");
        when(deviceRepository.findById(5L)).thenReturn(Optional.of(d));
        when(deviceRepository.existsByCodeAndIdNot("101A", 5L)).thenReturn(false);
        when(deviceRepository.existsByDisplayNumber("101A", 5L)).thenReturn(false);
        when(deviceRepository.save(any())).thenAnswer(i -> i.getArgument(0));

        service.update(5L, req("101A"));

        assertThat(d.getCode()).isEqualTo("101A");
        assertThat(d.getVehicleNumber()).isEqualTo("101A");
    }

    @Test
    void sua_soXeTrungXeKhac_thiChan_khongDoiGi() {
        Device d = device(5L, "101", "101");
        when(deviceRepository.findById(5L)).thenReturn(Optional.of(d));
        when(deviceRepository.existsByCodeAndIdNot("102", 5L)).thenReturn(true);

        assertThatThrownBy(() -> service.update(5L, req("102"))).isInstanceOf(BadRequestException.class);
        assertThat(d.getCode()).isEqualTo("101");
        verify(deviceRepository, never()).save(any());
    }

    @Test
    void sua_giuNguyenSoXe_khongKiemTraTrung() {
        Device d = device(5L, "101A", "101A");
        when(deviceRepository.findById(5L)).thenReturn(Optional.of(d));
        when(deviceRepository.save(any())).thenAnswer(i -> i.getArgument(0));

        service.update(5L, req("101A"));

        verify(deviceRepository, never()).existsByCodeAndIdNot(any(), any());
        assertThat(d.getCode()).isEqualTo("101A");
    }
}
