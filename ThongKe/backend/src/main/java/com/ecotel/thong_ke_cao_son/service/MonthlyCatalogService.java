package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.response.BulkDeleteResponse;
import com.ecotel.thong_ke_cao_son.dto.response.PageResponse;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.exception.ResourceNotFoundException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.YearMonth;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Khung chung cho các danh mục THEO THÁNG phục vụ form Nhập liệu Khai thác (Hệ số tách bùn theo xe, Định mức ca theo
 * máy xúc, Hệ số xít — chủ dự án 2026-11-30). Cột "Thời gian" {@code MM/yyyy - MM/yyyy} lưu thành ngày đầu tháng của tháng
 * bắt đầu/kết thúc (như Hệ số đá thải); cùng một "khoá" (xe + hàng / máy xúc / nơi chuyển đến) thì không chồng lấn thời gian.
 * Bảng nhỏ → lọc/sắp xếp/phân trang trong bộ nhớ. Kết quả trả dạng bản đồ khoá–giá trị (màn danh mục chung đọc theo tên trường).
 */
public abstract class MonthlyCatalogService<E, R> {

    protected abstract JpaRepository<E, Long> repo();

    protected abstract String noun();

    protected abstract LocalDate fromOf(E e);

    protected abstract String periodOf(R request);

    /** Gán dữ liệu request vào entity (đã kiểm định dạng thời gian); ném lỗi nếu trùng khoá + chồng lấn thời gian. */
    protected abstract void apply(E entity, R request, LocalDate from, LocalDate to, Long selfId);

    protected abstract E newEntity();

    protected abstract Long idOf(E e);

    /** Các cột hiển thị (ngoài id, period, note, createdAt, updatedAt). */
    protected abstract void fill(Map<String, Object> out, E e);

    protected abstract LocalDate toOf(E e);

    protected abstract String noteOf(E e);

    /** Khoá chống chồng lấn trong cùng một lần gửi nhiều dòng. */
    protected abstract String keyOf(R request);

    @Transactional(readOnly = true)
    public PageResponse<Map<String, Object>> getAll(String keyword, Pageable pageable) {
        String kw = keyword == null ? "" : keyword.trim().toLowerCase(Locale.ROOT);
        List<Map<String, Object>> all = repo().findAll().stream()
                .sorted(Comparator.comparing(this::fromOf).reversed())
                .map(this::toResponse)
                .filter(r -> kw.isEmpty() || matches(r, kw))
                .toList();
        int from = (int) Math.min(pageable.getOffset(), all.size());
        int to = Math.min(from + pageable.getPageSize(), all.size());
        Page<Map<String, Object>> page = new PageImpl<>(all.subList(from, to), pageable, all.size());
        return PageResponse.from(page);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getById(Long id) {
        return toResponse(find(id));
    }

    @Transactional
    public Map<String, Object> create(R request) {
        E e = newEntity();
        applyChecked(e, request, null);
        return toResponse(repo().save(e));
    }

    @Transactional
    public List<Map<String, Object>> bulkCreate(List<R> requests) {
        for (int i = 0; i < requests.size(); i++) {
            for (int j = i + 1; j < requests.size(); j++) {
                R a = requests.get(i);
                R b = requests.get(j);
                if (keyOf(a).equals(keyOf(b))
                        && overlaps(CoalCoefficientService.parsePeriod(periodOf(a)),
                                    CoalCoefficientService.parsePeriod(periodOf(b)))) {
                    throw new BadRequestException("Hai dòng " + noun() + " cùng khoá có thời gian chồng lấn nhau ("
                            + periodOf(a).trim() + " và " + periodOf(b).trim() + ")");
                }
            }
        }
        return requests.stream().map(this::create).toList();
    }

    @Transactional
    public Map<String, Object> update(Long id, R request) {
        E e = find(id);
        applyChecked(e, request, id);
        return toResponse(repo().save(e));
    }

    @Transactional
    public void delete(Long id) {
        repo().delete(find(id));
    }

    @Transactional
    public BulkDeleteResponse bulkDelete(List<Long> ids) {
        List<E> found = repo().findAllById(ids);
        repo().deleteAll(found);
        return BulkDeleteResponse.builder().requestedCount(ids.size()).deletedCount(found.size()).build();
    }

    // ── phụ trợ ─────────────────────────────────────────────────────────────

    /**
     * Tìm kiếm trên đúng dữ liệu hiện trong bảng: chữ (thời gian, mã, ghi chú…) VÀ số (gầu xúc, năng suất, đơn giá…) — trước đây chỉ khớp
     * chữ nên ô tìm kiếm gợi ý "theo hạng A, DG_A…" mà gõ số không ra dòng nào (2026-12-27). Bỏ cột id (số thứ tự nội bộ).
     */
    private static boolean matches(Map<String, Object> row, String kw) {
        for (Map.Entry<String, Object> en : row.entrySet()) {
            Object v = en.getValue();
            if (v instanceof String s) {
                if (s.toLowerCase(Locale.ROOT).contains(kw)) return true;
            } else if (v instanceof java.math.BigDecimal n && !"id".equals(en.getKey())) {
                if (n.stripTrailingZeros().toPlainString().contains(kw) || n.toPlainString().contains(kw)) return true;
            }
        }
        return false;
    }

    private void applyChecked(E e, R request, Long selfId) {
        CoalCoefficientService.Period p = CoalCoefficientService.parsePeriod(periodOf(request));
        apply(e, request, p.from().atDay(1), p.to().atDay(1), selfId);
    }

    protected static String period(LocalDate from, LocalDate to) {
        return CoalCoefficientService.format(YearMonth.from(from)) + " - " + CoalCoefficientService.format(YearMonth.from(to));
    }

    protected static void clash(String what, LocalDate otherFrom, LocalDate otherTo, LocalDate from, LocalDate to) {
        throw new BadRequestException(what + " đã có dòng trong khoảng " + period(otherFrom, otherTo)
                + " — thời gian mới " + period(from, to) + " chồng lấn");
    }

    private static boolean overlaps(CoalCoefficientService.Period a, CoalCoefficientService.Period b) {
        return !a.from().isAfter(b.to()) && !b.from().isAfter(a.to());
    }

    protected <T> T require(JpaRepository<T, Long> r, Long id, String label) {
        return r.findById(id).orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy " + label + " với id: " + id));
    }

    private Map<String, Object> toResponse(E e) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", idOf(e));
        out.put("period", period(fromOf(e), toOf(e)));
        fill(out, e);
        out.put("note", noteOf(e));
        return out;
    }

    private E find(Long id) {
        return repo().findById(id).orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy " + noun() + " với id: " + id));
    }
}
