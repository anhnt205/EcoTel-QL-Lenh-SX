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

    public record Report(int year, int month, List<Row> rows, List<Option> options) {
    }

    @Transactional(readOnly = true)
    public Report report(int year, int month, List<String> deptCodes, List<String> vehicleKeys, String classification) {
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
        var q = FuelSettlementSql.aggregate(from, to, deptCodes, vehicleKeys, cls.isEmpty() ? null : cls);
        List<Row> rows = jdbc.query(q.sql(), q.params(), (rs, i) -> new Row(
                rs.getString("dept_code"), rs.getString("dept_name"), rs.getString("vehicle_key"), rs.getString("vehicle_name"), rs.getString("rank_group"),
                rs.getBigDecimal("earth_m3"), rs.getBigDecimal("earth_ton"), rs.getBigDecimal("earth_tkm"),
                rs.getBigDecimal("coal_m3"), rs.getBigDecimal("coal_ton"), rs.getBigDecimal("coal_tkm"),
                rs.getBigDecimal("fuel_norm"), rs.getLong("shift_vehicles"),
                actuals.get(rs.getString("dept_code") + "\u0001" + rs.getString("vehicle_key"))));

        var oq = FuelSettlementSql.options(from, to);
        List<Option> options = jdbc.query(oq.sql(), oq.params(), (rs, i) -> new Option(
                rs.getString("dept_code"), rs.getString("dept_name"), rs.getString("vehicle_key"), rs.getString("vehicle_name"), rs.getString("rank_group")));
        return new Report(year, month, rows, options);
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
