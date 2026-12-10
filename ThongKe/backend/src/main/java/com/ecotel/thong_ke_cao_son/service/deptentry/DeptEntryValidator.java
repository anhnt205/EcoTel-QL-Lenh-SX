package com.ecotel.thong_ke_cao_son.service.deptentry;

import com.ecotel.thong_ke_cao_son.exception.BadRequestException;

import java.math.BigDecimal;
import java.math.BigInteger;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Kiểm tra đầu vào Nhập liệu phân xưởng (2026-12-09). Cột JSON {@code data} nhận dữ liệu do người dùng gửi lên nên PHẢI chặn
 * payload khổng lồ / khoá lạ: tối đa {@link #MAX_KEYS} khoá, khoá chỉ gồm chữ-số-gạch dưới ({@link #KEY}), giá trị là
 * chuỗi / số / true-false / null. Khoá của cột hệ thống (year, month, day, shift, note) bị cấm để không trùng cột hiển thị.
 */
public final class DeptEntryValidator {

    private DeptEntryValidator() {
    }

    public static final int MAX_KEYS = 60;
    public static final int MAX_KEY_LENGTH = 40;
    public static final int MAX_TEXT = 500;
    public static final int MAX_NOTE = 2000;
    public static final int MAX_BULK = 1000;
    public static final int MAX_DELETE_IDS = 5000;
    /** Khoá cột / khoá data hợp lệ: chữ, số, gạch dưới, 1–40 ký tự. Cũng là whitelist chống chèn SQL cho tên cột gửi lên khi lọc / sắp. */
    public static final Pattern KEY = Pattern.compile("^[A-Za-z0-9_]{1," + MAX_KEY_LENGTH + "}$");
    /** Cột hệ thống của bảng — không dùng làm khoá trong data. */
    public static final Set<String> SYSTEM_COLUMNS = Set.of("year", "month", "day", "shift", "note", "enteredBy");

    private static final LocalDate MIN_DATE = LocalDate.of(2000, 1, 1);
    private static final LocalDate MAX_DATE = LocalDate.of(2100, 12, 31);
    private static final BigDecimal MAX_ABS = new BigDecimal("1e15");
    private static final int MAX_SCALE = 12;

    public static boolean isValidKey(String key) {
        return key != null && KEY.matcher(key).matches();
    }

    public static void requireDate(LocalDate d) {
        if (d == null) throw new BadRequestException("Ngày là bắt buộc");
        if (d.isBefore(MIN_DATE) || d.isAfter(MAX_DATE)) throw new BadRequestException("Ngày không hợp lệ: " + d);
    }

    public static String cleanNote(String note) {
        if (note == null) return null;
        if (note.length() > MAX_NOTE) throw new BadRequestException("Ghi chú tối đa " + MAX_NOTE + " ký tự");
        if (note.indexOf('\u0000') >= 0) throw new BadRequestException("Ghi chú chứa ký tự không hợp lệ");
        return note.isBlank() ? null : note;
    }

    /** Trả bản sao đã chuẩn hoá của data (số → BigDecimal gọn, giữ thứ tự khoá); ném 400 nếu sai. */
    public static Map<String, Object> cleanData(Map<String, ?> data) {
        Map<String, Object> out = new LinkedHashMap<>();
        if (data == null) return out;
        if (data.size() > MAX_KEYS) throw new BadRequestException("Dữ liệu tối đa " + MAX_KEYS + " trường mỗi dòng");
        for (Map.Entry<String, ?> e : data.entrySet()) {
            String key = e.getKey();
            if (!isValidKey(key)) {
                throw new BadRequestException("Tên trường không hợp lệ: '" + abbreviate(key) + "' (chỉ chữ, số, gạch dưới; tối đa "
                        + MAX_KEY_LENGTH + " ký tự)");
            }
            if (SYSTEM_COLUMNS.contains(key)) {
                throw new BadRequestException("Tên trường '" + key + "' trùng cột hệ thống — hãy đặt tên khác");
            }
            out.put(key, cleanValue(key, e.getValue()));
        }
        return out;
    }

    private static Object cleanValue(String key, Object v) {
        if (v == null || v instanceof Boolean) return v;
        if (v instanceof CharSequence s) {
            if (s.length() > MAX_TEXT) throw new BadRequestException("Trường '" + key + "' tối đa " + MAX_TEXT + " ký tự");
            String text = s.toString();
            if (text.indexOf('\u0000') >= 0) throw new BadRequestException("Trường '" + key + "' chứa ký tự không hợp lệ");
            return text;
        }
        if (v instanceof Number n) return cleanNumber(key, n);
        throw new BadRequestException("Trường '" + key + "' chỉ nhận chữ, số, đúng/sai hoặc để trống");
    }

    private static BigDecimal cleanNumber(String key, Number n) {
        BigDecimal d;
        if (n instanceof BigDecimal b) d = b;
        else if (n instanceof BigInteger i) d = new BigDecimal(i);
        else if (n instanceof Double || n instanceof Float) {
            double x = n.doubleValue();
            if (Double.isNaN(x) || Double.isInfinite(x)) throw new BadRequestException("Trường '" + key + "' không phải số hợp lệ");
            d = BigDecimal.valueOf(x);
        } else d = BigDecimal.valueOf(n.longValue());
        if (d.abs().compareTo(MAX_ABS) >= 0) throw new BadRequestException("Trường '" + key + "': số quá lớn");
        if (d.scale() > MAX_SCALE) d = d.setScale(MAX_SCALE, RoundingMode.HALF_UP);
        return compact(d);
    }

    /** Số gọn: bỏ số 0 thừa cuối phần thập phân, không dùng ký hiệu khoa học (1000 chứ không phải 1E+3). */
    public static BigDecimal compact(BigDecimal d) {
        if (d.signum() == 0) return BigDecimal.ZERO;
        BigDecimal s = d.stripTrailingZeros();
        return s.scale() < 0 ? s.setScale(0) : s;
    }

    private static String abbreviate(String s) {
        if (s == null) return "null";
        return s.length() > 40 ? s.substring(0, 40) + "…" : s;
    }
}
