package com.ecotel.thong_ke_cao_son.excel;

import com.ecotel.thong_ke_cao_son.model.LoadLevel;
import com.ecotel.thong_ke_cao_son.model.TransportReport;
import com.ecotel.thong_ke_cao_son.model.TransportReportTrip;
import com.ecotel.thong_ke_cao_son.enums.LoadLevelType;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.stereotype.Component;

import java.io.ByteArrayOutputStream;
import java.time.format.DateTimeFormatter;
import java.util.List;

@Component
@lombok.RequiredArgsConstructor
public class TransportReportExcelExporter {

    /** Danh mục cho sheet + ô chọn (2026-12-08). */
    private final ExcelCatalogSource catalogs;

    /**
     * 2026-12-09 (chủ dự án: "tải xuống phải theo thứ tự hàng cột trong phần mềm", "xuất excel chỉ xuất cột cần nhập, chứ các cột
     * do pm logic thì không cần xuất"): CHỈ các cột NHẬP của form Tạo mới, đúng thứ tự cột của form/bảng (Năm-Tháng-Ngày gộp một
     * cột "Thời gian"). Các cột phần mềm tự tính (Nhiên liệu sử dụng, Họ và tên, Đơn vị, Chủng loại xe, Nhóm tầng/hàng…) không ghi.
     * Bộ nhập tra theo TÊN cột nên đổi chỗ cột không ảnh hưởng.
     */
    /** Tên GỐC các cột (bộ nhập gọi theo tên này); tiêu đề ghi ra file = tên bảng trên màn hình (ExcelImportSupport.screenLabel). */
    private static final String[] FIELDS = {
            "Năm", "Tháng", "Ngày", "Ca", "Khu vực xúc", "Máy xúc", "Nơi nhận tải", "Tầng nhận tải", "Tầng dỡ tải",
            "Cung độ toàn tuyến (km)", "Nâng tải toàn tuyến (m)", "Cung độ dốc cục bộ (km)", "Dốc cục bộ (m)",
            "Nơi dỡ tải", "Loại hàng", "Số xe", "Số chuyến",
            "Nâng tải bình quân", "KL qua cân (tấn)", "Mức tải", "Mô hình (tạm tính)", "Tỷ trọng (tạm tính)", "Trừ vơi",
            "Ca xe", "Xe bổ túc", "Ngày mưa",
            "Nhiên liệu tồn đầu", "Nhiên liệu tồn cuối", "Nhiên liệu lĩnh", "Số thẻ lương",
            // cột PHẦN MỀM TỰ TÍNH (tô xám, khóa gõ) theo thứ tự bảng trên màn hình — 2026-12-09
            "Nhân viên", "ĐVQL xe", "ĐVQL máy", "Nhóm tầng nhận tải", "Chủng loại xe", "Nhóm vỉa", "Nhóm hàng",
            // nhập lại theo mã này = CẬP NHẬT đúng chuyến
            ExcelImportSupport.TRIP_CODE
    };

    /** Tiêu đề trong file: ĐÚNG tiêu đề bảng trên màn hình (2026-12-09). */
    private static final String[] HEADERS = java.util.Arrays.stream(FIELDS).map(ExcelImportSupport::screenLabel).toArray(String[]::new);

    private static final int[] COLUMN_WIDTHS = {
            8, 8, 8, 6, 12, 12, 16, 12, 14,
            16, 16, 16, 12,
            16, 16, 12, 10,
            14, 14, 14, 14, 14, 10,
            8, 10, 10,
            14, 14, 12, 14,
            22, 14, 14, 14, 14, 14, 18,
            12
    };

    /** Cột phần mềm tự tính (tô xám, khóa gõ). */
    static boolean isDerived(String field) {
        return DERIVED.contains(field);
    }

    static final java.util.Set<String> DERIVED = java.util.Set.of("Nhân viên", "ĐVQL xe", "ĐVQL máy", "Nhóm tầng nhận tải", "Chủng loại xe",
            "Nhóm vỉa", "Nhóm hàng", "Nhóm tầng xúc", "Phân loại", "Mô hình", "Tỷ trọng", "Tổng m3", "Tổng tấn");

    static final byte[] DERIVED_HEADER_RGB = {(byte) 0x7F, (byte) 0x7F, (byte) 0x7F};

    static String columnLetter(int col) {
        return org.apache.poi.ss.util.CellReference.convertNumToColString(col);
    }

    /** Nhóm tầng = bậc 15 m của tầng (công thức Excel gốc, như ExcavationTripMetricsService.floorGroup): trống nếu tầng không phải số. */
    static String floorGroupFormula(String cell) {
        return "IFERROR(IF(VALUE(" + cell + ")<0,-1+TRUNC((VALUE(" + cell + ")+1)/15),TRUNC(VALUE(" + cell + ")/15))*15,\"\")";
    }

    /** Ô tự tính: kiểu dữ liệu + nền xám nhạt. */
    static CellStyle buildDerivedStyle(Workbook workbook, CellStyle base) {
        CellStyle style = workbook.createCellStyle();
        style.cloneStyleFrom(base);
        style.setLocked(true);
        style.setFillForegroundColor(IndexedColors.GREY_25_PERCENT.getIndex());
        style.setFillPattern(FillPatternType.SOLID_FOREGROUND);
        return style;
    }

    private static int col(String header) {
        for (int i = 0; i < FIELDS.length; i++) if (FIELDS[i].equals(header)) return i;
        throw new IllegalStateException("Thiếu cột " + header);
    }

    // vị trí (0-based) các cột chọn danh mục trong HEADERS
    static final int COL_SHIFT = col("Ca"), COL_SALARY = col("Số thẻ lương"), COL_VEHICLE = col("Số xe"), COL_AREA = col("Khu vực xúc"),
            COL_EXCAVATOR = col("Máy xúc"), COL_RECEIVING = col("Nơi nhận tải"), COL_UNLOADING = col("Nơi dỡ tải"),
            COL_CARGO = col("Loại hàng"), COL_LOAD_LEVEL = col("Mức tải");

    private static final DateTimeFormatter DATE_FMT = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private static final String FONT_NAME = "Times New Roman";

    /** Một dòng file: phiếu + chuyến (chuyến null = phiếu chưa có chuyến nào). */
    private record Entry(TransportReport report, TransportReportTrip trip) {
    }

    /** Tất cả phiếu/chuyến theo thứ tự đã đọc (dùng cho kiểm thử và gọi nội bộ). */
    public byte[] export(List<TransportReport> reports) {
        List<Entry> entries = new java.util.ArrayList<>();
        for (TransportReport report : reports) {
            if (report.getTrips().isEmpty()) entries.add(new Entry(report, null));
            else report.getTrips().forEach(t -> entries.add(new Entry(report, t)));
        }
        return write(entries);
    }

    /**
     * {@code onlyTripIds} khác null → CHỈ ghi các chuyến có mã trong tập này (2026-12-05, chủ dự án: "khi tôi tick hàng, tôi ấn tải
     * xuống thì tải hàng tôi tick thôi"). Thứ tự = mặc định của bảng trên màn hình: ngày mới nhất trước, trong ngày theo thứ tự nhập.
     */
    public byte[] export(List<TransportReport> reports, java.util.Set<Long> onlyTripIds) {
        if (onlyTripIds == null) return export(reports);
        List<Entry> entries = new java.util.ArrayList<>();
        for (TransportReport report : reports) {
            for (TransportReportTrip t : report.getTrips()) if (onlyTripIds.contains(t.getId())) entries.add(new Entry(report, t));
        }
        entries.sort(java.util.Comparator.<Entry, java.time.LocalDate>comparing(e -> e.report().getReportDate()).reversed()
                .thenComparing(e -> e.trip().getId()));
        return write(entries);
    }

    /**
     * Ghi đúng các chuyến trong {@code orderedTripIds}, ĐÚNG THỨ TỰ danh sách (2026-12-09: "tải xuống phải theo thứ tự hàng
     * cột trong phần mềm" — danh sách do máy chủ sắp như bảng đang xem: bộ lọc, bấm sắp xếp cột…). Mã không có trong
     * {@code reports} thì bỏ qua.
     */
    public byte[] exportOrdered(List<TransportReport> reports, List<Long> orderedTripIds) {
        java.util.Map<Long, Entry> byId = new java.util.HashMap<>();
        for (TransportReport report : reports) {
            for (TransportReportTrip t : report.getTrips()) byId.put(t.getId(), new Entry(report, t));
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
            Sheet sheet = workbook.createSheet("Báo cáo vận tải");

            CellStyle headerStyle = buildHeaderStyle(workbook, HEADER_RGB);
            CellStyle dataStyle = buildDataStyle(workbook, false);
            CellStyle numericDataStyle = buildDataStyle(workbook, true);
            CellStyle dateTextStyle = buildDateTextStyle(workbook);          // Text + border — dùng cho cell có dữ liệu
            CellStyle derivedHeaderStyle = buildHeaderStyle(workbook, DERIVED_HEADER_RGB);
            CellStyle derivedStyle = buildDerivedStyle(workbook, dataStyle);

            Row headerRow = sheet.createRow(0);
            headerRow.setHeightInPoints(32);
            for (int i = 0; i < HEADERS.length; i++) {
                Cell cell = headerRow.createCell(i);
                cell.setCellValue(HEADERS[i]);
                cell.setCellStyle(isDerived(FIELDS[i]) ? derivedHeaderStyle : headerStyle);
                sheet.setColumnWidth(i, COLUMN_WIDTHS[i] * 256);
            }
            ExcelImportSupport.tripCodeNote(sheet, headerRow.getCell(HEADERS.length - 1));
            // 2026-12-09 (chủ dự án: "cột mã chuyến bạn để ẩn đi"): cột Mã chuyến ẩn nhưng vẫn nằm trong file để tải lên nhận ra chuyến
            sheet.setColumnHidden(col(ExcelImportSupport.TRIP_CODE), true);


            int rowIdx = 1;
            java.util.List<Long> written = new java.util.ArrayList<>();
            for (Entry e : entries) {
                if (e.trip() != null) written.add(e.trip().getId());
                writeRow(sheet.createRow(rowIdx++), e.report(), e.trip(), dataStyle, numericDataStyle, dateTextStyle);
            }

            sheet.createFreezePane(0, 1);

            // 2026-12-08 (chủ dự án: "cột nào chọn danh mục thì bạn xuất cả danh sách danh mục, đặt là các sheet bên cạnh …
            // các ô nhập excel ở danh sách chuyến sẽ đổ xuống để chọn"): mỗi danh mục một sheet + ô chọn theo MÃ
            ExcelCatalogDropdowns dd = new ExcelCatalogDropdowns(workbook, sheet, headerStyle);
            int last = rowIdx - 1;
            // KHÓA SHEET (2026-12-09 "chặn từ excel đi"): mở khóa cột nhập, chỉ cột tự tính + Mã chuyến bị khóa
            java.util.List<Integer> inputCols = new java.util.ArrayList<>();
            for (int i = 0; i < FIELDS.length; i++) {
                if (!TransportReportExcelExporter.isDerived(FIELDS[i]) && !FIELDS[i].equals(ExcelImportSupport.TRIP_CODE)) inputCols.add(i);
            }
            dd.unlockInputColumns(inputCols);
            CellStyle lockedCode = workbook.createCellStyle();
            lockedCode.cloneStyleFrom(numericDataStyle);
            lockedCode.setLocked(true);
            for (int r = 1; r <= last; r++) {
                Cell codeCell = sheet.getRow(r) == null ? null : sheet.getRow(r).getCell(col(ExcelImportSupport.TRIP_CODE));
                if (codeCell != null) codeCell.setCellStyle(lockedCode);
            }
            dd.lockColumn(col(ExcelImportSupport.TRIP_CODE), last);
            dd.add("Ca", COL_SHIFT, catalogs.shifts(), last);
            dd.add("Số thẻ lương", COL_SALARY, catalogs.employees(), last);
            dd.add("Số xe", COL_VEHICLE, catalogs.vehicles(), last, "ĐVQL xe", "Chủng loại xe");
            dd.add("Khu vực xúc", COL_AREA, catalogs.excavationAreas(), last);
            dd.add("Máy xúc", COL_EXCAVATOR, catalogs.excavators(), last, "ĐVQL máy");
            dd.add("Nơi nhận tải", COL_RECEIVING, catalogs.receivingPoints(), last, "Nhóm vỉa");
            dd.add("Nơi dỡ tải", COL_UNLOADING, catalogs.unloadingPoints(), last);
            dd.add("Chủng loại hàng", COL_CARGO, catalogs.cargoTypes(), last, "Nhóm hàng", "Phân loại");
            dd.addFixed(COL_LOAD_LEVEL, new String[]{"Đủ tải", "Roda(2/3T)"}, last);
            // 2026-12-09 (chủ dự án: "những cột do phần mềm suy luận thì bôi xám không cho chỉnh sửa, chọn danh mục thì danh mục liên quan nhảy theo")
            dd.lookupColumn(col("Nhân viên"), "Số thẻ lương", 1, COL_SALARY, last, derivedStyle);
            dd.lookupColumn(col("ĐVQL xe"), "Số xe", 2, COL_VEHICLE, last, derivedStyle);
            dd.lookupColumn(col("Chủng loại xe"), "Số xe", 3, COL_VEHICLE, last, derivedStyle);
            dd.lookupColumn(col("ĐVQL máy"), "Máy xúc", 2, COL_EXCAVATOR, last, derivedStyle);
            dd.lookupColumn(col("Nhóm vỉa"), "Nơi nhận tải", 2, COL_RECEIVING, last, derivedStyle);
            dd.lookupColumn(col("Nhóm hàng"), "Chủng loại hàng", 2, COL_CARGO, last, derivedStyle);
            dd.formulaColumn(col("Nhóm tầng nhận tải"), floorGroupFormula(columnLetter(col("Tầng nhận tải")) + "{r}"), last, derivedStyle);
            workbook.setForceFormulaRecalculation(true);
            dd.protect();
            // để lúc tải lên biết dòng nào đã bị xoá khỏi file (2026-12-09)
            ExcelImportSupport.writeExportedCodes(workbook, "VT", written);

            workbook.write(out);
            return out.toByteArray();
        } catch (Exception ex) {
            throw new RuntimeException("Lỗi khi xuất Excel báo cáo vận tải", ex);
        }
    }

    /** Ghi một dòng theo ĐÚNG thứ tự {@link #HEADERS}. */
    private void writeRow(Row row, TransportReport report, TransportReportTrip trip,
                          CellStyle dataStyle, CellStyle numericDataStyle, CellStyle dateTextStyle) {
        row.setHeightInPoints(-1);
        for (int i = 0; i < HEADERS.length; i++) row.createCell(i).setCellStyle(dataStyle);

        // Thời gian = ba cột Năm / Tháng / Ngày như bảng trên màn hình
        setNumeric(row, col("Năm"), report.getReportDate().getYear(), numericDataStyle);
        setNumeric(row, col("Tháng"), report.getReportDate().getMonthValue(), numericDataStyle);
        setNumeric(row, col("Ngày"), report.getReportDate().getDayOfMonth(), numericDataStyle);
        setNumeric(row, col("Ca"), report.getShift().getName(), numericDataStyle);
        setNumeric(row, col("Nhiên liệu tồn đầu"), report.getFuelBeginning(), numericDataStyle);
        setNumeric(row, col("Nhiên liệu tồn cuối"), report.getFuelEnding(), numericDataStyle);
        setNumeric(row, col("Nhiên liệu lĩnh"), report.getFuelReceived(), numericDataStyle);
        setText(row, col("Số thẻ lương"), report.getEmployee().getSalaryCode(), dataStyle);
        setText(row, col("Số xe"), report.getVehicle().getCode(), dataStyle);
        if (trip == null) return;

        // ô danh mục ghi MÃ (2026-12-08) — khớp ô chọn ở sheet danh mục; bộ nhập tra theo mã (CatalogLookup)
        setText(row, col("Khu vực xúc"), codeOr(trip.getExcavationArea().getCode(), trip.getExcavationArea().getName()), dataStyle);
        setText(row, col("Máy xúc"), trip.getExcavator().getCode(), dataStyle);
        setText(row, col("Nơi nhận tải"), codeOr(trip.getLoadingPoint().getCode(), trip.getLoadingPoint().getName()), dataStyle);
        setNumeric(row, col("Tầng nhận tải"), trip.getReceivingFloor() != null ? trip.getReceivingFloor().doubleValue() : null, numericDataStyle);
        setText(row, col("Tầng dỡ tải"), trip.getUnloadingFloor() != null ? trip.getUnloadingFloor() : "", dataStyle);
        setNumeric(row, col("Cung độ toàn tuyến (km)"), trip.getTotalRouteDistanceKm(), numericDataStyle);
        setNumeric(row, col("Nâng tải toàn tuyến (m)"), trip.getTotalRouteLiftM(), numericDataStyle);
        setNumeric(row, col("Cung độ dốc cục bộ (km)"), trip.getLocalSlopeDistanceKm(), numericDataStyle);
        setNumeric(row, col("Dốc cục bộ (m)"), trip.getLocalSlopeM(), numericDataStyle);
        setText(row, col("Nơi dỡ tải"), codeOr(trip.getUnloadingPoint().getCode(), trip.getUnloadingPoint().getName()), dataStyle);
        setText(row, col("Loại hàng"), codeOr(trip.getCargoType().getCode(), trip.getCargoType().getName()), dataStyle);
        setNumeric(row, col("Số chuyến"), trip.getTripCount() != null ? trip.getTripCount().doubleValue() : null, numericDataStyle);
        setNumeric(row, col("Nâng tải bình quân"), dbl(trip.getAverageLift()), numericDataStyle);
        setNumeric(row, col("KL qua cân (tấn)"), dbl(trip.getWeighedWeightTon()), numericDataStyle);
        setText(row, col("Mức tải"), loadLevelLabel(trip.getLoadLevel()), dataStyle);
        setNumeric(row, col("Mô hình (tạm tính)"), dbl(trip.getProvisionalModel()), numericDataStyle);
        setNumeric(row, col("Tỷ trọng (tạm tính)"), dbl(trip.getProvisionalDensity()), numericDataStyle);
        setNumeric(row, col("Trừ vơi"), dbl(trip.getDeductionAmount()), numericDataStyle);
        setNumeric(row, col("Ca xe"), trip.getVehicleShift() != null ? trip.getVehicleShift().intValue() : null, numericDataStyle);
        setText(row, col("Xe bổ túc"), Boolean.TRUE.equals(trip.getSupplementaryVehicle()) ? "x" : "", dataStyle);
        setText(row, col("Ngày mưa"), Boolean.TRUE.equals(trip.getRainyDay()) ? "x" : "", dataStyle);
        setNumeric(row, col(ExcelImportSupport.TRIP_CODE), trip.getId() != null ? trip.getId().doubleValue() : null, numericDataStyle);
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

    // Style rút gọn: CHỈ Text format, không border/font đặc biệt — dùng cho cả cột (setDefaultColumnStyle)
    private CellStyle buildDateColumnDefaultStyle(Workbook workbook) {
        Font font = workbook.createFont();
        font.setFontName(FONT_NAME);
        font.setFontHeightInPoints((short) 11);

        CellStyle style = workbook.createCellStyle();
        style.setFont(font);

        DataFormat format = workbook.createDataFormat();
        style.setDataFormat(format.getFormat("@"));

        // Không gọi applyBorder() ở đây — đây chính là điểm khác biệt giải quyết vấn đề border lan ra dòng trống
        return style;
    }

    private static Double dbl(java.math.BigDecimal v) {
        return v == null ? null : v.doubleValue();
    }

    static String codeOr(String code, String name) {
        return code != null && !code.isBlank() ? code.trim() : name;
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

    // Với mức tải OTHER, chỉ hiển thị giá trị dạng x/y (không kèm chữ "Khác")
    static String loadLevelLabel(LoadLevel loadLevel) {
        return switch (loadLevel.getType()) {
            case FULL_LOAD -> "Đủ tải";
            case RODA_2_3 -> LoadLevel.label(loadLevel.getType(), loadLevel.getCustomValue());
            case OTHER -> loadLevel.getCustomValue() != null ? loadLevel.getCustomValue() : "";
        };
    }

    /** Màu tiêu đề file tải xuống Nhập liệu: xanh dương, chữ trắng đậm (chủ dự án 2026-12-09: "màu tiêu đề màu xanh xanh"). */
    static final byte[] HEADER_RGB = {(byte) 0x2F, (byte) 0x75, (byte) 0xB5};

    static CellStyle buildHeaderStyle(Workbook workbook, byte[] rgb) {
        Font font = workbook.createFont();
        font.setFontName(FONT_NAME);
        font.setBold(true);
        font.setColor(IndexedColors.WHITE.getIndex());
        font.setFontHeightInPoints((short) 11);

        org.apache.poi.xssf.usermodel.XSSFCellStyle style = (org.apache.poi.xssf.usermodel.XSSFCellStyle) workbook.createCellStyle();
        style.setFont(font);
        style.setFillForegroundColor(new org.apache.poi.xssf.usermodel.XSSFColor(rgb, null));
        style.setFillPattern(FillPatternType.SOLID_FOREGROUND);
        style.setAlignment(HorizontalAlignment.CENTER);
        style.setVerticalAlignment(VerticalAlignment.CENTER);
        style.setWrapText(true);
        style.setBorderTop(BorderStyle.THIN);
        style.setBorderBottom(BorderStyle.THIN);
        style.setBorderLeft(BorderStyle.THIN);
        style.setBorderRight(BorderStyle.THIN);
        style.setIndention((short) 1);
        return style;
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
        style.setLocked(false); // ô nhập: mở khóa (sheet được khóa ở cột tự tính + Mã chuyến)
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