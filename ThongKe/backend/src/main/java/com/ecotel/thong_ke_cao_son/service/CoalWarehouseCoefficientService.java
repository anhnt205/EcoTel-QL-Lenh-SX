package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.CoalWarehouseCoefficientRequest;
import com.ecotel.thong_ke_cao_son.dto.response.BulkDeleteResponse;
import com.ecotel.thong_ke_cao_son.dto.response.CoalWarehouseCoefficientResponse;
import com.ecotel.thong_ke_cao_son.dto.response.PageResponse;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.exception.ResourceNotFoundException;
import com.ecotel.thong_ke_cao_son.model.CoalWarehouseCoefficient;
import com.ecotel.thong_ke_cao_son.repository.CoalWarehouseCoefficientRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;

/**
 * Danh mục Hệ số than nhập kho (2026-12-24) — xem {@link CoalWarehouseCoefficient}. Hệ số = Tổng KLVC (tấn) NKSXLĐ SAU trừ đá của khoảng thời gian
 * (tab "Sản lượng thống kê (Sau trừ đá)") ÷ Khối lượng than nhập kho tự nhập. Chỉ để xem.
 */
@Service
@RequiredArgsConstructor
public class CoalWarehouseCoefficientService {

    private final CoalWarehouseCoefficientRepository repository;
    private final RockDeductionCoefficientService rockDeductionService;

    @Transactional(readOnly = true)
    public PageResponse<CoalWarehouseCoefficientResponse> getAll(String keyword, Pageable pageable) {
        String kw = keyword == null ? "" : keyword.trim().toLowerCase(Locale.ROOT);
        // Bảng nhỏ → lọc trong bộ nhớ; tổng tấn chỉ tính cho các dòng của trang đang xem.
        List<CoalWarehouseCoefficient> all = repository.findAll().stream()
                .sorted(Comparator.comparing(CoalWarehouseCoefficient::getEffectiveFrom).reversed())
                .filter(e -> kw.isEmpty()
                        || periodOf(e).toLowerCase(Locale.ROOT).contains(kw)
                        || (e.getNote() != null && e.getNote().toLowerCase(Locale.ROOT).contains(kw)))
                .toList();
        int from = (int) Math.min(pageable.getOffset(), all.size());
        int to = Math.min(from + pageable.getPageSize(), all.size());
        List<CoalWarehouseCoefficientResponse> rows = all.subList(from, to).stream().map(this::toResponse).toList();
        Page<CoalWarehouseCoefficientResponse> page = new PageImpl<>(rows, pageable, all.size());
        return PageResponse.from(page);
    }

    @Transactional(readOnly = true)
    public CoalWarehouseCoefficientResponse getById(Long id) {
        return toResponse(find(id));
    }

    @Transactional
    public CoalWarehouseCoefficientResponse create(CoalWarehouseCoefficientRequest request) {
        CoalWarehouseCoefficient entity = new CoalWarehouseCoefficient();
        apply(entity, request, null);
        return toResponse(repository.save(entity));
    }

    /** Tạo nhiều bản ghi trong một lần — màn "Thêm mới" cho nhập nhiều dòng. */
    @Transactional
    public List<CoalWarehouseCoefficientResponse> bulkCreate(List<CoalWarehouseCoefficientRequest> requests) {
        for (int i = 0; i < requests.size(); i++) {
            for (int j = i + 1; j < requests.size(); j++) {
                CoalWarehouseCoefficientRequest a = requests.get(i);
                CoalWarehouseCoefficientRequest b = requests.get(j);
                if (RockDeductionCoefficientService.overlaps(CoalCoefficientService.parsePeriod(a.getPeriod()),
                        CoalCoefficientService.parsePeriod(b.getPeriod()))) {
                    throw new BadRequestException("Hai dòng có thời gian chồng lấn nhau trong danh sách gửi lên ("
                            + a.getPeriod().trim() + " và " + b.getPeriod().trim() + ")");
                }
            }
        }
        return requests.stream().map(this::create).toList();
    }

    @Transactional
    public CoalWarehouseCoefficientResponse update(Long id, CoalWarehouseCoefficientRequest request) {
        CoalWarehouseCoefficient entity = find(id);
        apply(entity, request, id);
        return toResponse(repository.save(entity));
    }

    @Transactional
    public void delete(Long id) {
        repository.delete(find(id));
    }

    @Transactional
    public BulkDeleteResponse bulkDelete(List<Long> ids) {
        List<CoalWarehouseCoefficient> found = repository.findAllById(ids);
        repository.deleteAll(found);
        return BulkDeleteResponse.builder()
                .requestedCount(ids.size())
                .deletedCount(found.size())
                .build();
    }

    // ── phụ trợ ─────────────────────────────────────────────────────────────

    private void apply(CoalWarehouseCoefficient entity, CoalWarehouseCoefficientRequest request, Long selfId) {
        CoalCoefficientService.Period p = CoalCoefficientService.parsePeriod(request.getPeriod());
        if (request.getWarehouseTon().signum() < 0) {
            throw new BadRequestException("Khối lượng than nhập kho không được âm");
        }
        LocalDate from = p.from().atDay(1);
        LocalDate to = p.to().atDay(1);
        List<CoalWarehouseCoefficient> clash = repository.findOverlapping(from, to, selfId);
        if (!clash.isEmpty()) {
            throw new BadRequestException("Đã có hệ số than nhập kho trong khoảng " + periodOf(clash.get(0))
                    + " — thời gian mới " + CoalCoefficientService.format(p.from()) + " - "
                    + CoalCoefficientService.format(p.to()) + " chồng lấn");
        }
        entity.setEffectiveFrom(from);
        entity.setEffectiveTo(to);
        entity.setWarehouseTon(request.getWarehouseTon());
        entity.setNote(request.getNote());
    }

    private static String periodOf(CoalWarehouseCoefficient e) {
        return CoalCoefficientService.format(YearMonth.from(e.getEffectiveFrom())) + " - "
                + CoalCoefficientService.format(YearMonth.from(e.getEffectiveTo()));
    }

    private CoalWarehouseCoefficientResponse toResponse(CoalWarehouseCoefficient e) {
        BigDecimal coalTon = rockDeductionService.coalTonAfterRock(e.getEffectiveFrom(), YearMonth.from(e.getEffectiveTo()).atEndOfMonth());
        return CoalWarehouseCoefficientResponse.builder()
                .id(e.getId())
                .period(periodOf(e))
                .coalTonAfterRock(coalTon)
                .warehouseTon(e.getWarehouseTon())
                .coefficient(RockDeductionCoefficientService.ratio(coalTon, e.getWarehouseTon()))
                .note(e.getNote())
                .createdAt(e.getCreatedAt())
                .updatedAt(e.getUpdatedAt())
                .build();
    }

    private CoalWarehouseCoefficient find(Long id) {
        return repository.findById(id).orElseThrow(
                () -> new ResourceNotFoundException("Không tìm thấy hệ số than nhập kho với id: " + id));
    }
}
