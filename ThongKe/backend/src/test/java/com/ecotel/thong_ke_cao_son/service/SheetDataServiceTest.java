package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class SheetDataServiceTest {

    private static SheetDataService.Line line(int day, String unit, String product, Long loading, String excavator, double trips, double m3, double tkm) {
        BigDecimal[] s = new BigDecimal[SheetDataService.MEASURES.size()];
        s[0] = BigDecimal.valueOf(trips);
        s[1] = BigDecimal.valueOf(m3);
        s[3] = BigDecimal.valueOf(tkm);
        return new SheetDataService.Line(LocalDate.of(2026, 9, day), unit, product, ProductionPivotService.classLabel(product), loading, 7L, 3L, 5L, excavator, s);
    }

    private static final List<SheetDataService.Line> LINES = List.of(
            line(1, "VT1", "Dat_SX", 10L, "P10.", 5, 100, 1000),
            line(1, "VT1", "Than_SX", 10L, "P24.", 2, 40, 300),
            line(1, "VT3", "Dat_SX", 11L, "P10.", 4, 80, 900),
            line(2, "VT1", "Dat_SX", 10L, "P10.", 1, 20, 150));

    private static SheetDataService.Source src(String id, String measure, SheetDataService.Filters f) {
        return new SheetDataService.Source(id, measure, f);
    }

    private static SheetDataService.Filters f(List<String> units, List<String> classes, List<Long> loading, List<String> exc) {
        return new SheetDataService.Filters(units, classes, null, loading, null, null, null, exc);
    }

    @Test
    void congTheoNgayVaLocTheoTungChieu() {
        var out = SheetDataService.aggregate(LINES, List.of(
                src("all", "totalM3", null),
                src("vt1dat", "totalM3", f(List.of("VT1"), List.of("Đất"), null, null)),
                src("than", "trips", f(null, List.of("Than"), null, null)),
                src("noi11", "totalTkm", f(null, null, List.of(11L), null)),
                src("p10", "trips", f(null, null, null, List.of("P10.")))));
        assertEquals(0, new BigDecimal("220").compareTo(out.get("all").get(1)));
        assertEquals(0, new BigDecimal("20").compareTo(out.get("all").get(2)));
        assertEquals(0, new BigDecimal("100").compareTo(out.get("vt1dat").get(1)));
        assertEquals(0, new BigDecimal("2").compareTo(out.get("than").get(1)));
        assertFalse(out.get("than").containsKey(2));
        assertEquals(0, new BigDecimal("900").compareTo(out.get("noi11").get(1)));
        assertEquals(0, new BigDecimal("10").compareTo(out.get("p10").get(1) .add(out.get("p10").get(2))));
    }

    @Test
    void bangMeasureLaThiTuChoi() {
        assertThrows(BadRequestException.class, () -> SheetDataService.aggregate(LINES, List.of(src("x", "linhTinh", null))));
    }

    @Test
    void chieuThieuGiaTriChiQuaKhiKhongLoc() {
        var l = line(1, null, "Dat_SX", 10L, null, 1, 1, 1);
        assertTrue(SheetDataService.matches(f(null, null, null, null), l));
        assertFalse(SheetDataService.matches(f(List.of("VT1"), null, null, null), l));
    }

    @Test
    void tuyChonBoLocLayGiaTriCoTrongThang() {
        var o = SheetDataService.optionsOf(LINES);
        assertEquals(List.of("VT1", "VT3"), o.units());
        assertEquals(List.of("Dat_SX", "Than_SX"), o.products());
        assertEquals(List.of("P10.", "P24."), o.excavators());
    }

    @Test
    void truyVanLayKetQuaMoiNhatVaBoChuyenNhap() {
        assertTrue(SheetDataService.SQL.contains("DISTINCT ON (transport_trip_id)"));
        assertTrue(SheetDataService.SQL.contains("t.status <> 'DRAFT'"));
        assertEquals(Map.of(), Map.of());
    }
}
