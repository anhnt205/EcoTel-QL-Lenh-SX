package com.ecotel.thong_ke_cao_son.dto.response;

import lombok.Builder;
import lombok.Getter;

import java.util.List;

@Getter
@Builder
public class ExcelImportResultResponse {
    private int totalRows;
    private int successReportCount;
    private int errorRowCount;
    /** Số chuyến thêm mới. */
    private int addedTripCount;
    /** Số chuyến được cập nhật theo Mã chuyến (2026-12-09). */
    private int updatedTripCount;
    /** Số dòng trùng chuyến đã lưu nên bỏ qua. */
    private int skippedTripCount;
    private List<String> errors; // "Dòng 5: Không tìm thấy Số xe 'XE-999'"
}
