package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.exception.ResourceNotFoundException;
import com.ecotel.thong_ke_cao_son.model.ReportVersion;
import com.ecotel.thong_ke_cao_son.repository.ReportVersionRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.time.YearMonth;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Phiên bản báo cáo (2026-12-12): bấm Lưu → tạo bản mới Ver.NN của tháng đó; xem / sửa / xóa từng bản.
 * Chữ + người ký của bản mới cũng được ghi vào "bản hiện hành" của tháng ({@link ReportDocumentService#save}) để tháng sau mang sang.
 */
@Service
@RequiredArgsConstructor
public class ReportVersionService {

    private final ReportVersionRepository repository;
    private final ReportDocumentService documentService;

    /** Dòng của danh sách (không kèm nội dung nặng). */
    public record Meta(Long id, String period, int version, String createdByName, LocalDateTime createdAt, LocalDateTime updatedAt) {}

    public record Detail(Long id, String period, int version, String createdByName, LocalDateTime createdAt, LocalDateTime updatedAt,
                         Map<String, Object> data, Map<String, Object> snapshot,
                         boolean duplicate) {
        Detail asDuplicate() {
            return new Detail(id, period, version, createdByName, createdAt, updatedAt, data, snapshot, true);
        }
    }

    /**
     * Đưa về dạng so sánh được: số so theo giá trị (1 = 1.0 = 1.00), Map không phụ thuộc thứ tự khóa, chuỗi bỏ khoảng trắng đầu/cuối,
     * chuỗi rỗng = không có. Dùng để biết nội dung lưu có TRÙNG một phiên bản đã có hay không.
     */
    static Object canonical(Object v) {
        if (v instanceof Map<?, ?> m) {
            Map<String, Object> out = new java.util.TreeMap<>();
            m.forEach((k, x) -> {
                Object c = canonical(x);
                if (c != null) out.put(String.valueOf(k), c);
            });
            return out;
        }
        if (v instanceof Iterable<?> it) {
            List<Object> out = new java.util.ArrayList<>();
            it.forEach(x -> out.add(canonical(x)));
            return out;
        }
        if (v instanceof Number n) {
            java.math.BigDecimal d = new java.math.BigDecimal(n.toString());
            return d.signum() == 0 ? "0" : d.stripTrailingZeros().toPlainString();
        }
        if (v instanceof String s) return s.trim().isEmpty() ? null : s.trim();
        return v;
    }

    static Meta meta(ReportVersion v) {
        return new Meta(v.getId(), v.getPeriod(), v.getVersion(), v.getCreatedByName(), v.getCreatedAt(), v.getUpdatedAt());
    }

    static Detail detail(ReportVersion v) {
        return new Detail(v.getId(), v.getPeriod(), v.getVersion(), v.getCreatedByName(), v.getCreatedAt(), v.getUpdatedAt(), v.getData(), v.getSnapshot(), false);
    }

    @Transactional(readOnly = true)
    public List<Meta> list(String key) {
        return repository.findByReportKeyOrderByCreatedAtDescIdDesc(key).stream().map(ReportVersionService::meta).toList();
    }

    @Transactional(readOnly = true)
    public Detail get(String key, Long id) {
        return detail(find(key, id));
    }

    @Transactional
    public Detail create(String key, String period, Map<String, Object> data, Map<String, Object> snapshot, String byName) {
        String p = YearMonth.parse(period).toString();
        // Trùng một phiên bản đã có của tháng (cùng chữ, người ký, số liệu, bộ lọc) thì không tạo thêm Ver mới
        Object newData = canonical(data == null ? Map.of() : data);
        Object newSnapshot = canonical(snapshot == null ? Map.of() : snapshot);
        for (ReportVersion old : repository.findByReportKeyAndPeriodOrderByVersionDesc(key, p)) {
            if (newData.equals(canonical(old.getData())) && newSnapshot.equals(canonical(old.getSnapshot()))) {
                return detail(old).asDuplicate();
            }
        }
        ReportVersion v = new ReportVersion();
        v.setReportKey(key);
        v.setPeriod(p);
        v.setVersion(repository.maxVersion(key, p) + 1);
        v.setData(data == null ? new LinkedHashMap<>() : data);
        v.setSnapshot(snapshot == null ? new LinkedHashMap<>() : snapshot);
        v.setCreatedByName(byName);
        v.setCreatedAt(LocalDateTime.now());
        repository.save(v);
        documentService.save(key, p, v.getData(), byName);
        return detail(v);
    }

    @Transactional
    public Detail update(String key, Long id, Map<String, Object> data, Map<String, Object> snapshot, String byName) {
        ReportVersion v = find(key, id);
        v.setData(data == null ? new LinkedHashMap<>() : data);
        v.setSnapshot(snapshot == null ? v.getSnapshot() : snapshot);
        v.setUpdatedAt(LocalDateTime.now());
        repository.save(v);
        documentService.save(key, v.getPeriod(), v.getData(), byName);
        return detail(v);
    }

    @Transactional
    public void delete(String key, Long id) {
        repository.delete(find(key, id));
    }

    private ReportVersion find(String key, Long id) {
        return repository.findByIdAndReportKey(id, key)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy phiên bản báo cáo: " + id));
    }
}
