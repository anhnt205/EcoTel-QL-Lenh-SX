package com.ecotel.thong_ke_cao_son.service;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** 2026-12-21: khoá STD lấy ký hiệu bùn / Dthai theo MÃ chủng loại (tên nay là mô tả tiếng Việt). */
class SeamGroupKeyByCargoCodeTest {

    @Test
    void kyHieuBunTheoMaKhiTenLaTiengViet() {
        assertThat(SeamGroupExcavatorKeys.mudMark("D.UOT", "ĐẤT ƯỚT")).isEqualTo("D.uot");
        assertThat(SeamGroupExcavatorKeys.mudMark("B.DUot", "Bùn ướt")).isEqualTo("Bun");
        assertThat(SeamGroupExcavatorKeys.mudMark("DBTron", "Đất trong PA bun tron")).isEqualTo("Dbun");
        // mã không có dấu hiệu thì lùi về tên (danh mục cũ: tên = mã)
        assertThat(SeamGroupExcavatorKeys.mudMark("CLH-001", "D.uot")).isEqualTo("D.uot");
        assertThat(SeamGroupExcavatorKeys.mudMark("DATNK", "Đất nổ mìn")).isEmpty();
    }

    @Test
    void khoaDayDuCoDuotVaDauChamMay() {
        List<String> suffixes = SeamGroupExcavatorKeys.deriveSuffixes("BangNau.", "D.UOT", BigDecimal.ONE, "D.UOT", "ĐẤT ƯỚT");
        assertThat(SeamGroupExcavatorKeys.compose("11.", "-180", "P19.", SeamGroupExcavatorKeys.mudMark("D.UOT", "ĐẤT ƯỚT"), "CS", suffixes))
                .isEqualTo("11._-180_P19._D.uot_CS");
    }

    @Test
    void dthaiTheoMaCoHoacKhongDauCham() {
        assertThat(SeamGroupExcavatorKeys.deriveSuffixes("X", "G", BigDecimal.ONE, "Dthai.", "Đất thải")).contains("dthai");
        assertThat(SeamGroupExcavatorKeys.deriveSuffixes("X", "G", BigDecimal.ONE, "Dthai", "Dthai")).contains("dthai");
        assertThat(SeamGroupExcavatorKeys.deriveSuffixes("X", "G", BigDecimal.ONE, "Dthai.CN", "Đất thải công nghệ")).contains("dthai");
        assertThat(SeamGroupExcavatorKeys.deriveSuffixes("X", "G", BigDecimal.ONE, "Dthai.PA", "Đất thải.PA")).contains("dthai");
        // chỉ bắt đầu bằng Dthai mới tính — mã khác không được dính hậu tố
        assertThat(SeamGroupExcavatorKeys.deriveSuffixes("X", "G", BigDecimal.ONE, "Nomin.", "Đất nổ mìn")).doesNotContain("dthai");
        assertThat(SeamGroupExcavatorKeys.deriveSuffixes("X", "G", BigDecimal.ONE, "DaXit.NK", "Đá thải trong than vỉa")).doesNotContain("dthai");
    }

    @Test
    void nhomDdltViaSinhHauToDdlt() {
        assertThat(SeamGroupExcavatorKeys.deriveSuffixes("Sang2.CS", "ĐĐLT.VIA", new BigDecimal("2.638"), "ĐĐLT.VIA", "ĐĐLT.VIA")).containsExactly("ĐĐLT");
        assertThat(SeamGroupExcavatorKeys.deriveSuffixes("Băng tải.", "ĐĐLT.VIA", BigDecimal.ONE, "X", "X")).containsExactly("BK");
        assertThat(SeamGroupExcavatorKeys.deriveSuffixes("Sang2.CS", "SPNT.via", BigDecimal.ONE, "X", "X")).containsExactly("SPNT");
    }

    @Test
    void bangTaiCoDauChamCuoiVanLaHauToBK() {
        assertThat(SeamGroupExcavatorKeys.deriveSuffixes("Băng tải.", "G", BigDecimal.ONE, "X", "X")).contains("BK");
        assertThat(SeamGroupExcavatorKeys.deriveSuffixes("Băng tải", "G", BigDecimal.ONE, "X", "X")).contains("BK");
        assertThat(SeamGroupExcavatorKeys.deriveSuffixes("Băng tải đá", "G", BigDecimal.ONE, "X", "X")).doesNotContain("BK");
        assertThat(SeamGroupExcavatorKeys.deriveSuffixes("Khe Chàm.", "G", BigDecimal.ONE, "X", "X")).doesNotContain("BK");
    }
}
