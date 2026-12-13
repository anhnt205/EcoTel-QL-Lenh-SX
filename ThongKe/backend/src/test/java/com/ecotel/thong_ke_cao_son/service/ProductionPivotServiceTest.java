package com.ecotel.thong_ke_cao_son.service;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ProductionPivotServiceTest {

    @Test
    void phanLoaiTheoChuDauSanPhamNghiemThu() {
        assertEquals("Đất", ProductionPivotService.classLabel("Dat_SX"));
        assertEquals("Đất", ProductionPivotService.classLabel("SPNT_CN"));
        assertEquals("Than", ProductionPivotService.classLabel("Than_SX"));
        assertEquals("Than", ProductionPivotService.classLabel(null));
    }

    @Test
    void truyVanChiTieuGopTheoDonViXucVaPxvtVaBoChuyenNhap() {
        String sql = ProductionPivotService.TARGET_SQL;
        assertTrue(sql.contains("DISTINCT ON (transport_trip_id)"));
        assertTrue(sql.contains("t.status <> 'DRAFT'"));
        assertTrue(sql.contains("JOIN departments ed ON ed.id = ex.department_id") || sql.contains("LEFT JOIN departments ed ON ed.id = ex.department_id"));
        assertTrue(sql.contains("LEFT JOIN departments vd ON vd.id = v.department_id"));
    }

    @Test
    void truyVanChiTieuChiGopThemTruongDuocXinVaBoTruongLa() {
        assertTrue(!ProductionPivotService.TARGET_SQL.contains("vehicle_number"));
        String sql = ProductionPivotService.targetSql(java.util.List.of("vehicle", "rainy", "khong-co"));
        assertTrue(sql.contains("AS d_vehicle"));
        assertTrue(sql.contains("AS d_rainy"));
        assertTrue(sql.contains("GROUP BY ed.code, vd.code, pr.acceptance_product, lp.name, up.name, ea.code, ct.code, COALESCE(v.vehicle_number, ''), CASE WHEN t.rainy_day"));
        assertTrue(!sql.contains("khong-co"));
    }

    @Test
    void danhSachDonViLayTuBangPhongBan() {
        assertTrue(ProductionPivotService.UNITS_SQL.contains("FROM departments"));
    }

    @Test
    void truyVanLayKetQuaMoiNhatMoiChuyenVaBoChuyenNhap() {
        String sql = ProductionPivotService.SQL;
        assertTrue(sql.contains("DISTINCT ON (transport_trip_id)"));
        assertTrue(sql.contains("t.status <> 'DRAFT'"));
        assertTrue(sql.contains("production_date BETWEEN :from AND :to"));
        // Tổng NLĐM hiện hành_Ngthu = NLĐM hiện hành × (Tkm trắc địa / Tkm thống kê), Tkm = 0 → tỷ lệ 1
        assertTrue(sql.contains("COALESCE(pr.survey_tkm / NULLIF(pr.total_tkm, 0), 1)"));
    }
}
