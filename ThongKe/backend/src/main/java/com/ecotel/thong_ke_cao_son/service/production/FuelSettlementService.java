package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Báo cáo QUYẾT TOÁN NHIÊN LIỆU các phân xưởng vận tải theo tháng (2026-12-16). Số vận chuyển + NLĐM lấy từ Thống kê sản lượng
 * ({@link FuelSettlementSql}); số lít THỰC HIỆN do người dùng nhập tay (bảng {@code fuel_settlement_actuals}).
 * Các cột dẫn xuất (CĐBQ, Lít/1000 tkm, So sánh, % ĐM) và dòng tổng của đơn vị tính ở giao diện từ các số này.
 */
@Service
@RequiredArgsConstructor
public class FuelSettlementService {

    private final NamedParameterJdbcTemplate jdbc;

    /** Một dòng = (đơn vị × loại xe). {@code actualLiters} null = chưa nhập tay. */
    public record Row(String deptCode, String deptName, String vehicleKey, String vehicleName, String rankGroup,
                      BigDecimal earthM3, BigDecimal earthTon, BigDecimal earthTkm,
                      BigDecimal coalM3, BigDecimal coalTon, BigDecimal coalTkm,
                      BigDecimal fuelNorm, long shiftVehicles, BigDecimal actualLiters) {
    }

    /** Lựa chọn cho ô lọc (đơn vị / loại xe có số liệu trong tháng). */
    public record Option(String deptCode, String deptName, String vehicleKey, String vehicleName, String rankGroup) {
    }

    /**
     * Dòng GÕ TAY của khối PXVT6 / Đội xe VP (bảng {@code fuel_settlement_manual_rows}) — xe không nằm trong Thống kê sản lượng.
     * {@code id} null = dòng mới.
     */
    public record ManualRow(Long id, String section, int sortNo, String name, String note,
                            BigDecimal kmPv, BigDecimal pumpHours, BigDecimal engineHours,
                            BigDecimal fuelNorm, BigDecimal actualLiters, Integer shiftVehicles, boolean petrol) {
    }

    public record Report(int year, int month, List<Row> rows, List<Option> options, List<ManualRow> manualRows) {
    }

    /** Tối đa dòng gõ tay mỗi tháng — chặn nhập lặp vô hạn. */
    static final int MAX_MANUAL_ROWS = 200;

    @Transactional(readOnly = true)
    public Report report(int year, int month, List<String> deptCodes, List<String> vehicleKeys, String classification) {
        return report(year, month, deptCodes, vehicleKeys, classification, FuelSettlementSql.TripFilter.NONE);
    }

    public Report report(int year, int month, List<String> deptCodes, List<String> vehicleKeys, String classification, FuelSettlementSql.TripFilter tf) {
        YearMonth ym = yearMonth(year, month);
        String cls = classification == null ? "" : classification.trim().toUpperCase();
        if (!cls.isEmpty() && !cls.equals(FuelSettlementSql.EARTH) && !cls.equals(FuelSettlementSql.COAL)) {
            throw new BadRequestException("Phân loại chỉ nhận EARTH (Đất) hoặc COAL (Than)");
        }
        if ((deptCodes != null && deptCodes.size() > 200) || (vehicleKeys != null && vehicleKeys.size() > 500)) {
            throw new BadRequestException("Lọc quá nhiều giá trị");
        }
        LocalDate from = ym.atDay(1);
        LocalDate to = ym.atEndOfMonth();

        Map<String, BigDecimal> actuals = actuals(ym);
        var q = FuelSettlementSql.aggregate(from, to, deptCodes, vehicleKeys, cls.isEmpty() ? null : cls, tf);
        List<Row> rows = jdbc.query(q.sql(), q.params(), (rs, i) -> new Row(
                rs.getString("dept_code"), rs.getString("dept_name"), rs.getString("vehicle_key"), rs.getString("vehicle_name"), rs.getString("rank_group"),
                rs.getBigDecimal("earth_m3"), rs.getBigDecimal("earth_ton"), rs.getBigDecimal("earth_tkm"),
                rs.getBigDecimal("coal_m3"), rs.getBigDecimal("coal_ton"), rs.getBigDecimal("coal_tkm"),
                rs.getBigDecimal("fuel_norm"), rs.getLong("shift_vehicles"),
                actuals.get(rs.getString("dept_code") + "\u0001" + rs.getString("vehicle_key"))));

        var oq = FuelSettlementSql.options(from, to);
        List<Option> options = jdbc.query(oq.sql(), oq.params(), (rs, i) -> new Option(
                rs.getString("dept_code"), rs.getString("dept_name"), rs.getString("vehicle_key"), rs.getString("vehicle_name"), rs.getString("rank_group")));
        return new Report(year, month, rows, options, manualRows(ym));
    }

    private List<ManualRow> manualRows(YearMonth ym) {
        return jdbc.query("SELECT id, section, sort_no, name, note, km_pv, pump_hours, engine_hours, fuel_norm, actual_liters, shift_vehicles, petrol"
                        + " FROM fuel_settlement_manual_rows WHERE month_key = :m ORDER BY section, sort_no, id",
                new MapSqlParameterSource("m", ym.toString()),
                (rs, i) -> new ManualRow(rs.getLong("id"), rs.getString("section"), rs.getInt("sort_no"), rs.getString("name"), rs.getString("note"),
                        rs.getBigDecimal("km_pv"), rs.getBigDecimal("pump_hours"), rs.getBigDecimal("engine_hours"),
                        rs.getBigDecimal("fuel_norm"), rs.getBigDecimal("actual_liters"),
                        (Integer) rs.getObject("shift_vehicles"), rs.getBoolean("petrol")));
    }

    /** Thêm (id null) hoặc sửa một dòng gõ tay của tháng; trả id dòng. */
    @Transactional
    public long saveManual(int year, int month, ManualRow r) {
        YearMonth ym = yearMonth(year, month);
        String section = r.section() == null ? "" : r.section().trim();
        String name = r.name() == null ? "" : r.name().trim();
        String note = r.note() == null || r.note().isBlank() ? null : r.note().trim();
        if (section.isEmpty() || section.length() > 100) throw new BadRequestException("Nhóm dòng bắt buộc, tối đa 100 ký tự");
        if (name.isEmpty() || name.length() > 200) throw new BadRequestException("Tên dòng bắt buộc, tối đa 200 ký tự");
        if (note != null && note.length() > 300) throw new BadRequestException("Ghi chú tối đa 300 ký tự");
        for (BigDecimal v : new BigDecimal[]{r.kmPv(), r.pumpHours(), r.engineHours(), r.fuelNorm(), r.actualLiters()}) {
            if (v != null && v.signum() < 0) throw new BadRequestException("Số nhập không được âm");
            if (v != null && v.precision() - v.scale() > 16) throw new BadRequestException("Số quá lớn");
        }
        if (r.shiftVehicles() != null && (r.shiftVehicles() < 0 || r.shiftVehicles() > 1_000_000)) throw new BadRequestException("Ca xe không hợp lệ");

        MapSqlParameterSource p = new MapSqlParameterSource().addValue("m", ym.toString()).addValue("sec", section).addValue("sort", r.sortNo())
                .addValue("name", name).addValue("note", note).addValue("km", r.kmPv()).addValue("pump", r.pumpHours()).addValue("eng", r.engineHours())
                .addValue("fuel", r.fuelNorm()).addValue("act", r.actualLiters()).addValue("sv", r.shiftVehicles()).addValue("pet", r.petrol()).addValue("t", LocalDateTime.now());
        if (r.id() == null) {
            Long count = jdbc.queryForObject("SELECT COUNT(*) FROM fuel_settlement_manual_rows WHERE month_key = :m", p, Long.class);
            if (count != null && count >= MAX_MANUAL_ROWS) throw new BadRequestException("Tối đa " + MAX_MANUAL_ROWS + " dòng gõ tay mỗi tháng");
            Long id = jdbc.queryForObject("INSERT INTO fuel_settlement_manual_rows (month_key, section, sort_no, name, note, km_pv, pump_hours, engine_hours,"
                    + " fuel_norm, actual_liters, shift_vehicles, petrol, updated_at) VALUES (:m, :sec, :sort, :name, :note, :km, :pump, :eng, :fuel, :act, :sv, :pet, :t) RETURNING id", p, Long.class);
            return id == null ? 0 : id;
        }
        p.addValue("id", r.id());
        int n = jdbc.update("UPDATE fuel_settlement_manual_rows SET section = :sec, sort_no = :sort, name = :name, note = :note, km_pv = :km, pump_hours = :pump,"
                + " engine_hours = :eng, fuel_norm = :fuel, actual_liters = :act, shift_vehicles = :sv, petrol = :pet, updated_at = :t WHERE id = :id AND month_key = :m", p);
        if (n == 0) throw new BadRequestException("Dòng không còn tồn tại (có thể đã bị xóa) — tải lại trang");
        return r.id();
    }

    /** Các dòng gõ tay dựng sẵn cho tháng chưa có dòng nào (theo báo cáo mẫu): chỉ tên dòng, ô số để trống cho người dùng tự nhập. */
    static final List<String[]> DEFAULT_MANUAL = List.of(
            new String[]{"PXVT6", "Xe nước", "0"},
            new String[]{"PXVT6", "Xe phục vụ 1, cứu thương", "0"},
            new String[]{"PXVT6", "Xe cầu, melo", "0"},
            new String[]{"PXVT6", "Xe phục vụ 2", "0"},
            new String[]{"PXVT6", "Xe phục vụ 2 (chạy xăng)", "1"},
            new String[]{"Đội xe VP", "Đội xe VP", "0"});

    /** Tạo sẵn các dòng mẫu nếu tháng chưa có dòng gõ tay nào (an toàn khi gọi lặp / đồng thời); trả true nếu vừa tạo. */
    @Transactional
    public boolean ensureDefaultManualRows(int year, int month) {
        String m = yearMonth(year, month).toString();
        jdbc.query("SELECT pg_advisory_xact_lock(hashtext(:k))", new MapSqlParameterSource("k", "fuel_settlement_manual:" + m), rs -> {
        });
        Long count = jdbc.queryForObject("SELECT COUNT(*) FROM fuel_settlement_manual_rows WHERE month_key = :m", new MapSqlParameterSource("m", m), Long.class);
        if (count != null && count > 0) return false;
        Map<String, Integer> order = new HashMap<>();
        for (String[] d : DEFAULT_MANUAL) {
            jdbc.update("INSERT INTO fuel_settlement_manual_rows (month_key, section, sort_no, name, petrol, updated_at) VALUES (:m, :sec, :sort, :name, :pet, :t)",
                    new MapSqlParameterSource().addValue("m", m).addValue("sec", d[0]).addValue("sort", order.merge(d[0], 1, Integer::sum))
                            .addValue("name", d[1]).addValue("pet", "1".equals(d[2])).addValue("t", LocalDateTime.now()));
        }
        return true;
    }

    @Transactional
    public void deleteManual(long id) {
        jdbc.update("DELETE FROM fuel_settlement_manual_rows WHERE id = :id", new MapSqlParameterSource("id", id));
    }

    private Map<String, BigDecimal> actuals(YearMonth ym) {
        Map<String, BigDecimal> out = new HashMap<>();
        jdbc.query("SELECT dept_code, vehicle_key, actual_liters FROM fuel_settlement_actuals WHERE month_key = :m",
                new MapSqlParameterSource("m", ym.toString()),
                rs -> {
                    out.put(rs.getString("dept_code") + "\u0001" + rs.getString("vehicle_key"), rs.getBigDecimal("actual_liters"));
                });
        return out;
    }

    /** Ghi (hoặc xoá khi {@code liters} null) số lít thực hiện của một dòng. */
    @Transactional
    public void saveActual(int year, int month, String deptCode, String vehicleKey, BigDecimal liters) {
        YearMonth ym = yearMonth(year, month);
        String dept = deptCode == null ? "" : deptCode.trim();
        String key = vehicleKey == null ? "" : vehicleKey.trim();
        if (dept.length() > 100 || key.length() > 150) throw new BadRequestException("Mã đơn vị / loại xe quá dài");
        MapSqlParameterSource p = new MapSqlParameterSource().addValue("m", ym.toString()).addValue("d", dept).addValue("k", key);
        if (liters == null) {
            jdbc.update("DELETE FROM fuel_settlement_actuals WHERE month_key = :m AND dept_code = :d AND vehicle_key = :k", p);
            return;
        }
        if (liters.signum() < 0) throw new BadRequestException("Số lít thực hiện không được âm");
        if (liters.precision() - liters.scale() > 16) throw new BadRequestException("Số lít quá lớn");
        p.addValue("l", liters).addValue("t", LocalDateTime.now());
        jdbc.update("INSERT INTO fuel_settlement_actuals (month_key, dept_code, vehicle_key, actual_liters, updated_at)"
                + " VALUES (:m, :d, :k, :l, :t)"
                + " ON CONFLICT (month_key, dept_code, vehicle_key) DO UPDATE SET actual_liters = EXCLUDED.actual_liters, updated_at = EXCLUDED.updated_at", p);
    }

    private static YearMonth yearMonth(int year, int month) {
        if (year < 2000 || year > 2100 || month < 1 || month > 12) throw new BadRequestException("Tháng / năm không hợp lệ");
        return YearMonth.of(year, month);
    }
}
