package com.ecotel.thong_ke_cao_son.excel;

import org.apache.poi.ss.usermodel.*;
import org.apache.poi.ss.util.CellRangeAddressList;

import java.util.Comparator;
import java.util.List;
import java.util.Objects;

/**
 * Sheet DANH MỤC + ô CHỌN thả xuống cho file Excel tải xuống của Nhập liệu (2026-12-08, chủ dự án: "Khi tải xuống excel, cột
 * nào chọn danh mục thì bạn xuất cả danh sách danh mục, đặt là các sheet bên cạnh … các ô nhập excel ở danh sách chuyến sẽ đổ
 * xuống để chọn").
 *
 * <p>Mỗi danh mục một sheet (cột A = Mã, cột B = Tên); cột tương ứng của sheet dữ liệu được gắn Data Validation dạng danh sách
 * trỏ tới cột Mã của sheet đó. Giá trị chọn = MÃ (mã là duy nhất — bộ nhập tra theo mã trước, xem {@link CatalogLookup}). Ô gõ
 * ngoài danh sách thì Excel báo lỗi. Ô chọn áp cho cả các dòng trống phía dưới để nhập thêm chuyến.
 */
public final class ExcelCatalogDropdowns {

    /** Số dòng trống phía dưới dữ liệu vẫn có ô chọn (để nhập thêm chuyến). */
    static final int EXTRA_ROWS = 1000;

    /** {@code attrs} = các cột phụ ghi từ cột C của sheet danh mục (vd ĐVQL, Chủng loại xe) — để ô tính tra theo mã đã chọn. */
    public record Item(Object code, String name, List<String> attrs) {
        public Item(Object code, String name) {
            this(code, name, List.of());
        }
    }

    /** Sheet danh mục đã ghi: tên sheet + dòng Excel cuối (dùng dựng công thức tra). */
    private record Sheet0(String sheetName, int endRow) {}

    private final java.util.Map<String, Sheet0> sheets = new java.util.HashMap<>();

    private final Workbook workbook;
    private final Sheet dataSheet;
    private final CellStyle headerStyle;
    private final CellStyle textStyle;

    public ExcelCatalogDropdowns(Workbook workbook, Sheet dataSheet, CellStyle headerStyle) {
        this.workbook = workbook;
        this.dataSheet = dataSheet;
        this.headerStyle = headerStyle;
        this.textStyle = workbook.createCellStyle();
        this.textStyle.setDataFormat(workbook.createDataFormat().getFormat("@"));
        this.textStyle.setLocked(false);
    }

    /**
     * Thêm sheet {@code title} chứa danh mục và gắn ô chọn cho cột {@code column} của sheet dữ liệu, từ dòng 2 tới
     * {@code lastDataRow} + {@link #EXTRA_ROWS}. Mục trùng mã chỉ giữ một; mục không có mã bị bỏ (không chọn được).
     */
    public void add(String title, int column, List<Item> items, int lastDataRow) {
        add(title, column, items, lastDataRow, new String[0]);
    }

    /** {@code attrHeaders}: tiêu đề các cột phụ (cột C trở đi) của sheet danh mục — xem {@link Item#attrs()}. */
    public void add(String title, int column, List<Item> items, int lastDataRow, String... attrHeaders) {
        List<Item> list = items.stream()
                .filter(i -> i.code() != null && !String.valueOf(i.code()).isBlank())
                .collect(java.util.stream.Collectors.toMap(i -> String.valueOf(i.code()).trim(), i -> i, (a, b) -> a,
                        java.util.LinkedHashMap::new))
                .values().stream()
                .sorted(Comparator.comparing(i -> String.valueOf(i.code()), ExcelCatalogDropdowns::naturalCompare))
                .toList();

        Sheet sheet = workbook.createSheet(safeSheetName(title));
        Row head = sheet.createRow(0);
        cell(head, 0, "Mã", headerStyle);
        cell(head, 1, "Tên", headerStyle);
        for (int a = 0; a < attrHeaders.length; a++) {
            cell(head, 2 + a, attrHeaders[a], headerStyle);
            sheet.setColumnWidth(2 + a, 22 * 256);
        }
        sheet.setColumnWidth(0, 18 * 256);
        sheet.setColumnWidth(1, 42 * 256);
        int r = 1;
        for (Item it : list) {
            Row row = sheet.createRow(r++);
            Cell c = row.createCell(0);
            if (it.code() instanceof Number n) {
                c.setCellValue(n.doubleValue());
            } else {
                c.setCellValue(String.valueOf(it.code()).trim());
                c.setCellStyle(textStyle);
            }
            row.createCell(1).setCellValue(it.name() != null ? it.name() : "");
            for (int a = 0; a < attrHeaders.length; a++) {
                String v = a < it.attrs().size() ? it.attrs().get(a) : null;
                row.createCell(2 + a).setCellValue(v != null ? v : "");
            }
        }
        sheet.createFreezePane(0, 1);

        int endRow = list.isEmpty() ? 2 : r; // dòng Excel cuối có mã (r = số dòng đã ghi kể cả tiêu đề); rỗng vẫn trỏ 1 ô
        sheets.put(title, new Sheet0(sheet.getSheetName(), endRow));
        String ref = "'" + sheet.getSheetName().replace("'", "''") + "'!$A$2:$A$" + endRow;
        // cột chứa MÃ dạng chữ ở sheet dữ liệu: định dạng Text để gõ "106" vẫn là chữ "106", khớp danh sách
        boolean textCodes = list.stream().anyMatch(i -> !(i.code() instanceof Number));
        if (textCodes) dataSheet.setDefaultColumnStyle(column, textStyle);
        DataValidationHelper helper = dataSheet.getDataValidationHelper();
        DataValidationConstraint constraint = helper.createFormulaListConstraint(ref);
        DataValidation v = helper.createValidation(constraint, rows(column, lastDataRow));
        v.setShowErrorBox(true);
        v.setErrorStyle(DataValidation.ErrorStyle.STOP);
        v.createErrorBox("Không có trong danh mục", "Chọn " + title + " trong danh sách (xem sheet \"" + sheet.getSheetName() + "\").");
        v.setSuppressDropDownArrow(true); // XSSF: true = HIỆN mũi tên thả xuống
        dataSheet.addValidationData(v);
    }

    /**
     * Khóa cột do hệ thống ghi (Mã chuyến) — 2026-12-09, chủ dự án: "cột id ... ko cho chỉnh sửa, chỉ được xoá đi". Ô có kiểm tra
     * luôn sai: GÕ giá trị vào bị chặn, nhưng XOÁ ô vẫn được (Excel không kiểm tra khi xoá). Dán đè thì Excel không chặn.
     */
    public void lockColumn(int column, int lastDataRow) {
        lockColumn(column, lastDataRow, "Cột do phần mềm ghi", "Không được sửa ô này — chỉ được xoá. Để trống ô = chuyến mới.");
    }

    public void lockColumn(int column, int lastDataRow, String title, String message) {
        DataValidationHelper helper = dataSheet.getDataValidationHelper();
        DataValidation v = helper.createValidation(helper.createCustomConstraint("FALSE"), rows(column, lastDataRow));
        v.setShowErrorBox(true);
        v.setErrorStyle(DataValidation.ErrorStyle.STOP);
        v.createErrorBox(title, message);
        dataSheet.addValidationData(v);
    }

    /**
     * Cột TỰ TÍNH tra theo danh mục (2026-12-09, chủ dự án: "chọn máy xúc A thì nó nhảy ĐVQL của máy xúc đó trong excel luôn"):
     * công thức INDEX/MATCH trên sheet danh mục {@code title}, cột {@code sheetColumn} (0 = Mã, 1 = Tên, 2.. = cột phụ), theo mã ở
     * cột {@code keyColumn} của cùng dòng. Ghi cho cả dòng trống phía dưới (như ô chọn). Ô tô xám + khóa gõ.
     */
    public void lookupColumn(int column, String title, int sheetColumn, int keyColumn, int lastDataRow, CellStyle style) {
        Sheet0 s = Objects.requireNonNull(sheets.get(title), "Chưa có sheet danh mục " + title);
        String q = "'" + s.sheetName().replace("'", "''") + "'!";
        String col = org.apache.poi.ss.util.CellReference.convertNumToColString(sheetColumn);
        String key = org.apache.poi.ss.util.CellReference.convertNumToColString(keyColumn);
        for (int r = 1; r <= Math.min(Math.max(lastDataRow, 1) + EXTRA_ROWS, 1_048_575); r++) {
            String k = key + (r + 1);
            String values = q + "$" + col + "$2:$" + col + "$" + s.endRow();
            String codes = q + "$A$2:$A$" + s.endRow();
            formula(r, column, "IF(" + k + "=\"\",\"\",IFERROR(INDEX(" + values + ",MATCH(" + k + "," + codes + ",0)),\"\"))", style);
        }
        lockColumn(column, lastDataRow, "Cột do phần mềm tự tính", "Không sửa ô này — phần mềm tự tính theo ô bạn chọn.");
    }

    /** Cột tự tính theo công thức tuỳ ý ({@code template} dùng {@code {r}} = số dòng Excel). */
    public void formulaColumn(int column, String template, int lastDataRow, CellStyle style) {
        for (int r = 1; r <= Math.min(Math.max(lastDataRow, 1) + EXTRA_ROWS, 1_048_575); r++) {
            formula(r, column, template.replace("{r}", String.valueOf(r + 1)), style);
        }
        lockColumn(column, lastDataRow, "Cột do phần mềm tự tính", "Không sửa ô này — phần mềm tự tính theo ô bạn nhập.");
    }

    private void formula(int rowIdx, int column, String formula, CellStyle style) {
        Row row = dataSheet.getRow(rowIdx) != null ? dataSheet.getRow(rowIdx) : dataSheet.createRow(rowIdx);
        Cell c = row.getCell(column) != null ? row.getCell(column) : row.createCell(column);
        c.setCellFormula(formula);
        if (style != null) c.setCellStyle(style);
    }

    /**
     * KHÓA SHEET (2026-12-09, chủ dự án: "chặn từ excel đi" — dán đè Ctrl+V cũng không lọt): chỉ ô KHÔNG mở khóa mới bị chặn (cột tự
     * tính + Mã chuyến); không mật khẩu. Vẫn cho định dạng cột (Unhide cột Mã chuyến), lọc, sắp xếp, thêm dòng. Xoá cả dòng cần
     * Review → Unprotect Sheet (Excel không xoá được dòng có ô khóa).
     */
    public void protect() {
        org.apache.poi.xssf.usermodel.XSSFSheet s = (org.apache.poi.xssf.usermodel.XSSFSheet) dataSheet;
        s.enableLocking();
        s.lockFormatColumns(false);
        s.lockFormatRows(false);
        s.lockFormatCells(false);
        s.lockAutoFilter(false);
        s.lockSort(false);
        s.lockInsertRows(false);
        s.lockDeleteRows(false);
    }

    /** Cột nhập mở khóa cả ở dòng trống phía dưới (nhập thêm chuyến). */
    public void unlockInputColumns(java.util.Collection<Integer> columns) {
        CellStyle blank = workbook.createCellStyle();
        blank.setLocked(false);
        for (int c : columns) dataSheet.setDefaultColumnStyle(c, blank);
    }

    /** Ô chọn từ danh sách cố định (vd Mức tải) — CHỈ gợi ý, vẫn cho gõ giá trị khác (vd mức tải dạng x/y). */
    public void addFixed(int column, String[] values, int lastDataRow) {
        DataValidationHelper helper = dataSheet.getDataValidationHelper();
        DataValidation v = helper.createValidation(helper.createExplicitListConstraint(values), rows(column, lastDataRow));
        v.setShowErrorBox(false);
        v.setSuppressDropDownArrow(true);
        dataSheet.addValidationData(v);
    }

    private static CellRangeAddressList rows(int column, int lastDataRow) {
        int last = Math.min(Math.max(lastDataRow, 1) + EXTRA_ROWS, 1_048_575);
        return new CellRangeAddressList(1, last, column, column);
    }

    private static void cell(Row row, int col, String value, CellStyle style) {
        Cell c = row.createCell(col);
        c.setCellValue(value);
        if (style != null) c.setCellStyle(style);
    }

    /** Tên sheet Excel: tối đa 31 ký tự, không chứa : \ / ? * [ ]. */
    static String safeSheetName(String title) {
        String s = Objects.requireNonNullElse(title, "Danh mục").replaceAll("[:\\\\/?*\\[\\]]", "-").trim();
        return s.length() > 31 ? s.substring(0, 31) : s;
    }

    /** So mã tự nhiên: "96" < "100" < "101A". */
    static int naturalCompare(String a, String b) {
        int i = 0, j = 0;
        while (i < a.length() && j < b.length()) {
            char ca = a.charAt(i), cb = b.charAt(j);
            if (Character.isDigit(ca) && Character.isDigit(cb)) {
                int si = i, sj = j;
                while (i < a.length() && Character.isDigit(a.charAt(i))) i++;
                while (j < b.length() && Character.isDigit(b.charAt(j))) j++;
                String na = a.substring(si, i).replaceFirst("^0+(?=.)", ""), nb = b.substring(sj, j).replaceFirst("^0+(?=.)", "");
                int c = na.length() != nb.length() ? Integer.compare(na.length(), nb.length()) : na.compareTo(nb);
                if (c != 0) return c;
            } else {
                int c = Character.compare(Character.toLowerCase(ca), Character.toLowerCase(cb));
                if (c != 0) return c;
                i++;
                j++;
            }
        }
        return Integer.compare(a.length() - i, b.length() - j);
    }
}
