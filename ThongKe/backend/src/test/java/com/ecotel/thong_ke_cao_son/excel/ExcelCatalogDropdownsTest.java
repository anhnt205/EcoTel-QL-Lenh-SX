package com.ecotel.thong_ke_cao_son.excel;

import com.ecotel.thong_ke_cao_son.enums.LoadLevelType;
import com.ecotel.thong_ke_cao_son.excel.ExcelCatalogDropdowns.Item;
import com.ecotel.thong_ke_cao_son.model.*;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.Test;

import java.io.ByteArrayInputStream;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * 2026-12-08 — chủ dự án: "Khi tải xuống excel, cột nào chọn danh mục thì bạn xuất cả danh sách danh mục, đặt là các sheet bên
 * cạnh … các ô nhập excel ở danh sách chuyến sẽ đổ xuống để chọn". Mở lại file thật vừa xuất để kiểm tra.
 */
class ExcelCatalogDropdownsTest {

    private static ExcelCatalogSource catalogs() {
        ExcelCatalogSource s = mock(ExcelCatalogSource.class);
        when(s.shifts()).thenReturn(List.of(new Item(1, "Ca 1"), new Item(2, "Ca 2")));
        when(s.employees()).thenReturn(List.of(new Item("5769", "Lê Văn Thắng")));
        when(s.vehicles()).thenReturn(List.of(new Item("108", "HD785 108"), new Item("96", "HD785 96"), new Item("96", "trùng mã")));
        when(s.excavationAreas()).thenReturn(List.of(new Item("CS", "Cao Sơn")));
        when(s.excavators()).thenReturn(List.of(new Item("P28.", "Máy xúc P28")));
        when(s.receivingPoints()).thenReturn(List.of(new Item("11.ĐCS", "Vỉa 11")));
        when(s.unloadingPoints()).thenReturn(List.of(new Item("BT", "Bãi thải")));
        when(s.cargoTypes()).thenReturn(List.of(new Item("ĐĐLT.VIA", "Đất đá lẫn than vỉa"), new Item("SPNT_UOT.VIA", "Đất đá lẫn than vỉa"),
                new Item(null, "không mã")));
        return s;
    }

    private static TransportReport report() {
        Shift shift = new Shift();
        shift.setName(1);
        User emp = new User();
        emp.setSalaryCode("5769");
        emp.setFullName("Lê Văn Thắng");
        Device vehicle = new Device();
        vehicle.setCode("108");
        Device excavator = new Device();
        excavator.setCode("P28.");
        ExcavationArea area = new ExcavationArea();
        area.setCode("CS");
        area.setName("Cao Sơn");
        ReceivingPoint rp = new ReceivingPoint();
        rp.setCode("11.ĐCS");
        rp.setName("Vỉa 11");
        UnloadingPoint up = new UnloadingPoint();
        up.setCode("BT");
        up.setName("Bãi thải");
        CargoType cargo = new CargoType();
        cargo.setCode("ĐĐLT.VIA");
        cargo.setName("Đất đá lẫn than vỉa");
        LoadLevel ll = new LoadLevel();
        ll.setType(LoadLevelType.FULL_LOAD);

        TransportReport h = new TransportReport();
        h.setReportDate(LocalDate.of(2026, 12, 7));
        h.setShift(shift);
        h.setEmployee(emp);
        h.setVehicle(vehicle);
        TransportReportTrip t = new TransportReportTrip();
        t.setExcavationArea(area);
        t.setExcavator(excavator);
        t.setLoadingPoint(rp);
        t.setUnloadingPoint(up);
        t.setCargoType(cargo);
        t.setTripCount(5);
        t.setLoadLevel(ll);
        h.setTrips(new ArrayList<>(List.of(t)));
        return h;
    }

    @Test
    void transportExportHasCatalogSheetsAndDropdownsByCode() throws Exception {
        byte[] bytes = new TransportReportExcelExporter(catalogs()).export(List.of(report()));

        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(bytes))) {
            List<String> names = new ArrayList<>();
            wb.forEach(s -> names.add(s.getSheetName()));
            assertEquals(List.of("Báo cáo vận tải", "Ca", "Số thẻ lương", "Số xe", "Khu vực xúc", "Máy xúc", "Nơi nhận tải",
                    "Nơi dỡ tải", "Chủng loại hàng", "_ma_da_tai_VT"), names); // sheet ẩn: mã chuyến đã tải (2026-12-09)

            // sheet danh mục: Mã | Tên, trùng mã chỉ giữ một, không mã bị bỏ, xếp tự nhiên (96 trước 108)
            Sheet veh = wb.getSheet("Số xe");
            assertEquals("Mã", veh.getRow(0).getCell(0).getStringCellValue());
            assertEquals("96", veh.getRow(1).getCell(0).getStringCellValue());
            assertEquals("108", veh.getRow(2).getCell(0).getStringCellValue());
            assertNull(veh.getRow(3));
            Sheet cargo = wb.getSheet("Chủng loại hàng");
            assertEquals(2, cargo.getLastRowNum());

            // ô chọn: cột → công thức danh sách trỏ đúng sheet
            XSSFSheet data = wb.getSheet("Báo cáo vận tải");
            Map<Integer, String> lists = data.getDataValidations().stream().collect(Collectors.toMap(
                    v -> v.getRegions().getCellRangeAddress(0).getFirstColumn(),
                    v -> v.getValidationConstraint().getFormula1() != null ? v.getValidationConstraint().getFormula1()
                            : String.join(",", v.getValidationConstraint().getExplicitListValues())));
            assertEquals("'Chủng loại hàng'!$A$2:$A$3", lists.get(TransportReportExcelExporter.COL_CARGO));
            assertEquals("'Số xe'!$A$2:$A$3", lists.get(TransportReportExcelExporter.COL_VEHICLE));
            assertEquals("'Nơi nhận tải'!$A$2:$A$2", lists.get(TransportReportExcelExporter.COL_RECEIVING));
            assertEquals("\"Đủ tải,Roda(2/3T)\"", lists.get(TransportReportExcelExporter.COL_LOAD_LEVEL)); // danh sách cố định
            assertEquals(17, lists.size()); // 9 ô chọn + khóa Mã chuyến + 7 cột tự tính khóa gõ
            // ô chọn phủ cả dòng trống phía dưới để nhập thêm
            assertEquals(1 + ExcelCatalogDropdowns.EXTRA_ROWS, data.getDataValidations().get(0).getRegions().getCellRangeAddress(0).getLastRow());

            // ô danh mục ghi MÃ (không phải tên — tên trùng giữa ĐĐLT.VIA và SPNT_UOT.VIA)
            Row r = data.getRow(1);
            assertEquals("ĐĐLT.VIA", r.getCell(TransportReportExcelExporter.COL_CARGO).getStringCellValue());
            assertEquals("CS", r.getCell(TransportReportExcelExporter.COL_AREA).getStringCellValue());
            assertEquals("11.ĐCS", r.getCell(TransportReportExcelExporter.COL_RECEIVING).getStringCellValue());
            assertEquals("BT", r.getCell(TransportReportExcelExporter.COL_UNLOADING).getStringCellValue());
        }
    }

    @Test
    void sheetNameIsSanitizedAndCodesSortNaturally() {
        assertEquals("A-B-C", ExcelCatalogDropdowns.safeSheetName("A/B?C"));
        assertEquals(31, ExcelCatalogDropdowns.safeSheetName("x".repeat(40)).length());
        assertTrue(ExcelCatalogDropdowns.naturalCompare("96", "100") < 0);
        assertTrue(ExcelCatalogDropdowns.naturalCompare("100", "101A") < 0);
        assertTrue(ExcelCatalogDropdowns.naturalCompare("P10.", "P9.") > 0);
    }

    /** Mở file thật, TÍNH các công thức tự tính: chọn máy xúc thì ĐVQL máy nhảy theo; dòng trống thì để trống. */
    @Test
    void derivedColumnsFollowTheChosenCatalogItem() throws Exception {
        ExcelCatalogSource s = catalogs();
        when(s.excavators()).thenReturn(List.of(new Item("P28.", "Máy xúc P28", List.of("QLTB1"))));
        when(s.vehicles()).thenReturn(List.of(new Item("108", "HD785 108", List.of("VT9", "HD785"))));
        when(s.cargoTypes()).thenReturn(List.of(new Item("ĐĐLT.VIA", "Đất đá", List.of("Nhóm đất", "Đất"))));
        when(s.excavationAreas()).thenReturn(List.of(new Item("CS", "Cao Sơn", List.of("CS")), new Item("KC1", "Khe Chàm 1", List.of("KC"))));
        byte[] bytes = new TransportReportExcelExporter(s).export(List.of(report()));

        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(bytes))) {
            XSSFSheet data = wb.getSheet("Báo cáo vận tải");
            FormulaEvaluator ev = wb.getCreationHelper().createFormulaEvaluator();
            Row head = data.getRow(0);
            java.util.function.Function<String, Integer> col = h -> {
                for (Cell c : head) if (c.getStringCellValue().equals(h)) return c.getColumnIndex();
                throw new AssertionError(h);
            };
            assertEquals("QLTB1", ev.evaluate(data.getRow(1).getCell(col.apply("ĐVQL máy"))).getStringValue());
            assertEquals("VT9", ev.evaluate(data.getRow(1).getCell(col.apply("ĐVQL xe"))).getStringValue());
            assertEquals("HD785", ev.evaluate(data.getRow(1).getCell(col.apply("Chủng loại xe"))).getStringValue());
            assertEquals("Nhóm đất", ev.evaluate(data.getRow(1).getCell(col.apply("Nhóm hàng"))).getStringValue());
            assertEquals("Lê Văn Thắng", ev.evaluate(data.getRow(1).getCell(col.apply("Nhân viên"))).getStringValue());
            // dòng trống phía dưới: chưa chọn thì để trống; chọn máy xúc thì nhảy ĐVQL
            Row blank = data.getRow(6);
            assertEquals("", ev.evaluate(blank.getCell(col.apply("ĐVQL máy"))).getStringValue());
            blank.createCell(col.apply("Máy xúc")).setCellValue("P28.");
            ev.clearAllCachedResultValues();
            assertEquals("QLTB1", ev.evaluate(blank.getCell(col.apply("ĐVQL máy"))).getStringValue());
            // Nhóm tầng = bậc 15 m
            blank.createCell(col.apply("Tầng nhận tải")).setCellValue(40);
            assertEquals(30, (int) ev.evaluate(blank.getCell(col.apply("Nhóm tầng nhận tải"))).getNumberValue());
            blank.getCell(col.apply("Tầng nhận tải")).setCellValue(-5);
            ev.clearAllCachedResultValues();
            assertEquals(-15, (int) ev.evaluate(blank.getCell(col.apply("Nhóm tầng nhận tải"))).getNumberValue());
            // khu vực nhóm KC: tầng < -195 → -200; khu vực nhóm CS thì theo bậc 15 m (như ReceivingFloorGroupCalculator)
            blank.getCell(col.apply("Tầng nhận tải")).setCellValue(-200);
            blank.createCell(col.apply("Khu vực xúc")).setCellValue("KC1");
            ev.clearAllCachedResultValues();
            assertEquals(-200, (int) ev.evaluate(blank.getCell(col.apply("Nhóm tầng nhận tải"))).getNumberValue());
            blank.getCell(col.apply("Khu vực xúc")).setCellValue("CS");
            ev.clearAllCachedResultValues();
            assertEquals(-210, (int) ev.evaluate(blank.getCell(col.apply("Nhóm tầng nhận tải"))).getNumberValue());
        }
    }
}
