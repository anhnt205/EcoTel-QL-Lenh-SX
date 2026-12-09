package com.ecotel.thong_ke_cao_son.repository;

import com.ecotel.thong_ke_cao_son.enums.DeptEntryKind;
import com.ecotel.thong_ke_cao_son.service.deptentry.DeptEntryGridSql;
import com.ecotel.thong_ke_cao_son.service.grid.GridEngine.Request;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import com.ecotel.thong_ke_cao_son.dto.response.DeptSummaryResponse;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

/**
 * Đọc bảng Nhập liệu phân xưởng bằng SQL (lọc / tìm / sắp / đếm / giá trị lọc ⋮ ở CSDL, theo cột JSON). Câu SQL do
 * {@link DeptEntryGridSql} dựng; lớp này chỉ chạy và ánh xạ kết quả. Chỉ ĐỌC — ghi đi qua {@link DeptEntryRepository} (JPA).
 */
@Repository
@RequiredArgsConstructor
public class DeptEntryGridRepository {

    private final NamedParameterJdbcTemplate jdbc;

    /** Một dòng thô của trang: {@code dataJson} là cột jsonb dạng chữ (service parse). */
    public record RawRow(long id, LocalDate reportDate, Long shiftId, Integer shiftName, String note, String dataJson,
                         String createdByName, LocalDateTime createdAt, LocalDateTime updatedAt) {
    }

    public long count(DeptEntryKind kind, Request r) {
        var q = DeptEntryGridSql.count(kind, r);
        Long n = jdbc.queryForObject(q.sql(), q.params(), Long.class);
        return n == null ? 0 : n;
    }

    public List<RawRow> page(DeptEntryKind kind, Request r) {
        var q = DeptEntryGridSql.page(kind, r);
        return jdbc.query(q.sql(), q.params(), (rs, i) -> {
            long shiftId = rs.getLong("shift_id");
            Long shift = rs.wasNull() ? null : shiftId;
            int shiftName = rs.getInt("shift_name");
            Integer name = rs.wasNull() ? null : shiftName;
            var created = rs.getTimestamp("created_at");
            var updated = rs.getTimestamp("updated_at");
            return new RawRow(rs.getLong("id"), rs.getObject("report_date", LocalDate.class), shift, name, rs.getString("note"),
                    rs.getString("data"), rs.getString("created_by_name"),
                    created == null ? null : created.toLocalDateTime(), updated == null ? null : updated.toLocalDateTime());
        });
    }

    /** Tối đa số giá trị cho ô lọc của tab Sản lượng. */
    static final int MAX_OPTIONS = 500;

    private static final String NUM = "CASE WHEN e.data->>'totalTonQa' ~ '^-?[0-9]+([.][0-9]+)?$' THEN (e.data->>'totalTonQa')::numeric ELSE 0 END";

    /**
     * Gom Sản lượng (Tổng tấn QA) theo Máy xúc × Ca × Chủng loại hàng × Vị trí xuất × Vị trí nhập, trong khoảng ngày, lọc ĐVQL máy / Số xe
     * (rỗng = tất cả). Tên khoá JSON cố định (khoá trường của cấu hình Sàng tuyển) — nên chỉ tham số hoá GIÁ TRỊ, không nối chữ người dùng vào SQL.
     */
    public List<DeptSummaryResponse.Line> summary(DeptEntryKind kind, LocalDate from, LocalDate to, List<String> excavatorDepts, List<String> vehicleNos) {
        var p = new MapSqlParameterSource().addValue("kind", kind.name()).addValue("from", from).addValue("to", to);
        StringBuilder where = new StringBuilder("e.kind = :kind AND e.report_date BETWEEN :from AND :to");
        if (excavatorDepts != null && !excavatorDepts.isEmpty()) {
            where.append(" AND COALESCE(e.data->>'excavatorDept','') IN (:depts)");
            p.addValue("depts", excavatorDepts);
        }
        if (vehicleNos != null && !vehicleNos.isEmpty()) {
            where.append(" AND COALESCE(e.data->>'vehicleNo','') IN (:vehicles)");
            p.addValue("vehicles", vehicleNos);
        }
        String sql = "SELECT COALESCE(e.data->>'excavator','') AS excavator, s.name AS shift_name, COALESCE(e.data->>'cargoType','') AS cargo,"
                + " COALESCE(e.data->>'fromPoint','') AS from_point, COALESCE(e.data->>'toPoint','') AS to_point, SUM(" + NUM + ") AS ton, COUNT(*) AS n"
                + " FROM dept_entries e LEFT JOIN shifts s ON s.id = e.shift_id WHERE " + where
                + " GROUP BY 1, 2, 3, 4, 5 ORDER BY 1, 2, 3, 4, 5";
        return jdbc.query(sql, p, (rs, i) -> {
            int shift = rs.getInt("shift_name");
            Integer sh = rs.wasNull() ? null : shift;
            return new DeptSummaryResponse.Line(rs.getString("excavator"), sh, rs.getString("cargo"), rs.getString("from_point"),
                    rs.getString("to_point"), rs.getBigDecimal("ton"), rs.getLong("n"));
        });
    }

    /** Giá trị khác nhau của một khoá dữ liệu CỐ ĐỊNH ("excavatorDept" / "vehicleNo") trong khoảng ngày — cho ô lọc của tab Sản lượng. */
    public List<String> distinctData(DeptEntryKind kind, LocalDate from, LocalDate to, String dataKey) {
        if (!"excavatorDept".equals(dataKey) && !"vehicleNo".equals(dataKey)) throw new IllegalArgumentException(dataKey);
        var p = new MapSqlParameterSource().addValue("kind", kind.name()).addValue("from", from).addValue("to", to).addValue("max", MAX_OPTIONS);
        return jdbc.query("SELECT DISTINCT e.data->>'" + dataKey + "' AS v FROM dept_entries e WHERE e.kind = :kind AND e.report_date BETWEEN :from AND :to"
                + " AND COALESCE(e.data->>'" + dataKey + "','') <> '' ORDER BY 1 LIMIT :max", p, (rs, i) -> rs.getString(1));
    }

    /** Tối đa MAX_VALUES + 1 giá trị (đã sắp theo CSDL); service cắt + sắp tự nhiên + đặt cờ truncated. */
    public List<String> values(DeptEntryKind kind, Request r, String column) {
        var q = DeptEntryGridSql.values(kind, r, column);
        return new ArrayList<>(jdbc.query(q.sql(), q.params(), (rs, i) -> rs.getString(1)));
    }
}
