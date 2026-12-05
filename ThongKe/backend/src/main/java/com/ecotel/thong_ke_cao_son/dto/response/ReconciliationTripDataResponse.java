package com.ecotel.thong_ke_cao_son.dto.response;

import com.ecotel.thong_ke_cao_son.enums.LoadLevelType;
import lombok.Builder;
import lombok.Getter;

@Getter
@Builder
public class ReconciliationTripDataResponse {
    private String cargoTypeName;
    private Integer tripCount;
    private LoadLevelType loadLevelType;
    private String loadLevelCustomValue;
    private String employeeSalaryCode;
    private String employeeFullName;
    /** Nơi nhận tải (vỉa/kho) — Vận tải: ô "Nơi nhận tải (Vỉa/Kho)"; Khai thác: "Nơi nhận tải (Vỉa xúc)" (2026-12-04). */
    private String receivingPointName;
    /** Tầng nhận tải — Vận tải: ô "Tầng nhận tải"; Khai thác: "Tầng xúc" của máy xúc (chủ dự án chốt 2026-12-04). */
    private String receivingFloor;
    /** Người nhập chuyến = tài khoản đã tạo chuyến (thẻ lương + họ tên), như bảng Nhập liệu — 2026-12-05; chuyến cũ null. */
    private String createdBySalaryCode;
    private String createdByFullName;
    /** MÃ Loại hàng / Nơi nhận tải để bảng hiện mã (2026-12-05). */
    private String cargoTypeCode;
    private String receivingPointCode;
}
