package com.ecotel.thong_ke_cao_son.exception;

import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;

import java.sql.SQLException;

import static org.assertj.core.api.Assertions.assertThat;

/** 2026-12-08, chủ dự án: "hiển thị tất cả các lỗi tiếng việt" — trước đây trả "Data integrity violation, please check your input". */
class GlobalExceptionHandlerMessageTest {

    private static String msg(String pg) {
        return GlobalExceptionHandler.integrityMessage(new DataIntegrityViolationException("could not execute", new SQLException(pg)));
    }

    @Test
    void foreignKeyOnDelete() {
        assertThat(msg("ERROR: update or delete on table \"excavation_report_trips\" violates foreign key constraint \"fk\" on table \"reconciliation_decisions\""))
                .startsWith("Không xoá/sửa được");
    }

    @Test
    void duplicateKey() {
        assertThat(msg("ERROR: duplicate key value violates unique constraint \"uk_code\"")).startsWith("Dữ liệu bị trùng");
    }

    @Test
    void notNull() {
        assertThat(msg("ERROR: null value in column \"shift_id\" violates not-null constraint")).startsWith("Thiếu dữ liệu bắt buộc");
    }

    @Test
    void unknownStillVietnamese() {
        assertThat(msg("something else")).startsWith("Dữ liệu không hợp lệ");
    }

    /** 2026-12-20: file Excel > giới hạn tải lên từng hiện "Lỗi máy chủ" — phải là 413 và nói rõ file quá lớn. */
    @Test
    void uploadTooLarge_is413WithClearMessage() {
        var res = new GlobalExceptionHandler().handleUploadTooLarge(new org.springframework.web.multipart.MaxUploadSizeExceededException(1048576));
        assertThat(res.getStatusCode().value()).isEqualTo(413);
        assertThat(res.getBody().getMessage()).contains("File quá lớn");
    }
}
