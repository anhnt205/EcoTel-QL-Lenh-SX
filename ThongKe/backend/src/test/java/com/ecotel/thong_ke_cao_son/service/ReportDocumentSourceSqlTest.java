package com.ecotel.thong_ke_cao_son.service;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

/** Nguồn số liệu báo cáo Băng tải: người dùng chọn Chủng loại hàng / Nơi dỡ tải thì SQL lọc đúng theo đó, không chọn thì như cũ. */
class ReportDocumentSourceSqlTest {

    @Test
    void macDinhLaDaBunKeVaMoiNoiDoTai() {
        String sql = ReportDocumentService.tripIdsSql(false, false);
        assertTrue(sql.contains("lower(ct.code) = :cargo"));
        assertFalse(sql.contains(":cargoIds"));
        assertFalse(sql.contains(":unloadingIds"));
        assertTrue(sql.contains("lp.name"), "vẫn giữ Nơi nhận tải = Băng tải");
    }

    @Test
    void chonChungLoaiHangThiBoMacDinhDaBunKe() {
        String sql = ReportDocumentService.tripIdsSql(true, false);
        assertTrue(sql.contains("t.cargo_type_id IN (:cargoIds)"));
        assertFalse(sql.contains("lower(ct.code) = :cargo"));
    }

    @Test
    void chonNoiDoTaiThiLocTheoNoiDo() {
        String sql = ReportDocumentService.tripIdsSql(false, true);
        assertTrue(sql.contains("t.unloading_point_id IN (:unloadingIds)"));
        assertTrue(sql.contains("lower(ct.code) = :cargo"));
    }
}
