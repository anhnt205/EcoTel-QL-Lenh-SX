package com.ecotel.thong_ke_cao_son.service;

import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class PivotBuilderServiceTest {

    private static PivotBuilderService.Dim dim(String id) {
        return PivotBuilderService.DIMS.stream().filter(d -> d.id().equals(id)).findFirst().orElseThrow();
    }

    private static PivotBuilderService.Measure measure(String id) {
        return PivotBuilderService.MEASURES.stream().filter(m -> m.id().equals(id)).findFirst().orElseThrow();
    }

    @Test
    void gomTheoTruongHangLocBangInVaCongCotSo() {
        Map<PivotBuilderService.Dim, Integer> filters = new LinkedHashMap<>();
        filters.put(dim("cargoType"), 0);
        String sql = PivotBuilderService.buildSql(List.of(dim("excavator"), dim("vehicle")), filters, List.of(measure("tripCount"), measure("totalM3")));
        assertTrue(sql.contains("COALESCE(ex.code, '') AS k0"));
        assertTrue(sql.contains("COALESCE(v.code, '') AS k1"));
        assertTrue(sql.contains("SUM(t.trip_count) AS m0"));
        assertTrue(sql.contains("SUM(pr.total_m3) AS m1"));
        assertTrue(sql.contains("COALESCE(ct.name, '') IN (:f0)"));
        assertTrue(sql.contains("GROUP BY 1, 2"));
        // 2026-12-23: sắp theo số tự nhiên từng trường (Ngày 1, 2, …, 10 — không phải 1, 10, 11, …, 2)
        assertTrue(sql.contains("ORDER BY " + PivotBuilderService.naturalOrder("q.k0") + ", " + PivotBuilderService.naturalOrder("q.k1")));
        assertTrue(sql.contains("DISTINCT ON (transport_trip_id)"));
        assertTrue(sql.contains("t.status <> 'DRAFT'"));
        assertTrue(sql.endsWith("LIMIT " + (PivotBuilderService.MAX_LINES + 1)));
    }

    @Test
    void vuotMayXucSoVoiDinhMucTheoChungLoaiVaHangMay() {
        Map<PivotBuilderService.Dim, Integer> filters = new LinkedHashMap<>();
        filters.put(dim("excavatorUnit"), 0);
        String sql = PivotBuilderService.buildOverSql(measure("totalM3"), filters);
        assertTrue(sql.contains("LEFT JOIN excavator_types et ON et.id = ex.excavator_type_id"));
        assertTrue(sql.contains("WHERE ex.id IS NOT NULL AND COALESCE(ed.name, '') IN (:f0)"));
        assertTrue(sql.contains("SUM(pr.total_m3) AS m3"));
        // định mức 966 theo hạng máy A / B / C* và theo THÁNG của ngày sản xuất (danh mục lưu ngày đầu tháng)
        assertTrue(sql.contains("WHEN q.k2 = 'A' THEN ep.productivity_a WHEN q.k2 = 'B' THEN ep.productivity_b WHEN q.k2 LIKE 'C%' THEN ep.productivity_c"));
        assertTrue(sql.contains("date_trunc('month', q.d)::date BETWEEN ep.effective_from AND ep.effective_to"));
        assertTrue(sql.endsWith("LIMIT " + (PivotBuilderService.MAX_LINES + 1)));
    }

    @Test
    void oChonGiaTriDuocThuHepTheoCacBoLocKhac() {
        Map<PivotBuilderService.Dim, Integer> filters = new LinkedHashMap<>();
        filters.put(dim("excavator"), 0);
        String sql = PivotBuilderService.buildValuesSql(dim("cargoType"), filters);
        assertTrue(sql.contains("SELECT DISTINCT COALESCE(ct.name, '') AS v"));
        assertTrue(sql.contains("ORDER BY " + PivotBuilderService.naturalOrder("q.v")));
        assertTrue(sql.contains("COALESCE(ex.code, '') IN (:f0)"));
        assertFalse(PivotBuilderService.buildValuesSql(dim("cargoType"), Map.of()).contains(" IN (:f"));
    }

    @Test
    void khongChonHangThiKhongGomVaKhongLoc() {
        String sql = PivotBuilderService.buildSql(List.of(), Map.of(), List.of(measure("totalTon")));
        assertFalse(sql.contains("GROUP BY"));
        assertFalse(sql.contains(" IN (:f"));
    }

    @Test
    void truongSoatCDCoMat() {
        // biểu Soát CĐ (2026-12-17): nâng tải toàn tuyến + chênh cao thanh toán nhiên liệu (công thức FuelCalculator) là trường gom dòng
        var ids = PivotBuilderService.DIMS.stream().map(PivotBuilderService.Dim::id).toList();
        assertTrue(ids.containsAll(List.of("routeKm", "routeLiftM", "fuelPaymentLift", "loadFloor", "unloadFloor", "shift")));
        var pay = PivotBuilderService.DIMS.stream().filter(d -> d.id().equals("fuelPaymentLift")).findFirst().orElseThrow();
        assertTrue(pay.sql().contains("t.local_slope_m") && pay.sql().contains("t.total_route_distance_km"));
    }

    @Test
    void moiIdLaMotKhoaDuyNhatVaMoiCotSoLaPhepCong() {
        assertEquals(PivotBuilderService.DIMS.size(), PivotBuilderService.DIMS.stream().map(PivotBuilderService.Dim::id).distinct().count());
        assertEquals(PivotBuilderService.MEASURES.size(), PivotBuilderService.MEASURES.stream().map(PivotBuilderService.Measure::id).distinct().count());
        assertTrue(PivotBuilderService.MEASURES.stream().allMatch(m -> m.sql().startsWith("SUM(")));
        assertTrue(PivotBuilderService.DIMS.stream().noneMatch(d -> d.sql().contains(";")));
    }

    @Test
    void cot4a5aXepTheoMaDanhMucKhongTheoTen() {
        // đổi Tên mục CLH trong danh mục (vd "PCMB" -> tên đầy đủ) không được làm đổi giá trị cột 4a / 5a
        String sql = PivotBuilderService.buildSql(List.of(dim("clh4a"), dim("clh5a")), Map.of(), List.of(measure("totalTon")));
        assertTrue(sql.contains("m4.code") && sql.contains("m5.code"));
        assertFalse(sql.contains("m4.name") || sql.contains("m5.name"));
    }
}
