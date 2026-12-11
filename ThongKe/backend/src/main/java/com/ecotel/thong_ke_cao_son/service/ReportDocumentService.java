package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.response.ExcavationTripMetrics;
import com.ecotel.thong_ke_cao_son.model.ExcavationReport;
import com.ecotel.thong_ke_cao_son.model.ExcavationReportTrip;
import com.ecotel.thong_ke_cao_son.model.ReportDocument;
import com.ecotel.thong_ke_cao_son.model.SeamGroup;
import com.ecotel.thong_ke_cao_son.model.User;
import com.ecotel.thong_ke_cao_son.repository.ExcavationReportTripRepository;
import com.ecotel.thong_ke_cao_son.repository.ReportDocumentRepository;
import com.ecotel.thong_ke_cao_son.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Báo cáo "Băng tải – Bản kê" (2026-12-11): chuyến KHAI THÁC (đổi từ Vận tải 2026-12-12) có Chủng loại hàng mã DaBunKe, Nơi NHẬN tải "Băng tải" (chủ dự án sửa 2026-12-12),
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
    private final ExcavationReportTripRepository tripRepository;
    private final ExcavationTripMetricsService metricsService;

    /** m3/tan: số tính sản lượng; m3Td/tanTd: đã nhân hệ số trắc địa (chưa có hệ số thì giữ nguyên). pending = số dòng chưa tính được. */
    public record ConveyorRow(String seamGroup, Integer floor, String excavator, BigDecimal density,
                              BigDecimal m3, BigDecimal ton, BigDecimal m3Td, BigDecimal tonTd, long pending) {}

    /**
     * Mã các chuyến KHAI THÁC của báo cáo (đã báo chuyến, bỏ nháp). Số liệu lấy theo phía Khai thác (chủ dự án 2026-12-12: "lấy theo khai thác,
     * dù khớp số hay không họ sẽ chỉnh lại bản ban đầu") nên không cần chuyến Vận tải đã ghép/duyệt. Lọc ở CSDL — chỉ vài chục dòng mỗi tháng.
     */
    static final String TRIP_IDS_SQL = """
            SELECT e.id
            FROM excavation_reports er
            JOIN excavation_report_trips e ON e.excavation_report_id = er.id
            JOIN cargo_types ct ON ct.id = e.cargo_type_id
            JOIN receiving_points rp ON rp.id = e.receiving_point_id
            WHERE er.report_date BETWEEN :from AND :to
              AND lower(ct.code) = :cargo
              AND lower(rtrim(trim(rp.name), '. ')) = :loading
              AND e.status <> 'DRAFT'
            """;

    /** Một chuyến Khai thác đã tính xong (Mô hình × số chuyến, Tỷ trọng theo danh mục), trước khi cộng. */
    record Line(String seamGroup, Integer floor, String excavator, BigDecimal density, BigDecimal m3, BigDecimal m3Td) {}

    private static final Pattern FLOOR_NUMBER = Pattern.compile("[-+]?\\d+");

    /** Tầng xúc ghi chữ ("55", "+310", "-90") → số; không có số thì null. */
    static Integer floorNumber(String text) {
        if (text == null) return null;
        Matcher m = FLOOR_NUMBER.matcher(text);
        return m.find() ? Integer.valueOf(m.group().replace("+", "")) : null;
    }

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
            if (l.m3() == null || d == null) s.pending++;
            if (l.m3() == null) continue;
            BigDecimal td = l.m3Td() != null ? l.m3Td() : l.m3();
            s.m3 = plus(s.m3, l.m3());
            s.m3Td = plus(s.m3Td, td);
            if (l.density() != null) {
                s.ton = plus(s.ton, l.m3().multiply(l.density()));
                s.tonTd = plus(s.tonTd, td.multiply(l.density()));
            }
        }
        List<ConveyorRow> out = new ArrayList<>();
        sums.forEach((k, s) -> out.add(new ConveyorRow(k.seam(), k.floor(), k.excavator(), k.density(), s.m3, s.ton, s.m3Td, s.tonTd, s.pending)));
        return out;
    }

    @Transactional(readOnly = true)
    public List<ConveyorRow> conveyor(int year, int month) {
        YearMonth ym = YearMonth.of(year, month);
        var params = new MapSqlParameterSource()
                .addValue("from", ym.atDay(1))
                .addValue("to", ym.atEndOfMonth())
                .addValue("cargo", CARGO_CODE)
                .addValue("loading", LOADING_NAME);
        List<Long> ids = jdbc.queryForList(TRIP_IDS_SQL, params, Long.class);
        if (ids.isEmpty()) return List.of();
        var cache = new ExcavationTripMetricsService.Cache();
        List<Line> lines = new ArrayList<>();
        for (ExcavationReportTrip t : tripRepository.findAllById(ids)) {
            ExcavationTripMetrics m = metricsService.compute(t, cache);
            SeamGroup sg = t.getReceivingPoint() == null ? null : t.getReceivingPoint().getSeamGroup();
            String seam = sg == null ? null : (sg.getName() != null && !sg.getName().isBlank() ? sg.getName().trim() : sg.getCode());
            ExcavationReport r = t.getExcavationReport();
            lines.add(new Line(seam, floorNumber(r.getExcavationFloor()),
                    r.getExcavatorDevice() == null ? null : r.getExcavatorDevice().getCode(),
                    m.getDensity(), m.getTotalM3(), m.getTotalSurveyM3()));
        }
        return aggregate(lines);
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
