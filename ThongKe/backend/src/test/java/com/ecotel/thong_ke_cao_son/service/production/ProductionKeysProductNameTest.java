package com.ecotel.thong_ke_cao_son.service.production;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** 2026-12-11 — danh mục thật ghi "Dat CN", "Than  SX": phải khớp mã công thức "Dat_CN", "Than_SX". */
class ProductionKeysProductNameTest {

    @Test
    void spacesUnderscoresCaseAndAccentsDoNotMatter() {
        assertThat(ProductionKeys.canonicalProduct("Dat CN")).isEqualTo("Dat_CN");
        assertThat(ProductionKeys.canonicalProduct("Đất CN")).isEqualTo("Dat_CN");
        assertThat(ProductionKeys.canonicalProduct("Than  SX")).isEqualTo("Than_SX");
        assertThat(ProductionKeys.canonicalProduct(" dat_sx ")).isEqualTo("Dat_SX");
        assertThat(ProductionKeys.canonicalProduct("Than_CN")).isEqualTo("Than_CN");
        assertThat(ProductionKeys.canonicalProduct("Xít khác ")).isEqualTo("Xít khác");
        assertThat(ProductionKeys.canonicalProduct(null)).isEqualTo("");
    }
}
