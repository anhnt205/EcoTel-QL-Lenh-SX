package com.ecotel.thong_ke_cao_son.service.production;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** 2026-12-22, chủ dự án: "tất cả dữ liệu trong các bảng là hiển thị theo mã nhé, không hiển thị theo tên" — bảng Thống kê sản lượng. */
class ProductionReportCodeDisplayTest {

    @Test
    void hienMaCoMaThiKhongDungTen() {
        assertThat(ProductionReportService.co("NKSXLĐ", "Than vỉa nguyên khai")).isEqualTo("NKSXLĐ");
        assertThat(ProductionReportService.co(" Sang2.CS ", "Bãi 47 Sàng 2")).isEqualTo("Sang2.CS");
    }

    @Test
    void chuaCoMaThiLuiVeTen() {
        assertThat(ProductionReportService.co(null, "Ten")).isEqualTo("Ten");
        assertThat(ProductionReportService.co("  ", "Ten")).isEqualTo("Ten");
        assertThat(ProductionReportService.co(null, " ")).isNull();
    }
}
