package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

/** Mẫu bố cục dùng chung: chỉ nhận tên khoá gọn (không chèn được khoá cài đặt khác như edit_lock_day). */
class UiLayoutServiceTest {

    @Test
    void khoaTheoLoaiVaTen() {
        assertEquals("layout.khoan.nang-suat-cols", UiLayoutService.key("khoan", "nang-suat-cols"));
    }

    @Test
    void tuChoiTenLa() {
        assertThrows(BadRequestException.class, () -> UiLayoutService.key("khoan", "../edit_lock_day"));
        assertThrows(BadRequestException.class, () -> UiLayoutService.key("khoan", "A B"));
        assertThrows(BadRequestException.class, () -> UiLayoutService.key("khoan", ""));
    }
}
