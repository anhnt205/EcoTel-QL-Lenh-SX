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
    /** Số chuyến đã xoá vì người dùng bỏ dòng khỏi file (2026-12-09). */
    private int deletedTripCount;
    /** Khác 0 = CHƯA ghi gì, đang chờ người dùng chọn có xoá các chuyến này không. */
    private int pendingDeleteCount;
    private List<String> pendingDeletes;
    /** Vì sao không xoá được (còn dòng lỗi, không đủ quyền, khoá sổ…). */
    private String deleteNote;
    private List<String> errors; // "Dòng 5: Không tìm thấy Số xe 'XE-999'"
}
