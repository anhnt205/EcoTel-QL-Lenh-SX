package com.ecotel.thong_ke_cao_son.service.production;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** 2026-12-21: "DaXit.NK" nhận theo MÃ chủng loại (tên danh mục nay là tiếng Việt). */
class DaXitNkByCodeTest {
    @Test
    void nhanTheoMaHoacTen() {
        assertThat(TripBaseCalculator.isDaXitNk("DaXit.NK")).isTrue();
        assertThat(TripBaseCalculator.isDaXitNk(" daxit.nk ")).isTrue();
        assertThat(TripBaseCalculator.isDaXitNk("Đá thải trong than vỉa")).isFalse();
        assertThat(TripBaseCalculator.isDaXitNk(null)).isFalse();
    }
}
