package com.ecotel.thong_ke_cao_son.excel;

import com.ecotel.thong_ke_cao_son.excel.ExcelCatalogDropdowns.Item;
import com.ecotel.thong_ke_cao_son.excel.ExcelMetricsTables.DensityRow;
import com.ecotel.thong_ke_cao_son.excel.ExcelMetricsTables.ModelRow;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.io.ByteArrayInputStream;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * 2026-12-09 (chủ dự án: "tỷ trọng mô hình m3, tấn không nhảy theo" → "thử xem có nặng hơn nhiều không"): cột Mô hình / Tỷ trọng /
 * Tổng m3 / Tổng tấn của file Khai thác là công thức tra 2 sheet ẩn. Mở file thật, gõ vài dòng rồi để POI tính — kết quả phải khớp
 * ExcavationTripMetricsService (làm tròn Than/Đất, Roda, Trừ vơi, khu vực cụ thể thắng "mọi khu vực").
 */
class ExcavationFormulaColumnsTest {

    private static final int Y = 0, MO = 1, D = 2, AREA = 5, VEH = 8, TRIPS = 9, LOAD = 10, CARGO = 11, DED = 12, KIND = 14,
            MODEL = 15, DENS = 16, M3 = 17, TON = 18;

    private static ExcelCatalogSource catalogs() {
        ExcelCatalogSource s = mock(ExcelCatalogSource.class);
        when(s.vehicles()).thenReturn(List.of(new Item("108", "xe 108", List.of("PXVT4", "HD785-7")), new Item("109", "xe 109", List.of("PXVT4", "HD785-7"))));
        when(s.excavationAreas()).thenReturn(List.of(new Item("CS", "Cao Sơn", List.of("CS"))));
        when(s.cargoTypes()).thenReturn(List.of(new Item("Nomin.", "Nomin", List.of("N", "Đất")), new Item("Than1", "Than 1", List.of("T", "Than"))));
        return s;
    }

    private static final LocalDate A = LocalDate.of(2026, 1, 1), B = LocalDate.of(2026, 12, 31);

    private static ExcelMetricsTables tables(int extra) {
        ExcelMetricsTables t = mock(ExcelMetricsTables.class);
        List<ModelRow> m = new ArrayList<>(List.of(
                new ModelRow("Nomin.", "CS", "HD785-7", LocalDate.of(2026, 12, 1), B, new BigDecimal("34.5")),
                new ModelRow("Nomin.", ExcelMetricsTables.ALL_AREAS, "108", A, B, new BigDecimal("30")),
                new ModelRow("Than1", ExcelMetricsTables.ALL_AREAS, "HD785-7", A, B, new BigDecimal("20.04"))));
        for (int i = 0; i < extra; i++) m.add(new ModelRow("X" + (i % 60), "CS", "V" + i, A, B, BigDecimal.ONE));
        when(t.modelRows()).thenReturn(m);
        when(t.densityRows()).thenReturn(List.of(
                new DensityRow("Than1", ExcelMetricsTables.ALL_AREAS, A, B, new BigDecimal("1.3")),
                new DensityRow("Nomin.", "CS", A, B, new BigDecimal("2.617"))));
        return t;
    }

    private static void put(Sheet sh, int row, int col, Object v) {
        Row r = sh.getRow(row) != null ? sh.getRow(row) : sh.createRow(row);
        Cell c = r.getCell(col) != null ? r.getCell(col) : r.createCell(col);
        if (v instanceof Number n) c.setCellValue(n.doubleValue());
        else c.setCellValue(String.valueOf(v));
    }

    private static void trip(Sheet sh, int row, String veh, double trips, String load, String cargo, Double ded) {
        put(sh, row, Y, 2026);
        put(sh, row, MO, 12);
        put(sh, row, D, 8);
        put(sh, row, AREA, "CS");
        put(sh, row, VEH, veh);
        put(sh, row, TRIPS, trips);
        put(sh, row, LOAD, load);
        put(sh, row, CARGO, cargo);
        if (ded != null) put(sh, row, DED, ded);
    }

    @Test
    void formulasComputeLikeServer() throws Exception {
        ExcavationReportExcelExporter ex = new ExcavationReportExcelExporter(catalogs());
        ReflectionTestUtils.setField(ex, "tables", tables(0));
        byte[] bytes = ex.export(List.of());
        try (Workbook wb = new XSSFWorkbook(new ByteArrayInputStream(bytes))) {
            Sheet sh = wb.getSheetAt(0);
            trip(sh, 1, "108", 11, "Đủ tải", "Nomin.", 5.0);            // Đất: (mọi khu vực, số xe 108) = 30 → 30×11−5
            trip(sh, 2, "109", 10, "Roda(2/3T)", "Nomin.", null);        // Đất: (CS, chủng loại xe) 34,5 × 2/3
            trip(sh, 3, "108", 11, "Đủ tải", "Than1", null);             // Than: (mọi khu vực, chủng loại xe) 20,04→20,0; × 1,3
            FormulaEvaluator ev = wb.getCreationHelper().createFormulaEvaluator();
            ev.evaluateAll();
            assertEquals(30.0, num(sh, 1, MODEL), 1e-9);
            assertEquals(2.617, num(sh, 1, DENS), 1e-9);
            assertEquals(325.0, num(sh, 1, M3), 1e-9);
            assertEquals("", str(sh, 1, TON));
            assertEquals(23.0, num(sh, 2, MODEL), 1e-9);
            assertEquals(230.0, num(sh, 2, M3), 1e-9);
            assertEquals(20.0, num(sh, 3, MODEL), 1e-9);
            assertEquals(1.3, num(sh, 3, DENS), 1e-9);
            assertEquals(286.0, num(sh, 3, TON), 1e-9);
            assertEquals("", str(sh, 3, M3));
            // dòng trống phía dưới → trống
            assertEquals("", str(sh, 50, MODEL));
        }
    }

    @Test
    void sizeWithManyRows() throws Exception {
        long t0 = System.currentTimeMillis();
        ExcavationReportExcelExporter ex = new ExcavationReportExcelExporter(catalogs());
        ReflectionTestUtils.setField(ex, "tables", tables(6000));
        byte[] with = ex.export(List.of());
        long t1 = System.currentTimeMillis();
        ReflectionTestUtils.setField(ex, "tables", tables(0));
        byte[] tiny = ex.export(List.of());
        System.out.println("[SIZE] công thức + bảng nhỏ: " + tiny.length / 1024 + " KB");
        byte[] without = new ExcavationReportExcelExporter(catalogs()).export(List.of());
        System.out.println("[SIZE] công thức + bảng 6000 dòng: " + with.length / 1024 + " KB (" + (t1 - t0) + " ms); không công thức: " + without.length / 1024 + " KB");
        assertTrue(with.length > 0);
    }

    private static double num(Sheet sh, int r, int c) {
        return sh.getRow(r).getCell(c).getNumericCellValue();
    }

    private static String str(Sheet sh, int r, int c) {
        Cell cell = sh.getRow(r) == null ? null : sh.getRow(r).getCell(c);
        if (cell == null) return "";
        CellType t = cell.getCellType() == CellType.FORMULA ? cell.getCachedFormulaResultType() : cell.getCellType();
        return t == CellType.STRING ? cell.getStringCellValue() : String.valueOf(cell.getNumericCellValue());
    }
}
