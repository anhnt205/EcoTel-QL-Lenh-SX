package com.ecotel.thong_ke_cao_son.model;

import com.ecotel.thong_ke_cao_son.enums.LoadLevelType;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** 2026-12-03 — Mức tải: Đủ tải / Roda(2/3T) / Khác; Roda và 2/3T gộp thành một lựa chọn RODA_2_3. */
class LoadLevelTest {

    @Test
    void customValueChiGiuX_YChoKhac() {
        assertThat(LoadLevel.customValueFor(LoadLevelType.OTHER, "1/2")).isEqualTo("1/2");
        assertThat(LoadLevel.customValueFor(LoadLevelType.RODA_2_3, "2/3T")).isNull();
        assertThat(LoadLevel.customValueFor(LoadLevelType.RODA_2_3, null)).isNull();
        assertThat(LoadLevel.customValueFor(LoadLevelType.FULL_LOAD, "2/3T")).isNull();
    }

    @Test
    void nhanHienThi() {
        assertThat(LoadLevel.label(LoadLevelType.FULL_LOAD, null)).isEqualTo("Đủ tải");
        assertThat(LoadLevel.label(LoadLevelType.RODA_2_3, null)).isEqualTo("Roda");
        // dữ liệu cũ còn giá trị phụ "2/3T" vẫn ra cùng một nhãn
        assertThat(LoadLevel.label(LoadLevelType.RODA_2_3, "2/3T")).isEqualTo("Roda");
        assertThat(LoadLevel.label(LoadLevelType.OTHER, "1/3")).isEqualTo("1/3");
    }

    @Test
    void docNhanExcel() {
        for (String s : new String[]{"Roda(2/3T)", "Roda (2/3T)", "roda", "Roda (2/3)", "2/3T", "2/3 t"}) {
            LoadLevel l = LoadLevel.parseRodaLabel(s);
            assertThat(l).as(s).isNotNull();
            assertThat(l.getType()).as(s).isEqualTo(LoadLevelType.RODA_2_3);
            assertThat(l.getCustomValue()).as(s).isNull();
        }
        // "2/3" trần vẫn là mức Khác (không phụ cấp Roda — QĐ-25 mục 2), không thuộc nhãn Roda
        assertThat(LoadLevel.parseRodaLabel("2/3")).isNull();
        assertThat(LoadLevel.parseRodaLabel("Đủ tải")).isNull();
    }

    @Test
    @org.junit.jupiter.api.DisplayName("File Excel cũ có tiêu đề \"Roda(2/3T); Khác\" vẫn nhận là cột Mức tải")
    void oldColumnHeaderStillRecognised() {
        assertThat(com.ecotel.thong_ke_cao_son.excel.ExcelImportSupport.originalName("Roda(2/3T); Khác")).isEqualTo("Mức tải");
        assertThat(com.ecotel.thong_ke_cao_son.excel.ExcelImportSupport.originalName("Roda; Khác")).isEqualTo("Mức tải");
    }
}
