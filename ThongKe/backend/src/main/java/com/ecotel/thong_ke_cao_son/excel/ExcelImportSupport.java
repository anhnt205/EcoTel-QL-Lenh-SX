package com.ecotel.thong_ke_cao_son.excel;

import com.ecotel.thong_ke_cao_son.enums.LoadLevelType;
import com.ecotel.thong_ke_cao_son.model.LoadLevel;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validator;
import org.apache.poi.ss.usermodel.*;
import org.springframework.web.multipart.MultipartFile;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Phần dùng chung của bộ nhập Excel Nhập liệu Vận tải / Khai thác (viết lại 2026-12-09, chủ dự án: "Sửa luôn" — file tải xuống
 * không nhập lại được vì bộ nhập đọc cột theo VỊ TRÍ cố định, lệch so với file xuất). Nay đọc theo TÊN CỘT ở dòng tiêu đề của
 * sheet đầu tiên: thêm / bớt / đổi chỗ cột không làm lệch dữ liệu.
 */
public final class ExcelImportSupport {

    private ExcelImportSupport() {
    }

    /**
     * TÊN CỘT trong file Excel = TIÊU ĐỀ BẢNG trên màn hình (2026-12-09, chủ dự án: "xuất đúng tiêu đề bảng trong pm cho tôi, ví dụ
     * nơi nhận tải (vỉa/kho)"). Bộ nhập vẫn gọi cột theo tên gốc (cột trái); file mới ghi tên màn hình (cột phải), file cũ (tên gốc)
     * vẫn tải lên được.
     */
    private static final Map<String, String> SCREEN_LABEL = Map.ofEntries(
            Map.entry("Nơi nhận tải", "Nơi nhận tải (Vỉa/Kho)"),
            Map.entry("Loại hàng", "Chủng loại hàng"),
            Map.entry("Mức tải", "Roda; Khác"),
            Map.entry("Số thẻ lương", "Thẻ lương"),
            Map.entry("Cung độ toàn tuyến (km)", "CĐ toàn tuyến (km)"),
            Map.entry("Cung độ dốc cục bộ (km)", "CĐ dốc cục bộ (km)"),
            Map.entry("Trừ vơi", "Trừ vơi (đất-m3, than-tấn)"),
            Map.entry("Nhiên liệu tồn đầu", "NL tồn đầu"),
            Map.entry("Nhiên liệu tồn cuối", "NL tồn cuối"),
            Map.entry("Nhiên liệu lĩnh", "NL lĩnh"));
    /** Tên màn hình (đã chuẩn hoá) → tên gốc đã chuẩn hoá. */
    private static final Map<String, String> ALIAS = new HashMap<>();
    /** Tên màn hình (đã chuẩn hoá) → tên gốc để hiển thị. */
    private static final Map<String, String> ORIGINAL_NAME = new HashMap<>();

    static {
        SCREEN_LABEL.forEach((original, screen) -> {
            ALIAS.put(key(screen), key(original));
            ORIGINAL_NAME.put(key(screen), original);
        });
        // file tải xuống trước 2026-12-28 ghi tiêu đề cũ
        ALIAS.put(key("Roda(2/3T); Khác"), key("Mức tải"));
        ORIGINAL_NAME.put(key("Roda(2/3T); Khác"), "Mức tải");
    }

    /** Cột TỰ TÍNH của file tải xuống (tô xám): bộ nhập bỏ qua — giá trị công thức không phải dữ liệu người dùng nhập. */
    private static final Set<String> DERIVED_COLUMNS = Set.of("nhân viên", "đvql xe", "đvql máy", "nhóm tầng nhận tải", "chủng loại xe",
            "nhóm vỉa", "nhóm hàng", "nhóm tầng xúc", "phân loại", "mô hình", "tỷ trọng", "tổng m3", "tổng tấn");

    /** Tiêu đề hiện trong file cho cột có tên gốc {@code original}. */
    public static String screenLabel(String original) {
        return SCREEN_LABEL.getOrDefault(original, original);
    }

    /** Tên gốc của một tiêu đề (tên màn hình hoặc tên cũ) — dùng cho kiểm thử và thông báo. */
    public static String originalName(String header) {
        return ORIGINAL_NAME.getOrDefault(key(header), header);
    }

    private static String canonicalKey(String header) {
        String k = key(header);
        return ALIAS.getOrDefault(k, k);
    }

    /** Ngày ghép từ ba cột Năm / Tháng / Ngày ("dd/MM/yyyy"); thiếu cả ba → rỗng; thiếu/sai một → chuỗi để báo "không hợp lệ". */
    static String dayOf(String year, String month, String day) {
        if (isEmpty(year) && isEmpty(month) && isEmpty(day)) return "";
        try {
            return String.format("%02d/%02d/%04d", (int) Double.parseDouble(day.trim().replace(',', '.')),
                    (int) Double.parseDouble(month.trim().replace(',', '.')), (int) Double.parseDouble(year.trim().replace(',', '.')));
        } catch (RuntimeException e) {
            return (day == null ? "" : day) + "/" + (month == null ? "" : month) + "/" + (year == null ? "" : year);
        }
    }

    private static boolean isEmpty(String s) {
        return s == null || s.isBlank();
    }

    private static final DateTimeFormatter DATE_FMT = DateTimeFormatter.ofPattern("d/M/yyyy");
    private static final Pattern OTHER = Pattern.compile("^(?:Khác\\s*\\()?\\s*(\\d+\\s*/\\s*[1-9]\\d*)\\s*\\)?$", Pattern.CASE_INSENSITIVE);

    /** Một dòng dữ liệu: số dòng Excel (từ 1) + giá trị theo tên cột đã chuẩn hoá; ô ngày đọc sẵn thành yyyy-MM-dd. */
    public static final class Line {
        final int number;
        private final Map<String, String> values;

        Line(int number, Map<String, String> values) {
            this.number = number;
            this.values = values;
        }

        public int number() {
            return number;
        }

        /** Bản sao đổi một ô (cột theo tên) — dùng để sửa lỗi gõ nhầm cột trước khi xử lý. */
        public Line with(String header, String value) {
            Map<String, String> copy = new java.util.HashMap<>(values);
            copy.put(key(header), value);
            return new Line(number, copy);
        }

        public String get(String header) {
            return values.getOrDefault(key(header), "");
        }

        public boolean blank(String... headers) {
            return Arrays.stream(headers).allMatch(h -> get(h).isEmpty());
        }
    }

    /** Toàn bộ sheet đầu tiên: tên các cột có trong file + các dòng có dữ liệu. */
    public record Sheet0(Set<String> headers, List<Line> lines, Map<String, Set<Long>> exported) {
        public boolean has(String header) {
            return headers.contains(key(header));
        }

        /**
         * Mã chuyến ở dòng nào KHÔNG có trong danh sách đã ghi lúc tải xuống = ô mã bị sửa / dán đè từ nơi khác (2026-12-09, chủ dự án:
         * "khoá dán vào các cột ấy"; Excel không chặn được dán đè mà vẫn cho xoá dòng) → từ chối cả file, nêu số dòng. File không có
         * danh sách (file cũ) thì bỏ qua.
         */
        public void assertCodesFromDownload(String kind, List<Line> coded) {
            Set<Long> known = exported.getOrDefault(kind, Set.of());
            if (known.isEmpty()) return;
            List<String> bad = new ArrayList<>();
            for (Line line : coded) {
                String raw = line.get(TRIP_CODE);
                if (raw.matches("\\d{1,18}") && !known.contains(Long.parseLong(raw))) bad.add(String.valueOf(line.number()));
            }
            if (!bad.isEmpty()) {
                throw new com.ecotel.thong_ke_cao_son.exception.BadRequestException("Cột Mã chuyến bị sửa ở dòng " + String.join(", ", bad.subList(0, Math.min(bad.size(), 10)))
                        + (bad.size() > 10 ? "…" : "") + " — mã không có trong file đã tải xuống. Không sửa/dán cột Mã chuyến; chuyến mới thì để trống ô mã.");
            }
        }

        /** Mã chuyến đã ghi vào file lúc tải xuống mà nay không còn ở dòng nào = người dùng đã xoá dòng đó. */
        public Set<Long> removedCodes(String kind) {
            if (!has(TRIP_CODE)) return Set.of(); // xoá cả CỘT mã không phải là xoá các chuyến
            Set<Long> removed = new LinkedHashSet<>(exported.getOrDefault(kind, Set.of()));
            removed.removeAll(ExcelImportRun.codesOf(lines));
            return removed;
        }
    }

    /** Sheet ẩn của file tải xuống: các Mã chuyến đã ghi vào file — CHỈ các mã này mới có thể bị coi là "đã xoá dòng". */
    private static final String EXPORTED_SHEET = "_ma_da_tai_";

    static void writeExportedCodes(Workbook workbook, String kind, Collection<Long> ids) {
        Sheet sheet = workbook.createSheet(EXPORTED_SHEET + kind);
        int r = 0;
        for (Long id : ids) {
            if (id != null) sheet.createRow(r++).createCell(0).setCellValue(id);
        }
        workbook.setSheetVisibility(workbook.getSheetIndex(sheet), SheetVisibility.VERY_HIDDEN);
    }

    private static Map<String, Set<Long>> exportedCodes(Workbook workbook) {
        Map<String, Set<Long>> found = new HashMap<>();
        for (Sheet sheet : workbook) {
            if (!sheet.getSheetName().startsWith(EXPORTED_SHEET)) continue;
            Set<Long> ids = new LinkedHashSet<>();
            for (Row row : sheet) {
                Cell cell = row.getCell(0);
                if (cell != null && cell.getCellType() == CellType.NUMERIC) ids.add((long) cell.getNumericCellValue());
            }
            found.put(sheet.getSheetName().substring(EXPORTED_SHEET.length()), ids);
        }
        return found;
    }

    static String key(String header) {
        return header == null ? "" : header.trim().replaceAll("\\s+", " ").toLowerCase(Locale.ROOT);
    }

    /** Đọc sheet đầu; thiếu cột bắt buộc → báo rõ cột nào (thường do chọn nhầm file). */
    public static Sheet0 read(MultipartFile file, String... requiredHeaders) {
        try (Workbook workbook = WorkbookFactory.create(file.getInputStream())) {
            Sheet sheet = workbook.getSheetAt(0);
            DataFormatter formatter = new DataFormatter();
            Row head = sheet.getRow(0);
            Map<String, Integer> columns = new LinkedHashMap<>();
            if (head != null) {
                for (Cell c : head) {
                    String k = canonicalKey(formatter.formatCellValue(c)); // tên màn hình → tên gốc
                    if (!k.isEmpty()) columns.putIfAbsent(k, c.getColumnIndex());
                }
            }
            // file mới ghi Thời gian thành ba cột Năm / Tháng / Ngày (2026-12-09)
            boolean splitDate = !columns.containsKey("thời gian") && columns.containsKey("năm") && columns.containsKey("tháng")
                    && columns.containsKey("ngày");
            Set<String> present = new LinkedHashSet<>(columns.keySet());
            if (splitDate) present.add("thời gian");
            List<String> missing = Arrays.stream(requiredHeaders).filter(h -> !present.contains(key(h))).toList();
            if (!missing.isEmpty()) {
                throw new IllegalArgumentException("File thiếu cột: " + String.join(", ", missing.stream()
                        .map(h -> h.equals("Thời gian") ? "Năm, Tháng, Ngày" : screenLabel(h)).toList())
                        + " — hãy dùng file tải xuống từ phần mềm (giữ nguyên dòng tiêu đề).");
            }
            List<Line> lines = new ArrayList<>();
            for (int r = 1; r <= sheet.getLastRowNum(); r++) {
                Row row = sheet.getRow(r);
                if (row == null) continue;
                Map<String, String> values = new HashMap<>();
                for (Map.Entry<String, Integer> e : columns.entrySet()) {
                    if (DERIVED_COLUMNS.contains(e.getKey())) continue; // cột phần mềm tự tính: công thức Excel, không phải dữ liệu nhập
                    Cell cell = row.getCell(e.getValue());
                    if (cell == null) continue;
                    String v = cellText(cell, formatter);
                    if (!v.isEmpty()) values.put(e.getKey(), v);
                }
                if (splitDate) {
                    String day = dayOf(values.get("năm"), values.get("tháng"), values.get("ngày"));
                    if (!day.isEmpty()) values.put("thời gian", day);
                }
                if (!values.isEmpty()) lines.add(new Line(r + 1, values));
            }
            return new Sheet0(present, lines, exportedCodes(workbook));
        } catch (IllegalArgumentException e) {
            throw new com.ecotel.thong_ke_cao_son.exception.BadRequestException(e.getMessage());
        } catch (Exception e) {
            throw new com.ecotel.thong_ke_cao_son.exception.BadRequestException("Không đọc được file Excel: " + e.getMessage());
        }
    }

    /**
     * Chữ của một ô. Ô SỐ (kể cả công thức) lấy GIÁ TRỊ THẬT, không lấy chữ đã định dạng (2026-12-09): định dạng #,##0 ghi
     * 1234 thành "1,234" (đọc ra 1.234), định dạng làm tròn thì ô không sửa bị coi là đã sửa, công thức thì đọc ra chữ công
     * thức. Giữ chữ hiển thị khi định dạng mang nghĩa: số 0 đệm đầu (mã "007"), phân số "1/2", phần trăm.
     */
    private static String cellText(Cell cell, DataFormatter formatter) {
        CellType type = cell.getCellType() == CellType.FORMULA ? cell.getCachedFormulaResultType() : cell.getCellType();
        if (type == CellType.NUMERIC) {
            if (DateUtil.isCellDateFormatted(cell)) return cell.getLocalDateTimeCellValue().toLocalDate().format(DATE_FMT);
            String format = cell.getCellStyle().getDataFormatString();
            double value = cell.getNumericCellValue();
            if (cell.getCellType() != CellType.FORMULA && format != null && format.matches("0{2,}|.*[?/%].*")) {
                return formatter.formatCellValue(cell).trim();
            }
            return new java.math.BigDecimal(value).round(new java.math.MathContext(12)).stripTrailingZeros().toPlainString();
        }
        if (cell.getCellType() == CellType.FORMULA) {
            return type == CellType.STRING ? cell.getStringCellValue().trim() : "";
        }
        return formatter.formatCellValue(cell).trim();
    }

    // ── 2026-12-09 (chủ dự án: "Cập nhật theo mã chuyến") ────────────────────────────────

    /** Cột mã chuyến ở cuối file tải xuống: có mã = cập nhật đúng chuyến đó; trống = chuyến mới. */
    public static final String TRIP_CODE = "Mã chuyến";

    /** Ghi chú trên tiêu đề cột mã chuyến. */
    static void tripCodeNote(Sheet sheet, Cell header) {
        CreationHelper helper = sheet.getWorkbook().getCreationHelper();
        ClientAnchor anchor = helper.createClientAnchor();
        anchor.setCol1(header.getColumnIndex() - 3);
        anchor.setCol2(header.getColumnIndex());
        anchor.setRow1(1);
        anchor.setRow2(6);
        Comment note = sheet.createDrawingPatriarch().createCellComment(anchor);
        note.setString(helper.createRichTextString("Giữ nguyên mã để nhập lại là CẬP NHẬT đúng chuyến này.\n"
                + "Muốn thêm chuyến mới (kể cả khi chép từ dòng cũ): để trống ô mã."));
        header.setCellComment(note);
    }

    static Long tripCode(Line line) {
        String raw = line.get(TRIP_CODE);
        if (raw.isEmpty()) return null;
        if (!raw.matches("\\d{1,18}")) throw new IllegalArgumentException("Mã chuyến không hợp lệ: '" + raw + "'");
        return Long.parseLong(raw);
    }

    static boolean same(Double a, Double b) {
        if (a == null || b == null) return a == null && b == null;
        return Math.abs(a - b) <= 1e-8 * Math.max(1, Math.abs(a)); // sai số do Excel làm tròn khi hiển thị
    }

    /**
     * Ô còn đúng chữ mà file tải xuống ghi cho giá trị đang lưu → giữ nguyên giá trị (không tra lại danh mục, dòng không sửa không
     * bao giờ bị coi là sửa). File không có cột đó → giữ nguyên. Ô bị xoá trống → null.
     */
    static <T> T keep(Sheet0 sheet, Line line, String header, String exported, T current, java.util.function.Function<String, T> parse) {
        if (!sheet.has(header)) return current;
        String raw = line.get(header);
        if (raw.equals(exported == null ? "" : exported.trim())) return current;
        return raw.isEmpty() ? null : parse.apply(raw);
    }

    static Double keepNumber(Sheet0 sheet, Line line, String header, Double current) {
        if (!sheet.has(header)) return current;
        Double value = number(header, line.get(header));
        return same(current, value) ? current : value;
    }

    static java.math.BigDecimal keepDecimal(Sheet0 sheet, Line line, String header, java.math.BigDecimal current) {
        if (!sheet.has(header)) return current;
        Double value = number(header, line.get(header));
        if (same(current == null ? null : current.doubleValue(), value)) return current;
        return value == null ? null : java.math.BigDecimal.valueOf(value);
    }

    /** Ô nhiên liệu ĐÃ SỬA (khác số trên phiếu); trống hoặc không đổi → null = giữ nguyên. */
    static Double editedFuel(Sheet0 sheet, Line line, String header, Double current) {
        if (!sheet.has(header)) return null;
        Double value = number(header, line.get(header));
        return value == null || same(current, value) ? null : value;
    }

    public static LocalDate date(String raw) {
        if (raw == null || raw.isBlank()) throw new IllegalArgumentException("Thời gian không được để trống");
        try {
            return LocalDate.parse(raw.trim(), DATE_FMT);
        } catch (Exception e) {
            throw new IllegalArgumentException("Thời gian không hợp lệ: '" + raw + "' (định dạng dd/MM/yyyy)");
        }
    }

    public static Double number(String label, String raw) {
        if (raw == null || raw.isBlank()) return null;
        String v = raw.trim();
        if (v.matches("[-+]?\\d+,\\d+")) v = v.replace(',', '.'); // gõ kiểu Việt "3,15"
        try {
            return Double.parseDouble(v);
        } catch (NumberFormatException e) {
            throw new IllegalArgumentException(label + " không phải số: '" + raw + "'");
        }
    }

    public static java.math.BigDecimal decimal(String label, String raw) {
        Double d = number(label, raw);
        return d == null ? null : java.math.BigDecimal.valueOf(d);
    }

    public static Integer integer(String label, String raw) {
        Double d = number(label, raw);
        if (d == null) return null;
        if (d != Math.rint(d)) throw new IllegalArgumentException(label + " phải là số nguyên: '" + raw + "'");
        return d.intValue();
    }

    /** "Mức tải": trống / "Đủ tải" · "Roda(2/3T)" (cả các cách ghi cũ) · "x/y" hoặc "Khác (x/y)". */
    public static LoadLevel loadLevel(String raw) {
        String v = raw == null ? "" : raw.trim();
        LoadLevel out = new LoadLevel();
        if (v.isEmpty() || "Đủ tải".equalsIgnoreCase(v)) {
            out.setType(LoadLevelType.FULL_LOAD);
            return out;
        }
        LoadLevel roda = LoadLevel.parseRodaLabel(v);
        if (roda != null) return roda;
        Matcher m = OTHER.matcher(v);
        if (m.matches()) {
            out.setType(LoadLevelType.OTHER);
            out.setCustomValue(m.group(1).replaceAll("\\s+", ""));
            return out;
        }
        throw new IllegalArgumentException("Mức tải không hợp lệ: '" + raw + "' (chấp nhận 'Đủ tải', 'Roda', hoặc x/y ví dụ 1/2)");
    }

    /** Kiểm đúng các ràng buộc như khi lưu từ form (@Valid ở controller không chạy khi gọi thẳng dịch vụ). */
    public static void validate(Validator validator, Object request) {
        Set<ConstraintViolation<Object>> bad = validator.validate(request);
        if (!bad.isEmpty()) {
            throw new IllegalArgumentException(bad.stream().map(ConstraintViolation::getMessage).sorted().distinct()
                    .reduce((a, b) -> a + "; " + b).orElse("Dữ liệu không hợp lệ"));
        }
    }

    public static <T> T found(Optional<T> value, String label, String raw) {
        if (raw == null || raw.isBlank()) throw new IllegalArgumentException("Thiếu " + label);
        return value.orElseThrow(() -> new IllegalArgumentException("Không tìm thấy " + label + " '" + raw + "'"));
    }
}
