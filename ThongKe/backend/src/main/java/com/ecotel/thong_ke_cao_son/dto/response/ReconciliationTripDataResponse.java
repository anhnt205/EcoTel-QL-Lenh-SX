package com.ecotel.thong_ke_cao_son.dto.response;

import com.ecotel.thong_ke_cao_son.enums.LoadLevelType;
import lombok.Builder;
import lombok.Getter;

// 2026-12-06 (Đối chiếu < 1s): bỏ trường null khỏi JSON — ~11.000 dòng, phần lớn chỉ có một bên → gói tin nhỏ hơn hẳn
@com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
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
    /** Tài khoản người nhập — Đối chiếu chỉ mở ô sửa bên do chính người đang đăng nhập nhập (2026-12-22). */
    private String createdByUsername;
    /** MÃ Loại hàng / Nơi nhận tải để bảng hiện mã (2026-12-05). */
    private String cargoTypeCode;
    private String receivingPointCode;
}
