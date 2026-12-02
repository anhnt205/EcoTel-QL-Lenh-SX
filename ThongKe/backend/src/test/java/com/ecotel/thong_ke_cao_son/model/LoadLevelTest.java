package com.ecotel.thong_ke_cao_son.model;

import com.ecotel.thong_ke_cao_son.enums.LoadLevelType;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** 2026-12-01 — Tải trọng: Đủ tải / Roda / 2/3T / Khác; Roda và 2/3T cùng mức RODA_2_3, chỉ khác nhãn. */
class LoadLevelTest {

    @Test
    void customValueChiGiuX_YChoKhacVaNhan2_3TChoRoda() {
        assertThat(LoadLevel.customValueFor(LoadLevelType.OTHER, "1/2")).isEqualTo("1/2");
        assertThat(LoadLevel.customValueFor(LoadLevelType.RODA_2_3, "2/3T")).isEqualTo("2/3T");
        assertThat(LoadLevel.customValueFor(LoadLevelType.RODA_2_3, "2/3t ")).isEqualTo("2/3T");
        assertThat(LoadLevel.customValueFor(LoadLevelType.RODA_2_3, null)).isNull();
        assertThat(LoadLevel.customValueFor(LoadLevelType.RODA_2_3, "1/2")).isNull();
        assertThat(LoadLevel.customValueFor(LoadLevelType.FULL_LOAD, "2/3T")).isNull();
    }

    @Test
    void nhanHienThi() {
        assertThat(LoadLevel.label(LoadLevelType.FULL_LOAD, null)).isEqualTo("Đủ tải");
        assertThat(LoadLevel.label(LoadLevelType.RODA_2_3, null)).isEqualTo("Roda");
        assertThat(LoadLevel.label(LoadLevelType.RODA_2_3, "2/3T")).isEqualTo("2/3T");
        assertThat(LoadLevel.label(LoadLevelType.OTHER, "1/3")).isEqualTo("1/3");
    }

    @Test
    void docNhanExcel() {
        assertThat(LoadLevel.parseRodaLabel("Roda").getCustomValue()).isNull();
        assertThat(LoadLevel.parseRodaLabel("Roda (2/3)").getType()).isEqualTo(LoadLevelType.RODA_2_3);
        LoadLevel t = LoadLevel.parseRodaLabel("2/3 T");
        assertThat(t.getType()).isEqualTo(LoadLevelType.RODA_2_3);
        assertThat(t.getCustomValue()).isEqualTo("2/3T");
        // "2/3" trần vẫn là mức Khác (không phụ cấp Roda — QĐ-25 mục 2), không thuộc nhãn Roda
        assertThat(LoadLevel.parseRodaLabel("2/3")).isNull();
        assertThat(LoadLevel.parseRodaLabel("Đủ tải")).isNull();
    }
}
