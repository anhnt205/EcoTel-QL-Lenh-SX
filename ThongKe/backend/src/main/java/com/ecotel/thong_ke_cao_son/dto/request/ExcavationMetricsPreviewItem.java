package com.ecotel.thong_ke_cao_son.dto.request;

import lombok.Getter;
import lombok.Setter;

import java.time.LocalDate;

/**
 * Một dòng đang nhập ở form Khai thác, gửi lên để máy chủ tính trước các cột tự tính (chưa lưu). Không kiểm tra bắt buộc:
 * dòng nhập dở vẫn tính được những cột đủ dữ liệu.
 */
@Getter
@Setter
public class ExcavationMetricsPreviewItem extends ExcavationReportTripRequest {
    private LocalDate reportDate;
    private Long excavatorDeviceId;
    /** Tầng xúc. */
    private String excavationFloor;
}
