package com.ecotel.thong_ke_cao_son.excel;

import com.ecotel.thong_ke_cao_son.dto.response.ExcavationTripMetrics;
import com.ecotel.thong_ke_cao_son.service.ExcavationTripMetricsService;
import com.ecotel.thong_ke_cao_son.model.LoadLevel;
import com.ecotel.thong_ke_cao_son.model.ExcavationReport;
import com.ecotel.thong_ke_cao_son.model.ExcavationReportTrip;
import com.ecotel.thong_ke_cao_son.enums.LoadLevelType;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.stereotype.Component;

import java.io.ByteArrayOutputStream;
import java.time.format.DateTimeFormatter;
import java.util.List;

@Component
@lombok.RequiredArgsConstructor
public class ExcavationReportExcelExporter {

    /** Danh mục cho sheet + ô chọn (2026-12-08). */
    private final ExcelCatalogSource catalogs;

    /** Tính cột tự tính (Mô hình, Tỷ trọng, Tổng) — tiêm qua setter để test đơn vị tạo bằng new vẫn chạy; null thì bỏ qua. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private ExcavationTripMetricsService metricsService;

    /** Bảng Mô hình / Tỷ trọng cho công thức trong file; null thì ghi giá trị. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private ExcelMetricsTables tables;

    /**
     * 2026-12-09 (chủ dự án: "tải xuống phải theo thứ tự hàng cột trong phần mềm", "xuất excel chỉ xuất cột cần nhập"): CHỈ các
     * cột NHẬP của form Tạo mới nhập liệu khai thác, đúng thứ tự cột của form/bảng (Năm-Tháng-Ngày gộp một cột "Thời gian"). Cột
     * phần mềm tự tính (Nhóm tầng xúc, Phân loại, Mô hình, Tỷ trọng, Tổng, Chủng loại xe, Đơn vị, Nhóm hàng) và cột form không còn
     * nhập (Số thẻ lương, nhiên liệu) không ghi. Bộ nhập tra theo TÊN cột nên đổi chỗ / bớt cột đều an toàn.
     */
    /** Tên GỐC các cột (bộ nhập gọi theo tên này); tiêu đề ghi ra file = tên bảng trên màn hình (ExcelImportSupport.screenLabel). */
    private static final String[] FIELDS = {
            "Năm", "Tháng", "Ngày", "Ca", "Máy xúc", "Khu vực xúc", "Nơi nhận tải", "Tầng xúc", "Số xe", "Số chuyến", "Mức tải", "Loại hàng",
            "Trừ vơi",
            // cột PHẦN MỀM TỰ TÍNH (tô xám, khóa gõ) theo thứ tự bảng trên màn hình — 2026-12-09
            "Nhóm tầng xúc", "Phân loại", "Mô hình", "Tỷ trọng", "Tổng m3", "Tổng tấn", "Chủng loại xe", "ĐVQL xe", "ĐVQL máy",
            // nhập lại theo mã này = CẬP NHẬT đúng chuyến
            ExcelImportSupport.TRIP_CODE
    };

    /** Tiêu đề trong file: ĐÚNG tiêu đề bảng trên màn hình (2026-12-09). */
    private static final String[] HEADERS = java.util.Arrays.stream(FIELDS).map(ExcelImportSupport::screenLabel).toArray(String[]::new);

    private static final int[] COLUMN_WIDTHS = {8, 8, 8, 6, 12, 16, 16, 12, 12, 10, 18, 16, 10, 12, 12, 12, 12, 12, 12, 14, 14, 14, 12};

    private static int col(String header) {
        for (int i = 0; i < FIELDS.length; i++) if (FIELDS[i].equals(header)) return i;
        throw new IllegalStateException("Thiếu cột " + header);
    }

    // vị trí (0-based) các cột chọn danh mục trong HEADERS
    static final int COL_SHIFT = col("Ca"), COL_EXCAVATOR = col("Máy xúc"), COL_AREA = col("Khu vực xúc"),
            COL_RECEIVING = col("Nơi nhận tải"), COL_VEHICLE = col("Số xe"), COL_CARGO = col("Loại hàng"), COL_LOAD_LEVEL = col("Mức tải");

    private static final DateTimeFormatter DATE_FMT = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private static final String FONT_NAME = "Times New Roman";

    /** Một dòng file: phiếu + chuyến (chuyến null = phiếu chưa có chuyến nào). */
    private record Entry(ExcavationReport report, ExcavationReportTrip trip) {
    }

    public byte[] export(List<ExcavationReport> reports) {
        List<Entry> entries = new java.util.ArrayList<>();
        for (ExcavationReport report : reports) {
            if (report.getTrips().isEmpty()) entries.add(new Entry(report, null));
            else report.getTrips().forEach(t -> entries.add(new Entry(report, t)));
        }
        return write(entries);
    }

    /**
     * {@code onlyTripIds} khác null → CHỈ ghi các chuyến được chọn (2026-12-05, "tải hàng tôi tick thôi"), theo thứ tự mặc định
     * của bảng: ngày mới nhất trước, trong ngày theo thứ tự nhập.
     */
    public byte[] export(List<ExcavationReport> reports, java.util.Set<Long> onlyTripIds) {
        if (onlyTripIds == null) return export(reports);
        List<Entry> entries = new java.util.ArrayList<>();
        for (ExcavationReport report : reports) {
            for (ExcavationReportTrip t : report.getTrips()) if (onlyTripIds.contains(t.getId())) entries.add(new Entry(report, t));
        }
        entries.sort(java.util.Comparator.<Entry, java.time.LocalDate>comparing(e -> e.report().getReportDate()).reversed()
                .thenComparing(e -> e.trip().getId()));
        return write(entries);
    }

    /** Ghi đúng các chuyến trong {@code orderedTripIds}, ĐÚNG THỨ TỰ danh sách (thứ tự bảng đang xem) — xem TransportReportExcelExporter. */
    public byte[] exportOrdered(List<ExcavationReport> reports, List<Long> orderedTripIds) {
        java.util.Map<Long, Entry> byId = new java.util.HashMap<>();
        for (ExcavationReport report : reports) {
            for (ExcavationReportTrip t : report.getTrips()) byId.put(t.getId(), new Entry(report, t));
        }
        List<Entry> entries = new java.util.ArrayList<>();
        for (Long id : orderedTripIds) {
            Entry e = byId.get(id);
            if (e != null) entries.add(e);
        }
        return write(entries);
    }

    private byte[] write(List<Entry> entries) {
        try (Workbook workbook = new XSSFWorkbook(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            Sheet sheet = workbook.createSheet("Báo cáo khai thác");

            CellStyle headerStyle = TransportReportExcelExporter.buildHeaderStyle(workbook, TransportReportExcelExporter.HEADER_RGB);
            CellStyle dataStyle = buildDataStyle(workbook, false);
            CellStyle numericDataStyle = buildDataStyle(workbook, true);
            CellStyle dateTextStyle = buildDateTextStyle(workbook);
            CellStyle derivedHeaderStyle = TransportReportExcelExporter.buildHeaderStyle(workbook, TransportReportExcelExporter.DERIVED_HEADER_RGB);
            CellStyle derivedStyle = TransportReportExcelExporter.buildDerivedStyle(workbook, dataStyle);
            CellStyle derivedNumericStyle = TransportReportExcelExporter.buildDerivedStyle(workbook, numericDataStyle);
            ExcavationTripMetricsService.Cache metricsCache = new ExcavationTripMetricsService.Cache();

            Row headerRow = sheet.createRow(0);
            headerRow.setHeightInPoints(32);
            for (int i = 0; i < HEADERS.length; i++) {
                Cell cell = headerRow.createCell(i);
                cell.setCellValue(HEADERS[i]);
                cell.setCellStyle(TransportReportExcelExporter.isDerived(FIELDS[i]) ? derivedHeaderStyle : headerStyle);
                sheet.setColumnWidth(i, COLUMN_WIDTHS[i] * 256);
            }
            ExcelImportSupport.tripCodeNote(sheet, headerRow.getCell(HEADERS.length - 1));
            // 2026-12-09 (chủ dự án: "cột mã chuyến bạn để ẩn đi"): cột Mã chuyến ẩn nhưng vẫn nằm trong file để tải lên nhận ra chuyến
            sheet.setColumnHidden(col(ExcelImportSupport.TRIP_CODE), true);


            int rowIdx = 1;
            java.util.List<Long> written = new java.util.ArrayList<>();
            for (Entry e : entries) {
                if (e.trip() != null) written.add(e.trip().getId());
                writeRow(sheet.createRow(rowIdx++), e.report(), e.trip(), dataStyle, numericDataStyle, dateTextStyle, derivedNumericStyle,
                        metricsOf(e.trip(), metricsCache));
            }

            sheet.createFreezePane(0, 1);

            // 2026-12-08: mỗi danh mục một sheet + ô chọn theo MÃ — xem TransportReportExcelExporter / ExcelCatalogDropdowns
            ExcelCatalogDropdowns dd = new ExcelCatalogDropdowns(workbook, sheet, headerStyle);
            int last = rowIdx - 1;
            dd.lockColumn(col(ExcelImportSupport.TRIP_CODE), last);
            dd.add("Ca", COL_SHIFT, catalogs.shifts(), last);
            dd.add("Máy xúc", COL_EXCAVATOR, catalogs.excavators(), last, "ĐVQL máy");
            dd.add("Khu vực xúc", COL_AREA, catalogs.excavationAreas(), last);
            dd.add("Nơi nhận tải", COL_RECEIVING, catalogs.receivingPoints(), last, "Nhóm vỉa");
            dd.add("Số xe", COL_VEHICLE, catalogs.vehicles(), last, "ĐVQL xe", "Chủng loại xe");
            dd.add("Chủng loại hàng", COL_CARGO, catalogs.cargoTypes(), last, "Nhóm hàng", "Phân loại");
            dd.addFixed(COL_LOAD_LEVEL, new String[]{"Đủ tải", "Roda"}, last);
            // 2026-12-09: cột tự tính — tra theo danh mục đã chọn (tô xám, khóa gõ)
            dd.lookupColumn(col("Phân loại"), "Chủng loại hàng", 3, COL_CARGO, last, derivedStyle);
            dd.lookupColumn(col("Chủng loại xe"), "Số xe", 3, COL_VEHICLE, last, derivedStyle);
            dd.lookupColumn(col("ĐVQL xe"), "Số xe", 2, COL_VEHICLE, last, derivedStyle);
            dd.lookupColumn(col("ĐVQL máy"), "Máy xúc", 2, COL_EXCAVATOR, last, derivedStyle);
            dd.formulaColumn(col("Nhóm tầng xúc"), TransportReportExcelExporter.floorGroupFormula(
                    TransportReportExcelExporter.columnLetter(col("Tầng xúc")) + "{r}"), last, derivedStyle);
            // 2026-12-09 (chủ dự án: "thử xem có nặng hơn nhiều không"): Mô hình / Tỷ trọng / Tổng m3 / Tổng tấn là CÔNG THỨC tra 2 sheet ẩn
            // (bảng Mô hình, Tỷ trọng) nên dòng gõ thêm trong Excel cũng tự nhảy. Không có bảng (test/mock) → ghi giá trị như cũ.
            if (tables != null) {
                writeMetricFormulas(workbook, sheet, dd, last, derivedNumericStyle);
            } else {
                for (String f : new String[]{"Mô hình", "Tỷ trọng", "Tổng m3", "Tổng tấn"}) {
                    dd.lockColumn(col(f), last, "Cột do phần mềm tự tính", "Không sửa ô này — phần mềm tự tính khi lưu.");
                }
            }
            workbook.setForceFormulaRecalculation(true);
            // để lúc tải lên biết dòng nào đã bị xoá khỏi file (2026-12-09)
            ExcelImportSupport.writeExportedCodes(workbook, "KT", written);

            workbook.write(out);
            return out.toByteArray();
        } catch (Exception ex) {
            throw new RuntimeException("Lỗi khi xuất Excel báo cáo khai thác", ex);
        }
    }

    private static final String SHEET_MODEL = "KH_MoHinh";
    private static final String SHEET_DENSITY = "KH_TyTrong";

    /**
     * Cột Mô hình / Tỷ trọng / Tổng m3 / Tổng tấn bằng CÔNG THỨC (cùng quy tắc {@link ExcavationTripMetricsService}): tra 2 sheet ẩn
     * {@value #SHEET_MODEL} (Chủng loại hàng, Khu vực, Số xe/Chủng loại xe, từ ngày, đến ngày, giá trị) và {@value #SHEET_DENSITY}.
     * Thứ tự tra Mô hình: (khu vực, số xe) → (mọi khu vực, số xe) → (khu vực, chủng loại xe) → (mọi khu vực, chủng loại xe).
     */
    private void writeMetricFormulas(Workbook workbook, Sheet dataSheet, ExcelCatalogDropdowns dd, int last, CellStyle style) {
        var model = tables.modelRows();
        var density = tables.densityRows();
        Sheet ms = workbook.createSheet(SHEET_MODEL);
        Sheet ds = workbook.createSheet(SHEET_DENSITY);
        String[] mh = {"Chủng loại hàng", "Khu vực xúc", "Số xe / Chủng loại xe", "Từ ngày", "Đến ngày", "Mô hình"};
        String[] dh = {"Chủng loại hàng", "Khu vực xúc", "Từ ngày", "Đến ngày", "Tỷ trọng"};
        Row r0 = ms.createRow(0);
        for (int i = 0; i < mh.length; i++) r0.createCell(i).setCellValue(mh[i]);
        Row d0 = ds.createRow(0);
        for (int i = 0; i < dh.length; i++) d0.createCell(i).setCellValue(dh[i]);
        int i = 1;
        for (var m : model) {
            Row r = ms.createRow(i++);
            r.createCell(0).setCellValue(m.cargo());
            r.createCell(1).setCellValue(m.area());
            r.createCell(2).setCellValue(m.vehicleKey());
            r.createCell(3).setCellValue(org.apache.poi.ss.usermodel.DateUtil.getExcelDate(m.from()));
            r.createCell(4).setCellValue(org.apache.poi.ss.usermodel.DateUtil.getExcelDate(m.to()));
            r.createCell(5).setCellValue(m.value().doubleValue());
        }
        int mEnd = Math.max(i, 2);
        i = 1;
        for (var d : density) {
            Row r = ds.createRow(i++);
            r.createCell(0).setCellValue(d.cargo());
            r.createCell(1).setCellValue(d.area());
            r.createCell(2).setCellValue(org.apache.poi.ss.usermodel.DateUtil.getExcelDate(d.from()));
            r.createCell(3).setCellValue(org.apache.poi.ss.usermodel.DateUtil.getExcelDate(d.to()));
            r.createCell(4).setCellValue(d.value().doubleValue());
        }
        int dEnd = Math.max(i, 2);
        workbook.setSheetHidden(workbook.getSheetIndex(ms), true);
        workbook.setSheetHidden(workbook.getSheetIndex(ds), true);

        java.util.function.Function<String, String> c = h -> "$" + TransportReportExcelExporter.columnLetter(col(h)) + "{r}";
        String cargo = c.apply("Loại hàng"), area = c.apply("Khu vực xúc"), veh = c.apply("Số xe"), vtype = c.apply("Chủng loại xe");
        String load = c.apply("Mức tải"), trips = c.apply("Số chuyến"), ded = c.apply("Trừ vơi"), kind = c.apply("Phân loại");
        String mdl = c.apply("Mô hình"), dens = c.apply("Tỷ trọng");
        String ymd = "$A{r}:$C{r}";
        String date = "DATE($A{r},$B{r},$C{r})";
        String all = "\"" + ExcelMetricsTables.ALL_AREAS + "\"";

        java.util.function.BiFunction<String, String, String> avgModel = (a, v) -> "AVERAGEIFS(" + SHEET_MODEL + "!$F$2:$F$" + mEnd
                + "," + SHEET_MODEL + "!$A$2:$A$" + mEnd + "," + cargo + "," + SHEET_MODEL + "!$B$2:$B$" + mEnd + "," + a
                + "," + SHEET_MODEL + "!$C$2:$C$" + mEnd + "," + v
                + "," + SHEET_MODEL + "!$D$2:$D$" + mEnd + ",\"<=\"&" + date + "," + SHEET_MODEL + "!$E$2:$E$" + mEnd + ",\">=\"&" + date + ")";
        String raw = "IFERROR(" + avgModel.apply(area, veh) + ",IFERROR(" + avgModel.apply(all, veh) + ",IFERROR("
                + avgModel.apply(area, vtype) + ",IFERROR(" + avgModel.apply(all, vtype) + ",\"\"))))";
        String s = "SUBSTITUTE(SUBSTITUTE(" + load + ",\"Khác (\",\"\"),\")\",\"\")";
        String roda = "IF(OR(" + load + "=\"Roda\"," + load + "=\"Roda(2/3T)\"),0.6666666667,IF(" + load + "=\"Đủ tải\",1,IFERROR(LEFT(" + s + ",FIND(\"/\"," + s
                + ")-1)/MID(" + s + ",FIND(\"/\"," + s + ")+1,9),1)))";
        // ĐẤT: làm tròn sau khi nhân Roda (2 số); THAN/chưa rõ: làm tròn mô hình 1 số rồi nhân Roda (4 số) — như ExcavationTripMetricsService
        String model1 = "IF(OR(" + cargo + "=\"\"," + veh + "=\"\",COUNT(" + ymd + ")<3),\"\",IFERROR(IF(" + kind + "=\"Đất\",ROUND(" + raw + "*" + roda
                + ",2),ROUND(ROUND(" + raw + ",1)*" + roda + ",4)),\"\"))";

        java.util.function.Function<String, String> avgDens = a -> "AVERAGEIFS(" + SHEET_DENSITY + "!$E$2:$E$" + dEnd
                + "," + SHEET_DENSITY + "!$A$2:$A$" + dEnd + "," + cargo + "," + SHEET_DENSITY + "!$B$2:$B$" + dEnd + "," + a
                + "," + SHEET_DENSITY + "!$C$2:$C$" + dEnd + ",\"<=\"&" + date + "," + SHEET_DENSITY + "!$D$2:$D$" + dEnd + ",\">=\"&" + date + ")";
        String dens1 = "IF(OR(" + cargo + "=\"\",COUNT(" + ymd + ")<3),\"\",IFERROR(" + avgDens.apply(area) + ",IFERROR(" + avgDens.apply(all) + ",\"\")))";

        String m3 = "IF(AND(" + kind + "=\"Đất\",ISNUMBER(" + mdl + "),ISNUMBER(" + trips + ")),ROUND(" + mdl + "*" + trips + "-IF(ISNUMBER(" + ded + ")," + ded + ",0),3),\"\")";
        String ton = "IF(AND(" + kind + "=\"Than\",ISNUMBER(" + mdl + "),ISNUMBER(" + dens + "),ISNUMBER(" + trips + ")),ROUND(" + trips + "*" + mdl + "*" + dens
                + "-IF(ISNUMBER(" + ded + ")," + ded + ",0),3),\"\")";
        dd.formulaColumn(col("Mô hình"), model1, last, style);
        dd.formulaColumn(col("Tỷ trọng"), dens1, last, style);
        dd.formulaColumn(col("Tổng m3"), m3, last, style);
        dd.formulaColumn(col("Tổng tấn"), ton, last, style);
    }

    /** Ghi một dòng theo ĐÚNG thứ tự {@link #HEADERS}. */
    private void writeRow(Row row, ExcavationReport report, ExcavationReportTrip trip,
                          CellStyle dataStyle, CellStyle numericDataStyle, CellStyle dateTextStyle, CellStyle derivedNumericStyle,
                          ExcavationTripMetrics metrics) {
        row.setHeightInPoints(-1);
        for (int i = 0; i < HEADERS.length; i++) row.createCell(i).setCellStyle(dataStyle);

        // Thời gian = ba cột Năm / Tháng / Ngày như bảng trên màn hình
        setNumeric(row, col("Năm"), report.getReportDate().getYear(), numericDataStyle);
        setNumeric(row, col("Tháng"), report.getReportDate().getMonthValue(), numericDataStyle);
        setNumeric(row, col("Ngày"), report.getReportDate().getDayOfMonth(), numericDataStyle);
        setNumeric(row, col("Ca"), report.getShift().getName(), numericDataStyle);
        setText(row, col("Máy xúc"), report.getExcavatorDevice().getCode(), dataStyle);
        setText(row, col("Tầng xúc"), report.getExcavationFloor() != null ? report.getExcavationFloor() : "", dataStyle);
        if (trip == null) return;

        // ô danh mục ghi MÃ (2026-12-08). Khu vực xúc + Nơi nhận tải lấy theo TỪNG CHUYẾN như form
        setText(row, col("Khu vực xúc"), trip.getExcavationArea() != null
                ? TransportReportExcelExporter.codeOr(trip.getExcavationArea().getCode(), trip.getExcavationArea().getName()) : "", dataStyle);
        setText(row, col("Nơi nhận tải"), trip.getReceivingPoint() != null
                ? TransportReportExcelExporter.codeOr(trip.getReceivingPoint().getCode(), trip.getReceivingPoint().getName()) : "", dataStyle);
        setText(row, col("Số xe"), trip.getVehicle().getCode(), dataStyle);
        setNumeric(row, col("Số chuyến"), trip.getTripCount() != null ? trip.getTripCount().doubleValue() : null, numericDataStyle);
        setText(row, col("Mức tải"), loadLevelDisplay(trip.getLoadLevel().getType(), trip.getLoadLevel().getCustomValue()), dataStyle);
        setText(row, col("Loại hàng"), TransportReportExcelExporter.codeOr(trip.getCargoType().getCode(), trip.getCargoType().getName()), dataStyle);
        setNumeric(row, col("Trừ vơi"), trip.getDeductionAmount() != null ? trip.getDeductionAmount().doubleValue() : null, numericDataStyle);
        if (metrics != null) {
            setNumeric(row, col("Mô hình"), dbl(metrics.getModel()), derivedNumericStyle);
            setNumeric(row, col("Tỷ trọng"), dbl(metrics.getDensity()), derivedNumericStyle);
            setNumeric(row, col("Tổng m3"), dbl(metrics.getTotalM3()), derivedNumericStyle);
            setNumeric(row, col("Tổng tấn"), dbl(metrics.getTotalTon()), derivedNumericStyle);
        }
        setNumeric(row, col(ExcelImportSupport.TRIP_CODE), trip.getId() != null ? trip.getId().doubleValue() : null, numericDataStyle);
    }

    /** Cột tự tính theo kỳ mô hình/tỷ trọng — máy chủ tính; lỗi tính thì để trống, không làm hỏng file tải xuống. */
    private ExcavationTripMetrics metricsOf(ExcavationReportTrip trip, ExcavationTripMetricsService.Cache cache) {
        if (trip == null || metricsService == null || tables != null) return null;
        try {
            return metricsService.compute(trip, cache);
        } catch (RuntimeException ex) {
            return null;
        }
    }

    private static Double dbl(java.math.BigDecimal v) {
        return v == null ? null : v.doubleValue();
    }

    private CellStyle buildDateTextStyle(Workbook workbook) {
        Font font = workbook.createFont();
        font.setFontName(FONT_NAME);
        font.setFontHeightInPoints((short) 11);

        CellStyle style = workbook.createCellStyle();
        style.setFont(font);
        style.setAlignment(HorizontalAlignment.LEFT);
        style.setVerticalAlignment(VerticalAlignment.CENTER);
        style.setWrapText(true);

        DataFormat format = workbook.createDataFormat();
        style.setDataFormat(format.getFormat("@"));

        applyBorder(style);
        applyPadding(style);
        return style;
    }

    private CellStyle buildDateColumnDefaultStyle(Workbook workbook) {
        Font font = workbook.createFont();
        font.setFontName(FONT_NAME);
        font.setFontHeightInPoints((short) 11);

        CellStyle style = workbook.createCellStyle();
        style.setFont(font);

        DataFormat format = workbook.createDataFormat();
        style.setDataFormat(format.getFormat("@"));

        return style;
    }

    private void setText(Row row, int col, String value, CellStyle style) {
        Cell cell = row.createCell(col);
        cell.setCellValue(value != null ? value : "");
        cell.setCellStyle(style);
    }

    private void setNumeric(Row row, int col, Integer value, CellStyle style) {
        Cell cell = row.createCell(col);
        if (value != null) cell.setCellValue(value);
        cell.setCellStyle(style);
    }

    private void setNumeric(Row row, int col, Double value, CellStyle style) {
        Cell cell = row.createCell(col);
        if (value != null) cell.setCellValue(value);
        cell.setCellStyle(style);
    }

    // Gộp Mức tải + Giá trị khác vào cùng 1 cột — ví dụ "Khác (3/4)"
    static String loadLevelDisplay(LoadLevelType type, String customValue) {
        return switch (type) {
            case FULL_LOAD -> "Đủ tải";
            case RODA_2_3 -> LoadLevel.label(type, customValue);
            case OTHER -> "Khác (" + (customValue != null ? customValue : "") + ")";
        };
    }

    private CellStyle buildDataStyle(Workbook workbook, boolean numeric) {
        Font font = workbook.createFont();
        font.setFontName(FONT_NAME);
        font.setFontHeightInPoints((short) 11);

        CellStyle style = workbook.createCellStyle();
        style.setFont(font);
        style.setAlignment(numeric ? HorizontalAlignment.RIGHT : HorizontalAlignment.LEFT);
        style.setVerticalAlignment(VerticalAlignment.CENTER);
        style.setWrapText(true);
        applyBorder(style);
        applyPadding(style);
        return style;
    }

    private void applyPadding(CellStyle style) {
        style.setIndention((short) 1);
    }

    private void applyBorder(CellStyle style) {
        style.setBorderTop(BorderStyle.THIN);
        style.setBorderBottom(BorderStyle.THIN);
        style.setBorderLeft(BorderStyle.THIN);
        style.setBorderRight(BorderStyle.THIN);
    }
}