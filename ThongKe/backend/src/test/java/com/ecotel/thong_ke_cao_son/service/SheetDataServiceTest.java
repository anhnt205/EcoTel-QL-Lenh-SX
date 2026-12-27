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
        return new SheetDataService.Line(LocalDate.of(2026, 9, day), unit, product, ProductionPivotService.classLabel(product), loading, 7L, 3L, 5L, excavator, s, unit == null ? null : "CTKT" + (unit.endsWith("1") ? "1" : "3"), product != null && product.equals("Dat_CN") ? "Nomin.CN" : "Nomin", loading != null && loading == 10L ? "10.ĐCS.PA" : "11.NCS", null, null);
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
        return new SheetDataService.Filters(units, classes, null, loading, null, null, null, exc, null, null, null, null, null, null, null, null, null);
    }

    @Test
    void soNhapLieuDonViTachTheoMayVaNhomViec() { // 2026-12-23 biểu NTNL CKCĐ: giờ theo nhóm việc ("classes") của từng máy, máy "D8R.3" = "D8R.3"
        BigDecimal[] a = new BigDecimal[SheetDataService.MEASURES.size()];
        a[SheetDataService.MEASURES.indexOf("ckHours")] = BigDecimal.valueOf(18.5);
        BigDecimal[] b = new BigDecimal[SheetDataService.MEASURES.size()];
        b[SheetDataService.MEASURES.indexOf("ckHours")] = BigDecimal.valueOf(69.5);
        var bai = new SheetDataService.Line(LocalDate.of(2026, 11, 2), null, null, "baiThai", null, null, null, null, "D8R.3", a, "CKCĐ", null, null, null, null);
        var coi = new SheetDataService.Line(LocalDate.of(2026, 11, 2), null, null, "coiCap", null, null, null, null, "D8R.3", b, "CKCĐ", null, null, null, null);
        var trip = line(2, "VT1", "Dat_SX", 10L, "D8R.3", 5, 100, 1000); // chuyến không có số giờ Cơ khí → không cộng
        var filters = new SheetDataService.Filters(null, List.of("baiThai"), null, null, null, null, null, null, List.of("CKCĐ"), null, null, null, null, null, null, null, null);
        var out = SheetDataService.aggregate(List.of(bai, coi, trip), List.of(new SheetDataService.Source("ck-c", "ckHours", filters, true)));
        assertEquals(0, new BigDecimal("18.5").compareTo(out.get("ck-c").get(2)));
        assertEquals(0, new BigDecimal("18.5").compareTo(out.get("ck-c|CKCĐ|D8R.3").get(2)));
        assertTrue(SheetDataService.MEASURES.indexOf("ckFactor") >= SheetDataService.TRIP_MEASURES);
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
    void locTheoDonViMayXucVaDuoiChungLoaiHang() {
        var lines = List.of(
                line(1, "VT1", "Dat_SX", 10L, "P10.", 5, 100, 1000),
                line(1, "VT3", "Dat_CN", 10L, "P10.", 2, 40, 300),
                line(2, "VT3", "Dat_CN", 11L, "P10.", 1, 10, 50));
        var kt1 = new SheetDataService.Filters(null, null, List.of("Dat_SX"), null, null, null, null, null, List.of("CTKT1"), null, null, null, null, null, null, null, null);
        var cn = new SheetDataService.Filters(null, null, List.of("Dat_CN"), null, null, null, null, null, List.of("CTKT3"), "cn", null, null, null, null, null, null, null);
        var none = new SheetDataService.Filters(null, null, null, null, null, null, null, null, null, "XX", null, null, null, null, null, null, null);
        var out = SheetDataService.aggregate(lines, List.of(src("kt1", "totalM3", kt1), src("cn", "totalM3", cn), src("none", "totalM3", none)));
        assertEquals(0, new BigDecimal("100").compareTo(out.get("kt1").get(1)));
        assertEquals(0, new BigDecimal("40").compareTo(out.get("cn").get(1)));
        assertEquals(0, new BigDecimal("10").compareTo(out.get("cn").get(2)));
        assertTrue(out.get("none").isEmpty());
        assertTrue(SheetDataService.suffixOk(null, null));
        assertFalse(SheetDataService.suffixOk("CN", null));
        assertTrue(SheetDataService.suffixOk(" cn ", "NKSXLĐ_CN"));
        assertFalse(SheetDataService.suffixOk("CN", "DBTron.CN.PA"));
        assertEquals(List.of("CTKT1", "CTKT3"), SheetDataService.optionsOf(lines).excavatorUnits());
        var pa = new SheetDataService.Filters(null, null, null, null, null, null, null, null, null, null, ".pa", null, null, null, null, null, null);
        assertEquals(0, new BigDecimal("140").compareTo(SheetDataService.aggregate(lines, List.of(src("pa", "totalM3", pa))).get("pa").get(1)));
        assertTrue(SheetDataService.containsOk(null, null));
        assertFalse(SheetDataService.containsOk(".PA", null));
    }

    @Test
    void tachTheoDonViVaMayXuc() { // 2026-12-23 PA: cột tự sinh theo đơn vị × máy xúc có số trong tháng; "P19." = "P19"
        var a = new SheetDataService.Line(LocalDate.of(2026, 9, 1), "VT3", "Dat_SX", "Đất", 10L, 7L, 3L, 5L, "P19.", sums(30), "CTKT3", "DatPA", "10.ĐCS.PA", null, null);
        var b = new SheetDataService.Line(LocalDate.of(2026, 9, 2), "VT3", "Dat_SX", "Đất", 10L, 7L, 3L, 5L, "P19", sums(5), "CTKT3", "DatPA", "10.ĐCS.PA", null, null);
        var c = new SheetDataService.Line(LocalDate.of(2026, 9, 2), "VT3", "Dat_SX", "Đất", 10L, 7L, 3L, 5L, "P17", sums(7), "CTKT1", "DatPA", "11.ĐCS.PA", null, null);
        var f = new SheetDataService.Filters(null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, ".PA");
        var out = SheetDataService.aggregate(List.of(a, b, c), List.of(new SheetDataService.Source("pa", "totalM3", f, true)));
        assertEquals(0, new BigDecimal("30").compareTo(out.get("pa|CTKT3|P19").get(1)));
        assertEquals(0, new BigDecimal("5").compareTo(out.get("pa|CTKT3|P19").get(2)));
        assertEquals(0, new BigDecimal("7").compareTo(out.get("pa|CTKT1|P17").get(2)));
        assertEquals(0, new BigDecimal("12").compareTo(out.get("pa").get(2)));
        assertEquals(3, out.size()); // "pa" + 2 cặp đơn vị × máy
    }

    @Test
    void locTheoMaNoiDoTai() { // 2026-12-23 Vận chuyển nội bộ: "Tr.đó đổ Băng tải" = nơi dỡ tải mã "Băng tải." (không phân biệt hoa thường)
        var bt = new SheetDataService.Line(LocalDate.of(2026, 12, 1), "PXVT1", "Dat_SX", "Đất", 10L, 59L, 3L, 5L, "P19.", sums(21829), "CTKT3", "Nomin.", "10.ĐCS", null, null, "Băng tải.");
        var kc = new SheetDataService.Line(LocalDate.of(2026, 12, 1), "PXVT1", "Dat_SX", "Đất", 10L, 73L, 3L, 5L, "P19.", sums(4168), "CTKT3", "Nomin.", "10.ĐCS", null, null, "Khe Chàm.");
        var f = new SheetDataService.Filters(List.of("PXVT1"), null, List.of("Dat_SX"), null, null, null, null, null, null, null, null, null, null, null, null, null, null, List.of("băng tải."));
        var out = SheetDataService.aggregate(List.of(bt, kc), List.of(new SheetDataService.Source("bt", "totalM3", f)));
        assertEquals(0, new BigDecimal("21829").compareTo(out.get("bt").get(1)));
    }

    @Test
    void locViaCoDuoiPaKhongLayViaBun() { // 2026-12-22 PA: nhóm vỉa có đuôi PA — 10.ĐCS.PA lấy, 10.ĐCS.PA.BUN bỏ
        var pa = new SheetDataService.Line(LocalDate.of(2026, 9, 1), "VT3", "Dat_SX", "Đất", 10L, 7L, 3L, 5L, "P19.", sums(30), "CTKT3", "DatPA", "10.ĐCS.PA", null, null);
        var bun = new SheetDataService.Line(LocalDate.of(2026, 9, 1), "VT3", "Dat_SX", "Đất", 10L, 7L, 3L, 5L, "P19.", sums(5), "CTKT3", "DatPA", "10.ĐCS.PA.BUN", null, null);
        var f = new SheetDataService.Filters(null, null, null, null, null, null, null, List.of("P19", "P19."), List.of("CTKT3"), null, null, null, null, null, null, null, ".pa");
        var out = SheetDataService.aggregate(List.of(pa, bun), List.of(src("pa", "totalM3", f)));
        assertEquals(0, new BigDecimal("30").compareTo(out.get("pa").get(1)), "vỉa bùn .PA.BUN không tính vào PA");
    }

    @Test
    void locChungLoaiHangCoChuCnOBatKyDau() { // 2026-12-22 báo cáo PA: Đất CN = chủng loại hàng "có chữ cn"
        var withCn = new SheetDataService.Line(LocalDate.of(2026, 9, 1), "VT3", "Dat_CN", "Đất", 10L, 7L, 3L, 5L, "P10.", sums(30), "CTKT3", "Nomin.CN.PA", "10.ĐCS.PA", null, null);
        var plain = new SheetDataService.Line(LocalDate.of(2026, 9, 1), "VT3", "Dat_CN", "Đất", 10L, 7L, 3L, 5L, "P10.", sums(5), "CTKT3", "Nomin", "10.ĐCS.PA", null, null);
        var cn = new SheetDataService.Filters(null, null, List.of("Dat_CN"), null, null, null, null, null, null, null, null, null, null, null, null, "cn", null);
        var out = SheetDataService.aggregate(List.of(withCn, plain), List.of(src("cn", "totalM3", cn)));
        assertEquals(0, new BigDecimal("30").compareTo(out.get("cn").get(1)), "mã có CN ở giữa vẫn lấy, mã không có CN bỏ");
    }

    private static BigDecimal[] sums(double m3) {
        BigDecimal[] s = new BigDecimal[SheetDataService.MEASURES.size()];
        s[0] = BigDecimal.ONE;
        s[1] = BigDecimal.valueOf(m3);
        return s;
    }

    @Test
    void locTheoMaChungLoaiHangLayVaLoai() {
        assertTrue(SheetDataService.codeIn(null, "DBTron", true));
        assertTrue(SheetDataService.codeIn(List.of("DBTron", "B.TRON"), " b.tron ", true));
        assertFalse(SheetDataService.codeIn(List.of("DBTron"), "Nomin.", true));
        assertFalse(SheetDataService.codeIn(List.of("DBTron"), null, true));
        assertFalse(SheetDataService.codeIn(List.of("DBTron", "B.TRON"), "DBTron", false));
        assertTrue(SheetDataService.codeIn(List.of("DBTron"), "Nomin.", false));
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

    @Test
    void locTheoXeKhongPhanBietTenScania() {
        assertEquals("scan4821", SheetDataService.vehicleKey("S4821"));
        assertEquals("scan4821", SheetDataService.vehicleKey("Scan-4821"));
        assertEquals("scan929", SheetDataService.vehicleKey("Scan-0929"));
        assertEquals("scan929", SheetDataService.vehicleKey("Scan-929"));
        assertTrue(SheetDataService.vehicleOk(List.of("CAT-103"), "cat-103 "));
        assertFalse(SheetDataService.vehicleOk(List.of("CAT-103"), "CAT-106"));
        assertFalse(SheetDataService.vehicleOk(List.of("CAT-103"), null));
        assertTrue(SheetDataService.vehicleOk(null, null));
    }

    @Test
    void soCaXeVaNhienLieuThucTeTinhTheoPhieuTheoXe() {
        var sums = new java.math.BigDecimal[SheetDataService.MEASURES.size()];
        sums[SheetDataService.MEASURES.indexOf("reports")] = new java.math.BigDecimal("2");
        sums[SheetDataService.MEASURES.indexOf("fuelUsed")] = new java.math.BigDecimal("512.5");
        var l = new SheetDataService.Line(LocalDate.of(2026, 11, 3), "PXVT1", null, null, null, null, null, null, null, sums, null, null, null, "CAT-103", null);
        var vehicles = new SheetDataService.Filters(null, null, null, null, null, null, null, null, null, null, null, null, null, List.of("CAT-103"), null, null, null);
        var other = new SheetDataService.Filters(null, null, null, null, null, null, null, null, null, null, null, null, null, List.of("CAT-106"), null, null, null);
        var out = SheetDataService.aggregate(List.of(l), List.of(new SheetDataService.Source("ca", "reports", vehicles), new SheetDataService.Source("nl", "fuelUsed", vehicles), new SheetDataService.Source("khac", "fuelUsed", other)));
        assertEquals(new java.math.BigDecimal("2"), out.get("ca").get(3));
        assertEquals(new java.math.BigDecimal("512.5"), out.get("nl").get(3));
        assertTrue(out.get("khac").isEmpty());
        assertTrue(SheetDataService.REPORT_SQL.contains("transport_reports"));
    }

    @Test
    void nhienLieuMayXucLocTheoMayVaDonViQuanLy() {
        var sums = new java.math.BigDecimal[SheetDataService.MEASURES.size()];
        sums[SheetDataService.MEASURES.indexOf("fuelExcavator")] = new java.math.BigDecimal("300");
        var l = new SheetDataService.Line(LocalDate.of(2026, 12, 5), null, null, null, null, null, null, null, "P9.", sums, "CTKT1", null, null, null, null);
        var ok = new SheetDataService.Filters(null, null, null, null, null, null, null, List.of("P9", "P9."), List.of("CTKT1"), null, null, null, null, null, null, null, null);
        var other = new SheetDataService.Filters(null, null, null, null, null, null, null, List.of("P10", "P10."), List.of("CTKT1"), null, null, null, null, null, null, null, null);
        var out = SheetDataService.aggregate(List.of(l), List.of(new SheetDataService.Source("a", "fuelExcavator", ok), new SheetDataService.Source("b", "fuelExcavator", other)));
        assertEquals(new java.math.BigDecimal("300"), out.get("a").get(5));
        assertTrue(out.get("b").isEmpty());
        // 2026-12-23: NL sử dụng của báo cáo máy xúc trong Thống kê sản lượng (màn Nhiên liệu máy xúc không có dòng nào)
        assertTrue(SheetDataService.FUEL_EXCAVATOR_SQL.contains("excavation_reports"));
        assertTrue(SheetDataService.FUEL_EXCAVATOR_SQL.contains("fuel_used"));
        assertFalse(SheetDataService.FUEL_EXCAVATOR_SQL.contains("NHIEN_LIEU"));
    }

    @Test
    void locChuyenNgayMua() {
        assertTrue(SheetDataService.rainyOk(null, null));
        assertTrue(SheetDataService.rainyOk("", Boolean.TRUE));
        assertTrue(SheetDataService.rainyOk("yes", Boolean.TRUE));
        assertFalse(SheetDataService.rainyOk("yes", Boolean.FALSE));
        assertFalse(SheetDataService.rainyOk("yes", null));
        assertTrue(SheetDataService.rainyOk("no", Boolean.FALSE));
        assertTrue(SheetDataService.rainyOk("no", null));
        assertFalse(SheetDataService.rainyOk("no", Boolean.TRUE));
    }

    /** Ô lọc đổ đủ danh mục (2026-12-23): đơn vị có xe, máy xúc + đơn vị quản lý máy — cả khi tháng chưa có chuyến. */
    @Test
    void oLocDoDuDanhMuc() {
        var data = new SheetDataService.Options(List.of("PXVT1"), List.of("Dat_SX"), List.of("P11."), List.of("CTKT3"));
        var vehicles = List.of(new SheetDataService.CatalogEntry("S4821", "PXVT9"), new SheetDataService.CatalogEntry("X1", null));
        var excavators = List.of(new SheetDataService.CatalogEntry("E10.", "CTKT2"), new SheetDataService.CatalogEntry("P11.", "CTKT3"), new SheetDataService.CatalogEntry("P9.", "CTKT1"));
        var o = SheetDataService.withCatalog(data, vehicles, excavators);
        assertEquals(List.of("PXVT1", "PXVT9"), o.units());
        assertEquals(List.of("E10.", "P11.", "P9."), o.excavators());
        assertEquals(List.of("CTKT1", "CTKT2", "CTKT3"), o.excavatorUnits());
        assertEquals(List.of("Dat_SX"), o.products());
        assertEquals(Map.of("CTKT1", List.of("P9"), "CTKT2", List.of("E10"), "CTKT3", List.of("P11")), SheetDataService.machineCatalog(excavators));
    }

    /** Biên bản nghiệm thu nhiên liệu từng xe (2026-12-27): tách số theo xe, khoá "id|PXVT1|CAT-106"; bốn chỉ tiêu nhiên liệu nghiệm thu nằm sau các chỉ tiêu cũ. */
    @Test
    void tachSoTheoXeVaChiTieuNhienLieuNghiemThu() {
        BigDecimal[] a = new BigDecimal[SheetDataService.MEASURES.size()];
        a[SheetDataService.MEASURES.indexOf("fuelQdSurvey")] = new BigDecimal("100.5");
        BigDecimal[] b = new BigDecimal[SheetDataService.MEASURES.size()];
        b[SheetDataService.MEASURES.indexOf("fuelQdSurvey")] = new BigDecimal("40");
        var x = new SheetDataService.Line(LocalDate.of(2026, 11, 2), "PXVT1", "Dat_SX", "Đất", null, null, null, null, "P1.", a, "CTKT1", null, null, "CAT-106", null);
        var y = new SheetDataService.Line(LocalDate.of(2026, 11, 3), "PXVT1", "Dat_SX", "Đất", null, null, null, null, "P1.", b, "CTKT1", null, null, "CAT-107", null);
        var f = new SheetDataService.Filters(List.of("PXVT1"), null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null);
        var out = SheetDataService.aggregate(List.of(x, y), List.of(new SheetDataService.Source("eb", "fuelQdSurvey", f, null, "vehicle")));
        assertEquals(0, new BigDecimal("140.5").compareTo(out.get("eb").values().stream().reduce(BigDecimal.ZERO, BigDecimal::add)));
        assertEquals(0, new BigDecimal("100.5").compareTo(out.get("eb|PXVT1|CAT-106").get(2)));
        assertEquals(0, new BigDecimal("40").compareTo(out.get("eb|PXVT1|CAT-107").get(3)));
        assertTrue(SheetDataService.MEASURES.indexOf("fuelQd") > SheetDataService.MEASURES.indexOf("ckFactor"));
        assertEquals(List.of("fuelQd", "fuelQdSurvey", "fuelCurSurvey", "fuelInitial"), SheetDataService.TRIP_FUEL_MEASURES);
    }
}
