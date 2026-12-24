package com.ecotel.thong_ke_cao_son.service.deptentry;

import com.ecotel.thong_ke_cao_son.enums.DeptEntryKind;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.service.DateRangeGuard;
import com.ecotel.thong_ke_cao_son.service.grid.GridEngine.Request;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Dựng SQL của bảng Nhập liệu phân xưởng — LỌC / TÌM / SẮP / ĐẾM / GIÁ TRỊ LỌC ⋮ đều ở PostgreSQL (docs/PERFORMANCE_CONVENTIONS.md
 * mục A): máy chủ chỉ đọc đúng một trang, không tải cả khoảng ngày về rồi lọc trong bộ nhớ. Truy vấn luôn có {@code kind} + khoảng ngày
 * ≤ 93 ngày → đi chỉ mục (kind, report_date[, shift_id]).
 *
 * <p><b>Chống chèn SQL:</b> tên cột / khoá JSON gửi lên KHÔNG bao giờ được nối vào câu SQL — luôn là tham số ràng buộc
 * ({@code e.data -> CAST(:k AS text)}) và đã qua whitelist {@link DeptEntryValidator#KEY}. Phần chữ nối vào SQL chỉ là hằng cố định
 * và tên tham số do chính lớp này sinh ra.
 *
 * <p>Chữ của ô ({@link #cellText}) khớp {@link DeptEntryText#cell}: chuỗi nguyên văn, số gọn, true → "Có", còn lại "".
 */
public final class DeptEntryGridSql {

    private DeptEntryGridSql() {
    }

    public static final int MAX_VALUES = 500;
    public static final int MAX_Q_LENGTH = 200;
    public static final int MAX_FILTER_COLUMNS = 60;
    public static final int MAX_FILTER_VALUES = 5000;
    /** Trang tối đa — chặn OFFSET khổng lồ. */
    public static final int MAX_PAGE_INDEX = 100_000;

    private static final String FROM = " FROM dept_entries e LEFT JOIN shifts s ON s.id = e.shift_id";

    public record Query(String sql, MapSqlParameterSource params) {
    }

    // ═════════════════════════════ biểu thức cột ═════════════════════════════

    /** Biểu thức SQL (kiểu text) cho CHỮ của một cột; khoá data được bind vào tham số {@code paramName}. */
    static String cellText(String col, String paramName, MapSqlParameterSource params) {
        return switch (col) {
            case "year" -> "CAST(CAST(EXTRACT(YEAR FROM e.report_date) AS integer) AS text)";
            case "month" -> "CAST(CAST(EXTRACT(MONTH FROM e.report_date) AS integer) AS text)";
            case "day" -> "CAST(CAST(EXTRACT(DAY FROM e.report_date) AS integer) AS text)";
            // ngày đầy đủ yyyy-MM-dd — danh sách ngày có số liệu (Khoan "Sản lượng ngày", 2026-12-16; chỉ dùng cho grid/values)
            case "date" -> "TO_CHAR(e.report_date, 'YYYY-MM-DD')";
            case "shift" -> "COALESCE(CAST(s.name AS text), '')";
            case "note" -> "COALESCE(e.note, '')";
            case "enteredBy" -> "COALESCE(e.created_by_name, '')";
            // "yyyy-MM-dd|người nhập" — cột Người nhập của danh sách ngày có số liệu (2026-12-24, chủ dự án: "hiển thị người nhập cho tôi"; chỉ grid/values)
            case "dateEnteredBy" -> "TO_CHAR(e.report_date, 'YYYY-MM-DD') || '|' || COALESCE(e.created_by_name, '')";
            default -> {
                requireKey(col);
                params.addValue(paramName, col);
                String k = "CAST(:" + paramName + " AS text)";
                yield "(CASE jsonb_typeof(e.data -> " + k + ")"
                        + " WHEN 'string' THEN e.data ->> " + k
                        + " WHEN 'number' THEN CAST(trim_scale(CAST(e.data ->> " + k + " AS numeric)) AS text)"
                        + " WHEN 'boolean' THEN (CASE WHEN (e.data -> " + k + ") = 'true'::jsonb THEN '" + DeptEntryText.YES + "' ELSE '' END)"
                        + " ELSE '' END)";
            }
        };
    }

    private static void requireKey(String col) {
        if (!DeptEntryValidator.isValidKey(col)) {
            throw new BadRequestException("Tên cột không hợp lệ: '" + (col == null ? "null" : col.length() > 40 ? col.substring(0, 40) + "…" : col) + "'");
        }
    }

    /** Chữ của một giá trị JSON (cột {@code value} của jsonb_each) — dùng cho tìm kiếm toàn dòng. */
    private static final String VALUE_TEXT = "(CASE jsonb_typeof(kv.value)"
            + " WHEN 'string' THEN kv.value #>> '{}'"
            + " WHEN 'number' THEN CAST(trim_scale(CAST(kv.value #>> '{}' AS numeric)) AS text)"
            + " WHEN 'boolean' THEN (CASE WHEN kv.value = 'true'::jsonb THEN '" + DeptEntryText.YES + "' ELSE '' END)"
            + " ELSE '' END)";

    // ═════════════════════════════ WHERE ═════════════════════════════

    /** Escape %, _ và \ cho ILIKE ... ESCAPE '\'. */
    public static String likePattern(String q) {
        String esc = q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
        return "%" + esc + "%";
    }

    public static boolean isFiltered(Request r) {
        return Boolean.TRUE.equals(r.pageFiltered()) || (r.q() != null && !r.q().isBlank())
                || (r.filters() != null && r.filters().values().stream().anyMatch(v -> v != null));
    }

    /** Điều kiện lọc (kind + ngày + ca + từ khoá + lọc ⋮); bỏ bộ lọc của cột {@code exceptCol} khi lấy giá trị của chính cột đó. */
    private static String where(DeptEntryKind kind, Request r, String exceptCol, MapSqlParameterSource p) {
        DateRangeGuard.requireOrdered(r.fromDate(), r.toDate());
        StringBuilder w = new StringBuilder(" WHERE e.kind = :kind AND e.report_date BETWEEN :fromDate AND :toDate");
        p.addValue("kind", kind.name());
        p.addValue("fromDate", r.fromDate());
        p.addValue("toDate", r.toDate());
        if (r.shiftIds() != null && !r.shiftIds().isEmpty()) {
            if (r.shiftIds().size() > 100) throw new BadRequestException("Chọn quá nhiều ca");
            w.append(" AND e.shift_id IN (:shiftIds)");
            p.addValue("shiftIds", r.shiftIds());
        }
        String q = r.q() == null ? "" : r.q().trim();
        if (!q.isEmpty()) {
            if (q.length() > MAX_Q_LENGTH) q = q.substring(0, MAX_Q_LENGTH);
            p.addValue("q", likePattern(q));
            w.append(" AND (COALESCE(e.created_by_name, '') ILIKE :q ESCAPE '\\'")
                    .append(" OR COALESCE(e.note, '') ILIKE :q ESCAPE '\\'")
                    .append(" OR COALESCE(CAST(s.name AS text), '') ILIKE :q ESCAPE '\\'")
                    .append(" OR EXISTS (SELECT 1 FROM jsonb_each(e.data) kv WHERE ").append(VALUE_TEXT).append(" ILIKE :q ESCAPE '\\'))");
        }
        if (r.filters() != null) {
            if (r.filters().size() > MAX_FILTER_COLUMNS) throw new BadRequestException("Lọc quá nhiều cột");
            int i = 0, total = 0;
            for (Map.Entry<String, List<String>> f : r.filters().entrySet()) {
                List<String> vals = f.getValue();
                if (vals == null || f.getKey().equals(exceptCol)) continue;
                total += vals.size();
                if (total > MAX_FILTER_VALUES) throw new BadRequestException("Lọc quá nhiều giá trị");
                if (vals.isEmpty()) { // như GridEngine: tập rỗng = không dòng nào khớp
                    w.append(" AND 1 = 0");
                    continue;
                }
                String expr = cellText(f.getKey(), "fk" + i, p);
                List<String> clean = new ArrayList<>(vals.size());
                for (String v : vals) clean.add(v == null ? "" : v);
                p.addValue("fv" + i, clean);
                w.append(" AND ").append(expr).append(" IN (:fv").append(i).append(")");
                i++;
            }
        }
        return w.toString();
    }

    // ═════════════════════════════ ORDER BY ═════════════════════════════

    /**
     * Mặc định: ngày mới nhất trước rồi id giảm; đang lọc / tìm / pageFiltered: ngày tăng dần, ca tăng, id tăng (như bảng Vận tải).
     * Bấm tiêu đề cột: sắp theo cột đó, hoà thì theo thứ tự mặc định. Cột data: giá trị số (số thật hoặc chuỗi toàn chữ số) xếp
     * theo GIÁ TRỊ SỐ và đứng trước chữ; chữ xếp theo collation của CSDL.
     */
    private static String orderBy(DeptEntryKind kind, Request r, MapSqlParameterSource p) {
        String dir = Boolean.TRUE.equals(r.sortDesc()) ? " DESC" : " ASC";
        List<String> keys = new ArrayList<>();
        String col = r.sortCol();
        if (col != null && !col.isBlank()) {
            switch (col) {
                case "year" -> keys.add("EXTRACT(YEAR FROM e.report_date)" + dir);
                case "month" -> keys.add("EXTRACT(MONTH FROM e.report_date)" + dir);
                case "day" -> keys.add("EXTRACT(DAY FROM e.report_date)" + dir);
                case "shift" -> keys.add("s.name" + dir + " NULLS LAST");
                case "note" -> keys.add("COALESCE(e.note, '')" + dir);
                case "enteredBy" -> keys.add("COALESCE(e.created_by_name, '')" + dir);
                default -> {
                    String text = cellText(col, "sk0", p);
                    // số: chuỗi toàn chữ số (≤ 15 chữ số + ≤ 12 thập phân) → numeric; không phải số → NULL (đứng sau khi ASC)
                    String num = "(CASE WHEN " + text + " ~ '^-?[0-9]{1,15}(\\.[0-9]{1,12})?$' THEN CAST(" + text + " AS numeric) END)";
                    // text lặp lại biểu thức → tham số sk0 dùng lại cùng tên, NamedParameterJdbcTemplate đánh số riêng từng lần xuất hiện
                    keys.add("(" + num + " IS NULL)" + dir);
                    keys.add(num + dir);
                    keys.add(text + dir);
                }
            }
        }
        if (kind == DeptEntryKind.KHOAN) {
            // bảng ca Công trường Khoan: trong một ca giữ đúng thứ tự máy người dùng đã xếp (data.sheetOrder)
            keys.add(isFiltered(r) ? "e.report_date ASC" : "e.report_date DESC");
            keys.add("s.name ASC NULLS LAST");
            keys.add("(CASE WHEN e.data ->> 'sheetOrder' ~ '^[0-9]{1,9}$' THEN CAST(e.data ->> 'sheetOrder' AS integer) END) ASC NULLS LAST");
            keys.add("e.id ASC");
        } else if (isFiltered(r)) {
            keys.add("e.report_date ASC");
            keys.add("s.name ASC NULLS LAST");
            keys.add("e.id ASC");
        } else {
            keys.add("e.report_date DESC");
            keys.add("e.id DESC");
        }
        return " ORDER BY " + String.join(", ", keys);
    }

    // ═════════════════════════════ câu truy vấn ═════════════════════════════

    public static Query count(DeptEntryKind kind, Request r) {
        MapSqlParameterSource p = new MapSqlParameterSource();
        return new Query("SELECT COUNT(*)" + FROM + where(kind, r, null, p), p);
    }

    /** MỘT trang (LIMIT/OFFSET); cột trả về: id, report_date, shift_id, shift_name, note, data (chữ), created_by_name, created_at, updated_at. */
    public static Query page(DeptEntryKind kind, Request r) {
        MapSqlParameterSource p = new MapSqlParameterSource();
        String w = where(kind, r, null, p);
        String order = orderBy(kind, r, p);
        if (r.pageOr0() > MAX_PAGE_INDEX) throw new BadRequestException("Trang quá lớn");
        long offset = (long) r.pageOr0() * r.sizeOrDefault();
        p.addValue("limit", r.sizeOrDefault());
        p.addValue("offset", offset);
        return new Query("SELECT e.id, e.report_date, e.shift_id, s.name AS shift_name, e.note, CAST(e.data AS text) AS data,"
                + " e.created_by_name, e.created_at, e.updated_at" + FROM + w + order + " LIMIT :limit OFFSET :offset", p);
    }

    /** Giá trị khác nhau của cột {@code column} trong phạm vi đang lọc (bỏ bộ lọc của chính cột đó); tối đa MAX_VALUES + 1 dòng (dòng dư báo "cắt"). */
    public static Query values(DeptEntryKind kind, Request r, String column) {
        if (column == null || column.isBlank()) throw new BadRequestException("Thiếu tên cột");
        MapSqlParameterSource p = new MapSqlParameterSource();
        String w = where(kind, r, column, p);
        String expr = cellText(column, "vk", p);
        return new Query("SELECT v FROM (SELECT " + expr + " AS v" + FROM + w + ") t GROUP BY v ORDER BY v LIMIT " + (MAX_VALUES + 1), p);
    }
}
