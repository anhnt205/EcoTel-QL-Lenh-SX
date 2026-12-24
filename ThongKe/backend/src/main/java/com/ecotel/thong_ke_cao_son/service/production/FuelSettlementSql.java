package com.ecotel.thong_ke_cao_son.service.production;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;

import java.time.LocalDate;
import java.util.List;

/**
 * Dựng SQL của báo cáo QUYẾT TOÁN NHIÊN LIỆU (2026-12-16) — cộng ngay ở PostgreSQL theo (đơn vị quản lý xe × loại xe),
 * không tải từng chuyến về (docs/PERFORMANCE_CONVENTIONS.md mục A). Nguồn là bảng {@code production_results} (Thống kê sản lượng).
 *
 * <p><b>Phân loại Đất / Than</b> theo đúng quy tắc {@code ProductionKeys.classify}: chữ cái ĐẦU của Sản phẩm nghiệm thu là S hoặc D
 * → Đất, còn lại (kể cả trống) → Than.
 * <p><b>Loại xe</b> = "Chủng loại xe_Nhóm hạng xe" (như {@code ProductionKeys.vehicleTypeRankGroupKey}; chưa khai chủng loại → rỗng).
 * <p><b>Chống chèn SQL:</b> mọi giá trị lọc đi qua tham số ràng buộc; phần chữ nối vào câu SQL chỉ là hằng cố định.
 */
public final class FuelSettlementSql {

    private FuelSettlementSql() {
    }

    public static final String EARTH = "EARTH";
    public static final String COAL = "COAL";

    /** Sản phẩm nghiệm thu bắt đầu bằng S hoặc D → Đất. */
    static final String IS_EARTH = "UPPER(LEFT(TRIM(COALESCE(pr.acceptance_product, '')), 1)) IN ('S', 'D')";
    static final String VEHICLE_KEY = "(CASE WHEN TRIM(COALESCE(vt.code, '')) = '' THEN ''"
            + " ELSE TRIM(vt.code) || '_' || TRIM(COALESCE(vrg.code, '')) END)";
    static final String DEPT_CODE = "COALESCE(d.code, '')";

    private static final String FROM = " FROM (SELECT DISTINCT ON (transport_trip_id) * FROM production_results"
            + " WHERE production_date BETWEEN :fromDate AND :toDate"
            + " ORDER BY transport_trip_id, calculated_at DESC NULLS LAST, id DESC) pr"
            + " JOIN transport_report_trips t ON t.id = pr.transport_trip_id AND t.status <> 'DRAFT'"
            + " JOIN transport_reports r ON r.id = t.transport_report_id"
            + " LEFT JOIN devices v ON v.id = r.vehicle_id"
            + " LEFT JOIN departments d ON d.id = v.department_id"
            + " LEFT JOIN vehicle_types vt ON vt.id = v.vehicle_type_id"
            // Hạng xe của NGÀY chuyến (danh mục Hạng xe theo thời gian, 2026-12-24), không có khoảng nào thì hạng lưu trên xe
            + " LEFT JOIN vehicle_rank_periods vrp ON vrp.device_id = v.id AND pr.production_date BETWEEN vrp.effective_from AND vrp.effective_to"
            + " LEFT JOIN vehicle_ranks vr ON vr.id = COALESCE(vrp.vehicle_rank_id, v.vehicle_rank_id)"
            + " LEFT JOIN vehicle_rank_groups vrg ON vrg.id = vr.vehicle_rank_group_id";

    public record Query(String sql, MapSqlParameterSource params) {
    }

    /** Bộ lọc theo CHUYẾN như thanh lọc của bảng tính mẫu: khu vực xúc, chủng loại hàng, nơi nhận tải, nơi dỡ tải. Rỗng/null = không lọc. */
    public record TripFilter(List<Long> areaIds, List<Long> cargoIds, List<Long> loadingIds, List<Long> unloadingIds) {
        public static final TripFilter NONE = new TripFilter(null, null, null, null);
    }

    /** Điều kiện lọc: tháng (khoảng ngày) + đơn vị + loại xe + phân loại. {@code classification} null/rỗng = cả Đất và Than. */
    private static String where(LocalDate from, LocalDate to, List<String> deptCodes, List<String> vehicleKeys,
                                String classification, TripFilter tf, MapSqlParameterSource p) {
        StringBuilder w = new StringBuilder(" WHERE pr.production_date BETWEEN :fromDate AND :toDate");
        p.addValue("fromDate", from);
        p.addValue("toDate", to);
        if (deptCodes != null && !deptCodes.isEmpty()) {
            w.append(" AND ").append(DEPT_CODE).append(" IN (:deptCodes)");
            p.addValue("deptCodes", deptCodes);
        }
        if (vehicleKeys != null && !vehicleKeys.isEmpty()) {
            w.append(" AND ").append(VEHICLE_KEY).append(" IN (:vehicleKeys)");
            p.addValue("vehicleKeys", vehicleKeys);
        }
        TripFilter f = tf == null ? TripFilter.NONE : tf;
        in(w, p, "t.excavation_area_id", "areaIds", f.areaIds());
        in(w, p, "t.cargo_type_id", "cargoIds", f.cargoIds());
        in(w, p, "t.loading_point_id", "loadingIds", f.loadingIds());
        in(w, p, "t.unloading_point_id", "unloadingIds", f.unloadingIds());
        if (EARTH.equals(classification)) w.append(" AND ").append(IS_EARTH);
        else if (COAL.equals(classification)) w.append(" AND NOT ").append(IS_EARTH);
        return w.toString();
    }

    private static void in(StringBuilder w, MapSqlParameterSource p, String column, String name, List<Long> ids) {
        if (ids == null || ids.isEmpty()) return;
        w.append(" AND ").append(column).append(" IN (:").append(name).append(")");
        p.addValue(name, ids);
    }

    private static String sum(String measure, boolean earth) {
        return "COALESCE(SUM(CASE WHEN " + (earth ? "" : "NOT ") + IS_EARTH + " THEN pr." + measure + " ELSE 0 END), 0)";
    }

    /**
     * Mỗi dòng = một (đơn vị × loại xe): Đất (m3, tấn, tkm), Than (m3, tấn, tkm), NLĐM hiện hành (lít), Ca xe.
     * Ca xe = số bộ (ngày, ca, xe) khác nhau — như cột "Ca xe" của bảng tính gốc (1 ở dòng đầu mỗi ngày/ca/xe).
     */
    public static Query aggregate(LocalDate from, LocalDate to, List<String> deptCodes, List<String> vehicleKeys, String classification) {
        return aggregate(from, to, deptCodes, vehicleKeys, classification, TripFilter.NONE);
    }

    public static Query aggregate(LocalDate from, LocalDate to, List<String> deptCodes, List<String> vehicleKeys, String classification, TripFilter tf) {
        MapSqlParameterSource p = new MapSqlParameterSource();
        String w = where(from, to, deptCodes, vehicleKeys, classification, tf, p);
        String sql = "SELECT " + DEPT_CODE + " AS dept_code, COALESCE(d.name, '') AS dept_name, " + VEHICLE_KEY + " AS vehicle_key,"
                + " COALESCE(vt.name, '') AS vehicle_name, COALESCE(vrg.code, '') AS rank_group,"
                + " " + sum("survey_m3", true) + " AS earth_m3, " + sum("survey_ton", true) + " AS earth_ton, " + sum("survey_tkm", true) + " AS earth_tkm,"
                + " " + sum("survey_m3", false) + " AS coal_m3, " + sum("survey_ton", false) + " AS coal_ton, " + sum("survey_tkm", false) + " AS coal_tkm,"
                + " COALESCE(SUM(pr.fuel_current_norm), 0) AS fuel_norm,"
                + " COUNT(DISTINCT (pr.production_date, r.shift_id, r.vehicle_id)) AS shift_vehicles"
                + FROM + w
                + " GROUP BY 1, 2, 3, 4, 5 ORDER BY 2, 1, 4, 3";
        return new Query(sql, p);
    }

    /** Danh sách ô chọn lọc: các (đơn vị, loại xe) CÓ số liệu trong tháng — bỏ qua bộ lọc đơn vị / loại xe / phân loại. */
    public static Query options(LocalDate from, LocalDate to) {
        MapSqlParameterSource p = new MapSqlParameterSource();
        String w = where(from, to, null, null, null, null, p);
        String sql = "SELECT " + DEPT_CODE + " AS dept_code, COALESCE(d.name, '') AS dept_name, " + VEHICLE_KEY + " AS vehicle_key,"
                + " COALESCE(vt.name, '') AS vehicle_name, COALESCE(vrg.code, '') AS rank_group"
                + FROM + w + " GROUP BY 1, 2, 3, 4, 5 ORDER BY 2, 1, 4, 3";
        return new Query(sql, p);
    }
}
