package com.ecotel.thong_ke_cao_son.service;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Báo cáo động (2026-12-13, chủ dự án: "các trường combo box là phần lọc, cột số là dữ liệu để kéo về làm báo cáo"): bảng tổng hợp kiểu PivotTable
 * trên kết quả tính sản lượng — cùng các trường của màn Báo cáo thống kê. Trường chữ (combo box) dùng để LỌC và để GOM dòng; cột số được CỘNG.
 *
 * <p>Gộp ở máy chủ (không trả từng chuyến — dữ liệu hàng trăm nghìn chuyến): chỉ gom theo các trường người dùng chọn làm hàng, lọc bằng
 * {@code IN}, mọi tên trường / cột số đi qua danh sách trắng bên dưới (không ghép chuỗi từ tham số người dùng).
 */
@Service
@RequiredArgsConstructor
public class PivotBuilderService {

    private final NamedParameterJdbcTemplate jdbc;

    /** Trường chữ: id → (nhãn, biểu thức SQL ra chữ, không NULL). */
    public record Dim(String id, String label, String sql) {}

    /** Cột số: id → (nhãn, biểu thức cộng, số chữ số lẻ khi hiện). */
    public record Measure(String id, String label, String sql, int scale) {}

    private static final String MONTH = "EXTRACT(MONTH FROM pr.production_date)::int::text";
    /** Chênh cao thanh toán nhiên liệu — cùng công thức FuelCalculator.fuelPaymentLift (L = cung độ, M = nâng tải, N = cung độ dốc cục bộ, O = dốc cục bộ). */
    private static final String PAY_LIFT = "trim_scale(round((CASE WHEN COALESCE(t.total_route_distance_km, 0) = 0 THEN 0::numeric "
            + "WHEN COALESCE(t.local_slope_m, 0) < COALESCE(t.total_route_lift_m, 0) THEN COALESCE(t.total_route_lift_m, 0)::numeric "
            + "WHEN COALESCE(t.local_slope_distance_km, 0) <> 0 THEN round(GREATEST(COALESCE(t.total_route_lift_m, 0), 0)::numeric "
            + "+ (COALESCE(t.local_slope_m, 0)::numeric - GREATEST(COALESCE(t.total_route_lift_m, 0), 0)::numeric) * COALESCE(t.local_slope_distance_km, 0)::numeric / t.total_route_distance_km::numeric, 0) "
            + "ELSE round(GREATEST(COALESCE(t.total_route_lift_m, 0), 0)::numeric, 0) END), 3))::text";
    private static final String CLASS = "CASE WHEN upper(left(btrim(COALESCE(pr.acceptance_product, '')), 1)) IN ('S', 'D') THEN 'Đất' ELSE 'Than' END";
    /** Chủng loại xe + Nhóm hạng xe = mã chủng loại _ mã nhóm hạng (như ProductionKeys.vehicleTypeRankGroupKey); thiếu chủng loại → rỗng. */
    private static final String VT_RANK_GROUP = "CASE WHEN vt.code IS NULL OR trim(vt.code) = '' THEN '' ELSE trim(vt.code) || '_' || COALESCE(trim(vrg.code), '') END";
    private static final String LOAD_LEVEL = "CASE WHEN t.load_level_type = 'FULL_LOAD' THEN 'Đủ tải' ELSE COALESCE(NULLIF(t.load_level_custom_value, ''), t.load_level_type, '') END";
    /**
     * Mã vỉa / 4a / 5a của bảng tính (2026-12-27, chủ dự án: "tạm thời hardcode theo hàm"). Cùng công thức với
     * {@link com.ecotel.thong_ke_cao_son.service.production.CargoCoding#seamKind} / clh4a / clh5a — sửa một nơi phải sửa nơi kia.
     * G = tên nơi nhận tải (lp.name), BT = mã hoá hàng (pr.cargo_code), CLH-Mẫu 4a / 5a = m4 / m5 (danh mục Chủng loại hàng).
     * Khoá là MÃ của mục CLH, không phải Tên (2026-12-28): người dùng đổi được Tên trong danh mục mà cột báo cáo không mất số.
     */
    private static final String G = "btrim(COALESCE(lp.name, ''))";
    private static final String MA_VIA = "(CASE"
            + " WHEN right(" + G + ", 6) ILIKE 'PA.BUN' THEN 'PA.BUN'"
            + " WHEN normalize(" + G + ", NFC) ILIKE '%CẠP LĐ+80' THEN 'CẠP LĐ+80'"
            + " WHEN right(" + G + ", 4) ILIKE 'PCMB' THEN 'PCMB'"
            + " WHEN right(" + G + ", 4) ILIKE 'KPMB' THEN 'KPMB'"
            + " WHEN right(" + G + ", 2) ILIKE 'PA' THEN 'PA'"
            + " WHEN normalize(" + G + ", NFC) ILIKE '%Gia cố đường' THEN 'GCĐ'"
            + " WHEN normalize(" + G + ", NFC) ILIKE '%GCĐ' THEN 'GCĐ'"
            + " WHEN right(" + G + ", 5) ILIKE 'daxit' THEN 'daxit'"
            + " WHEN lower(btrim(COALESCE(pr.cargo_code, ''))) = 'xitnk' THEN 'daxit'"
            + " ELSE '' END)";
    private static final String MAU_4A = "lower(btrim(COALESCE(m4.code, '')))";
    private static final String CLH_4A = "(CASE"
            + " WHEN " + MA_VIA + " IN ('GCĐ', 'PCMB', 'PA', 'daxit') THEN " + MA_VIA
            + " WHEN " + MA_VIA + " = 'PA.BUN' AND " + MAU_4A + " = 'dat.cn' THEN 'Dat.dbtb'"
            + " WHEN " + MA_VIA + " = 'PA.BUN' AND " + MAU_4A + " = 'bun cn' THEN 'Bun.dbtb'"
            + " WHEN " + MA_VIA + " = 'PA.BUN' AND " + MAU_4A + " = 'd.uot cn' THEN 'DU.dbtb'"
            + " ELSE COALESCE(m4.code, '') END)";
    private static final String CLH_5A = "(CASE WHEN upper(" + CLH_4A + ") IN ('KPMB', 'PCMB', 'PA', 'GCĐ') THEN upper(" + CLH_4A + ")"
            + " ELSE COALESCE(m5.code, '') END)";

    public static final List<Dim> DIMS = List.of(
            new Dim("year", "Năm", "EXTRACT(YEAR FROM pr.production_date)::int::text"),
            new Dim("month", "Tháng", MONTH),
            new Dim("day", "Ngày", "EXTRACT(DAY FROM pr.production_date)::int::text"),
            new Dim("date", "Ngày đầy đủ", "to_char(pr.production_date, 'YYYY-MM-DD')"),
            new Dim("shift", "Ca", "COALESCE(sh.name::text, '')"),
            new Dim("area", "Khu vực xúc", "COALESCE(ea.name, '')"),
            new Dim("excavator", "Máy xúc", "COALESCE(ex.code, '')"),
            new Dim("seamGroup", "Nhóm vỉa", "COALESCE(sg.name, '')"),
            new Dim("loadFloor", "Tầng nhận tải", "COALESCE(t.receiving_floor::text, '')"),
            new Dim("loadingPoint", "Nơi nhận tải (vỉa/kho)", "COALESCE(lp.name, '')"),
            new Dim("unloadFloor", "Tầng dỡ tải", "COALESCE(t.unloading_floor, '')"),
            new Dim("unloadingPoint", "Nơi dỡ tải", "COALESCE(up.name, '')"),
            new Dim("cargoGroup", "Nhóm chủng loại hàng", "COALESCE(cg.name, '')"),
            new Dim("cargoType", "Chủng loại hàng", "COALESCE(ct.name, '')"),
            // 2026-12-23 (chủ dự án): "báo cáo động bạn đổ ra theo Mã chủng loại hàng" — báo cáo động dùng chiều này thay cho tên (tên vẫn giữ cho các biểu KT)
            new Dim("cargoTypeCode", "Mã chủng loại hàng", "COALESCE(ct.code, '')"),
            new Dim("vehicle", "Số xe", "COALESCE(v.code, '')"),
            new Dim("vehicleName", "Số hiệu xe", "COALESCE(v.name, '')"),
            new Dim("loadLevel", "Tải trọng", LOAD_LEVEL),
            new Dim("product", "Sản phẩm nghiệm thu (SP N/thu; Công nghệ)", "COALESCE(pr.acceptance_product, '')"),
            new Dim("class", "Phân loại (Đất / Than)", CLASS),
            new Dim("rainy", "Ngày mưa", "CASE WHEN t.rainy_day THEN 'Có' ELSE 'Không' END"),
            new Dim("trainee", "Lái xe bổ túc", "CASE WHEN t.supplementary_vehicle THEN 'Có' ELSE 'Không' END"),
            new Dim("benchGroup", "Nhóm tầng", "COALESCE(t.receiving_floor_group::text, '')"),
            new Dim("cargoCode", "Mã hàng hóa", "COALESCE(pr.cargo_code, '')"),
            new Dim("cargoTtlCode", "Mã hàng TTL", "COALESCE(pr.cargo_ttl_code, '')"),
            new Dim("seamKpmb", "Vỉa KPMB", "COALESCE(pr.seam_kpmb, '')"),
            new Dim("maVia", "Mã vỉa", MA_VIA),
            new Dim("clh4a", "4a", CLH_4A),
            new Dim("clh5a", "5a", CLH_5A),
            new Dim("seamGroupExcavatorKey", "Khoá Nhóm vỉa + Máy xúc", "COALESCE(pr.seam_group_excavator_key, '')"),
            new Dim("density", "Tỷ trọng (tấn/m3)", "COALESCE(round(pr.density_used, 4)::text, '')"),
            new Dim("model", "Mô hình (m3/ch)", "COALESCE(round(pr.model_used, 4)::text, '')"),
            new Dim("routeKm", "CĐ toàn tuyến (Km)", "COALESCE(round(t.total_route_distance_km::numeric, 3)::text, '')"),
            new Dim("routeLiftM", "Nâng tải toàn tuyến (m)", "COALESCE(trim_scale(round(t.total_route_lift_m::numeric, 3))::text, '')"),
            new Dim("fuelPaymentLift", "Chênh cao thanh toán nhiên liệu", PAY_LIFT),
            new Dim("vehicleType", "Chủng loại xe", "COALESCE(vt.name, '')"),
            new Dim("vehicleRank", "Hạng xe", "COALESCE(vr.code, '')"),
            new Dim("vehicleTypeRankGroupKey", "Chủng loại xe + Nhóm hạng xe", VT_RANK_GROUP),
            new Dim("vehicleTypeRankGroupRodaKey", "Chủng loại xe + Nhóm hạng xe (Roda)", VT_RANK_GROUP + " || CASE WHEN vt.code IS NOT NULL AND trim(vt.code) <> '' AND t.load_level_type = 'RODA_2_3' THEN '_Roda' ELSE '' END"),
            new Dim("vehicleUnit", "Đơn vị quản lý (xe) — tên", "COALESCE(vd.name, '')"),
            new Dim("vehicleUnitCode", "PXVT (mã phòng ban của xe)", "COALESCE(vd.code, '')"),
            new Dim("excavatorUnit", "ĐVQL máy (QLÝ thiết bị) — tên", "COALESCE(ed.name, '')"),
            new Dim("excavatorUnitCode", "Đơn vị xúc (mã phòng ban máy xúc)", "COALESCE(ed.code, '')"),
            // QĐ-26 (2026-12-19): số liệu gồm cả chuyến đã báo chưa duyệt — chiều này tách phần tạm tính.
            new Dim("approval", "Trạng thái duyệt", "CASE WHEN pr.provisional THEN 'Chưa duyệt (tạm tính)' ELSE 'Đã duyệt' END"));

    /** Cột số = ĐÚNG các cột số của bảng Thống kê sản lượng (cùng nhãn, cùng thứ tự); cộng dồn bằng SUM, riêng CĐBQ là Tkm ÷ tấn. */
    public static final List<Measure> MEASURES = List.of(
            new Measure("routeDistanceKm", "Cung độ toàn tuyến (km)", "SUM(t.total_route_distance_km)", 3),
            new Measure("routeLiftM", "Nâng tải toàn tuyến (m)", "SUM(t.total_route_lift_m)", 3),
            new Measure("localSlopeDistanceKm", "Cung độ dốc cục bộ", "SUM(t.local_slope_distance_km)", 3),
            new Measure("tripCount", "Số chuyến", "SUM(t.trip_count)", 0),
            new Measure("trainee", "Lái xe bổ túc (tick = 1)", "SUM(CASE WHEN t.supplementary_vehicle THEN 1 ELSE 0 END)", 0),
            new Measure("weighedWeightTon", "KL qua cân (tấn)", "SUM(t.weighed_weight_ton)", 3),
            new Measure("provisionalModel", "Mô hình (tạm tính)", "SUM(t.provisional_model)", 3),
            new Measure("provisionalDensity", "Tỷ trọng (cập nhật)", "SUM(t.provisional_density)", 3),
            new Measure("bulkDensityUsed", "Thể trọng TĐ", "SUM(pr.bulk_density_used)", 3),
            new Measure("deductionAmount", "Trừ vơi (đất-m3/than-tấn)", "SUM(t.deduction_amount)", 3),
            new Measure("densityUsed", "Tỷ trọng (tấn/m3)", "SUM(pr.density_used)", 3),
            new Measure("modelUsed", "Mô hình (m3/chuyến)", "SUM(pr.model_used)", 3),
            new Measure("totalM3", "Tổng m3", "SUM(pr.total_m3)", 3),
            new Measure("totalTon", "Tổng KLVC (tấn)", "SUM(pr.total_ton)", 3),
            new Measure("totalTkm", "Tổng Tkm", "SUM(pr.total_tkm)", 4),
            new Measure("avgDistance", "CĐBQ", "SUM(pr.total_tkm) / NULLIF(SUM(pr.total_ton), 0)", 3),
            new Measure("surveyM3", "TĐ.Tổng m3", "SUM(pr.survey_m3)", 3),
            new Measure("surveyTon", "TĐ.Tổng KLVC (tấn)", "SUM(pr.survey_ton)", 3),
            new Measure("surveyTkm", "TĐ.Tổng Tkm", "SUM(pr.survey_tkm)", 4),
            new Measure("wasteRockTon", "Đá thải (tấn)", "SUM(pr.waste_rock_ton)", 3),
            new Measure("wasteRockM3", "Đá thải (m3)", "SUM(pr.waste_rock_m3)", 3),
            new Measure("totalKmTransport", "Tổng km vận chuyển", "SUM(t.total_route_distance_km * t.trip_count)", 3),
            new Measure("fuelHb", "Hb-CĐ cận trên", "SUM(pr.fuel_hb)", 3),
            new Measure("fuelHa", "Ha-CĐ cận dưới", "SUM(pr.fuel_ha)", 3),
            new Measure("fuelH1", "h1-Dốc cận trước", "SUM(pr.fuel_h1)", 3),
            new Measure("fuelH2", "h2-Dốc cận sau", "SUM(pr.fuel_h2)", 3),
            new Measure("fuelNbH1", "Nb-h1", "SUM(pr.fuel_nb_h1)", 3),
            new Measure("fuelNbH2", "Nb-h2", "SUM(pr.fuel_nb_h2)", 3),
            new Measure("fuelNb", "Nb-NL tương ứng Hb", "SUM(pr.fuel_nb)", 3),
            new Measure("fuelNaH1", "Na-h1", "SUM(pr.fuel_na_h1)", 3),
            new Measure("fuelNaH2", "Na-h2", "SUM(pr.fuel_na_h2)", 3),
            new Measure("fuelNa", "Na-NL tương ứng Ha", "SUM(pr.fuel_na)", 3),
            new Measure("fuelNt", "Nt-NLĐM tiêu hao", "SUM(pr.fuel_nt)", 3),
            new Measure("fuelNormSeasonal", "ĐMNL theo mùa", "SUM(pr.fuel_norm_seasonal)", 4),
            new Measure("fuelNormVehicleClass", "ĐMNL (hãng xe)", "SUM(pr.fuel_norm_vehicle_class)", 4),
            new Measure("fuelNormCarRenovation", "ĐMNL (cải tạo ben)", "SUM(pr.fuel_norm_car_renovation)", 4),
            new Measure("fuelCoalCnNkFactor", "HS Than (CN-NK)", "SUM(pr.fuel_coal_cn_nk_factor)", 4),
            new Measure("fuelNorm", "ĐMNL xe (Đ/C tháng)", "SUM(pr.fuel_norm)", 4),
            new Measure("fuelBaseConsumption", "NL tiêu hao theo ĐM (lít)", "SUM(pr.fuel_base_consumption)", 4),
            new Measure("bsnlRoda", "BSNL (roda)", "SUM(pr.bsnl_roda)", 4),
            new Measure("bsnlRainyDay", "BSNL (ngày mưa)", "SUM(pr.bsnl_rainy_day)", 4),
            new Measure("bsnlSupplementary", "BSNL (bổ túc)", "SUM(pr.bsnl_supplementary)", 4),
            new Measure("bsnlMaintenance", "BSNL (SC, BD)", "SUM(pr.bsnl_maintenance)", 4),
            new Measure("bsnlOther", "BSNL (khác)", "SUM(pr.bsnl_other)", 4),
            new Measure("bsnlSpnt", "BSNL (SPNT)", "SUM(pr.bsnl_spnt)", 4),
            new Measure("bsnlMud", "BSNL (bùn)", "SUM(pr.bsnl_mud)", 4),
            new Measure("bsnlDuot", "BSNL (D.uot)", "SUM(pr.bsnl_duot)", 4),
            new Measure("m3CoalConverted", "M3 than quy đổi", "SUM(pr.m3_coal_converted)", 3),
            new Measure("m3Excess", "M3 tính vượt", "SUM(pr.m3_excess)", 3),
            new Measure("fuelTotalBeforeAdjustment", "ĐMNL xe (QĐ 1828_25/02/2025) (Số Tke)", "SUM(pr.fuel_total_before_adjustment)", 4),
            new Measure("fuelCurrentNorm", "NLĐM hiện hành (Số Tke)", "SUM(pr.fuel_current_norm)", 4),
            new Measure("productivityNorm", "ĐM năng suất xe (ch/ca)", "SUM(pr.productivity_norm)", 2),
            new Measure("densityNoMoisture", "Tỷ trọng (không QA)", "SUM(pr.density_no_moisture)", 3),
            new Measure("totalTonNoMoisture", "Tổng KLVC TKE (tấn-không QA)", "SUM(pr.total_ton_no_moisture)", 5),
            new Measure("totalTkmNoMoisture", "Tổng TKE (tkm-không QA)", "SUM(pr.total_tkm_no_moisture)", 3),
            new Measure("densityOriginal", "Tỷ trọng (ban đầu)", "SUM(pr.density_original)", 3),
            new Measure("totalM3Original", "Tổng KLVC TKE (m3-ban đầu)", "SUM(pr.total_m3_original)", 3),
            new Measure("tkeTonQa", "Tổng KLVC TKE (tấn-QA)", "SUM(round(pr.total_m3_original * pr.density_original, 5))", 5),
            new Measure("tkeTkmQa", "Tổng TKE (tkm-QA)", "SUM(round(round(pr.total_m3_original * pr.density_original, 5) * t.total_route_distance_km::numeric, 3))", 3),
            // 2026-12-21 (chủ dự án: "bổ sung thêm mấy TĐ mới thêm"): các cột trắc địa mới của bảng Thống kê sản lượng.
            // TĐ.tanL1 (nhóm hàng TCN ? Tổng tấn × HS CTNB : TĐ.Tổng m3 × Thể trọng TĐ), TĐ.tkmL1 = TĐ.tanL1 × Cung độ — lưu sẵn ở lượt tính (2026-12-23).
            new Measure("tdTanL1", "TĐ.tanL1", "SUM(pr.td_ton_l1)", 3),
            new Measure("tdTkmL1", "TĐ.tkmL1", "SUM(pr.td_tkm_l1)", 3),
            // HSTĐ = số trắc địa ÷ số thống kê của khoá (Áp Trắc địa) — gom nhiều khoá thì ra bình quân gia quyền, không cộng dồn hệ số.
            new Measure("apHsM3", "HSTĐ (m3)", "SUM(pr.survey_m3) / NULLIF(SUM(pr.total_m3), 0)", 3),
            new Measure("apHsTon", "HSTĐ (tấn)", "SUM(pr.survey_ton) / NULLIF(SUM(pr.total_ton), 0)", 3),
            new Measure("apHsTkm", "HSTĐ Đất + Than (tkm)", "SUM(pr.survey_tkm) / NULLIF(SUM(pr.total_tkm), 0)", 3),
            new Measure("totalTonOriginalBeforeWaste", "Tổng KLVC TE (tấn- ban đầu, chưa trừ đá)", "SUM(pr.total_ton_original_before_waste)", 5));

    private static final Map<String, Dim> DIM_BY_ID = index(DIMS.stream().map(d -> Map.entry(d.id(), d)).toList());
    private static final Map<String, Measure> MEASURE_BY_ID = index(MEASURES.stream().map(m -> Map.entry(m.id(), m)).toList());

    private static <V> Map<String, V> index(List<Map.Entry<String, V>> entries) {
        Map<String, V> m = new LinkedHashMap<>();
        entries.forEach(e -> m.put(e.getKey(), e.getValue()));
        return m;
    }

    /** Giới hạn số dòng trả về — bảng tổng hợp quá chi tiết (ví dụ gom theo ngày × số xe × …) bị cắt và báo cho người dùng. */
    static final int MAX_LINES = 60_000;

    /** Kết quả tính MỚI NHẤT của mỗi chuyến, bỏ chuyến nháp — cùng nguồn với màn Báo cáo thống kê. */
    private static final String FROM = """
            FROM (SELECT DISTINCT ON (transport_trip_id) *
                  FROM production_results
                  WHERE production_date BETWEEN :from AND :to
                  ORDER BY transport_trip_id, calculated_at DESC NULLS LAST, id DESC) pr
            JOIN transport_report_trips t ON t.id = pr.transport_trip_id AND t.status <> 'DRAFT'
            JOIN transport_reports tr ON tr.id = t.transport_report_id
            LEFT JOIN shifts sh ON sh.id = tr.shift_id
            LEFT JOIN receiving_points lp ON lp.id = t.loading_point_id
            LEFT JOIN seam_groups sg ON sg.id = lp.seam_group_id
            LEFT JOIN unloading_points up ON up.id = t.unloading_point_id
            LEFT JOIN excavation_areas ea ON ea.id = t.excavation_area_id
            LEFT JOIN cargo_types ct ON ct.id = t.cargo_type_id
            LEFT JOIN clh_mau_4a_items m4 ON m4.id = ct.clh_mau_4a_id
            LEFT JOIN clh_mau_5a_items m5 ON m5.id = ct.clh_mau_5a_id
            LEFT JOIN cargo_groups cg ON cg.id = ct.cargo_group_id
            LEFT JOIN devices v ON v.id = tr.vehicle_id
            LEFT JOIN departments vd ON vd.id = v.department_id
            LEFT JOIN vehicle_types vt ON vt.id = v.vehicle_type_id
            LEFT JOIN vehicle_rank_periods vrp ON vrp.device_id = v.id
                 AND pr.production_date BETWEEN vrp.effective_from AND vrp.effective_to
            LEFT JOIN vehicle_ranks vr ON vr.id = COALESCE(vrp.vehicle_rank_id, v.vehicle_rank_id)
            LEFT JOIN vehicle_rank_groups vrg ON vrg.id = vr.vehicle_rank_group_id
            LEFT JOIN devices ex ON ex.id = t.excavator_device_id
            LEFT JOIN departments ed ON ed.id = ex.department_id
            """;

    /**
     * Báo cáo "Vượt máy xúc (966)" (2026-12-27): m3 xúc của TỪNG máy xúc theo ngày × ca, so với ĐM xúc QĐ 966 (danh mục Năng suất xúc (966)) của
     * chủng loại máy xúc đó theo HẠNG MÁY tại ngày đó (A / B / C1-C3 → cột Hạng A / B / C của danh mục, theo tháng): m3 vượt = max(0, m3 − ĐM).
     */
    private static final String FROM_OVER = FROM + """
            LEFT JOIN excavator_types et ON et.id = ex.excavator_type_id
            LEFT JOIN vehicle_rank_periods erp ON erp.device_id = ex.id
                 AND pr.production_date BETWEEN erp.effective_from AND erp.effective_to
            LEFT JOIN vehicle_ranks er ON er.id = COALESCE(erp.vehicle_rank_id, ex.vehicle_rank_id)
            """;

    /** keys = Số hiệu máy, Chủng loại máy, Hạng, Ngày, Ca; values = m3, ĐM xúc QĐ 966 (m3/ca; trống nếu chưa khai), m3 vượt. */
    static String buildOverSql(Measure m3, Map<Dim, Integer> filterIdx) {
        StringBuilder sql = new StringBuilder("SELECT COALESCE(ex.code, '') AS k0, COALESCE(et.code, '') AS k1, COALESCE(er.code, '') AS k2, ")
                .append("EXTRACT(DAY FROM pr.production_date)::int::text AS k3, COALESCE(sh.name::text, '') AS k4, MIN(et.id) AS type_id, ")
                .append("pr.production_date AS d, ").append(m3.sql()).append(" AS m3\n").append(FROM_OVER).append("WHERE ex.id IS NOT NULL");
        filterIdx.forEach((d, i) -> sql.append(" AND ").append(d.sql()).append(" IN (:f").append(i).append(')'));
        sql.append("\nGROUP BY 1, 2, 3, 4, 5, 7");
        return "SELECT q.k0, q.k1, q.k2, q.k3, q.k4, q.m3,\n"
                + "       CASE WHEN q.k2 = 'A' THEN ep.productivity_a WHEN q.k2 = 'B' THEN ep.productivity_b WHEN q.k2 LIKE 'C%' THEN ep.productivity_c END AS norm\n"
                + "FROM (\n" + sql + "\n) q\n"
                + "LEFT JOIN excavator_productivities ep ON ep.excavator_type_id = q.type_id\n"
                + "     AND date_trunc('month', q.d)::date BETWEEN ep.effective_from AND ep.effective_to\n"
                + "ORDER BY " + naturalOrder("q.k0") + ", q.k1, q.k2, q.d, " + naturalOrder("q.k4") + "\nLIMIT " + (MAX_LINES + 1);
    }

    @Transactional(readOnly = true)
    public Result excavatorOver(Request req) {
        Measure m3 = pick(req.measures(), MEASURE_BY_ID).stream().findFirst().orElse(MEASURE_BY_ID.get("m3Excess"));
        var params = new MapSqlParameterSource().addValue("from", req.from()).addValue("to", req.to());
        Map<Dim, Integer> filterIdx = bindFilters(req.filters(), null, params);
        List<Line> lines = jdbc.query(buildOverSql(m3, filterIdx), params, (rs, n) -> {
            BigDecimal total = rs.getBigDecimal("m3");
            BigDecimal norm = rs.getBigDecimal("norm");
            BigDecimal over = total == null || norm == null ? null : total.subtract(norm).max(BigDecimal.ZERO);
            return new Line(List.of(rs.getString("k0"), rs.getString("k1"), rs.getString("k2"), rs.getString("k3"), rs.getString("k4")),
                    java.util.Arrays.asList(total, norm, over));
        });
        boolean cut = lines.size() > MAX_LINES;
        return new Result(cut ? lines.subList(0, MAX_LINES) : lines, cut);
    }

    public record Request(LocalDate from, LocalDate to, List<String> rows, Map<String, List<String>> filters, List<String> measures) {}

    /** keys = giá trị các trường hàng (theo thứ tự yêu cầu); values = các cột số (theo thứ tự yêu cầu). */
    public record Line(List<String> keys, List<BigDecimal> values) {}

    public record Result(List<Line> lines, boolean truncated) {}

    public record Fields(List<Dim> dims, List<Measure> measures) {}

    public Fields fields() {
        return new Fields(DIMS, MEASURES);
    }

    /** Câu SQL gộp: GROUP BY các trường hàng; WHERE lọc từng trường bằng IN; chỉ nhận id nằm trong danh sách trắng. */
    static String buildSql(List<Dim> rows, Map<Dim, Integer> filterIdx, List<Measure> measures) {
        StringBuilder sql = new StringBuilder("SELECT ");
        List<String> sel = new ArrayList<>();
        for (int i = 0; i < rows.size(); i++) sel.add(rows.get(i).sql() + " AS k" + i);
        for (int i = 0; i < measures.size(); i++) sel.add(measures.get(i).sql() + " AS m" + i);
        if (sel.isEmpty()) sel.add("COUNT(*) AS n");
        sql.append(String.join(", ", sel)).append('\n').append(FROM);
        if (!filterIdx.isEmpty()) {
            sql.append("WHERE ");
            List<String> w = new ArrayList<>();
            filterIdx.forEach((d, i) -> w.add(d.sql() + " IN (:f" + i + ")"));
            sql.append(String.join(" AND ", w)).append('\n');
        }
        if (rows.isEmpty()) return sql.append("LIMIT ").append(MAX_LINES + 1).toString();
        List<String> pos = new ArrayList<>();
        List<String> order = new ArrayList<>();
        for (int i = 0; i < rows.size(); i++) {
            pos.add(String.valueOf(i + 1));
            order.add(naturalOrder("q.k" + i));
        }
        sql.append("GROUP BY ").append(String.join(", ", pos)).append('\n');
        return "SELECT * FROM (\n" + sql + ") q\nORDER BY " + String.join(", ", order) + "\nLIMIT " + (MAX_LINES + 1);
    }

    /**
     * Sắp theo số tự nhiên (2026-12-23, chủ dự án: "chỉnh theo STT ngày lần lượt"): các trường đều là CHỮ nên trước đây Ngày ra
     * 1, 10, 11, …, 19, 2, 20 và MS10 đứng trước MS3. Nay sắp theo phần chữ đầu, rồi phần SỐ đầu tiên theo giá trị, rồi cả chuỗi:
     * 1 &lt; 2 &lt; … &lt; 10; MS3 &lt; MS10; "Sàng 3.CS" &lt; "Sàng 10.CS".
     */
    static String naturalOrder(String col) {
        return "substring(" + col + " from '^[^0-9]*'), substring(" + col + " from '[0-9]+')::numeric NULLS FIRST, " + col;
    }

    @Transactional(readOnly = true)
    public Result pivot(Request req) {
        List<Dim> rows = pick(req.rows(), DIM_BY_ID);
        List<Measure> measures = pick(req.measures(), MEASURE_BY_ID);
        var params = new MapSqlParameterSource().addValue("from", req.from()).addValue("to", req.to());
        Map<Dim, Integer> filterIdx = bindFilters(req.filters(), null, params);
        List<Line> lines = jdbc.query(buildSql(rows, filterIdx, measures), params, (rs, n) -> {
            List<String> keys = new ArrayList<>();
            for (int i = 0; i < rows.size(); i++) keys.add(rs.getString("k" + i));
            List<BigDecimal> vals = new ArrayList<>();
            for (int i = 0; i < measures.size(); i++) vals.add(rs.getBigDecimal("m" + i));
            return new Line(keys, vals);
        });
        boolean cut = lines.size() > MAX_LINES;
        return new Result(cut ? lines.subList(0, MAX_LINES) : lines, cut);
    }

    /** Gắn giá trị các bộ lọc có chọn (bỏ trường except) vào tham số; trả vị trí tham số của từng trường. */
    private static Map<Dim, Integer> bindFilters(Map<String, List<String>> filters, String except, MapSqlParameterSource params) {
        Map<Dim, Integer> idx = new LinkedHashMap<>();
        if (filters == null) return idx;
        int i = 0;
        for (var e : filters.entrySet()) {
            Dim d = DIM_BY_ID.get(e.getKey());
            if (d == null || d.id().equals(except) || e.getValue() == null || e.getValue().isEmpty()) continue;
            params.addValue("f" + i, e.getValue());
            idx.put(d, i++);
        }
        return idx;
    }

    public record ValuesRequest(LocalDate from, LocalDate to, String dim, Map<String, List<String>> filters) {}

    /** Câu SQL lấy các giá trị khác nhau của một trường, đã thu hẹp theo các bộ lọc khác. */
    static String buildValuesSql(Dim dim, Map<Dim, Integer> filterIdx) {
        StringBuilder sql = new StringBuilder("SELECT DISTINCT ").append(dim.sql()).append(" AS v\n").append(FROM);
        if (!filterIdx.isEmpty()) {
            List<String> w = new ArrayList<>();
            filterIdx.forEach((d, i) -> w.add(d.sql() + " IN (:f" + i + ")"));
            sql.append("WHERE ").append(String.join(" AND ", w)).append('\n');
        }
        return "SELECT q.v FROM (\n" + sql + ") q\nORDER BY " + naturalOrder("q.v") + "\nLIMIT 3000";
    }

    /**
     * Các giá trị có trong khoảng ngày của một trường — cho ô chọn (combo box) của bộ lọc; thu hẹp theo các bộ lọc KHÁC đã chọn
     * (chọn Máy xúc rồi thì ô Chủng loại hàng chỉ còn loại hàng của máy đó).
     */
    @Transactional(readOnly = true)
    public List<String> values(ValuesRequest req) {
        Dim d = DIM_BY_ID.get(req.dim());
        if (d == null) return List.of();
        var params = new MapSqlParameterSource().addValue("from", req.from()).addValue("to", req.to());
        return jdbc.query(buildValuesSql(d, bindFilters(req.filters(), d.id(), params)), params, (rs, i) -> rs.getString("v"));
    }

    private static <T> List<T> pick(List<String> ids, Map<String, T> byId) {
        List<T> out = new ArrayList<>();
        if (ids != null) for (String id : ids) {
            T t = byId.get(id);
            if (t != null && !out.contains(t)) out.add(t);
        }
        return out;
    }
}
