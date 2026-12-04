package com.ecotel.thong_ke_cao_son.dto.response;

import com.ecotel.thong_ke_cao_son.enums.ApprovalStatus;
import com.ecotel.thong_ke_cao_son.enums.LoadLevelType;
import lombok.Builder;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
@Builder
public class ExcavationReportTripResponse {
    private Long id;

    private ApprovalStatus status;
    private String note;

    /** Xem javadoc {@code TransportReportTripResponse.revisionNote}. */
    private String revisionNote;

    // Người nhập chuyến (2026-12-03): thẻ lương + họ tên tài khoản đã tạo chuyến; chuyến cũ null.
    private String createdBySalaryCode;
    private String createdByFullName;
    // true = người đang đăng nhập được sửa/xoá chuyến này (người nhập hoặc ADMIN; chuyến cũ chưa ghi người nhập) — giao diện làm mờ nút
    private Boolean canModify;

    private Long vehicleId;
    private String vehicleCode;
    private String vehicleName;
    private String vehicleDepartmentName;
    private String vehicleCategoryName;

    private Integer tripCount;

    private Long cargoTypeId;
    private String cargoTypeName;

    private Long cargoGroupId;
    private String cargoGroupName;

    private LoadLevelType loadLevelType;
    private String loadLevelCustomValue;

    // ── 2026-11-30: form Khai thác theo Phân loại ──
    private Long classificationId;
    private String classificationCode;
    private String classificationName;
    private Long excavationAreaId;
    private String excavationAreaName;
    private String excavationAreaCode;
    // 2026-11-30: mã để bảng hiển thị MÃ
    private String cargoTypeCode;
    /** Nơi dỡ tải (vỉa/kho) — danh mục Nơi nhận tải. */
    private Long receivingPointId;
    private String receivingPointCode;
    private String receivingPointName;
    /** Nơi chuyển đến — danh mục Nơi dỡ tải. */
    private Long unloadingPointId;
    private String unloadingPointCode;
    private String unloadingPointName;
    private java.math.BigDecimal surveyFactor;
    private java.math.BigDecimal surveyFactorSoil;
    private java.math.BigDecimal surveyFactorMud;
    /** Trừ vơi (tấn, chỉ dòng Than) — 2026-12-05. */
    private java.math.BigDecimal deductionAmount;
    /** Các cột tự tính (không lưu CSDL) — xem ExcavationTripMetricsService. */
    private ExcavationTripMetrics metrics;
}
