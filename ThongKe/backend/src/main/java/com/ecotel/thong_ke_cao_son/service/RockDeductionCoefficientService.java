package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.RockDeductionCoefficientRequest;
import com.ecotel.thong_ke_cao_son.dto.response.BulkDeleteResponse;
import com.ecotel.thong_ke_cao_son.dto.response.PageResponse;
import com.ecotel.thong_ke_cao_son.dto.response.RockDeductionCoefficientResponse;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.exception.ResourceNotFoundException;
import com.ecotel.thong_ke_cao_son.model.RockDeductionCoefficient;
import com.ecotel.thong_ke_cao_son.repository.RockDeductionCoefficientRepository;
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

/**
 * Danh mục Hệ số trừ đá — xem {@link RockDeductionCoefficient}. Từ 2026-12-24 (chủ dự án: "Hệ số trừ đá (thay KCS:TKE) = Khối lượng KCS (tự
 * nhập) / Tổng KLVC (tấn) của chủng loại hàng NKSXLĐ (Sản lượng thống kê trước trừ đá) (theo tháng)"): Hệ số = Khối lượng KCS ÷ Tổng tấn NKSXLĐ
 * TRƯỚC trừ đá của khoảng thời gian. Tháng có hệ số thì KCS ÷ TKE không còn nhân vào tấn than, nên trước trừ đá = Tổng KLVC (tấn) + Đá thải (tấn).
 */
@Service
@RequiredArgsConstructor
public class RockDeductionCoefficientService {

    private final RockDeductionCoefficientRepository repository;

    @Transactional(readOnly = true)
    public PageResponse<RockDeductionCoefficientResponse> getAll(String keyword, Pageable pageable) {
        String kw = keyword == null ? "" : keyword.trim().toLowerCase(Locale.ROOT);
        // Bảng nhỏ → lọc trong bộ nhớ; tổng tấn chỉ tính cho các dòng của trang đang xem.
        List<RockDeductionCoefficient> all = repository.findAll().stream()
                .sorted(Comparator.comparing(RockDeductionCoefficient::getEffectiveFrom).reversed())
                .filter(e -> kw.isEmpty()
                        || periodOf(e).toLowerCase(Locale.ROOT).contains(kw)
                        || (e.getNote() != null && e.getNote().toLowerCase(Locale.ROOT).contains(kw)))
                .toList();
        int from = (int) Math.min(pageable.getOffset(), all.size());
        int to = Math.min(from + pageable.getPageSize(), all.size());
        List<RockDeductionCoefficientResponse> rows = all.subList(from, to).stream().map(this::toResponse).toList();
        Page<RockDeductionCoefficientResponse> page = new PageImpl<>(rows, pageable, all.size());
        return PageResponse.from(page);
    }

    @Transactional(readOnly = true)
    public RockDeductionCoefficientResponse getById(Long id) {
        return toResponse(find(id));
    }

    @Transactional
    public RockDeductionCoefficientResponse create(RockDeductionCoefficientRequest request) {
        RockDeductionCoefficient entity = new RockDeductionCoefficient();
        apply(entity, request, null);
        return toResponse(repository.save(entity));
    }

    /** Tạo nhiều bản ghi trong một lần — màn "Thêm mới" cho nhập nhiều dòng. */
    @Transactional
    public List<RockDeductionCoefficientResponse> bulkCreate(List<RockDeductionCoefficientRequest> requests) {
        for (int i = 0; i < requests.size(); i++) {
            for (int j = i + 1; j < requests.size(); j++) {
                RockDeductionCoefficientRequest a = requests.get(i);
                RockDeductionCoefficientRequest b = requests.get(j);
                if (overlaps(CoalCoefficientService.parsePeriod(a.getPeriod()), CoalCoefficientService.parsePeriod(b.getPeriod()))) {
                    throw new BadRequestException("Hai dòng có thời gian chồng lấn nhau trong danh sách gửi lên ("
                            + a.getPeriod().trim() + " và " + b.getPeriod().trim() + ")");
                }
            }
        }
        return requests.stream().map(this::create).toList();
    }

    @Transactional
    public RockDeductionCoefficientResponse update(Long id, RockDeductionCoefficientRequest request) {
        RockDeductionCoefficient entity = find(id);
        apply(entity, request, id);
        return toResponse(repository.save(entity));
    }

    @Transactional
    public void delete(Long id) {
        repository.delete(find(id));
    }

    @Transactional
    public BulkDeleteResponse bulkDelete(List<Long> ids) {
        List<RockDeductionCoefficient> found = repository.findAllById(ids);
        repository.deleteAll(found);
        return BulkDeleteResponse.builder()
                .requestedCount(ids.size())
                .deletedCount(found.size())
                .build();
    }

    /**
     * Tổng tấn NKSXLĐ TRƯỚC trừ đá trong [from, to] (ngày sản xuất) = Σ Tổng KLVC (tấn) + Σ Đá thải (tấn); null nếu không có dòng kết quả nào.
     * Không nhân hệ số than: khoảng thời gian này thuộc một dòng Hệ số trừ đá, mà Hệ số trừ đá thay KCS ÷ TKE.
     */
    BigDecimal coalTonBeforeRock(LocalDate from, LocalDate to) {
        BigDecimal sum = null;
        for (Object[] r : repository.sumTonByMonth(DaXitSplitService.COAL_CODE, from, to)) {
            BigDecimal ton = toBig(r[5]);
            if (ton == null) continue;
            BigDecimal waste = toBig(r[6]);
            if (waste != null) ton = ton.add(waste);
            sum = sum == null ? ton : sum.add(ton);
        }
        return sum == null ? null : sum.setScale(6, RoundingMode.HALF_UP);
    }

    /** Tổng KLVC (tấn) NKSXLĐ SAU trừ đá trong [from, to] (= tab "Sản lượng thống kê (Sau trừ đá)"); null nếu không có dòng kết quả nào. */
    @Transactional(readOnly = true)
    public BigDecimal coalTonAfterRock(LocalDate from, LocalDate to) {
        BigDecimal sum = null;
        for (Object[] r : repository.sumTonByMonth(DaXitSplitService.COAL_CODE, from, to)) {
            BigDecimal ton = toBig(r[5]);
            if (ton != null) sum = sum == null ? ton : sum.add(ton);
        }
        return sum == null ? null : sum.setScale(6, RoundingMode.HALF_UP);
    }

    /** Dòng danh mục có khoảng thời gian chứa tháng {@code month}. */
    @Transactional(readOnly = true, noRollbackFor = RuntimeException.class)
    public java.util.Optional<RockDeductionCoefficient> rowFor(YearMonth month) {
        return repository.findCovering(month.atDay(1)).stream().findFirst();
    }

    /**
     * Hệ số trừ đá của tháng (dùng khi tính Đá thải) = Khối lượng KCS ÷ Tổng tấn NKSXLĐ trước trừ đá của CẢ khoảng thời gian dòng danh mục, đọc từ
     * bảng kết quả sản lượng; trống nếu chưa khai / tổng bằng 0. Lượt tính sản lượng dùng {@link #coefficientFor(YearMonth, LocalDate, LocalDate, BigDecimal)}.
     */
    @Transactional(readOnly = true, noRollbackFor = RuntimeException.class) // tra cứu lúc tính sản lượng: không được huỷ cả lượt tính
    public java.util.Optional<BigDecimal> coefficientFor(YearMonth month) {
        return rowFor(month).map(row -> ratio(row.getKcsTon(),
                coalTonBeforeRock(row.getEffectiveFrom(), YearMonth.from(row.getEffectiveTo()).atEndOfMonth())));
    }

    /**
     * Như {@link #coefficientFor(YearMonth)} nhưng phần tổng tấn của các ngày [{@code scopeFrom}, {@code scopeTo}] (tháng đang tính lại — kết quả cũ
     * của nó bị xoá trước khi ghi) lấy {@code scopeBeforeRock} do lượt tính cộng từ chính các chuyến; các tháng khác trong khoảng thời gian của dòng
     * vẫn đọc bảng kết quả.
     */
    @Transactional(readOnly = true, noRollbackFor = RuntimeException.class)
    public java.util.Optional<BigDecimal> coefficientFor(YearMonth month, LocalDate scopeFrom, LocalDate scopeTo, BigDecimal scopeBeforeRock) {
        return rowFor(month).map(row -> {
            LocalDate from = row.getEffectiveFrom();
            LocalDate to = YearMonth.from(row.getEffectiveTo()).atEndOfMonth();
            BigDecimal total = scopeBeforeRock == null ? BigDecimal.ZERO : scopeBeforeRock;
            if (from.isBefore(scopeFrom)) {
                BigDecimal before = coalTonBeforeRock(from, min(to, scopeFrom.minusDays(1)));
                if (before != null) total = total.add(before);
            }
            if (to.isAfter(scopeTo)) {
                BigDecimal after = coalTonBeforeRock(max(from, scopeTo.plusDays(1)), to);
                if (after != null) total = total.add(after);
            }
            return ratio(row.getKcsTon(), total);
        });
    }

    private static LocalDate min(LocalDate a, LocalDate b) {
        return a.isBefore(b) ? a : b;
    }

    private static LocalDate max(LocalDate a, LocalDate b) {
        return a.isAfter(b) ? a : b;
    }

    /** Hệ số = tử ÷ mẫu, 6 số lẻ; mẫu trống / bằng 0 → null. */
    static BigDecimal ratio(BigDecimal num, BigDecimal den) {
        if (num == null || den == null || den.signum() == 0) return null;
        return num.divide(den, 6, RoundingMode.HALF_UP);
    }

    // ── phụ trợ ─────────────────────────────────────────────────────────────

    static BigDecimal toBig(Object o) {
        if (o == null) return null;
        if (o instanceof BigDecimal b) return b;
        return new BigDecimal(o.toString());
    }

    static boolean overlaps(CoalCoefficientService.Period a, CoalCoefficientService.Period b) {
        return !a.from().isAfter(b.to()) && !b.from().isAfter(a.to());
    }

    private void apply(RockDeductionCoefficient entity, RockDeductionCoefficientRequest request, Long selfId) {
        CoalCoefficientService.Period p = CoalCoefficientService.parsePeriod(request.getPeriod());
        if (request.getKcsTon().signum() < 0) {
            throw new BadRequestException("Khối lượng KCS không được âm");
        }
        LocalDate from = p.from().atDay(1);
        LocalDate to = p.to().atDay(1);
        List<RockDeductionCoefficient> clash = repository.findOverlapping(from, to, selfId);
        if (!clash.isEmpty()) {
            throw new BadRequestException("Đã có hệ số trừ đá trong khoảng " + periodOf(clash.get(0))
                    + " — thời gian mới " + CoalCoefficientService.format(p.from()) + " - "
                    + CoalCoefficientService.format(p.to()) + " chồng lấn");
        }
        entity.setEffectiveFrom(from);
        entity.setEffectiveTo(to);
        entity.setKcsTon(request.getKcsTon());
        entity.setNote(request.getNote());
    }

    private static String periodOf(RockDeductionCoefficient e) {
        return CoalCoefficientService.format(YearMonth.from(e.getEffectiveFrom())) + " - "
                + CoalCoefficientService.format(YearMonth.from(e.getEffectiveTo()));
    }

    private RockDeductionCoefficientResponse toResponse(RockDeductionCoefficient e) {
        BigDecimal coalTon = coalTonBeforeRock(e.getEffectiveFrom(), YearMonth.from(e.getEffectiveTo()).atEndOfMonth());
        return RockDeductionCoefficientResponse.builder()
                .id(e.getId())
                .period(periodOf(e))
                .kcsTon(e.getKcsTon())
                .coalTonBeforeRock(coalTon)
                .coefficient(ratio(e.getKcsTon(), coalTon))
                .note(e.getNote())
                .createdAt(e.getCreatedAt())
                .updatedAt(e.getUpdatedAt())
                .build();
    }

    private RockDeductionCoefficient find(Long id) {
        return repository.findById(id).orElseThrow(
                () -> new ResourceNotFoundException("Không tìm thấy hệ số trừ đá với id: " + id));
    }
}
