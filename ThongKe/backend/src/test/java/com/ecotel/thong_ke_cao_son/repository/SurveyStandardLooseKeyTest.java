package com.ecotel.thong_ke_cao_son.repository;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** 2026-12-21: khoá chuyến "…_P19._CS" phải khớp STD khai "…_P19_CS" (dấu chấm cuối đoạn không phân biệt). */
class SurveyStandardLooseKeyTest {

    @Test
    void khoaCoChamSinhRaDangKhongCham() {
        assertThat(SurveyStandardRepository.keyVariants("11._-180_P19._CS")).contains("11._-180_P19_CS", "11._-180_P19._CS");
        assertThat(SurveyStandardRepository.keyVariants("11._-180_P19_CS")).contains("11._-180_P19._CS");
    }

    @Test
    void dauChamTrongTenGiuNguyen() {
        assertThat(SurveyStandardRepository.keyVariants("11._-180_P19._D.uot_CS")).contains("11._-180_P19_D.uot_CS");
        assertThat(SurveyStandardRepository.keyVariants(null)).isEmpty();
    }
}
