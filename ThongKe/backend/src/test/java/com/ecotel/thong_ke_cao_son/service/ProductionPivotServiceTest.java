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
    void truyVanLayKetQuaMoiNhatMoiChuyenVaBoChuyenNhap() {
        String sql = ProductionPivotService.SQL;
        assertTrue(sql.contains("DISTINCT ON (transport_trip_id)"));
        assertTrue(sql.contains("t.status <> 'DRAFT'"));
        assertTrue(sql.contains("production_date BETWEEN :from AND :to"));
        // Tổng NLĐM hiện hành_Ngthu = NLĐM hiện hành × (Tkm trắc địa / Tkm thống kê), Tkm = 0 → tỷ lệ 1
        assertTrue(sql.contains("COALESCE(pr.survey_tkm / NULLIF(pr.total_tkm, 0), 1)"));
    }
}
