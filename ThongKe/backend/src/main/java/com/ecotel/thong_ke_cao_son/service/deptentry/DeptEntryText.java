package com.ecotel.thong_ke_cao_son.service.deptentry;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * CHỮ HIỂN THỊ từng cột của bảng Nhập liệu phân xưởng — MỘT nơi duy nhất (như {@code TripGridText} của Vận tải), để chữ hiển thị =
 * chữ lọc ⋮ = chữ tìm kiếm. Phần SQL lọc / sắp ({@link DeptEntryGridSql#cellText}) PHẢI cho đúng cùng kết quả với {@link #cell}: đổi
 * quy tắc hiển thị thì sửa CẢ HAI chỗ (có test đối chiếu trên PostgreSQL thật: DeptEntryGridDbTest).
 *
 * <p>Quy tắc: chuỗi → nguyên văn; số → gọn (12,50 → "12.5", không ký hiệu khoa học); true → "Có"; false / null / thiếu → "".
 */
public final class DeptEntryText {

    private DeptEntryText() {
    }

    public static final String YES = "Có";

    // Ứng dụng KHÔNG có bean ObjectMapper (Jackson 2) để tiêm — tự tạo (xem UserUiLayoutController).
    private static final ObjectMapper JSON = new ObjectMapper().enable(DeserializationFeature.USE_BIG_DECIMAL_FOR_FLOATS);
    private static final TypeReference<LinkedHashMap<String, Object>> MAP = new TypeReference<>() {
    };

    /** Đọc cột jsonb (dạng chữ) → Map; số được chuẩn hoá gọn. Chuỗi rỗng / hỏng → Map rỗng. */
    public static Map<String, Object> parseData(String json) {
        if (json == null || json.isBlank()) return new LinkedHashMap<>();
        try {
            return normalize(JSON.readValue(json, MAP));
        } catch (JsonProcessingException e) {
            return new LinkedHashMap<>();
        }
    }

    /** Làm gọn mọi số trong data (BigDecimal bỏ số 0 thừa; Double của Hibernate → BigDecimal) để mọi đường ra cùng một dạng. */
    public static Map<String, Object> normalize(Map<String, Object> data) {
        Map<String, Object> out = new LinkedHashMap<>();
        if (data == null) return out;
        data.forEach((k, v) -> out.put(k, v instanceof BigDecimal b ? DeptEntryValidator.compact(b)
                : v instanceof Double || v instanceof Float ? DeptEntryValidator.compact(BigDecimal.valueOf(((Number) v).doubleValue()))
                : v));
        return out;
    }

    public static String cell(Object v) {
        if (v == null) return "";
        if (v instanceof Boolean b) return b ? YES : "";
        if (v instanceof BigDecimal d) return DeptEntryValidator.compact(d).toPlainString();
        if (v instanceof Double || v instanceof Float) return DeptEntryValidator.compact(BigDecimal.valueOf(((Number) v).doubleValue())).toPlainString();
        return String.valueOf(v);
    }

    /** Chữ các cột của một dòng: year / month / day / shift / note + mọi khoá trong data (cột hệ thống đứng trước). */
    public static Map<String, String> cells(LocalDate reportDate, Integer shiftName, String note, Map<String, Object> data) {
        Map<String, String> c = new LinkedHashMap<>();
        c.put("year", reportDate == null ? "" : String.valueOf(reportDate.getYear()));
        c.put("month", reportDate == null ? "" : String.valueOf(reportDate.getMonthValue()));
        c.put("day", reportDate == null ? "" : String.valueOf(reportDate.getDayOfMonth()));
        c.put("shift", shiftName == null ? "" : String.valueOf(shiftName));
        c.put("note", note == null ? "" : note);
        if (data != null) data.forEach((k, v) -> c.putIfAbsent(k, cell(v)));
        return c;
    }
}
