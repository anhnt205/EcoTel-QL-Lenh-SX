package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.model.ReportDocument;
import com.ecotel.thong_ke_cao_son.model.SeamGroup;
import com.ecotel.thong_ke_cao_son.model.TransportReportTrip;
import com.ecotel.thong_ke_cao_son.model.User;
import com.ecotel.thong_ke_cao_son.repository.ReportDocumentRepository;
import com.ecotel.thong_ke_cao_son.repository.TransportReportTripRepository;
import com.ecotel.thong_ke_cao_son.repository.UserRepository;
import com.ecotel.thong_ke_cao_son.service.production.TripBaseCalculator;
import com.ecotel.thong_ke_cao_son.service.production.TripBaseResult;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Báo cáo "Băng tải – Bản kê" (2026-12-11): chuyến VẬN TẢI (tính nhanh, không cần khớp) có Chủng loại hàng mã DaBunKe, Nơi NHẬN tải "Băng tải" (chủ dự án sửa 2026-12-12),
 * cộng theo Nhóm vỉa → Tầng xúc → Máy xúc → Tỷ trọng; cùng chữ/người ký của báo cáo lưu theo tháng.
 */
@Service
@RequiredArgsConstructor
public class ReportDocumentService {

    static final String CARGO_CODE = "dabunke";
    static final String LOADING_NAME = "băng tải";

    private final ReportDocumentRepository repository;
    private final UserRepository userRepository;
    private final NamedParameterJdbcTemplate jdbc;
    private final TransportReportTripRepository tripRepository;
    private final TripBaseCalculator baseCalculator;

    /** m3/tan: số tính sản lượng; m3Td/tanTd: đã nhân hệ số trắc địa (chưa có hệ số thì giữ nguyên). pending = số dòng chưa tính được. */
    public record ConveyorRow(String seamGroup, Integer floor, String excavator, BigDecimal density,
                              BigDecimal m3, BigDecimal ton, BigDecimal m3Td, BigDecimal tonTd, long pending) {}

    /**
     * Mã các chuyến VẬN TẢI của báo cáo (đã báo chuyến, bỏ nháp). Chủ dự án 2026-12-12: "tạm thời báo cáo lấy theo số liệu Vận tải" —
     * số tính NHANH theo từng chuyến (cùng công thức sản lượng nhanh của Vận tải), không cần khớp Đối chiếu hay duyệt. Lọc ở CSDL.
     */
    static final String TRIP_IDS_SQL = """
            SELECT t.id
            FROM transport_reports tr
            JOIN transport_report_trips t ON t.transport_report_id = tr.id AND tr.outsourced = false
            JOIN cargo_types ct ON ct.id = t.cargo_type_id
            JOIN receiving_points lp ON lp.id = t.loading_point_id
            WHERE tr.report_date BETWEEN :from AND :to
              AND t.status <> 'DRAFT'
            """;

    /** Nơi nhận tải: người dùng chọn thì lấy đúng các nơi đó, không chọn thì mặc định "Băng tải". */
    static final String LOADING_DEFAULT = " AND lower(rtrim(trim(lp.name), '. ')) = :loading";
    static final String LOADING_PICKED = " AND t.loading_point_id IN (:loadingIds)";

    /** Chủng loại hàng: người dùng chọn thì lấy đúng các loại đó, không chọn thì mặc định DaBunKe. */
    static final String CARGO_DEFAULT = " AND lower(ct.code) = :cargo";
    static final String CARGO_PICKED = " AND t.cargo_type_id IN (:cargoIds)";
    /** Nơi dỡ tải: người dùng chọn thì chỉ lấy các nơi đó, không chọn = không giới hạn. */
    static final String UNLOADING_PICKED = " AND t.unloading_point_id IN (:unloadingIds)";
    /**
     * Biểu 01 "Khối lượng đất đá đổ vào bunke băng tải" (2026-12-22, chủ dự án: "biểu 01 bạn luôn chọn mặc định cho tôi nơi dỡ tải là Băng tải"):
     * không chọn Nơi dỡ tải = các nơi dỡ tên "Băng tải" (bỏ dấu chấm cuối); Chủng loại hàng và Nơi nhận tải không chọn = MỌI loại / mọi nơi
     * (chuyến đổ vào bunke là các loại B.TRON, Nomin., D.UOT… nhận ở khai trường, không phải DaBunKe nhận ở Băng tải — đó là biểu 02).
     */
    static final String UNLOADING_DEFAULT = " AND t.unloading_point_id IN (SELECT up.id FROM unloading_points up WHERE lower(rtrim(trim(up.name), '. ')) = :loading)";

    /** Câu lọc chuyến của biểu 01 — xem {@link #UNLOADING_DEFAULT}. */
    static String intoBunkerTripIdsSql(boolean cargoPicked, boolean loadingPicked, boolean unloadingPicked, boolean areaPicked) {
        return TRIP_IDS_SQL + (cargoPicked ? CARGO_PICKED : "") + (loadingPicked ? LOADING_PICKED : "")
                + (unloadingPicked ? UNLOADING_PICKED : UNLOADING_DEFAULT) + (areaPicked ? AREA_PICKED : "");
    }

    /** Khu vực xúc: người dùng chọn thì chỉ lấy các khu vực đó, không chọn = không giới hạn. */
    static final String AREA_PICKED = " AND t.excavation_area_id IN (:areaIds)";

    /** Điều kiện lọc nguồn do người dùng chọn (rỗng/null = mặc định). */
    static String tripIdsSql(boolean cargoPicked, boolean loadingPicked, boolean unloadingPicked, boolean areaPicked) {
        return tripIdsSql(cargoPicked, false, loadingPicked, unloadingPicked, areaPicked);
    }

    /** cargoAny: không chọn chủng loại hàng = lấy MỌI chủng loại (báo cáo Thống kê băng tải), thay vì mặc định DaBunKe. */
    static String tripIdsSql(boolean cargoPicked, boolean cargoAny, boolean loadingPicked, boolean unloadingPicked, boolean areaPicked) {
        return TRIP_IDS_SQL + (cargoPicked ? CARGO_PICKED : cargoAny ? "" : CARGO_DEFAULT) + (loadingPicked ? LOADING_PICKED : LOADING_DEFAULT)
                + (unloadingPicked ? UNLOADING_PICKED : "") + (areaPicked ? AREA_PICKED : "");
    }

    /** Cùng cách so tên với {@link #LOADING_DEFAULT}: không phân biệt hoa thường, bỏ dấu chấm/khoảng trắng cuối. */
    static boolean isDefaultLoading(String name) {
        if (name == null) return false;
        String n = name.trim();
        while (!n.isEmpty() && (n.endsWith(".") || n.endsWith(" "))) n = n.substring(0, n.length() - 1);
        return n.toLowerCase().equals(LOADING_NAME);
    }

    /** Một lựa chọn trong ô chọn Chủng loại hàng / Nơi dỡ tải của báo cáo. */
    public record SourceOption(Long id, String code, String name) {}

    /** defaultLoadingIds: các Nơi nhận tải được coi là mặc định (tên "Băng tải") khi người dùng chưa chọn; defaultUnloadingIds: Nơi dỡ tải tên
     * "Băng tải" — mặc định của biểu 01 (2026-12-22). */
    public record SourceOptions(List<SourceOption> cargoTypes, List<SourceOption> loadingPoints, List<SourceOption> unloadingPoints,
                                List<SourceOption> excavationAreas, String defaultCargoCode, List<Long> defaultLoadingIds, List<Long> defaultUnloadingIds) {}

    @Transactional(readOnly = true)
    public SourceOptions sourceOptions() {
        var map = (org.springframework.jdbc.core.RowMapper<SourceOption>) (rs, i) -> new SourceOption(rs.getLong("id"), rs.getString("code"), rs.getString("name"));
        List<SourceOption> loading = jdbc.query("SELECT id, code, name FROM receiving_points ORDER BY lower(name), id", map);
        List<SourceOption> unloading = jdbc.query("SELECT id, code, name FROM unloading_points ORDER BY lower(name), id", map);
        List<Long> defaultUnloading = unloading.stream().filter(o -> isDefaultLoading(o.name())).map(SourceOption::id).toList();
        List<Long> defaultLoading = loading.stream().filter(o -> isDefaultLoading(o.name())).map(SourceOption::id).toList();
        return new SourceOptions(
                jdbc.query("SELECT id, code, name FROM cargo_types ORDER BY lower(name), id", map),
                loading,
                unloading,
                jdbc.query("SELECT id, code, name FROM excavation_areas ORDER BY lower(name), id", map),
                CARGO_CODE, defaultLoading, defaultUnloading);
    }

    /**
     * Hệ số trắc địa m3 của chuyến — chỉ có sau khi khớp số và tính sản lượng thống kê; chưa có thì m3 trắc địa = m3. Kèm Thể trọng TĐ
     * (cột "Thể trọng TĐ" của Sản lượng thống kê) — cột Thể trọng của biểu băng tải lấy số này (2026-12-23).
     */
    static final String HS_SQL = """
            SELECT DISTINCT ON (transport_trip_id) transport_trip_id, hs_m3, bulk_density_used
            FROM production_results
            WHERE transport_trip_id IN (:ids)
            ORDER BY transport_trip_id, calculated_at DESC NULLS LAST, id DESC
            """;

    /** Một chuyến Vận tải đã tính nhanh (m3, tỷ trọng), trước khi cộng. */
    record Line(String seamGroup, Integer floor, String excavator, BigDecimal density, BigDecimal m3, BigDecimal m3Td) {}

    private static final class Sum {
        BigDecimal m3, ton, m3Td, tonTd;
        long pending;
    }

    private static BigDecimal plus(BigDecimal a, BigDecimal b) {
        return a == null ? b : a.add(b);
    }

    /** Cộng theo Nhóm vỉa → Tầng → Máy xúc → Tỷ trọng (3 số lẻ). Chuyến thiếu Mô hình/Tỷ trọng được đếm vào pending. */
    static List<ConveyorRow> aggregate(List<Line> lines) {
        record Key(String seam, Integer floor, String excavator, BigDecimal density) {}
        Map<Key, Sum> sums = new LinkedHashMap<>();
        for (Line l : lines) {
            BigDecimal d = l.density() == null ? null : l.density().setScale(3, RoundingMode.HALF_UP);
            Sum s = sums.computeIfAbsent(new Key(l.seamGroup(), l.floor(), l.excavator(), d), k -> new Sum());
            // Thể trọng (= Thể trọng TĐ, 2026-12-23) chỉ có khi đã có số trắc địa: chuyến chưa có số TĐ vốn không vào biểu nên không đếm là "chưa tính được"
            if (l.m3() == null || (d == null && l.m3Td() != null)) s.pending++;
            if (l.m3() == null) continue;
            // 2026-12-22 (chủ dự án: báo cáo lấy số Trắc địa, "Để trống, chỉ TĐ"): chuyến chưa có hệ số TĐ thì KHÔNG cộng vào số TĐ
            // (trước đây lấy tạm m3 thống kê)
            BigDecimal td = l.m3Td();
            s.m3 = plus(s.m3, l.m3());
            if (td != null) s.m3Td = plus(s.m3Td, td);
            if (l.density() != null) {
                s.ton = plus(s.ton, l.m3().multiply(l.density()));
                if (td != null) s.tonTd = plus(s.tonTd, td.multiply(l.density()));
            }
        }
        List<ConveyorRow> out = new ArrayList<>();
        sums.forEach((k, s) -> out.add(new ConveyorRow(k.seam(), k.floor(), k.excavator(), k.density(), s.m3, s.ton, s.m3Td, s.tonTd, s.pending)));
        return out;
    }

    /** Mã chuyến Vận tải của tháng theo nguồn người dùng chọn (rỗng = mặc định: DaBunKe, Nơi nhận tải Băng tải, mọi nơi dỡ tải / khu vực xúc). */
    private List<Long> tripIds(int year, int month, List<Long> cargoIds, List<Long> loadingIds, List<Long> unloadingIds, List<Long> areaIds) {
        return tripIds(year, month, cargoIds, loadingIds, unloadingIds, areaIds, false, false);
    }

    private List<Long> tripIds(int year, int month, List<Long> cargoIds, List<Long> loadingIds, List<Long> unloadingIds, List<Long> areaIds, boolean cargoAny, boolean intoBunker) {
        boolean areaPicked = areaIds != null && !areaIds.isEmpty();
        boolean cargoPicked = cargoIds != null && !cargoIds.isEmpty();
        boolean loadingPicked = loadingIds != null && !loadingIds.isEmpty();
        boolean unloadingPicked = unloadingIds != null && !unloadingIds.isEmpty();
        YearMonth ym = YearMonth.of(year, month);
        var params = new MapSqlParameterSource()
                .addValue("from", ym.atDay(1))
                .addValue("to", ym.atEndOfMonth())
                .addValue("cargo", CARGO_CODE)
                .addValue("loading", LOADING_NAME);
        if (cargoPicked) params.addValue("cargoIds", cargoIds);
        if (loadingPicked) params.addValue("loadingIds", loadingIds);
        if (areaPicked) params.addValue("areaIds", areaIds);
        if (unloadingPicked) params.addValue("unloadingIds", unloadingIds);
        String sql = intoBunker ? intoBunkerTripIdsSql(cargoPicked, loadingPicked, unloadingPicked, areaPicked)
                : tripIdsSql(cargoPicked, cargoAny, loadingPicked, unloadingPicked, areaPicked);
        return jdbc.queryForList(sql, params, Long.class);
    }

    @Transactional(readOnly = true)
    public List<ConveyorRow> conveyor(int year, int month, List<Long> cargoIds, List<Long> loadingIds, List<Long> unloadingIds, List<Long> areaIds) {
        List<Long> ids = tripIds(year, month, cargoIds, loadingIds, unloadingIds, areaIds, false, true); // biểu 01: mặc định Nơi dỡ tải = Băng tải
        if (ids.isEmpty()) return List.of();
        Map<Long, BigDecimal> hs = new HashMap<>();
        Map<Long, BigDecimal> bulk = new HashMap<>();
        jdbc.query(HS_SQL, new MapSqlParameterSource("ids", ids), rs -> {
            hs.put(rs.getLong("transport_trip_id"), rs.getBigDecimal("hs_m3"));
            bulk.put(rs.getLong("transport_trip_id"), rs.getBigDecimal("bulk_density_used"));
        });
        return TripBaseCalculator.withMemo(() -> {
            List<Line> lines = new ArrayList<>();
            for (TransportReportTrip t : tripRepository.findAllById(ids)) {
                SeamGroup sg = t.getLoadingPoint() == null ? null : t.getLoadingPoint().getSeamGroup();
                String seam = sg == null ? null : (sg.getName() != null && !sg.getName().isBlank() ? sg.getName().trim() : sg.getCode());
                String excavator = t.getExcavator() == null ? null : t.getExcavator().getCode();
                try {
                    TripBaseResult base = baseCalculator.calculate(t);
                    BigDecimal factor = hs.get(t.getId());
                    BigDecimal m3Td = factor == null || base.getTotalM3() == null ? null : base.getTotalM3().multiply(factor);
                    // 2026-12-23 (chủ dự án: "cột Thể trọng lấy theo cột Thể trọng TĐ trong biểu Sản lượng thống kê"): Thể trọng = Thể trọng TĐ
                    // của chuyến (trước đây = Tỷ trọng); tấn = V × Thể trọng. Chuyến chưa có Thể trọng TĐ thì để trống, đếm vào số chưa tính được.
                    lines.add(new Line(seam, t.getReceivingFloor(), excavator, bulk.get(t.getId()), base.getTotalM3(), m3Td));
                } catch (BadRequestException e) { // thiếu Mô hình / Tỷ trọng… → đếm vào pending, không để cả báo cáo hỏng
                    lines.add(new Line(seam, t.getReceivingFloor(), excavator, null, null, null));
                }
            }
            return aggregate(lines);
        });
    }

    /** data = null khi chưa lưu lần nào; savedPeriod khác period = đang lấy từ tháng trước. */
    public record Document(String period, String savedPeriod, Map<String, Object> data, String updatedByName, LocalDateTime updatedAt) {}

    @Transactional(readOnly = true)
    public Document get(String key, String period) {
        String p = YearMonth.parse(period).toString();
        return repository.findFirstByReportKeyAndPeriodLessThanEqualOrderByPeriodDesc(key, p)
                .map(d -> new Document(p, d.getPeriod(), d.getData(), d.getUpdatedByName(), d.getUpdatedAt()))
                .orElseGet(() -> new Document(p, null, null, null, null));
    }

    @Transactional
    public Document save(String key, String period, Map<String, Object> data, String byName) {
        String p = YearMonth.parse(period).toString();
        ReportDocument doc = repository.findByReportKeyAndPeriod(key, p).orElseGet(ReportDocument::new);
        doc.setReportKey(key);
        doc.setPeriod(p);
        doc.setData(data == null ? new LinkedHashMap<>() : data);
        doc.setUpdatedByName(byName);
        doc.setUpdatedAt(LocalDateTime.now());
        repository.save(doc);
        return new Document(p, p, doc.getData(), byName, doc.getUpdatedAt());
    }

    /**
     * Báo cáo "Đá xúc ra khỏi bunke băng tải" (2026-12-12): một dòng = một ngày × máy xúc × PXVT × số xe; số chuyến và V (m³) cộng theo
     * chuyến Vận tải (V tính nhanh như báo cáo Băng tải). pending = số chuyến chưa tính được V (thiếu Mô hình / Tỷ trọng).
     */
    public record OutRow(LocalDate date, String excavator, String unit, String vehicle, long trips, BigDecimal m3, long pending) {}

    /** Một chuyến Vận tải đã tính V, trước khi cộng. */
    record OutLine(LocalDate date, String excavator, String unit, String vehicle, long trips, BigDecimal m3) {}

    /** Cộng theo ngày → máy xúc → PXVT → số xe. Chuyến chưa tính được V vẫn tính số chuyến, đếm vào pending. */
    static List<OutRow> aggregateOut(List<OutLine> lines) {
        record Key(LocalDate date, String excavator, String unit, String vehicle) {}
        class Acc {
            long trips;
            BigDecimal m3;
            long pending;
        }
        Map<Key, Acc> sums = new LinkedHashMap<>();
        for (OutLine l : lines) {
            Acc a = sums.computeIfAbsent(new Key(l.date(), l.excavator(), l.unit(), l.vehicle()), k -> new Acc());
            a.trips += l.trips();
            if (l.m3() == null) a.pending++;
            else a.m3 = plus(a.m3, l.m3());
        }
        List<OutRow> out = new ArrayList<>();
        sums.forEach((k, a) -> out.add(new OutRow(k.date(), k.excavator(), k.unit(), k.vehicle(), a.trips, a.m3, a.pending)));
        return out;
    }

    @Transactional(readOnly = true)
    public List<OutRow> outBunker(int year, int month, List<Long> cargoIds, List<Long> loadingIds, List<Long> unloadingIds, List<Long> areaIds) {
        List<Long> ids = tripIds(year, month, cargoIds, loadingIds, unloadingIds, areaIds);
        if (ids.isEmpty()) return List.of();
        return TripBaseCalculator.withMemo(() -> {
            List<OutLine> lines = new ArrayList<>();
            for (TransportReportTrip t : tripRepository.findAllById(ids)) {
                var header = t.getTransportReport();
                var vehicle = header == null ? null : header.getVehicle();
                String unit = vehicle == null || vehicle.getDepartment() == null ? null : vehicle.getDepartment().getCode();
                String excavator = t.getExcavator() == null ? null : t.getExcavator().getCode();
                long trips = t.getTripCount() == null ? 0 : t.getTripCount();
                BigDecimal m3;
                try {
                    m3 = baseCalculator.calculate(t).getTotalM3(); // 2026-12-22 (chủ dự án): báo cáo này lấy số THỐNG KÊ, không lấy Trắc địa
                } catch (BadRequestException e) { // thiếu Mô hình / Tỷ trọng… → đếm vào pending, không để cả báo cáo hỏng
                    m3 = null;
                }
                lines.add(new OutLine(header == null ? null : header.getReportDate(), excavator, unit, vehicle == null ? null : vehicle.getCode(), trips, m3));
            }
            return aggregateOut(lines);
        });
    }

    /**
     * Báo cáo "Tổng hợp số liệu thống kê băng tải" (2026-12-12, mẫu Excel 2026-T10-TH SỐ TK BĂNG TẢI): m3 theo ngày × máy xúc × chủng loại hàng
     * (kèm nhóm vỉa, tầng xúc, tầng dỡ tải để lọc). Cùng nguồn Vận tải + công thức V nhanh như báo cáo Băng tải; không chọn chủng loại hàng = mọi loại.
     */
    public record MatrixRow(LocalDate date, String excavator, String cargoCode, String cargoName, String seamGroup, Integer floor, BigDecimal m3, long pending, String unloadingFloor) {}

    record MatrixLine(LocalDate date, String excavator, String cargoCode, String cargoName, String seamGroup, Integer floor, BigDecimal m3, String unloadingFloor) {}

    /** Cộng theo ngày → máy xúc → chủng loại → nhóm vỉa → tầng → tầng dỡ tải. Chuyến chưa tính được V đếm vào pending. */
    static List<MatrixRow> aggregateMatrix(List<MatrixLine> lines) {
        record Key(LocalDate date, String excavator, String cargoCode, String cargoName, String seam, Integer floor, String unloadingFloor) {}
        class Acc {
            BigDecimal m3;
            long pending;
        }
        Map<Key, Acc> sums = new LinkedHashMap<>();
        for (MatrixLine l : lines) {
            Acc a = sums.computeIfAbsent(new Key(l.date(), l.excavator(), l.cargoCode(), l.cargoName(), l.seamGroup(), l.floor(), l.unloadingFloor()), k -> new Acc());
            if (l.m3() == null) a.pending++;
            else a.m3 = plus(a.m3, l.m3());
        }
        List<MatrixRow> out = new ArrayList<>();
        sums.forEach((k, a) -> out.add(new MatrixRow(k.date(), k.excavator(), k.cargoCode(), k.cargoName(), k.seam(), k.floor(), a.m3, a.pending, k.unloadingFloor())));
        return out;
    }

    @Transactional(readOnly = true)
    public List<MatrixRow> matrix(int year, int month, List<Long> cargoIds, List<Long> loadingIds, List<Long> unloadingIds, List<Long> areaIds) {
        List<Long> ids = tripIds(year, month, cargoIds, loadingIds, unloadingIds, areaIds, true, true); // biểu 03 (2026-12-22 "đổi lại cho tôi"): mặc định như biểu 01 — Nơi dỡ tải Băng tải, mọi chủng loại, mọi nơi nhận
        if (ids.isEmpty()) return List.of();
        return TripBaseCalculator.withMemo(() -> {
            List<MatrixLine> lines = new ArrayList<>();
            for (TransportReportTrip t : tripRepository.findAllById(ids)) {
                var header = t.getTransportReport();
                SeamGroup sg = t.getLoadingPoint() == null ? null : t.getLoadingPoint().getSeamGroup();
                String seam = sg == null ? null : (sg.getName() != null && !sg.getName().isBlank() ? sg.getName().trim() : sg.getCode());
                String excavator = t.getExcavator() == null ? null : t.getExcavator().getCode();
                var cargo = t.getCargoType();
                BigDecimal m3;
                try {
                    m3 = baseCalculator.calculate(t).getTotalM3(); // 2026-12-22 (chủ dự án): báo cáo này lấy số THỐNG KÊ, không lấy Trắc địa
                } catch (BadRequestException e) {
                    m3 = null;
                }
                lines.add(new MatrixLine(header == null ? null : header.getReportDate(), excavator, cargo == null ? null : cargo.getCode(),
                        cargo == null ? null : cargo.getName(), seam, t.getReceivingFloor(), m3,
                        t.getUnloadingFloor() == null || t.getUnloadingFloor().isBlank() ? null : t.getUnloadingFloor().trim()));
            }
            return aggregateMatrix(lines);
        });
    }

    /** Người ký để chọn: chỉ họ tên, chức vụ, đơn vị (không trả thông tin tài khoản). id dùng cho ký số sau này. */
    public record Signer(Long id, String name, String position, String department) {}

    @Transactional(readOnly = true)
    public List<Signer> signers(String keyword) {
        String like = "%" + (keyword == null ? "" : keyword.trim().toLowerCase()) + "%";
        return userRepository.searchSigners(like, PageRequest.of(0, 30)).stream()
                .map((User u) -> new Signer(u.getId(), u.getFullName(),
                        u.getPosition() == null ? null : u.getPosition().getName(),
                        u.getDepartment() == null ? null : u.getDepartment().getName()))
                .toList();
    }
}
