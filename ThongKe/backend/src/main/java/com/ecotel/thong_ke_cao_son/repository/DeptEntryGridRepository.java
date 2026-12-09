package com.ecotel.thong_ke_cao_son.repository;

import com.ecotel.thong_ke_cao_son.enums.DeptEntryKind;
import com.ecotel.thong_ke_cao_son.service.deptentry.DeptEntryGridSql;
import com.ecotel.thong_ke_cao_son.service.grid.GridEngine.Request;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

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

    /** Tối đa MAX_VALUES + 1 giá trị (đã sắp theo CSDL); service cắt + sắp tự nhiên + đặt cờ truncated. */
    public List<String> values(DeptEntryKind kind, Request r, String column) {
        var q = DeptEntryGridSql.values(kind, r, column);
        return new ArrayList<>(jdbc.query(q.sql(), q.params(), (rs, i) -> rs.getString(1)));
    }
}
