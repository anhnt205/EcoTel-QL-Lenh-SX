package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.service.production.ProductionKeys;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.function.Function;

/**
 * Số liệu tự động cho báo cáo dạng bảng tính (2026-12-12): mỗi "nguồn" = một chỉ tiêu (số chuyến, m3, tấn, Tkm…) của KẾT QUẢ TÍNH SẢN LƯỢNG
 * cộng theo NGÀY, qua bộ lọc người dùng tự chọn (PXVT, Đất/Than, SPNT, nơi nhận / dỡ tải, khu vực xúc, chủng loại hàng, máy xúc).
 *
 * <p>Một truy vấn duy nhất gộp theo ngày × các chiều lọc ở CSDL (mỗi chuyến lấy kết quả tính mới nhất, bỏ chuyến nháp), sau đó từng nguồn
 * lọc + cộng trong bộ nhớ trên các dòng đã gộp — số dòng tối đa bằng số chuyến của tháng, không phụ thuộc số nguồn khai.
 */
@Service
@RequiredArgsConstructor
public class SheetDataService {

    private final NamedParameterJdbcTemplate jdbc;

    /** Bộ lọc của một nguồn — danh sách rỗng/null = không lọc theo chiều đó. */
    public record Filters(List<String> units, List<String> classes, List<String> products, List<Long> loadingIds, List<Long> unloadingIds,
                          List<Long> areaIds, List<Long> cargoIds, List<String> excavators,
                          /** Đơn vị quản lý của MÁY XÚC (CTKT1/2/3…) — khác "units" là PXVT của xe */
                          List<String> excavatorUnits,
                          /** Chủng loại hàng có MÃ kết thúc bằng chuỗi này (vd "CN": Nomin.CN, NKSXLĐ_CN…); trống = không lọc */
                          String cargoSuffix,
                          /** "Vỉa" = nơi nhận tải: mã chứa chuỗi này (vd ".PA" = các vỉa phương án); trống = không lọc */
                          String loadingContains,
                          /** Chỉ lấy chủng loại hàng có MÃ nằm trong danh sách (vd bùn: DBTron, B.TRON) — không phân biệt hoa thường; trống = không lọc */
                          List<String> cargoCodes,
                          /** Loại các chủng loại hàng có MÃ nằm trong danh sách (vd Đất trừ bùn); trống = không loại */
                          List<String> excludeCargoCodes,
                          /** Xe (TÊN thiết bị, vd "CAT-103"; xe Scania "S4821" = "Scan-4821") — không phân biệt hoa thường, bỏ khoảng trắng; trống = không lọc */
                          List<String> vehicles,
                          /** Chuyến ngày mưa: "yes" = chỉ chuyến đánh dấu ngày mưa, "no" = chỉ chuyến không mưa; trống = không lọc */
                          String rainy,
                          /** Chủng loại hàng có MÃ CHỨA chuỗi này ở bất kỳ đâu (vd "CN": Nomin.CN, B.TRON.CN.PA…); trống = không lọc */
                          String cargoContains,
                          /** Vỉa (nơi nhận tải) có MÃ KẾT THÚC bằng chuỗi này (vd ".PA": 10.ĐCS.PA — không lấy 10.ĐCS.PA.BUN); trống = không lọc (PA 2026-12-22) */
                          String loadingSuffix,
                          /** Chỉ lấy nơi dỡ tải có MÃ trong danh sách, không phân biệt hoa thường (vd bãi thải: BangNau., Khe Chàm.); trống = không lọc (VCNB 2026-12-23) */
                          List<String> unloadingCodes) {
        public Filters(List<String> units, List<String> classes, List<String> products, List<Long> loadingIds, List<Long> unloadingIds,
                       List<Long> areaIds, List<Long> cargoIds, List<String> excavators, List<String> excavatorUnits, String cargoSuffix,
                       String loadingContains, List<String> cargoCodes, List<String> excludeCargoCodes, List<String> vehicles, String rainy,
                       String cargoContains, String loadingSuffix) {
            this(units, classes, products, loadingIds, unloadingIds, areaIds, cargoIds, excavators, excavatorUnits, cargoSuffix, loadingContains, cargoCodes,
                    excludeCargoCodes, vehicles, rainy, cargoContains, loadingSuffix, null);
        }
    }

    /** split = true (PA 2026-12-23): ngoài tổng của nguồn còn trả thêm từng cặp đơn vị máy xúc × máy xúc có số, khoá "id|CTKT1|P17" (máy "P17." = "P17"). */
    /**
     * splitBy = "vehicle" (2026-12-27, biên bản nghiệm thu nhiên liệu từng xe QTNL-VTn): trả thêm từng xe, khoá "id|PXVT1|CAT-106" (đơn vị quản lý xe | tên xe) —
     * để bảng tự sinh hàng theo xe có số trong tháng.
     */
    public record Source(String id, String measure, Filters filters, Boolean split, String splitBy) {
        public Source(String id, String measure, Filters filters) { this(id, measure, filters, null, null); }
        public Source(String id, String measure, Filters filters, Boolean split) { this(id, measure, filters, split, null); }
    }

    /** catalogUnits (2026-12-23, biểu nghiệm thu nhiên liệu STTT / Khoan / CKCĐ): trả kèm danh mục thiết bị nhóm MÁY của các đơn vị này (devices). */
    public record Request(LocalDate from, LocalDate to, List<Source> sources, List<String> catalogUnits) {
        public Request(LocalDate from, LocalDate to, List<Source> sources) { this(from, to, sources, null); }
    }

    /** Một thiết bị nhóm MÁY trong danh mục: mã, mã đơn vị quản lý, chủng loại máy, loại máy xúc — để dựng hàng theo nhóm máy. */
    public record Device(String code, String unit, String machineType, String excavatorType) {}

    /** Giá trị có trong tháng, để dựng ô chọn bộ lọc. */
    public record Options(List<String> units, List<String> products, List<String> excavators, List<String> excavatorUnits) {}

    /** values: mã nguồn → (ngày trong tháng → số). Ngày không có chuyến thì không có mục. */
    /** machineCatalog: mã đơn vị quản lý → máy xúc trong danh mục (mã bỏ dấu chấm cuối) — chỉ có khi có nguồn tách theo đơn vị × máy (PA, bùn moong) */
    /** devices: thiết bị nhóm MÁY của các đơn vị trong Request.catalogUnits (null khi không hỏi). */
    /** vehicleClasses (2026-12-27, QTNL-VTn): "Phân loại xe" của từng xe, khoá "PXVT1|CAT-106" → "CAT773E_C" (chủng loại xe + nhóm hạng xe tại cuối khoảng ngày) — chỉ có khi có nguồn tách theo xe. */
    public record Response(Map<String, Map<Integer, BigDecimal>> values, Options options, Map<String, String> unitNames, Map<String, List<String>> machineCatalog,
                           List<Device> devices, Map<String, String> vehicleClasses) {
        public Response(Map<String, Map<Integer, BigDecimal>> values, Options options) { this(values, options, null, null, null, null); }
        public Response(Map<String, Map<Integer, BigDecimal>> values, Options options, Map<String, String> unitNames, Map<String, List<String>> machineCatalog) {
            this(values, options, unitNames, machineCatalog, null, null);
        }
        public Response(Map<String, Map<Integer, BigDecimal>> values, Options options, Map<String, String> unitNames, Map<String, List<String>> machineCatalog,
                        List<Device> devices) {
            this(values, options, unitNames, machineCatalog, devices, null);
        }
    }

    /** Phân loại xe = mã chủng loại xe + "_" + mã nhóm hạng xe (hạng theo kỳ hiệu lực tại :to) — cùng khoá "Chủng loại xe + Nhóm hạng xe" của Thống kê sản lượng. */
    static final String VEHICLE_CLASS_SQL = """
            SELECT d.name AS vehicle, dep.code AS unit, trim(vt.code) || '_' || COALESCE(trim(vrg.code), '') AS cls
            FROM devices d
            JOIN departments dep ON dep.id = d.department_id
            JOIN vehicle_types vt ON vt.id = d.vehicle_type_id AND trim(COALESCE(vt.code, '')) <> ''
            LEFT JOIN vehicle_rank_periods vrp ON vrp.device_id = d.id AND :to BETWEEN vrp.effective_from AND vrp.effective_to
            LEFT JOIN vehicle_ranks vr ON vr.id = COALESCE(vrp.vehicle_rank_id, d.vehicle_rank_id)
            LEFT JOIN vehicle_rank_groups vrg ON vrg.id = vr.vehicle_rank_group_id
            """;

    static final String DEVICES_SQL = """
            SELECT d.code AS code, dep.code AS unit, mt.name AS machine_type, et.name AS excavator_type
            FROM devices d
            JOIN device_types ct ON ct.id = d.category_id
            JOIN departments dep ON dep.id = d.department_id
            LEFT JOIN machine_types mt ON mt.id = d.machine_type_id
            LEFT JOIN excavator_types et ON et.id = d.excavator_type_id
            WHERE ct.group_type = 'MAY' AND dep.code IN (:units)
            ORDER BY d.code
            """;

    /** Một mục danh mục rút gọn: mã + mã đơn vị quản lý. */
    record CatalogEntry(String code, String unit) {}

    /** Giá trị có chuyến trong tháng + toàn bộ danh mục: xe → đơn vị (PXVT…), máy xúc → máy + đơn vị quản lý máy. */
    static Options withCatalog(Options data, List<CatalogEntry> vehicles, List<CatalogEntry> excavators) {
        Function<List<String>, TreeSet<String>> set = l -> {
            TreeSet<String> s = new TreeSet<>(String.CASE_INSENSITIVE_ORDER);
            s.addAll(l);
            return s;
        };
        TreeSet<String> units = set.apply(data.units()), exc = set.apply(data.excavators()), excUnits = set.apply(data.excavatorUnits());
        for (CatalogEntry v : vehicles) if (v.unit() != null && !v.unit().isBlank()) units.add(v.unit().trim());
        for (CatalogEntry e : excavators) {
            if (e.code() != null && !e.code().isBlank()) exc.add(e.code().trim());
            if (e.unit() != null && !e.unit().isBlank()) excUnits.add(e.unit().trim());
        }
        return new Options(new ArrayList<>(units), data.products(), new ArrayList<>(exc), new ArrayList<>(excUnits));
    }

    /** Máy xúc trong danh mục theo đơn vị quản lý (mã máy bỏ dấu chấm cuối, không trùng). */
    static Map<String, List<String>> machineCatalog(List<CatalogEntry> excavators) {
        Map<String, TreeSet<String>> by = new TreeMap<>();
        for (CatalogEntry e : excavators) {
            String m = machineKey(e.code());
            if (m.isEmpty()) continue;
            by.computeIfAbsent(e.unit() == null ? "" : e.unit().trim(), k -> new TreeSet<>(String.CASE_INSENSITIVE_ORDER)).add(m);
        }
        Map<String, List<String>> out = new LinkedHashMap<>();
        by.forEach((k, v) -> out.put(k, new ArrayList<>(v)));
        return out;
    }

    /** Danh mục thiết bị: xe (nhóm XE) và máy xúc (nhóm MAY, chủng loại máy "Máy xúc" — như ô chọn Máy xúc của file Excel nhập liệu), kèm mã đơn vị quản lý. */
    static final String CATALOG_SQL = """
            SELECT d.code AS code, dep.code AS unit, (ct.group_type = 'MAY') AS excavator
            FROM devices d
            JOIN device_types ct ON ct.id = d.category_id
            LEFT JOIN departments dep ON dep.id = d.department_id
            LEFT JOIN machine_types mt ON mt.id = d.machine_type_id
            WHERE ct.group_type = 'XE' OR (ct.group_type = 'MAY' AND LOWER(mt.name) = LOWER('Máy xúc'))
            """;

    /** Mã máy xúc bỏ dấu chấm cuối ("P17." = "P17"). */
    static String machineKey(String code) {
        if (code == null) return "";
        return code.trim().replaceAll("\\.+$", "");
    }

    /** Một dòng đã gộp theo ngày × chiều lọc. */
    record Line(LocalDate date, String unit, String product, String cls, Long loadingId, Long unloadingId, Long areaId, Long cargoId, String excavator,
                BigDecimal[] sums, String excavatorUnit, String cargoCode, String loadingCode, String vehicle, Boolean rainyDay, String unloadingCode) {
        Line(LocalDate date, String unit, String product, String cls, Long loadingId, Long unloadingId, Long areaId, Long cargoId, String excavator,
             BigDecimal[] sums, String excavatorUnit, String cargoCode, String loadingCode, String vehicle, Boolean rainyDay) {
            this(date, unit, product, cls, loadingId, unloadingId, areaId, cargoId, excavator, sums, excavatorUnit, cargoCode, loadingCode, vehicle, rainyDay, null);
        }
    }

    /** Tên chỉ tiêu → vị trí trong mảng cộng (đồng thời là thứ tự cột SELECT). */
    static final List<String> MEASURES = List.of("trips", "totalM3", "totalTon", "totalTkm", "surveyM3", "surveyTon", "surveyTkm", "fuelCurrentNorm", "fuelBase",
            /** Từ bảng phiếu vận tải (theo xe, không theo chuyến): số phiếu = số ca xe; nhiên liệu thực tế đã dùng (lít) */
            "reports", "fuelUsed",
            /** Nhiên liệu thực hiện của MÁY XÚC (lít) — từ màn Nhập liệu › Nhiên liệu máy xúc (dept_entries NHIEN_LIEU), theo ngày × máy xúc */
            "fuelExcavator",
            /*
             * Từ các màn Nhập liệu đơn vị (dept_entries), 2026-12-23 — biểu nghiệm thu nhiên liệu STTT / Khoan / CKCĐ, theo ngày × máy (đơn vị = phòng ban quản lý máy):
             *  stTon      Sàng tuyển: tấn = Tấn (TT), chưa có thì Tổng tấn (QA); SPNT theo chủng loại hàng (lọc "products")
             *  drillMeters Khoan (Theo dõi sản lượng máy khoan): mks; "classes" = khoảng độ cứng F<11 / 11≤F<12 / 12≤F<12,5 / F≥12,5 (chưa nhập độ cứng → 12≤F<12,5)
             *  drillMove / drillProduct Khoan (Chi tiết năng suất): giờ di chuyển / giờ sản phẩm;  drillFuel Khoan (Theo dõi): NL TH (lít)
             *  ckHours    Cơ khí cầu đường: giờ theo nhóm việc ("classes" = baiThai / coiCap / xuc / duyTu / diChuyen);  ckFuel: NL tiêu thụ (lít)
             *  ckFactor   Cơ khí cầu đường: hệ số loại của máy (lớn nhất trong tháng, một giá trị / máy)
             */
            "stTon", "drillMeters", "drillMove", "drillProduct", "drillFuel", "ckHours", "ckFuel", "ckFactor",
            /*
             * Nhiên liệu theo số NGHIỆM THU (trắc địa), 2026-12-27 — các cột BP / EB / EG / EI của bảng tính "tinh toan", lấy từ truy vấn chuyến (cột m12…m15):
             *  fuelQd          BP: ĐMNL xe (QĐ 1828) — số thống kê
             *  fuelQdSurvey    EB: BP × ED, ED = TĐ.Tkm ÷ Tkm thống kê của chuyến (Tkm thống kê = 0 thì ED = 1)
             *  fuelCurSurvey   EG: NLĐM hiện hành × ED  ("Tổng NLĐM hiện hành_Ngthu")
             *  fuelInitial     EI: BP × (Đất 0,98 / Than 1) — "NLĐM số ban đầu" (hệ số 0,98 = dự kiến trắc địa của đất, như tiêu đề biểu)
             */
            "fuelQd", "fuelQdSurvey", "fuelCurSurvey", "fuelInitial");
    /** Số chỉ tiêu do truy vấn chuyến (SQL) trả, cột m0…m11 (m12…m15: bốn chỉ tiêu nhiên liệu nghiệm thu ở cuối danh sách). */
    static final int TRIP_MEASURES = 12;
    static final List<String> TRIP_FUEL_MEASURES = List.of("fuelQd", "fuelQdSurvey", "fuelCurSurvey", "fuelInitial");

    /** Số trong JSON (chuỗi số) → numeric, còn lại NULL. */
    private static String num(String key) {
        return "(CASE WHEN e.data->>'" + key + "' ~ '^-?[0-9]+([.][0-9]+)?$' THEN (e.data->>'" + key + "')::numeric END)";
    }

    /** Máy của bản ghi nhập liệu → đơn vị quản lý theo danh mục thiết bị (mã máy trùng mã thiết bị). */
    private static String deviceJoin(String machineExpr) {
        return " LEFT JOIN (SELECT DISTINCT ON (code) code, department_id FROM devices ORDER BY code, id) ex ON ex.code = " + machineExpr
                + " LEFT JOIN departments ed ON ed.id = ex.department_id ";
    }

    static final String ST_SQL = "SELECT e.report_date AS day, e.data->>'excavator' AS machine, ed.code AS unit, ap.code AS product, NULL AS cls, "
            + "SUM(COALESCE(" + num("tonTt") + ", " + num("totalTonQa") + ")) AS v FROM dept_entries e" + deviceJoin("e.data->>'excavator'")
            + " LEFT JOIN (SELECT DISTINCT ON (code) code, acceptance_product_id FROM cargo_types ORDER BY code, id) ct ON ct.code = e.data->>'cargoType'"
            + " LEFT JOIN acceptance_products ap ON ap.id = ct.acceptance_product_id"
            + " WHERE e.kind = 'SANG_TUYEN' AND e.report_date BETWEEN :from AND :to GROUP BY 1, 2, 3, 4";

    /** Mã máy khoan của bản ghi: "CBW 10 - Loại C" → "CBW 10" (mã trong danh mục). */
    static final String DRILL = "regexp_replace(e.data->>'drillName', '\\s*-\\s*Lo[aạ]i.*$', '')";
    static final String TRACK = "(e.data->>'entryType' IS NULL OR e.data->>'entryType' = 'Theo dõi sản lượng máy khoan')";
    static final String PERF = "(e.data->>'entryType' = 'Chi tiết báo cáo năng suất sử dụng khoan')";
    static final String HARD = num("hardness");
    static final String DRILL_SQL = "SELECT e.report_date AS day, " + DRILL + " AS machine, ed.code AS unit, NULL AS product, "
            + "CASE WHEN " + HARD + " < 11 THEN 'F<11' WHEN " + HARD + " < 12 THEN '11≤F<12' WHEN " + HARD + " >= 12.5 THEN 'F≥12,5' ELSE '12≤F<12,5' END AS cls, "
            + "SUM(CASE WHEN " + TRACK + " THEN " + num("meters") + " END) AS m, SUM(CASE WHEN " + PERF + " THEN " + num("moveHours") + " END) AS mv, "
            + "SUM(CASE WHEN " + PERF + " THEN " + num("productHours") + " END) AS pd, SUM(CASE WHEN " + TRACK + " THEN " + num("fuelActual") + " END) AS fu "
            + "FROM dept_entries e" + deviceJoin(DRILL) + " WHERE e.kind = 'KHOAN' AND e.report_date BETWEEN :from AND :to GROUP BY 1, 2, 3, 5";

    /** Nhóm việc của một cột giờ Cơ khí (coKhiLogic.ts BUCKET): đơn vị / dv_* = xúc; PCMB, sửa chữa, duy tu, cv_* = duy tu. */
    static final String CK_BUCKET = "CASE WHEN j.k IN ('kt1','kt2','kt3','sttt','khoan','dvKhac') OR j.k ~ '^dv_[a-z0-9]+$' THEN 'xuc' "
            + "WHEN j.k IN ('pcmb','suaChua','duyTu') OR j.k ~ '^cv_[a-z0-9]+$' THEN 'duyTu' WHEN j.k IN ('baiThai','coiCap','diChuyen') THEN j.k END";
    static final String CK_HOURS_SQL = "SELECT e.report_date AS day, e.data->>'machine' AS machine, ed.code AS unit, NULL AS product, " + CK_BUCKET + " AS cls, "
            + "SUM(CASE WHEN j.v ~ '^-?[0-9]+([.][0-9]+)?$' THEN j.v::numeric END) AS v FROM dept_entries e CROSS JOIN LATERAL jsonb_each_text(e.data) AS j(k, v)"
            + deviceJoin("e.data->>'machine'") + " WHERE e.kind = 'CO_KHI' AND e.report_date BETWEEN :from AND :to AND (" + CK_BUCKET + ") IS NOT NULL GROUP BY 1, 2, 3, 5";
    static final String CK_FUEL_SQL = "SELECT e.report_date AS day, e.data->>'machine' AS machine, ed.code AS unit, NULL AS product, NULL AS cls, SUM(" + num("fuelUsed") + ") AS v "
            + "FROM dept_entries e" + deviceJoin("e.data->>'machine'") + " WHERE e.kind = 'CO_KHI' AND e.report_date BETWEEN :from AND :to GROUP BY 1, 2, 3";
    /** Hệ số loại: một giá trị / máy (lớn nhất trong khoảng ngày), gắn vào ngày đầu. */
    static final String CK_FACTOR_SQL = "SELECT CAST(:from AS date) AS day, e.data->>'machine' AS machine, ed.code AS unit, NULL AS product, NULL AS cls, MAX(" + num("kFactor") + ") AS v "
            + "FROM dept_entries e" + deviceJoin("e.data->>'machine'") + " WHERE e.kind = 'CO_KHI' AND e.report_date BETWEEN :from AND :to GROUP BY 2, 3";

    /** Dòng từ một truy vấn nhập liệu: máy đặt ở chiều "máy xúc" (lọc / tách theo máy như máy xúc), nhóm (độ cứng / nhóm việc) ở chiều "classes". */
    private static Line entryLine(java.sql.ResultSet rs, Map<String, String> measureColumns) throws java.sql.SQLException {
        BigDecimal[] sums = new BigDecimal[MEASURES.size()];
        for (var mc : measureColumns.entrySet()) sums[MEASURES.indexOf(mc.getKey())] = rs.getBigDecimal(mc.getValue());
        return new Line(rs.getDate("day").toLocalDate(), null, rs.getString("product"), rs.getString("cls"), null, null, null, null, rs.getString("machine"), sums,
                rs.getString("unit"), null, null, null, null);
    }

    private static boolean wants(List<Source> sources, String... measures) {
        List<String> m = List.of(measures);
        return sources.stream().anyMatch(s -> m.contains(s.measure()));
    }

    static final String SQL = """
            SELECT pr.production_date AS day, d.code AS unit, pr.acceptance_product AS product, t.loading_point_id AS loading_id,
                   t.unloading_point_id AS unloading_id, t.excavation_area_id AS area_id, t.cargo_type_id AS cargo_id, ex.code AS excavator, ed.code AS excavator_unit, ct.code AS cargo_code, rp.code AS loading_code, up.code AS unloading_code,
                   COALESCE(SUM(t.trip_count), 0) AS m0, SUM(pr.total_m3) AS m1, SUM(pr.total_ton) AS m2, SUM(pr.total_tkm) AS m3,
                   SUM(pr.survey_m3) AS m4, SUM(pr.survey_ton) AS m5, SUM(pr.survey_tkm) AS m6,
                   SUM(pr.fuel_current_norm) AS m7, SUM(pr.fuel_base_consumption) AS m8, NULL::numeric AS m9, NULL::numeric AS m10, NULL::numeric AS m11,
                   SUM(pr.fuel_total_before_adjustment) AS m12,
                   SUM(pr.fuel_total_before_adjustment * (CASE WHEN COALESCE(pr.total_tkm, 0) = 0 THEN 1 ELSE COALESCE(pr.survey_tkm, 0) / pr.total_tkm END)) AS m13,
                   SUM(pr.fuel_current_norm * (CASE WHEN COALESCE(pr.total_tkm, 0) = 0 THEN 1 ELSE COALESCE(pr.survey_tkm, 0) / pr.total_tkm END)) AS m14,
                   SUM(pr.fuel_total_before_adjustment * (CASE WHEN upper(left(btrim(COALESCE(pr.acceptance_product, '')), 1)) IN ('S', 'D') THEN 0.98 ELSE 1 END)) AS m15,
                   v.name AS vehicle, t.rainy_day AS rainy
            FROM (SELECT DISTINCT ON (transport_trip_id) *
                  FROM production_results
                  WHERE production_date BETWEEN :from AND :to
                  ORDER BY transport_trip_id, calculated_at DESC NULLS LAST, id DESC) pr
            JOIN transport_report_trips t ON t.id = pr.transport_trip_id AND t.status <> 'DRAFT'
            JOIN transport_reports tr ON tr.id = t.transport_report_id
            LEFT JOIN devices v ON v.id = tr.vehicle_id
            LEFT JOIN departments d ON d.id = v.department_id
            LEFT JOIN devices ex ON ex.id = t.excavator_device_id
            LEFT JOIN departments ed ON ed.id = ex.department_id
            LEFT JOIN cargo_types ct ON ct.id = t.cargo_type_id
            LEFT JOIN receiving_points rp ON rp.id = t.loading_point_id
            LEFT JOIN unloading_points up ON up.id = t.unloading_point_id
            GROUP BY pr.production_date, d.code, pr.acceptance_product, t.loading_point_id, t.unloading_point_id, t.excavation_area_id, t.cargo_type_id, ex.code, ed.code, ct.code, rp.code, up.code, v.name, t.rainy_day
            """;

    /**
     * Nhiên liệu SỬ DỤNG của máy xúc theo ngày × máy (lít = tồn đầu + lĩnh − tồn cuối, cột "NL sử dụng" của báo cáo máy xúc trong Thống kê sản
     * lượng); đơn vị = phòng ban quản lý máy. 2026-12-23 (chủ dự án: "cột Tổng NLTH tổng hợp theo nhiên liệu sử dụng của từng đầu máy … lấy theo
     * trong thống kê sản lượng") — trước đây đọc màn Nhiên liệu máy xúc (dept_entries NHIEN_LIEU), màn này không có dòng nào nên cột trống.
     */
    static final String FUEL_EXCAVATOR_SQL = """
            SELECT er.report_date AS day, ex.code AS excavator, ed.code AS excavator_unit, SUM(COALESCE(er.fuel_used, 0)) AS m11
            FROM excavation_reports er
            JOIN devices ex ON ex.id = er.excavator_device_id
            LEFT JOIN departments ed ON ed.id = ex.department_id
            WHERE er.report_date BETWEEN :from AND :to
            GROUP BY er.report_date, ex.code, ed.code
            """;

    /** Số liệu theo PHIẾU vận tải (không theo chuyến): số ca xe + nhiên liệu thực tế đã dùng, theo ngày x xe. */
    static final String REPORT_SQL = """
            SELECT tr.report_date AS day, d.code AS unit, v.name AS vehicle, COUNT(*) AS m9, SUM(tr.fuel_used) AS m10
            FROM transport_reports tr
            JOIN devices v ON v.id = tr.vehicle_id
            LEFT JOIN departments d ON d.id = v.department_id
            WHERE tr.report_date BETWEEN :from AND :to AND tr.outsourced = false
            GROUP BY tr.report_date, d.code, v.name
            """;

    private static boolean in(List<?> allowed, Object v) {
        return allowed == null || allowed.isEmpty() || (v != null && allowed.contains(v));
    }

    /** Mã chủng loại hàng có kết thúc bằng hậu tố (không phân biệt hoa thường); hậu tố trống = không lọc, mã thiếu = không qua. */
    static boolean suffixOk(String suffix, String code) {
        if (suffix == null || suffix.isBlank()) return true;
        return code != null && code.trim().toUpperCase().endsWith(suffix.trim().toUpperCase());
    }

    /** Mã chứa chuỗi (không phân biệt hoa thường); chuỗi trống = không lọc, mã thiếu = không qua. */
    static boolean containsOk(String part, String code) {
        if (part == null || part.isBlank()) return true;
        return code != null && code.toUpperCase().contains(part.trim().toUpperCase());
    }

    /** Mã nằm (want = true) / không nằm (want = false) trong danh sách, không phân biệt hoa thường; danh sách trống = qua. */
    static boolean codeIn(List<String> codes, String code, boolean want) {
        if (codes == null || codes.isEmpty()) return true;
        boolean hit = code != null && codes.stream().anyMatch(c -> c != null && c.trim().equalsIgnoreCase(code.trim()));
        return hit == want;
    }

    /** Khoá so sánh tên xe: bỏ khoảng trắng, chữ thường; xe Scania "S4821" / "Scan-0929" / "Scan-929" → "scan4821" / "scan929" (bỏ số 0 đầu). */
    static String vehicleKey(String name) {
        if (name == null) return "";
        String k = name.replaceAll("\\s+", "").toLowerCase();
        var m = java.util.regex.Pattern.compile("^s(?:can)?-?0*(\\d+)$").matcher(k);
        return m.matches() ? "scan" + m.group(1) : k;
    }

    /** Lọc chuyến ngày mưa: "yes" chỉ chuyến mưa, "no" chỉ chuyến không mưa (chưa đánh dấu = không mưa), trống = qua. */
    static boolean rainyOk(String rainy, Boolean rainyDay) {
        if (rainy == null || rainy.isBlank()) return true;
        boolean r = Boolean.TRUE.equals(rainyDay);
        return "yes".equalsIgnoreCase(rainy.trim()) ? r : !r;
    }

    /** Xe nằm trong danh sách (theo khoá so sánh tên xe); danh sách trống = qua. */
    static boolean vehicleOk(List<String> vehicles, String name) {
        if (vehicles == null || vehicles.isEmpty()) return true;
        String k = vehicleKey(name);
        return !k.isEmpty() && vehicles.stream().anyMatch(v -> vehicleKey(v).equals(k));
    }

    /** Dòng có qua bộ lọc không. Giá trị thiếu (null) chỉ qua khi chiều đó không lọc. */
    static boolean matches(Filters f, Line l) {
        if (f == null) return true;
        return in(f.units(), l.unit()) && in(f.classes(), l.cls()) && in(f.products(), l.product()) && in(f.loadingIds(), l.loadingId())
                && in(f.unloadingIds(), l.unloadingId()) && in(f.areaIds(), l.areaId()) && in(f.cargoIds(), l.cargoId()) && in(f.excavators(), l.excavator())
                && in(f.excavatorUnits(), l.excavatorUnit()) && suffixOk(f.cargoSuffix(), l.cargoCode()) && containsOk(f.cargoContains(), l.cargoCode()) && containsOk(f.loadingContains(), l.loadingCode()) && suffixOk(f.loadingSuffix(), l.loadingCode()) && codeIn(f.unloadingCodes(), l.unloadingCode(), true)
                && codeIn(f.cargoCodes(), l.cargoCode(), true) && codeIn(f.excludeCargoCodes(), l.cargoCode(), false)
                && vehicleOk(f.vehicles(), l.vehicle())
                && rainyOk(f.rainy(), l.rainyDay());
    }

    /** Cộng từng nguồn theo ngày trong tháng. */
    static Map<String, Map<Integer, BigDecimal>> aggregate(List<Line> lines, List<Source> sources) {
        Map<String, Map<Integer, BigDecimal>> out = new LinkedHashMap<>();
        for (Source s : sources) {
            int idx = MEASURES.indexOf(s.measure());
            if (idx < 0) throw new BadRequestException("Chỉ tiêu không hợp lệ: " + s.measure());
            Map<Integer, BigDecimal> perDay = new TreeMap<>();
            for (Line l : lines) {
                if (l.sums()[idx] == null || !matches(s.filters(), l)) continue;
                perDay.merge(l.date().getDayOfMonth(), l.sums()[idx], BigDecimal::add);
                if ("vehicle".equals(s.splitBy())) {
                    if (l.vehicle() == null || l.vehicle().isBlank()) continue;
                    String key = s.id() + "|" + (l.unit() == null ? "" : l.unit()) + "|" + l.vehicle().trim();
                    out.computeIfAbsent(key, k -> new TreeMap<>()).merge(l.date().getDayOfMonth(), l.sums()[idx], BigDecimal::add);
                } else if (Boolean.TRUE.equals(s.split())) {
                    String key = s.id() + "|" + (l.excavatorUnit() == null ? "" : l.excavatorUnit()) + "|" + machineKey(l.excavator());
                    out.computeIfAbsent(key, k -> new TreeMap<>()).merge(l.date().getDayOfMonth(), l.sums()[idx], BigDecimal::add);
                }
            }
            out.put(s.id(), perDay);
        }
        return out;
    }

    static Options optionsOf(List<Line> lines) {
        Function<Function<Line, String>, List<String>> distinct = f -> {
            TreeSet<String> set = new TreeSet<>(String.CASE_INSENSITIVE_ORDER);
            for (Line l : lines) if (f.apply(l) != null && !f.apply(l).isBlank()) set.add(f.apply(l));
            return new ArrayList<>(set);
        };
        return new Options(distinct.apply(Line::unit), distinct.apply(Line::product), distinct.apply(Line::excavator), distinct.apply(Line::excavatorUnit));
    }

    @Transactional(readOnly = true)
    public Response compute(Request req) {
        if (req.from() == null || req.to() == null || req.to().isBefore(req.from()) || req.from().plusDays(62).isBefore(req.to()))
            throw new BadRequestException("Khoảng ngày không hợp lệ (tối đa 2 tháng).");
        List<Source> sources = req.sources() == null ? List.of() : req.sources();
        if (sources.size() > 400) throw new BadRequestException("Quá nhiều nguồn số liệu.");
        var params = new MapSqlParameterSource().addValue("from", req.from()).addValue("to", req.to());
        List<Line> lines = jdbc.query(SQL, params, (rs, i) -> {
            BigDecimal[] sums = new BigDecimal[MEASURES.size()];
            for (int k = 0; k < TRIP_MEASURES; k++) sums[k] = rs.getBigDecimal("m" + k);
            for (int k = 0; k < TRIP_FUEL_MEASURES.size(); k++) sums[MEASURES.indexOf(TRIP_FUEL_MEASURES.get(k))] = rs.getBigDecimal("m" + (TRIP_MEASURES + k));
            String product = rs.getString("product");
            return new Line(rs.getDate("day").toLocalDate(), rs.getString("unit"), product, ProductionPivotService.classLabel(product),
                    (Long) rs.getObject("loading_id"), (Long) rs.getObject("unloading_id"), (Long) rs.getObject("area_id"), (Long) rs.getObject("cargo_id"),
                    rs.getString("excavator"), sums, rs.getString("excavator_unit"), rs.getString("cargo_code"), rs.getString("loading_code"), rs.getString("vehicle"), (Boolean) rs.getObject("rainy"), rs.getString("unloading_code"));
        });
        List<Line> all = new ArrayList<>(lines);
        if (sources.stream().anyMatch(s -> "reports".equals(s.measure()) || "fuelUsed".equals(s.measure()))) {
            // chỉ truy vấn bảng phiếu khi có nguồn cần (số ca xe, nhiên liệu thực tế)
            all.addAll(jdbc.query(REPORT_SQL, params, (rs, i) -> {
                BigDecimal[] sums = new BigDecimal[MEASURES.size()];
                sums[MEASURES.indexOf("reports")] = rs.getBigDecimal("m9");
                sums[MEASURES.indexOf("fuelUsed")] = rs.getBigDecimal("m10");
                return new Line(rs.getDate("day").toLocalDate(), rs.getString("unit"), null, null, null, null, null, null, null, sums, null, null, null, rs.getString("vehicle"), null);
            }));
        }
        if (sources.stream().anyMatch(s -> "fuelExcavator".equals(s.measure()))) {
            all.addAll(jdbc.query(FUEL_EXCAVATOR_SQL, params, (rs, i) -> {
                BigDecimal[] sums = new BigDecimal[MEASURES.size()];
                sums[MEASURES.indexOf("fuelExcavator")] = rs.getBigDecimal("m11");
                return new Line(rs.getDate("day").toLocalDate(), null, null, null, null, null, null, null, rs.getString("excavator"), sums, rs.getString("excavator_unit"), null, null, null, null);
            }));
        }
        // nhập liệu đơn vị (Sàng tuyển / Khoan / Cơ khí) — chỉ truy vấn khi có nguồn cần
        if (wants(sources, "stTon")) all.addAll(jdbc.query(ST_SQL, params, (rs, i) -> entryLine(rs, Map.of("stTon", "v"))));
        if (wants(sources, "drillMeters", "drillMove", "drillProduct", "drillFuel"))
            all.addAll(jdbc.query(DRILL_SQL, params, (rs, i) -> entryLine(rs, Map.of("drillMeters", "m", "drillMove", "mv", "drillProduct", "pd", "drillFuel", "fu"))));
        if (wants(sources, "ckHours")) all.addAll(jdbc.query(CK_HOURS_SQL, params, (rs, i) -> entryLine(rs, Map.of("ckHours", "v"))));
        if (wants(sources, "ckFuel")) all.addAll(jdbc.query(CK_FUEL_SQL, params, (rs, i) -> entryLine(rs, Map.of("ckFuel", "v"))));
        if (wants(sources, "ckFactor")) all.addAll(jdbc.query(CK_FACTOR_SQL, params, (rs, i) -> entryLine(rs, Map.of("ckFactor", "v"))));
        List<Device> devices = null;
        if (req.catalogUnits() != null && !req.catalogUnits().isEmpty()) {
            List<String> units = req.catalogUnits().stream().filter(u -> u != null && !u.isBlank()).limit(20).toList();
            devices = units.isEmpty() ? List.of() : jdbc.query(DEVICES_SQL, new MapSqlParameterSource("units", units),
                    (rs, i) -> new Device(rs.getString("code"), rs.getString("unit"), rs.getString("machine_type"), rs.getString("excavator_type")));
        }
        List<CatalogEntry> vehicles = new ArrayList<>(), excavators = new ArrayList<>();
        jdbc.query(CATALOG_SQL, new MapSqlParameterSource(), rs -> {
            (rs.getBoolean("excavator") ? excavators : vehicles).add(new CatalogEntry(rs.getString("code"), rs.getString("unit")));
        });
        Options options = withCatalog(optionsOf(lines), vehicles, excavators);
        Map<String, String> unitNames = null;
        Map<String, List<String>> machines = null;
        if (sources.stream().anyMatch(s -> Boolean.TRUE.equals(s.split()))) {
            machines = machineCatalog(excavators);
            // tên đơn vị theo danh mục phòng ban (PA: "đổ tên như danh mục")
            unitNames = new LinkedHashMap<>();
            for (var row : jdbc.queryForList("SELECT code, name FROM departments WHERE code IS NOT NULL", new MapSqlParameterSource()))
                unitNames.put(String.valueOf(row.get("code")), row.get("name") == null ? "" : String.valueOf(row.get("name")).trim().replaceAll("\\s+", " "));
        }
        Map<String, String> vehicleClasses = null;
        if (sources.stream().anyMatch(s -> "vehicle".equals(s.splitBy()))) {
            vehicleClasses = new LinkedHashMap<>();
            for (var row : jdbc.queryForList(VEHICLE_CLASS_SQL, params))
                vehicleClasses.putIfAbsent(row.get("unit") + "|" + String.valueOf(row.get("vehicle")).trim(), String.valueOf(row.get("cls")));
        }
        return new Response(aggregate(all, sources), options, unitNames, machines, devices, vehicleClasses);
    }
}
