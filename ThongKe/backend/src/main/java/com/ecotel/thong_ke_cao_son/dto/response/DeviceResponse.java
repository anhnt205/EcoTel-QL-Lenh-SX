package com.ecotel.thong_ke_cao_son.dto.response;

import com.ecotel.thong_ke_cao_son.enums.DeviceGroup;
import com.ecotel.thong_ke_cao_son.enums.DeviceStatus;
import lombok.AccessLevel;
import lombok.Builder;
import lombok.Getter;
import lombok.experimental.FieldDefaults;

import java.time.LocalDateTime;
import java.util.List;

@Getter
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class DeviceResponse {
    Long id;
    String code;
    String name;
    Long departmentId;
    String departmentName;
    /** Mã đơn vị quản lý (vd VT9) — danh mục Hệ số tách bùn hiển thị như sheet ĐẤT Book3 (cột "D.vi Qly") */
    String departmentCode;
    /** Mã chủng loại xe (vd HD465) — sheet ĐẤT cột "Loai xe" */
    String vehicleTypeCode;
    String vehicleNumber;
    Long categoryId;
    String categoryName;
    DeviceGroup categoryGroup;
    Long materialId;
    String materialName;
    String fuelType;
    Double capacity;
    Double power;
    DeviceStatus status;
    Double longitude;
    Double latitude;
    String note;

    // Thuộc tính phục vụ tính sản lượng (S3)
    String carRenovation;
    String vehicleClass;
    String qualityLevel;
    Long fuelClassId;
    String fuelClassName;
    Long vehicleTypeId;
    String vehicleTypeName;
    Long machineTypeId;
    String machineTypeName;
    Long excavatorTypeId;
    String excavatorTypeName;
    /** Xe: hạng đang hiệu lực HÔM NAY theo danh mục Hạng xe theo thời gian (không có khoảng nào chứa hôm nay → hạng lưu trên xe). */
    @lombok.Setter
    Long vehicleRankId;
    @lombok.Setter
    String vehicleRankName;
    Long categoryClassId;
    String categoryClassName;
    java.math.BigDecimal bucketCapacity;
    Long bucketId;
    String bucketName;

    List<String> files;
    Long createdById;
    String createdByName;
    Long updatedById;
    String updatedByName;
    LocalDateTime createdAt;
    LocalDateTime updatedAt;
}
