package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.CoalCoefficientRequest;
import com.ecotel.thong_ke_cao_son.dto.response.BulkDeleteResponse;
import com.ecotel.thong_ke_cao_son.dto.response.CoalCoefficientResponse;
import com.ecotel.thong_ke_cao_son.dto.response.PageResponse;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.exception.ResourceNotFoundException;
import com.ecotel.thong_ke_cao_son.model.CoalCoefficient;
import com.ecotel.thong_ke_cao_son.repository.CoalCoefficientRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Danh mục HỆ SỐ THAN NHẬP KHO (2026-12-24, chủ dự án: "Hệ số than nhập kho chính là Hệ số kcs/ than tke trừ đá đã làm, thay tên sửa đi thôi";
 * "tke trừ đá = Khối lượng than sau khi trừ đá, than kcs = Khối lượng than nhập kho thực tế") — xem {@link CoalCoefficient}. Theo khoảng tháng,
 * theo loại khu vực xúc. Khối lượng than nhập kho thực tế (cột kcs) TỰ NHẬP; Khối lượng than sau khi trừ đá (cột than_tke_tru_da) phần mềm TỰ LẤY
 * = Tổng KLVC (tấn) NKSXLĐ chưa nhân hệ số trong khoảng thời gian của dòng. Tấn than sản xuất nhân Nhập kho ÷ Sau trừ đá.
 */
@Service
@RequiredArgsConstructor
public class CoalCoefficientService {

    private static final Pattern PERIOD = Pattern.compile(
            "^\\s*(\\d{1,2})\\s*/\\s*(\\d{4})\\s*[-–—]\\s*(\\d{1,2})\\s*/\\s*(\\d{4})\\s*$");

    private final CoalCoefficientRepository repository;

    /** Khoảng thời gian đã tách: hai tháng, bao gồm cả hai đầu. */
    record Period(YearMonth from, YearMonth to) {}

    /**
     * Hệ số nhân vào Tổng KLVC (tấn) của chuyến than sản xuất trong tháng {@code month}:
     * <b>Khối lượng than nhập kho thực tế ÷ Khối lượng than sau khi trừ đá</b> (ô {@code $AM$3} của bảng tính: than kcs ÷ than tke trừ đá) của
     * dòng có khoảng thời gian chứa tháng đó; chưa có khối lượng sau trừ đá thì = 1.
     *
     * <p>Mỗi LOẠI (1 = khu vực xúc CS, 2 = khu vực xúc KC) có dòng riêng.
     *
     * <p>Tháng không thuộc dòng nào thì coi bằng 1 (giữ nguyên số tấn) — chủ dự án chốt
     * 2026-11-16. Hệ số Than TKE trừ đá bằng 0 thì từ chối vì không chia được.
     */
    /** Loại 1 = chuyến khu vực xúc CS (2026-12-22, chủ dự án: "1 là cho khu vực xúc là cs, 2 là cho khu vực xúc là kc"). */
    public static final String TYPE_CS = "1";
    /** Loại 2 = chuyến khu vực xúc KC. */
    public static final String TYPE_KC = "2";

    /** Loại hệ số của chuyến theo NHÓM khu vực xúc (ProductionKeys.areaGroup): KC → 2, còn lại (CS) → 1. */
    public static String typeForArea(String areaGroup) {
        return "KC".equalsIgnoreCase(areaGroup == null ? null : areaGroup.trim()) ? TYPE_KC : TYPE_CS;
    }

    /** Như {@link #tonMultiplier(YearMonth, String)} với loại 1 (khu vực xúc CS). */
    public BigDecimal tonMultiplier(YearMonth month) {
        return tonMultiplier(month, TYPE_CS);
    }

    @Transactional(readOnly = true, noRollbackFor = RuntimeException.class) // tra cứu lúc tính sản lượng: thiếu dữ liệu không được huỷ cả lượt tính (QĐ-34, như MatrixCatalogService.getGridAt)
    public BigDecimal tonMultiplier(YearMonth month, String type) {
        return rowFor(month, type).map(c -> ratioOrOne(c.getKcs(), afterRockTon(c, null, null, null))).orElse(BigDecimal.ONE);
    }

    /**
     * Như {@link #tonMultiplier(YearMonth, String)} cho LƯỢT TÍNH sản lượng: phần [scopeFrom, scopeTo] của mẫu số lấy {@code scopeAfterRock} (cộng từ
     * chính các chuyến đang tính, vì kết quả cũ bị xoá trước khi ghi lại), phần còn lại của khoảng thời gian dòng danh mục đọc bảng kết quả.
     */
    @Transactional(readOnly = true, noRollbackFor = RuntimeException.class)
    public java.util.Optional<BigDecimal> multiplierFor(YearMonth month, String type, LocalDate scopeFrom, LocalDate scopeTo, BigDecimal scopeAfterRock) {
        return rowFor(month, type).map(c -> ratioOrOne(c.getKcs(), afterRockTon(c, scopeFrom, scopeTo, scopeAfterRock)));
    }

    /** Dòng danh mục loại {@code type} có khoảng thời gian chứa tháng {@code month}. */
    public java.util.Optional<CoalCoefficient> rowFor(YearMonth month, String type) {
        LocalDate start = month.atDay(1);
        // dòng tự tạo chưa nhập Khối lượng than nhập kho thực tế = tháng chưa có hệ số (2026-12-24)
        return repository.findFirstByTypeAndEffectiveFromLessThanEqualAndEffectiveToGreaterThanEqualOrderByEffectiveFromDesc(normType(type), start, start)
                .filter(c -> c.getKcs() != null);
    }

    /** Số tháng gần nhất phần mềm tự tạo dòng. */
    static final int AUTO_MONTHS = 36;

    /**
     * Tự tạo mỗi tháng một dòng cho từng loại (2026-12-24, chủ dự án: "theo từng tháng nhé, sẽ gồm 1 số tính từ phần mềm, user vào tự nhập số tự
     * nhập (bạn gen tự động theo từng tháng)"): tháng nào có kết quả sản lượng NKSXLĐ của loại khu vực xúc đó mà chưa có dòng phủ thì tạo dòng, Khối
     * lượng than nhập kho thực tế để trống. @return số dòng đã tạo
     */
    @Transactional
    public int ensureMonthlyRows() {
        YearMonth now = YearMonth.now();
        java.util.Set<String> keys = new java.util.TreeSet<>();
        List<Object[]> rows = repository.monthAreas(DaXitSplitService.COAL_CODE, now.minusMonths(AUTO_MONTHS - 1).atDay(1), now.atEndOfMonth());
        for (Object[] r : rows == null ? List.<Object[]>of() : rows) {
            if (r[0] == null || r[1] == null) continue;
            String type = typeForArea(com.ecotel.thong_ke_cao_son.service.production.ProductionKeys.areaGroup(
                    r[2] == null ? null : r[2].toString(), r[3] == null ? null : r[3].toString()));
            keys.add(YearMonth.of(((Number) r[0]).intValue(), ((Number) r[1]).intValue()) + "|" + type);
        }
        int created = 0;
        for (String key : keys) {
            YearMonth ym = YearMonth.parse(key.substring(0, 7));
            String type = key.substring(8);
            LocalDate start = ym.atDay(1);
            if (!repository.findByTypeAndEffectiveFromLessThanEqualAndEffectiveToGreaterThanEqual(type, start, start).isEmpty()) continue;
            CoalCoefficient e = new CoalCoefficient();
            e.setEffectiveFrom(start);
            e.setEffectiveTo(start);
            e.setType(type);
            e.setThanTkeTruDa(afterRockTon(e, null, null, null));
            repository.save(e);
            created++;
        }
        return created;
    }

    /** Từ 2026-12-24 mỗi dòng là MỘT tháng (chủ dự án: "theo từng tháng nhé"). */
    static Period singleMonth(Period p) {
        if (!p.from().equals(p.to())) {
            throw new BadRequestException("Mỗi dòng là một tháng — nhập Thời gian dạng " + format(p.from()) + " - " + format(p.from()));
        }
        return p;
    }

    /**
     * Khối lượng than sau khi trừ đá của dòng {@code c} (2026-12-24, chủ dự án: "tke trừ đá = Khối lượng than sau khi trừ đá") = Tổng KLVC (tấn)
     * NKSXLĐ chưa nhân Hệ số than nhập kho, các chuyến cùng LOẠI (nhóm khu vực xúc), trong khoảng thời gian của dòng; null nếu chưa có kết quả nào.
     * {@code scopeFrom..scopeTo} (có thể null) thay phần đó bằng {@code scopeAfterRock}.
     */
    BigDecimal afterRockTon(CoalCoefficient c, LocalDate scopeFrom, LocalDate scopeTo, BigDecimal scopeAfterRock) {
        LocalDate from = c.getEffectiveFrom();
        LocalDate to = YearMonth.from(c.getEffectiveTo()).atEndOfMonth();
        if (scopeFrom == null || scopeTo == null || scopeTo.isBefore(from) || scopeFrom.isAfter(to)) return round1(sumAfterRock(c.getType(), from, to));
        BigDecimal sum = scopeAfterRock;
        if (scopeFrom.isAfter(from)) sum = add(sum, sumAfterRock(c.getType(), from, scopeFrom.minusDays(1)));
        if (scopeTo.isBefore(to)) sum = add(sum, sumAfterRock(c.getType(), scopeTo.plusDays(1), to));
        return round1(sum);
    }

    /** Khối lượng than sau khi trừ đá làm tròn 1 chữ số thập phân — số hiện ở danh mục và mẫu số của hệ số (2026-12-24, chủ dự án: "làm tròn đến 1 chữ số thập phân nhé"). */
    static BigDecimal round1(BigDecimal v) {
        return v == null ? null : v.setScale(1, java.math.RoundingMode.HALF_UP);
    }

    private BigDecimal sumAfterRock(String type, LocalDate from, LocalDate to) {
        BigDecimal sum = null;
        List<Object[]> rows = repository.sumAfterRockTon(DaXitSplitService.COAL_CODE, from, to);
        for (Object[] r : rows == null ? List.<Object[]>of() : rows) {
            if (r[2] == null || !normType(type).equals(typeForArea(com.ecotel.thong_ke_cao_son.service.production.ProductionKeys.areaGroup(
                    r[0] == null ? null : r[0].toString(), r[1] == null ? null : r[1].toString())))) continue;
            sum = add(sum, new BigDecimal(r[2].toString()));
        }
        return sum == null ? null : sum.setScale(6, RoundingMode.HALF_UP);
    }

    private static BigDecimal add(BigDecimal a, BigDecimal b) {
        return a == null ? b : b == null ? a : a.add(b);
    }

    /** Nhập kho ÷ Sau trừ đá, 10 số lẻ; chưa có khối lượng sau trừ đá (hoặc bằng 0) thì giữ nguyên số tấn (= 1). */
    static BigDecimal ratioOrOne(BigDecimal warehouse, BigDecimal afterRock) {
        if (warehouse == null || afterRock == null || afterRock.signum() <= 0) return BigDecimal.ONE;
        return warehouse.divide(afterRock, 10, RoundingMode.HALF_UP);
    }

    /** Loại hợp lệ: "1" / "2"; trống → 1; khác → lỗi nghiệp vụ. */
    static String normType(String type) {
        String t = type == null ? "" : type.trim();
        if (t.isEmpty()) return TYPE_CS;
        if (!TYPE_CS.equals(t) && !TYPE_KC.equals(t)) {
            throw new BadRequestException("Loại hệ số phải là 1 (khu vực xúc CS) hoặc 2 (khu vực xúc KC)");
        }
        return t;
    }

    /** "09/2026 - 12/2026" → khoảng tháng; sai dạng hoặc từ sau đến thì báo lỗi nghiệp vụ. */
    static Period parsePeriod(String text) {
        Matcher m = PERIOD.matcher(text == null ? "" : text);
        if (!m.matches()) {
            throw new BadRequestException("Thời gian phải có dạng MM/yyyy - MM/yyyy, vd 09/2026 - 12/2026");
        }
        YearMonth from = yearMonth(m.group(1), m.group(2), text);
        YearMonth to = yearMonth(m.group(3), m.group(4), text);
        if (to.isBefore(from)) {
            throw new BadRequestException("Thời gian không hợp lệ: tháng kết thúc " + format(to)
                    + " trước tháng bắt đầu " + format(from));
        }
        return new Period(from, to);
    }

    private static YearMonth yearMonth(String month, String year, String original) {
        int mo = Integer.parseInt(month);
        if (mo < 1 || mo > 12) {
            throw new BadRequestException("Tháng phải từ 1 đến 12 (nhập: " + original.trim() + ")");
        }
        return YearMonth.of(Integer.parseInt(year), mo);
    }

    static String format(YearMonth ym) {
        return String.format(Locale.ROOT, "%02d/%d", ym.getMonthValue(), ym.getYear());
    }

    @Transactional // tự tạo dòng theo tháng trước khi liệt kê
    public PageResponse<CoalCoefficientResponse> getAll(String keyword, Pageable pageable) {
        ensureMonthlyRows();
        String kw = keyword == null ? "" : keyword.trim().toLowerCase(Locale.ROOT);
        // Bảng nhỏ (mỗi dòng một khoảng tháng) → lọc/sắp xếp trong bộ nhớ, tránh phụ thuộc hàm định dạng ngày của DB.
        List<CoalCoefficientResponse> all = repository.findAll().stream()
                .sorted(Comparator.comparing(CoalCoefficient::getEffectiveFrom).reversed())
                .map(this::toResponse)
                .filter(r -> kw.isEmpty()
                        || r.getPeriod().toLowerCase(Locale.ROOT).contains(kw)
                        || (r.getNote() != null && r.getNote().toLowerCase(Locale.ROOT).contains(kw)))
                .toList();
        int from = (int) Math.min(pageable.getOffset(), all.size());
        int to = Math.min(from + pageable.getPageSize(), all.size());
        Page<CoalCoefficientResponse> page = new PageImpl<>(all.subList(from, to), pageable, all.size());
        return PageResponse.from(page);
    }

    @Transactional(readOnly = true)
    public CoalCoefficientResponse getById(Long id) {
        return toResponse(find(id));
    }

    @Transactional
    public CoalCoefficientResponse create(CoalCoefficientRequest request) {
        ensureNoOverlap(singleMonth(parsePeriod(request.getPeriod())), normType(request.getType()), null);
        CoalCoefficient entity = new CoalCoefficient();
        apply(entity, request);
        return toResponse(repository.save(entity));
    }

    /** Tạo nhiều bản ghi trong một lần — màn "Thêm mới" cho nhập nhiều dòng. */
    @Transactional
    public List<CoalCoefficientResponse> bulkCreate(List<CoalCoefficientRequest> requests) {
        List<Period> periods = requests.stream().map(r -> parsePeriod(r.getPeriod())).toList();
        for (int i = 0; i < periods.size(); i++) {
            for (int j = i + 1; j < periods.size(); j++) {
                if (normType(requests.get(i).getType()).equals(normType(requests.get(j).getType()))
                        && overlaps(periods.get(i), periods.get(j))) {
                    throw new BadRequestException("Thời gian " + format(periods.get(i).from()) + " - "
                            + format(periods.get(i).to()) + " chồng lấn với " + format(periods.get(j).from())
                            + " - " + format(periods.get(j).to()) + " trong danh sách gửi lên");
                }
            }
        }
        return requests.stream().map(this::create).toList();
    }

    @Transactional
    public CoalCoefficientResponse update(Long id, CoalCoefficientRequest request) {
        CoalCoefficient entity = find(id);
        // cột Loại đã bỏ khỏi màn danh mục (2026-12-24, chủ dự án: "bỏ cột loại đi") — sửa không gửi Loại thì giữ Loại của dòng (dòng tự sinh theo khu vực xúc)
        if (request.getType() == null || request.getType().isBlank()) request.setType(entity.getType());
        ensureNoOverlap(singleMonth(parsePeriod(request.getPeriod())), normType(request.getType()), id);
        apply(entity, request);
        return toResponse(repository.save(entity));
    }

    @Transactional
    public void delete(Long id) {
        repository.delete(find(id));
    }

    @Transactional
    public BulkDeleteResponse bulkDelete(List<Long> ids) {
        List<CoalCoefficient> found = repository.findAllById(ids);
        repository.deleteAll(found);
        return BulkDeleteResponse.builder()
                .requestedCount(ids.size())
                .deletedCount(found.size())
                .build();
    }

    // ── phụ trợ ─────────────────────────────────────────────────────────────

    private static boolean overlaps(Period a, Period b) {
        return !a.from().isAfter(b.to()) && !b.from().isAfter(a.to());
    }

    private void apply(CoalCoefficient entity, CoalCoefficientRequest request) {
        Period p = parsePeriod(request.getPeriod());
        entity.setEffectiveFrom(p.from().atDay(1));
        entity.setEffectiveTo(p.to().atDay(1));
        entity.setType(normType(request.getType()));
        // "Khối lượng than sau khi trừ đá" phần mềm tự lấy (2026-12-24) — cột chỉ lưu ảnh chụp lúc lưu, không dùng khi tính
        BigDecimal afterRock = afterRockTon(entity, null, null, null);
        entity.setThanTkeTruDa(afterRock);
        entity.setKcs(request.getKcs());
        entity.setNote(request.getNote());
    }

    private CoalCoefficientResponse toResponse(CoalCoefficient e) {
        BigDecimal afterRock = afterRockTon(e, null, null, null); // tự lấy từ kết quả sản lượng (2026-12-24)
        return CoalCoefficientResponse.builder()
                .id(e.getId())
                .period(format(YearMonth.from(e.getEffectiveFrom())) + " - " + format(YearMonth.from(e.getEffectiveTo())))
                .type(e.getType())
                .thanTkeTruDa(afterRock)
                .kcs(e.getKcs())
                .ratio(e.getKcs() == null || afterRock == null || afterRock.signum() <= 0 ? null
                        : e.getKcs().divide(afterRock, 6, RoundingMode.HALF_UP))
                .note(e.getNote())
                .createdAt(e.getCreatedAt())
                .updatedAt(e.getUpdatedAt())
                .build();
    }

    private CoalCoefficient find(Long id) {
        return repository.findById(id).orElseThrow(
                () -> new ResourceNotFoundException("Không tìm thấy hệ số than với id: " + id));
    }

    /** Các dòng CÙNG LOẠI không được chồng lấn thời gian — nếu không một tháng sẽ có hai hệ số. */
    private void ensureNoOverlap(Period p, String type, Long selfId) {
        LocalDate from = p.from().atDay(1);
        LocalDate to = p.to().atDay(1);
        List<CoalCoefficient> clash = selfId == null
                ? repository.findByTypeAndEffectiveFromLessThanEqualAndEffectiveToGreaterThanEqual(type, to, from)
                : repository.findByTypeAndEffectiveFromLessThanEqualAndEffectiveToGreaterThanEqualAndIdNot(type, to, from, selfId);
        if (!clash.isEmpty()) {
            CoalCoefficient other = clash.get(0);
            throw new BadRequestException("Thời gian " + format(p.from()) + " - " + format(p.to())
                    + " chồng lấn với dòng loại " + type + " đã có " + format(YearMonth.from(other.getEffectiveFrom())) + " - "
                    + format(YearMonth.from(other.getEffectiveTo())));
        }
    }
}
