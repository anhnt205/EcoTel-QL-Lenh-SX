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

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * 2026-12-03 — "tôi tra thì không hiện 101 nhưng báo có rồi": xe 101A có mã ẩn "101" (mã không đổi khi sửa Số xe), nên
 * thêm xe Số xe 101 bị báo trùng dù màn Danh mục không có xe 101 nào. Trùng phải xét theo Số xe ĐANG HIỂN THỊ.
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

    private Device saved() {
        ArgumentCaptor<Device> c = ArgumentCaptor.forClass(Device.class);
        verify(deviceRepository).save(c.capture());
        return c.getValue();
    }

    @Test
    void soXeChuaAiHienThi_maAnBiChiem_thiNhanMaKeTiep() {
        when(deviceRepository.existsByDisplayNumber("101", null)).thenReturn(false);
        when(deviceRepository.existsByCode("101")).thenReturn(true); // mã ẩn của xe 101A
        when(deviceRepository.existsByCode("101_2")).thenReturn(false);
        when(deviceRepository.save(any())).thenAnswer(i -> i.getArgument(0));

        service.create(req("101"));

        Device d = saved();
        assertThat(d.getCode()).isEqualTo("101_2");
        assertThat(d.getVehicleNumber()).isEqualTo("101");
    }

    @Test
    void soXeDaCoXeHienThi_thiVanBaoTrung() {
        when(deviceRepository.existsByDisplayNumber("101A", null)).thenReturn(true);
        assertThatThrownBy(() -> service.create(req("101A")))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("101A");
    }

    @Test
    void themNhieuDong_khongCapTrungMaTrongCungLuot() {
        when(deviceRepository.existsByDisplayNumber(anyString(), isNull())).thenReturn(false);
        lenient().when(deviceRepository.existsByCode(anyString())).thenReturn(false);
        when(deviceRepository.existsByCode("7")).thenReturn(true);
        when(deviceRepository.saveAll(any())).thenAnswer(i -> i.getArgument(0));

        service.bulkCreate(List.of(req("7"), req("7_2")));

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<Device>> c = ArgumentCaptor.forClass(List.class);
        verify(deviceRepository).saveAll(c.capture());
        // dòng 1 (Số xe 7, mã 7 đã bị chiếm) → 7_2; dòng 2 Số xe "7_2" không được lấy lại mã 7_2 → 7_2_2
        assertThat(c.getValue()).extracting(Device::getCode).containsExactly("7_2", "7_2_2");
    }

    @Test
    void suaSoXeTrungXeKhac_thiChan_giuNguyenSoThiKhongKiemTra() {
        Device d = new Device();
        d.setId(5L);
        d.setCode("101");
        d.setVehicleNumber("101A");
        when(deviceRepository.findById(5L)).thenReturn(Optional.of(d));
        when(deviceRepository.existsByDisplayNumber(eq("102"), eq(5L))).thenReturn(true);

        assertThatThrownBy(() -> service.update(5L, req("102"))).isInstanceOf(BadRequestException.class);

        when(deviceRepository.save(any())).thenAnswer(i -> i.getArgument(0));
        service.update(5L, req("101A")); // không đổi Số xe → không kiểm tra trùng, mã giữ nguyên
        assertThat(d.getCode()).isEqualTo("101");
    }
}
