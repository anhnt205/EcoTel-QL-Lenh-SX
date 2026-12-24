package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.service.production.ProductionKeys;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/**
 * Báo cáo "Sản lượng" (2026-12-12, sheet "Sản lượng" của file NLTH — PivotTable trên bảng tính toán từng chuyến): cộng các chỉ tiêu sản lượng,
 * nhiên liệu của kết quả tính sản lượng ({@code production_results}, cùng số với màn Báo cáo thống kê) theo PXVT.
 *
 * <p>Máy chủ chỉ cộng gộp theo các trục để lọc (PXVT × Nơi nhận tải × Sản phẩm nghiệm thu × Máy xúc × Chủng loại xe + Nhóm hạng xe) trong khoảng ngày —
 * không trả từng chuyến (dữ liệu hàng trăm nghìn chuyến); bộ lọc và bảng theo PXVT dựng ở trình duyệt từ các dòng gộp này.
 */
@Service
@RequiredArgsConstructor
public class ProductionPivotService {

    private final NamedParameterJdbcTemplate jdbc;

    /**
     * Một dòng gộp. fuelCurrentNormAccepted = "Tổng NLĐM hiện hành_Ngthu" = NLĐM hiện hành × tỷ lệ Tkm (trắc địa ÷ thống kê), tỷ lệ = 1 khi Tkm = 0
     * (cột EG = ED × BQ của sheet tính toán).
     */
    public record PivotRow(String unit, Long loadingPointId, String loadingPoint, String acceptanceProduct, String classification, String excavator, String vehicleKey,
                           long trips, BigDecimal totalM3, BigDecimal totalTon, BigDecimal totalTkm, BigDecimal surveyM3, BigDecimal surveyTon, BigDecimal surveyTkm,
                           BigDecimal fuelCurrentNorm, BigDecimal fuelCurrentNormAccepted, BigDecimal fuelBase,
                           BigDecimal bsnlSupplementary, BigDecimal bsnlRainyDay, BigDecimal bsnlMud, BigDecimal bsnlSpnt, BigDecimal bsnlRoda,
                           BigDecimal fuelNormSeasonal, BigDecimal bsnlOther, BigDecimal bsnlMaintenance) {}

    /** Kết quả tính MỚI NHẤT của mỗi chuyến (một chuyến có thể có kết quả ở nhiều kỳ), bỏ chuyến nháp. */
    static final String SQL = """
            SELECT d.code AS unit, lp.id AS lp_id, lp.name AS lp_name, pr.acceptance_product AS product, ex.code AS excavator,
                   vt.code AS vtype, rg.code AS rgroup,
                   COALESCE(SUM(t.trip_count), 0) AS trips,
                   SUM(pr.total_m3) AS total_m3, SUM(pr.total_ton) AS total_ton, SUM(pr.total_tkm) AS total_tkm,
                   SUM(pr.survey_m3) AS survey_m3, SUM(pr.survey_ton) AS survey_ton, SUM(pr.survey_tkm) AS survey_tkm,
                   SUM(pr.fuel_current_norm) AS fuel_current,
                   SUM(pr.fuel_current_norm * COALESCE(pr.survey_tkm / NULLIF(pr.total_tkm, 0), 1)) AS fuel_current_acc,
                   SUM(pr.fuel_base_consumption) AS fuel_base,
                   SUM(pr.bsnl_supplementary) AS bsnl_supp, SUM(pr.bsnl_rainy_day) AS bsnl_rain, SUM(pr.bsnl_mud) AS bsnl_mud,
                   SUM(pr.bsnl_spnt) AS bsnl_spnt, SUM(pr.bsnl_roda) AS bsnl_roda, SUM(pr.fuel_norm_seasonal) AS norm_seasonal,
                   SUM(pr.bsnl_other) AS bsnl_other, SUM(pr.bsnl_maintenance) AS bsnl_maint
            FROM (SELECT DISTINCT ON (transport_trip_id) *
                  FROM production_results
                  WHERE production_date BETWEEN :from AND :to
                  ORDER BY transport_trip_id, calculated_at DESC NULLS LAST, id DESC) pr
            JOIN transport_report_trips t ON t.id = pr.transport_trip_id AND t.status <> 'DRAFT'
            JOIN transport_reports tr ON tr.id = t.transport_report_id
            JOIN receiving_points lp ON lp.id = t.loading_point_id
            LEFT JOIN devices v ON v.id = tr.vehicle_id
            LEFT JOIN departments d ON d.id = v.department_id
            LEFT JOIN devices ex ON ex.id = t.excavator_device_id
            LEFT JOIN vehicle_types vt ON vt.id = v.vehicle_type_id
            LEFT JOIN vehicle_rank_periods vrp ON vrp.device_id = v.id
                 AND pr.production_date BETWEEN vrp.effective_from AND vrp.effective_to
            LEFT JOIN vehicle_ranks vr ON vr.id = COALESCE(vrp.vehicle_rank_id, v.vehicle_rank_id)
            LEFT JOIN vehicle_rank_groups rg ON rg.id = vr.vehicle_rank_group_id
            GROUP BY d.code, lp.id, lp.name, pr.acceptance_product, ex.code, vt.code, rg.code
            ORDER BY d.code, lp.name
            """;

    /**
     * Báo cáo "Các chỉ tiêu khối lượng thực hiện" (2026-12-12, file Biên bản nghiệm thu CTPX): số chuyến, m3, tấn, Tkm của kết quả tính sản lượng, gộp theo
     * đơn vị xúc (phòng ban của máy xúc) × PXVT (phòng ban của xe) × SPNT × nơi nhận tải × nơi dỡ tải × khu vực xúc × chủng loại hàng. Quy tắc từng dòng
     * của báo cáo (đất PA, đổ băng tải…) áp ở trình duyệt trên các dòng gộp này, nên người dùng đổi quy tắc không cần hỏi lại máy chủ.
     */
    public record TargetRow(String excavatorUnit, String vehicleUnit, String acceptanceProduct, String loadingPoint, String unloadingPoint, String area,
                            String cargo, long trips, BigDecimal totalM3, BigDecimal totalTon, BigDecimal totalTkm,
                            java.util.Map<String, String> extra) {}

    /** Các trường lọc của bảng Báo chuyến mà báo cáo có thể chia cột theo — chỉ gộp theo trường nào được xin (tránh nổ số dòng). */
    static final java.util.Map<String, String> TARGET_DIMS = java.util.Map.of(
            "shift", "COALESCE(t.vehicle_shift::text, '')",
            "vehicle", "COALESCE(v.vehicle_number, '')",
            "excavator", "COALESCE(ex.code, '')",
            "loadFloor", "COALESCE(t.receiving_floor::text, '')",
            "unloadFloor", "COALESCE(t.unloading_floor, '')",
            "rainy", "CASE WHEN t.rainy_day THEN 'Có' ELSE 'Không' END",
            "trainee", "CASE WHEN t.supplementary_vehicle THEN 'Có' ELSE 'Không' END",
            "loadLevel", "COALESCE(t.load_level_type, '')");

    static String targetSql(List<String> dims) {
        StringBuilder sel = new StringBuilder();
        StringBuilder grp = new StringBuilder();
        for (String d : dims) {
            String expr = TARGET_DIMS.get(d);
            if (expr == null) continue;
            sel.append(", ").append(expr).append(" AS d_").append(d);
            grp.append(", ").append(expr);
        }
        return TARGET_TEMPLATE.replace("/*SEL*/", sel).replace("/*GRP*/", grp);
    }

    static final String TARGET_SQL = targetSql(List.of());

    private static final String TARGET_TEMPLATE = """
            SELECT ed.code AS exc_unit, vd.code AS veh_unit, pr.acceptance_product AS product, lp.name AS loading, up.name AS unloading, ea.code AS area, ct.code AS cargo,
                   COALESCE(SUM(t.trip_count), 0) AS trips, SUM(pr.survey_m3) AS m3, SUM(pr.survey_ton) AS ton, SUM(pr.survey_tkm) AS tkm/*SEL*/
            FROM (SELECT DISTINCT ON (transport_trip_id) *
                  FROM production_results
                  WHERE production_date BETWEEN :from AND :to
                  ORDER BY transport_trip_id, calculated_at DESC NULLS LAST, id DESC) pr
            JOIN transport_report_trips t ON t.id = pr.transport_trip_id AND t.status <> 'DRAFT'
            JOIN transport_reports tr ON tr.id = t.transport_report_id
            JOIN receiving_points lp ON lp.id = t.loading_point_id
            LEFT JOIN unloading_points up ON up.id = t.unloading_point_id
            LEFT JOIN excavation_areas ea ON ea.id = t.excavation_area_id
            LEFT JOIN cargo_types ct ON ct.id = t.cargo_type_id
            LEFT JOIN devices v ON v.id = tr.vehicle_id
            LEFT JOIN departments vd ON vd.id = v.department_id
            LEFT JOIN devices ex ON ex.id = t.excavator_device_id
            LEFT JOIN departments ed ON ed.id = ex.department_id
            GROUP BY ed.code, vd.code, pr.acceptance_product, lp.name, up.name, ea.code, ct.code/*GRP*/
            ORDER BY ed.code, vd.code, lp.name
            """;

    /** Đơn vị (phòng ban) để người dùng chọn gom vào cột của báo cáo chỉ tiêu: đơn vị xúc, sàng tuyển, cơ khí cầu đường, PXVT… */
    public record UnitOption(String code, String name) {}

    /** Bỏ đơn vị mồi cũ (KT1, KT2, KT3, THONGKE: không có mã đồng bộ từ danh mục và không gắn xe / máy nào) — không có trong danh mục nên không đưa vào ô chọn. */
    static final String UNITS_SQL = "SELECT code, name FROM departments d WHERE d.mongo_id IS NOT NULL OR EXISTS (SELECT 1 FROM devices x WHERE x.department_id = d.id) ORDER BY code";

    @Transactional(readOnly = true)
    public List<UnitOption> units() {
        return jdbc.query(UNITS_SQL, (rs, i) -> new UnitOption(rs.getString("code"), rs.getString("name")));
    }

    @Transactional(readOnly = true)
    public List<TargetRow> targets(LocalDate from, LocalDate to) {
        return targets(from, to, List.of());
    }

    /** dims: các trường lọc của bảng Báo chuyến cần chia cột theo (xem TARGET_DIMS); trường lạ bị bỏ qua. */
    @Transactional(readOnly = true)
    public List<TargetRow> targets(LocalDate from, LocalDate to, List<String> dims) {
        var params = new MapSqlParameterSource().addValue("from", from).addValue("to", to);
        List<String> use = dims == null ? List.of() : dims.stream().filter(TARGET_DIMS::containsKey).distinct().toList();
        return jdbc.query(targetSql(use), params, (rs, i) -> new TargetRow(rs.getString("exc_unit"), rs.getString("veh_unit"), rs.getString("product"), rs.getString("loading"),
                rs.getString("unloading"), rs.getString("area"), rs.getString("cargo"), rs.getLong("trips"), rs.getBigDecimal("m3"), rs.getBigDecimal("ton"), rs.getBigDecimal("tkm"), extras(rs, use)));
    }

    private static java.util.Map<String, String> extras(java.sql.ResultSet rs, List<String> use) throws java.sql.SQLException {
        java.util.Map<String, String> m = new java.util.LinkedHashMap<>();
        for (String d : use) m.put(d, rs.getString("d_" + d));
        return m;
    }

    /** "Đất" / "Than" theo chữ đầu của Sản phẩm nghiệm thu (cùng quy tắc tính sản lượng). */
    static String classLabel(String acceptanceProduct) {
        return ProductionKeys.CLASS_EARTH.equals(ProductionKeys.classify(acceptanceProduct)) ? "Đất" : "Than";
    }

    @Transactional(readOnly = true)
    public List<PivotRow> rows(LocalDate from, LocalDate to) {
        var params = new MapSqlParameterSource().addValue("from", from).addValue("to", to);
        return jdbc.query(SQL, params, (rs, i) -> new PivotRow(
                rs.getString("unit"), rs.getLong("lp_id"), rs.getString("lp_name"), rs.getString("product"), classLabel(rs.getString("product")),
                rs.getString("excavator"), ProductionKeys.vehicleTypeRankGroupKey(rs.getString("vtype"), rs.getString("rgroup")),
                rs.getLong("trips"), rs.getBigDecimal("total_m3"), rs.getBigDecimal("total_ton"), rs.getBigDecimal("total_tkm"),
                rs.getBigDecimal("survey_m3"), rs.getBigDecimal("survey_ton"), rs.getBigDecimal("survey_tkm"),
                rs.getBigDecimal("fuel_current"), rs.getBigDecimal("fuel_current_acc"), rs.getBigDecimal("fuel_base"),
                rs.getBigDecimal("bsnl_supp"), rs.getBigDecimal("bsnl_rain"), rs.getBigDecimal("bsnl_mud"), rs.getBigDecimal("bsnl_spnt"), rs.getBigDecimal("bsnl_roda"),
                rs.getBigDecimal("norm_seasonal"), rs.getBigDecimal("bsnl_other"), rs.getBigDecimal("bsnl_maint")));
    }
}
