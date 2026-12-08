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

        public String get(String header) {
            return values.getOrDefault(key(header), "");
        }

        public boolean blank(String... headers) {
            return Arrays.stream(headers).allMatch(h -> get(h).isEmpty());
        }
    }

    /** Toàn bộ sheet đầu tiên: tên các cột có trong file + các dòng có dữ liệu. */
    public record Sheet0(Set<String> headers, List<Line> lines) {
        public boolean has(String header) {
            return headers.contains(key(header));
        }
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
                    String k = key(formatter.formatCellValue(c));
                    if (!k.isEmpty()) columns.putIfAbsent(k, c.getColumnIndex());
                }
            }
            List<String> missing = Arrays.stream(requiredHeaders).filter(h -> !columns.containsKey(key(h))).toList();
            if (!missing.isEmpty()) {
                throw new IllegalArgumentException("File thiếu cột: " + String.join(", ", missing)
                        + " — hãy dùng file tải xuống từ phần mềm (giữ nguyên dòng tiêu đề).");
            }
            List<Line> lines = new ArrayList<>();
            for (int r = 1; r <= sheet.getLastRowNum(); r++) {
                Row row = sheet.getRow(r);
                if (row == null) continue;
                Map<String, String> values = new HashMap<>();
                for (Map.Entry<String, Integer> e : columns.entrySet()) {
                    Cell cell = row.getCell(e.getValue());
                    if (cell == null) continue;
                    String v = cell.getCellType() == CellType.NUMERIC && DateUtil.isCellDateFormatted(cell)
                            ? cell.getLocalDateTimeCellValue().toLocalDate().format(DATE_FMT)
                            : formatter.formatCellValue(cell).trim();
                    if (!v.isEmpty()) values.put(e.getKey(), v);
                }
                if (!values.isEmpty()) lines.add(new Line(r + 1, values));
            }
            return new Sheet0(columns.keySet(), lines);
        } catch (IllegalArgumentException e) {
            throw new com.ecotel.thong_ke_cao_son.exception.BadRequestException(e.getMessage());
        } catch (Exception e) {
            throw new com.ecotel.thong_ke_cao_son.exception.BadRequestException("Không đọc được file Excel: " + e.getMessage());
        }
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
        throw new IllegalArgumentException("Mức tải không hợp lệ: '" + raw + "' (chấp nhận 'Đủ tải', 'Roda(2/3T)', hoặc x/y ví dụ 1/2)");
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
