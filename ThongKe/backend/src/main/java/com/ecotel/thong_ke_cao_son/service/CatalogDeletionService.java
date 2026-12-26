package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.security.AppUserDetails;
import com.ecotel.thong_ke_cao_son.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

/**
 * XOÁ MỀM danh mục + tra "đang được dùng ở đâu" (chủ dự án 2026-11-30: "cho phép xóa, tuy nhiên bạn phải hiện xem data này
 * đang được sử dụng ở đâu, khi xóa sẽ xóa ở danh mục nhưng vẫn lưu truy vết ở những chỗ liên quan thay vì mất dữ liệu").
 *
 * <ul>
 *   <li>Bảng danh mục suy từ đường dẫn API: {@code /api/unloading-points} → {@code unloading_points} (phải là bảng có cột
 *       {@code id}, không nằm trong {@link #EXCLUDED}).</li>
 *   <li>"Đang dùng ở đâu" đọc khoá ngoại thật của CSDL ({@code pg_constraint}) trỏ tới bảng đó, đếm số dòng mỗi nơi (bỏ các
 *       dòng con cũng đã xoá mềm).</li>
 *   <li>Xoá mục đang được dùng → KHÔNG xoá dòng (liên kết ở chuyến/hệ số giữ nguyên = truy vết); ghi {@code catalog_deletions}
 *       (mã/tên gốc, nơi dùng, người xoá) và ẩn khỏi danh sách danh mục + ô chọn ({@link #deletedIds}); mã/tên giữ nguyên
 *       (2026-12-05). Mục KHÔNG ai dùng thì xoá hẳn như cũ.</li>
 * </ul>
 */
@Service
@RequiredArgsConstructor
public class CatalogDeletionService {

    private static final Pattern SAFE_IDENT = Pattern.compile("^[a-z][a-z0-9_]{1,62}$");

    /** Không áp xoá mềm: logic riêng / dữ liệu đồng bộ ngoài / cột tên không phải chữ. */
    static final Set<String> EXCLUDED = Set.of(
            "users", "departments", "positions", "shifts", "devices", "report_periods", "excavation_reports",
            "transport_reports", "excavation_report_trips", "transport_report_trips", "density_parameters",
            "model_periods", "survey_standards", "matrix_definitions", "production_results", "system_settings",
            "catalog_deletions");

    /** Tên tiếng Việt của bảng tham chiếu (để hiện "đang dùng ở đâu"). */
    private static final Map<String, String> LABELS = Map.ofEntries(
            Map.entry("excavation_report_trips", "Nhập liệu Khai thác (chuyến)"),
            Map.entry("transport_report_trips", "Nhập liệu Vận tải (chuyến)"),
            Map.entry("excavation_reports", "Nhập liệu Khai thác (phiếu)"),
            Map.entry("transport_reports", "Nhập liệu Vận tải (phiếu)"),
            Map.entry("density_parameters", "Tỷ trọng"),
            Map.entry("model_periods", "Mô hình"),
            Map.entry("mud_split_coefficients", "Hệ số tách bùn theo xe"),
            Map.entry("ddlt_coefficients", "Hệ số tấn DDLT"),
            Map.entry("excavator_productivities", "Năng suất xúc (966)"),
            Map.entry("xit_coefficients", "Hệ số xít"),
            Map.entry("waste_rock_coefficients", "Hệ số đá thải"),
            Map.entry("shift_norms", "Định mức ca theo máy xúc"),
            Map.entry("cargo_types", "Chủng loại hàng"),
            Map.entry("cargo_groups", "Nhóm chủng loại hàng"),
            Map.entry("receiving_points", "Nơi nhận tải"),
            Map.entry("unloading_points", "Nơi dỡ tải"),
            Map.entry("devices", "Thông tin xe / máy"),
            Map.entry("survey_standards", "STD"),
            Map.entry("production_results", "Kết quả sản lượng"),
            Map.entry("survey_coefficients", "Áp trắc địa"),
            Map.entry("device_files", "Tệp đính kèm của xe"),
            Map.entry("vehicle_types", "Chủng loại xe"),
            Map.entry("excavator_types", "Chủng loại máy xúc"),
            Map.entry("vehicle_ranks", "Hạng xe/máy"),
            Map.entry("seam_groups", "Nhóm vỉa"),
            Map.entry("seam_group_keys", "Khoá nhóm vỉa"),
            Map.entry("dept_entries", "Nhập liệu phân xưởng"),
            Map.entry("reconciliation_decisions", "Đối chiếu"));

    private final JdbcTemplate jdbc;
    private final Map<String, Boolean> tableOk = new ConcurrentHashMap<>();

    public record Usage(String table, String column, String label, long count) {}

    /** Bảng danh mục của đoạn đường dẫn API (vd "unloading-points"); rỗng nếu không áp xoá mềm. */
    public Optional<String> tableFor(String segment) {
        if (segment == null) return Optional.empty();
        String t = segment.trim().toLowerCase(Locale.ROOT).replace('-', '_');
        if (!SAFE_IDENT.matcher(t).matches() || EXCLUDED.contains(t)) return Optional.empty();
        boolean ok = tableOk.computeIfAbsent(t, k -> Boolean.TRUE.equals(jdbc.queryForObject(
                "select exists (select 1 from information_schema.columns where table_schema = current_schema() "
                        + "and table_name = ? and column_name = 'id')", Boolean.class, k)));
        return ok ? Optional.of(t) : Optional.empty();
    }

    /** Bảng của đoạn đường dẫn API để TRA "đang dùng ở đâu" — kể cả bảng không áp xoá mềm (vd {@code devices}). */
    public Optional<String> tableForUsage(String segment) {
        if (segment == null) return Optional.empty();
        String t = segment.trim().toLowerCase(Locale.ROOT).replace('-', '_');
        if (!SAFE_IDENT.matcher(t).matches() || "catalog_deletions".equals(t)) return Optional.empty();
        return hasId(t) ? Optional.of(t) : Optional.empty();
    }

    /** Các nơi đang tham chiếu tới dòng {@code id} của bảng (theo khoá ngoại thật), chỉ nơi có ≥ 1 dòng. */
    @Transactional(readOnly = true)
    public List<Usage> usage(String table, long id) {
        List<Map<String, Object>> fks = jdbc.queryForList("""
                select c.conrelid::regclass::text as child, a.attname as col
                from pg_constraint c
                join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
                where c.contype = 'f' and c.confrelid = ?::regclass and array_length(c.conkey, 1) = 1
                """, table);
        List<Usage> out = new ArrayList<>();
        for (Map<String, Object> fk : fks) {
            String child = String.valueOf(fk.get("child"));
            String col = String.valueOf(fk.get("col"));
            if (!SAFE_IDENT.matcher(child).matches() || !SAFE_IDENT.matcher(col).matches()) continue;
            Long n = jdbc.queryForObject("select count(*) from " + child + " x where x." + col + " = ?"
                    + (hasId(child) ? " and not exists (select 1 from catalog_deletions d where d.table_name = '" + child
                            + "' and d.record_id = x.id)" : ""), Long.class, id);
            if (n != null && n > 0) out.add(new Usage(child, col, LABELS.getOrDefault(child, child), n));
        }
        return out;
    }

    /**
     * Xoá mềm: ghi truy vết + ẩn khỏi danh mục. Mã/tên của mục GIỮ NGUYÊN — chỗ đang dùng vẫn hiện y như trước (2026-12-05,
     * chủ dự án: "ở những chỗ có sử dụng dữ liệu phải được giữ nguyên, chỉ trường hợp đổi nội dung dữ liệu thì mới ăn theo,
     * để có tính lưu vết"; trước đây gắn hậu tố "(đã xoá #id)" ngay lúc xoá). Mã chỉ được "nhả" khi có người tạo mục MỚI trùng
     * mã — xem {@link #releaseForReuse}. Trả về true nếu đã xoá mềm.
     */
    @Transactional
    public boolean softDelete(String table, long id) {
        Integer exists = jdbc.queryForObject("select count(*) from " + table + " where id = ?", Integer.class, id);
        if (exists == null || exists == 0) return false;
        Integer already = jdbc.queryForObject("select count(*) from catalog_deletions where table_name = ? and record_id = ?",
                Integer.class, table, id);
        if (already != null && already > 0) return true;
        boolean hasCode = hasColumn(table, "code");
        boolean hasName = hasColumn(table, "name") && isText(table, "name");
        String code = hasCode ? jdbc.queryForObject("select code from " + table + " where id = ?", String.class, id) : null;
        String name = hasName ? jdbc.queryForObject("select name from " + table + " where id = ?", String.class, id) : null;
        String summary = usage(table, id).stream().map(u -> u.label() + ": " + u.count()).reduce((a, b) -> a + "; " + b).orElse("");
        AppUserDetails u = SecurityUtils.currentUser();
        String by = u == null ? null : (u.getFullName() != null ? u.getFullName() : u.getUsername());
        jdbc.update("insert into catalog_deletions(table_name, record_id, original_code, original_name, usage_summary, deleted_by) "
                + "values (?, ?, ?, ?, ?, ?)", table, id, code, name, summary, by);
        return true;
    }

    /**
     * Có người tạo/sửa mục khác với mã (hoặc tên, nếu cột tên là UNIQUE) trùng một mục ĐÃ XOÁ MỀM → lúc này mới gắn hậu tố
     * "(đã xoá #id)" vào mục đã xoá để nhả ràng buộc UNIQUE (chỗ dùng cũ từ đây hiện kèm hậu tố, phân biệt với mục mới).
     *
     * @param values cột ("code"/"name") → các giá trị sắp ghi
     * @return số mục đã nhả
     */
    @Transactional
    public int releaseForReuse(String table, Map<String, Set<String>> values) {
        int n = 0;
        for (Map.Entry<String, Set<String>> e : values.entrySet()) {
            String col = e.getKey();
            if (e.getValue().isEmpty() || !SAFE_IDENT.matcher(col).matches() || !hasColumn(table, col) || !isText(table, col)
                    || !isUnique(table, col)) continue;
            for (String v : e.getValue()) {
                n += jdbc.update("update " + table + " x set " + col + " = x." + col + " || ' (đã xoá #' || x.id || ')' "
                        + "where x." + col + " = ? and exists (select 1 from catalog_deletions d where d.table_name = ? "
                        + "and d.record_id = x.id)", v, table);
            }
        }
        return n;
    }

    private boolean isUnique(String table, String column) {
        return Boolean.TRUE.equals(jdbc.queryForObject("""
                select exists (select 1 from pg_index i
                  join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
                  where i.indrelid = ?::regclass and i.indisunique and i.indnkeys = 1 and a.attname = ?)
                """, Boolean.class, table, column));
    }

    /** Id các dòng đã xoá mềm của bảng (để ẩn khỏi danh sách). */
    @Transactional(readOnly = true)
    public Set<Long> deletedIds(String table) {
        return new HashSet<>(jdbc.queryForList("select record_id from catalog_deletions where table_name = ?", Long.class, table));
    }

    private boolean hasId(String table) {
        return hasColumn(table, "id");
    }

    private boolean hasColumn(String table, String column) {
        return Boolean.TRUE.equals(jdbc.queryForObject("select exists (select 1 from information_schema.columns where "
                + "table_schema = current_schema() and table_name = ? and column_name = ?)", Boolean.class, table, column));
    }

    private boolean isText(String table, String column) {
        String type = jdbc.queryForObject("select data_type from information_schema.columns where table_schema = current_schema() "
                + "and table_name = ? and column_name = ?", String.class, table, column);
        return type != null && (type.contains("char") || type.equals("text"));
    }
}
