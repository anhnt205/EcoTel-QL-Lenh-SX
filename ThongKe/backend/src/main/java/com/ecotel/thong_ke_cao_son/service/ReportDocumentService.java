package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.model.ReportDocument;
import com.ecotel.thong_ke_cao_son.model.User;
import com.ecotel.thong_ke_cao_son.repository.ReportDocumentRepository;
import com.ecotel.thong_ke_cao_son.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Báo cáo "Băng tải – Bản kê" (2026-12-11): đất đá đổ vào bunke băng tải = chuyến có Chủng loại hàng mã DaBunKe, Nơi dỡ tải "Băng tải",
 * cộng theo Nhóm vỉa → Tầng xúc → Máy xúc → Tỷ trọng; cùng chữ/người ký của báo cáo lưu theo tháng.
 */
@Service
@RequiredArgsConstructor
public class ReportDocumentService {

    static final String CARGO_CODE = "dabunke";
    static final String UNLOADING_NAME = "băng tải";

    private final ReportDocumentRepository repository;
    private final UserRepository userRepository;
    private final NamedParameterJdbcTemplate jdbc;

    /** m3/tan: số tính sản lượng; m3Td/tanTd: đã nhân hệ số trắc địa (chưa có hệ số thì giữ nguyên). pending = số dòng chưa tính được. */
    public record ConveyorRow(String seamGroup, Integer floor, String excavator, BigDecimal density,
                              BigDecimal m3, BigDecimal ton, BigDecimal m3Td, BigDecimal tonTd, long pending) {}

    /** Dòng nghiệm thu đã cộng sẵn ở CSDL — không tải từng chuyến về máy (docs/PERFORMANCE_CONVENTIONS.md). */
    static final String CONVEYOR_SQL = """
            SELECT coalesce(nullif(trim(sg.name), ''), sg.code) AS seam_group, t.receiving_floor AS floor, d.code AS excavator,
                   round(r.density_used, 3) AS density,
                   sum(r.total_m3) AS m3,
                   sum(r.total_m3 * r.density_used) AS ton,
                   sum(r.total_m3 * coalesce(r.hs_m3, 1)) AS m3_td,
                   sum(r.total_m3 * coalesce(r.hs_m3, 1) * r.density_used) AS ton_td,
                   count(*) FILTER (WHERE r.total_m3 IS NULL OR r.density_used IS NULL) AS pending
            FROM transport_reports tr
            JOIN transport_report_trips t ON t.transport_report_id = tr.id
            JOIN cargo_types ct ON ct.id = t.cargo_type_id
            JOIN unloading_points up ON up.id = t.unloading_point_id
            LEFT JOIN receiving_points lp ON lp.id = t.loading_point_id
            LEFT JOIN seam_groups sg ON sg.id = lp.seam_group_id
            LEFT JOIN devices d ON d.id = t.excavator_device_id
            LEFT JOIN LATERAL (SELECT x.total_m3, x.density_used, x.hs_m3 FROM production_results x
                               WHERE x.transport_trip_id = t.id ORDER BY x.calculated_at DESC NULLS LAST, x.id DESC LIMIT 1) r ON true
            WHERE tr.report_date BETWEEN :from AND :to
              AND lower(ct.code) = :cargo
              AND lower(rtrim(trim(up.name), '. ')) = :unloading
            GROUP BY 1, 2, 3, 4
            """;

    @Transactional(readOnly = true)
    public List<ConveyorRow> conveyor(int year, int month) {
        YearMonth ym = YearMonth.of(year, month);
        var params = new MapSqlParameterSource()
                .addValue("from", ym.atDay(1))
                .addValue("to", ym.atEndOfMonth())
                .addValue("cargo", CARGO_CODE)
                .addValue("unloading", UNLOADING_NAME);
        return jdbc.query(CONVEYOR_SQL, params, (rs, i) -> new ConveyorRow(
                rs.getString("seam_group"), (Integer) rs.getObject("floor"), rs.getString("excavator"), rs.getBigDecimal("density"),
                rs.getBigDecimal("m3"), rs.getBigDecimal("ton"), rs.getBigDecimal("m3_td"), rs.getBigDecimal("ton_td"),
                rs.getLong("pending")));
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
