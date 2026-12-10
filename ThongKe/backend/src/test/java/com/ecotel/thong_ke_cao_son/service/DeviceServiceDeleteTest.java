package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.mapper.DeviceMapper;
import com.ecotel.thong_ke_cao_son.model.Device;
import com.ecotel.thong_ke_cao_son.repository.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * 2026-12-10 — xoá Xe "101A": hộp xác nhận ghi "không có nơi nào đang sử dụng" nhưng xoá lại lỗi khoá ngoại vì còn 4 dòng
 * Hệ số tách bùn theo xe. Nay: còn phiếu/chuyến thật → báo rõ và KHÔNG xoá; chỉ còn cấu hình → xoá kèm rồi xoá xe.
 */
@ExtendWith(MockitoExtension.class)
class DeviceServiceDeleteTest {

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
    @Mock CatalogDeletionService catalogDeletions;
    @Mock JdbcTemplate jdbc;
    @InjectMocks DeviceService service;

    private Device device() {
        Device d = new Device();
        d.setId(14174L);
        d.setCode("101A");
        when(deviceRepository.findById(14174L)).thenReturn(Optional.of(d));
        return d;
    }

    @Test
    void blocksDeleteWhenVehicleHasRealTrips() {
        device();
        when(catalogDeletions.usage("devices", 14174L)).thenReturn(List.of(
                new CatalogDeletionService.Usage("transport_reports", "vehicle_id", "Nhập liệu Vận tải (phiếu)", 60)));
        assertThatThrownBy(() -> service.delete(14174L))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("101A").hasMessageContaining("Nhập liệu Vận tải (phiếu): 60");
        verify(deviceRepository, never()).delete(any(Device.class));
        verify(jdbc, never()).update(anyString(), any(Object[].class));
    }

    @Test
    void deletesOwnedConfigRowsThenVehicle() {
        Device d = device();
        when(catalogDeletions.usage("devices", 14174L)).thenReturn(List.of(
                new CatalogDeletionService.Usage("mud_split_coefficients", "vehicle_device_id", "Hệ số tách bùn theo xe", 4)));
        service.delete(14174L);
        verify(jdbc).update(eq("delete from mud_split_coefficients where vehicle_device_id = ?"), eq(14174L));
        verify(jdbc).update(eq("delete from shift_norms where excavator_device_id = ?"), eq(14174L));
        verify(deviceRepository).delete(d);
        assertThat(DeviceService.BUSINESS_TABLES).doesNotContain("mud_split_coefficients");
    }
}
