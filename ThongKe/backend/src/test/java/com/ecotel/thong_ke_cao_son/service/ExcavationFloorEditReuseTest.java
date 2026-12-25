package com.ecotel.thong_ke_cao_son.service;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Sửa 1 chuyến Khai thác từ form "Chỉnh sửa" (2026-12-25, chủ dự án: "ấn chỉnh sửa xong không lưu"): đổi Tầng xúc trước đây bị bỏ qua
 * (máy chủ giữ tầng cũ của phiếu). Nay form gửi Tầng xúc; {@link ExcavationReportService#reuseTargetReport} quyết định chuyến đổi tầng
 * có gom về phiếu cùng Ngày/Ca/Máy/Tầng hay không.
 */
class ExcavationFloorEditReuseTest {

    @Test
    void doiTangTuFormThiGomVePhieuCungTang() {
        assertThat(ExcavationReportService.reuseTargetReport(false, "-10", "+0")).isTrue();
        assertThat(ExcavationReportService.reuseTargetReport(false, "-10", null)).isTrue();
    }

    @Test
    void khongDoiTangTuFormThiGiuCachCuLaTaoPhieuRieng() {
        assertThat(ExcavationReportService.reuseTargetReport(false, "-10", "-10")).isFalse();
        assertThat(ExcavationReportService.reuseTargetReport(false, "+310", "310")).isFalse();
    }

    @Test
    void tuExcelLuonDungLaiPhieu() {
        assertThat(ExcavationReportService.reuseTargetReport(true, "-10", "-10")).isTrue();
    }
}
