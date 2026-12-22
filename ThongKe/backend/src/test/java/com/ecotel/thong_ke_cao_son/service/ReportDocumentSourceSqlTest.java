package com.ecotel.thong_ke_cao_son.service;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

/** Nguồn số liệu báo cáo Băng tải: người dùng chọn Chủng loại hàng / Nơi dỡ tải thì SQL lọc đúng theo đó, không chọn thì như cũ. */
class ReportDocumentSourceSqlTest {

    @Test
    void macDinhLaDaBunKeVaMoiNoiDoTai() {
        String sql = ReportDocumentService.tripIdsSql(false, false, false, false);
        assertTrue(sql.contains("lower(ct.code) = :cargo"));
        assertFalse(sql.contains(":cargoIds"));
        assertFalse(sql.contains(":loadingIds"));
        assertFalse(sql.contains(":unloadingIds"));
        assertFalse(sql.contains(":areaIds"));
        assertTrue(sql.contains("= :loading"), "mặc định Nơi nhận tải = Băng tải");
    }

    @Test
    void chonChungLoaiHangThiBoMacDinhDaBunKe() {
        String sql = ReportDocumentService.tripIdsSql(true, false, false, false);
        assertTrue(sql.contains("t.cargo_type_id IN (:cargoIds)"));
        assertFalse(sql.contains("lower(ct.code) = :cargo"));
    }

    @Test
    void chonNoiNhanTaiThiBoMacDinhBangTai() {
        String sql = ReportDocumentService.tripIdsSql(false, true, false, false);
        assertTrue(sql.contains("t.loading_point_id IN (:loadingIds)"));
        assertFalse(sql.contains("= :loading"));
    }

    @Test
    void chonKhuVucXucThiLocTheoKhuVuc() {
        String sql = ReportDocumentService.tripIdsSql(false, false, false, true);
        assertTrue(sql.contains("t.excavation_area_id IN (:areaIds)"));
    }

    @Test
    void nhanRaNoiNhanTaiMacDinhBangTen() {
        assertTrue(ReportDocumentService.isDefaultLoading(" Băng tải. "));
        assertTrue(ReportDocumentService.isDefaultLoading("BĂNG TẢI"));
        assertFalse(ReportDocumentService.isDefaultLoading("Băng tải 2"));
        assertFalse(ReportDocumentService.isDefaultLoading(null));
    }

    @Test
    void chonNoiDoTaiThiLocTheoNoiDo() {
        String sql = ReportDocumentService.tripIdsSql(false, false, true, false);
        assertTrue(sql.contains("t.unloading_point_id IN (:unloadingIds)"));
        assertTrue(sql.contains("lower(ct.code) = :cargo"));
    }

    @Test
    void bieu01MacDinhNoiDoTaiBangTaiMoiChungLoaiMoiNoiNhan() { // 2026-12-22: "biểu 01 … mặc định nơi dỡ tải là Băng tải"
        String sql = ReportDocumentService.intoBunkerTripIdsSql(false, false, false, false);
        assertTrue(sql.contains("FROM unloading_points up WHERE lower(rtrim(trim(up.name), '. ')) = :loading"));
        assertFalse(sql.contains("lower(ct.code) = :cargo"), "mọi chủng loại hàng");
        assertFalse(sql.contains("lower(rtrim(trim(lp.name)"), "mọi nơi nhận tải");
        String picked = ReportDocumentService.intoBunkerTripIdsSql(true, true, true, false);
        assertTrue(picked.contains("t.unloading_point_id IN (:unloadingIds)"));
        assertFalse(picked.contains("FROM unloading_points up"));
        assertTrue(picked.contains("t.cargo_type_id IN (:cargoIds)") && picked.contains("t.loading_point_id IN (:loadingIds)"));
    }
}
