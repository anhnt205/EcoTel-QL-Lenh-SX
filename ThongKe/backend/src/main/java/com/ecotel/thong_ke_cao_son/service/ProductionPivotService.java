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
            LEFT JOIN vehicle_ranks vr ON vr.id = v.vehicle_rank_id
            LEFT JOIN vehicle_rank_groups rg ON rg.id = vr.vehicle_rank_group_id
            GROUP BY d.code, lp.id, lp.name, pr.acceptance_product, ex.code, vt.code, rg.code
            ORDER BY d.code, lp.name
            """;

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
