package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.ModelPeriodRequest;
import com.ecotel.thong_ke_cao_son.dto.response.BulkDeleteResponse;
import com.ecotel.thong_ke_cao_son.dto.response.ModelPeriodResponse;
import com.ecotel.thong_ke_cao_son.dto.response.PageResponse;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.exception.ResourceNotFoundException;
import com.ecotel.thong_ke_cao_son.model.CargoType;
import com.ecotel.thong_ke_cao_son.model.ExcavationArea;
import com.ecotel.thong_ke_cao_son.model.ModelPeriod;
import com.ecotel.thong_ke_cao_son.model.ModelPeriodValue;
import com.ecotel.thong_ke_cao_son.repository.CargoTypeRepository;
import com.ecotel.thong_ke_cao_son.repository.ExcavationAreaRepository;
import com.ecotel.thong_ke_cao_son.repository.ModelPeriodRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Danh mục Mô hình (m3/chuyến) — mirror {@link DensityParameterService},
 * khác ở chỗ mỗi dòng có NHIỀU giá trị theo Chủng loại xe (xem
 * {@link ModelPeriodValue}) thay vì 2 trường cố định.
 */
@Service
@RequiredArgsConstructor
public class ModelPeriodService {

    /** Nhãn hiển thị khi bản ghi áp cho mọi khu vực. */
    public static final String ALL_AREAS = "Tất cả khu vực";

    private final ModelPeriodRepository repository;
    private final CargoTypeRepository cargoTypeRepository;
    private final ExcavationAreaRepository excavationAreaRepository;

    @Transactional(readOnly = true)
    public PageResponse<ModelPeriodResponse> getAll(String keyword, Pageable pageable) {
        return PageResponse.from(repository.search(keyword, pageable).map(this::toResponse));
    }

    @Transactional(readOnly = true)
    public ModelPeriodResponse getById(Long id) {
        return toResponse(find(id));
    }

    @Transactional
    public ModelPeriodResponse create(ModelPeriodRequest request) {
        return toResponse(repository.save(build(new ModelPeriod(), request, null)));
    }

    @Transactional
    public List<ModelPeriodResponse> bulkCreate(List<ModelPeriodRequest> requests) {
        // Các dòng trong cùng một lần lưu phải kiểm tra chồng lấn LẪN NHAU:
        // truy vấn DB không nhìn thấy những dòng chưa được insert.
        for (int i = 0; i < requests.size(); i++) {
            for (int j = i + 1; j < requests.size(); j++) {
                ModelPeriodRequest a = requests.get(i);
                ModelPeriodRequest b = requests.get(j);
                if (sameKey(a, b) && overlaps(a, b)) {
                    throw new BadRequestException("Dòng " + (i + 1) + " và dòng " + (j + 1)
                            + " cùng chủng loại hàng nhưng chồng khoảng hiệu lực.");
                }
            }
        }
        return requests.stream()
                .map(r -> toResponse(repository.save(build(new ModelPeriod(), r, null))))
                .toList();
    }

    @Transactional
    public ModelPeriodResponse update(Long id, ModelPeriodRequest request) {
        return toResponse(repository.save(build(find(id), request, id)));
    }

    @Transactional
    public void delete(Long id) {
        repository.delete(find(id));
    }

    @Transactional
    public BulkDeleteResponse bulkDelete(List<Long> ids) {
        List<ModelPeriod> found = repository.findAllById(ids);
        repository.deleteAll(found);
        return BulkDeleteResponse.builder()
                .requestedCount(ids.size())
                .deletedCount(found.size())
                .build();
    }

    /**
     * Thay THẲNG các dòng đã lưu: xoá bản ghi cũ rồi tạo bản ghi mới, trong
     * CÙNG một giao dịch — dùng cho màn "Sửa mô hình". Xoá trước rồi
     * {@code flush()} ngay để câu kiểm tra chồng lấn (một SELECT riêng)
     * không còn thấy bản ghi cũ — xem lý do đầy đủ ở
     * {@code DensityParameterService#replaceBatch}.
     */
    @Transactional
    public List<ModelPeriodResponse> replaceBatch(List<Long> deleteIds, List<ModelPeriodRequest> creates) {
        if (!deleteIds.isEmpty()) {
            List<ModelPeriod> found = repository.findAllById(deleteIds);
            repository.deleteAll(found);
            repository.flush();
        }
        return bulkCreate(creates);
    }

    @Transactional(readOnly = true)
    public ModelPeriod resolve(Long cargoTypeId, Long excavationAreaId, LocalDate date) {
        return findEffective(cargoTypeId, excavationAreaId, date)
                .orElseThrow(() -> new BadRequestException(
                        "Chưa khai báo Mô hình có hiệu lực ngày " + date
                                + " cho chủng loại hàng id=" + cargoTypeId
                                + (excavationAreaId != null ? ", khu vực id=" + excavationAreaId : "")));
    }

    /** Bản có khu vực cụ thể thắng bản "mọi khu vực" (như Tỷ trọng). */
    @Transactional(readOnly = true)
    public Optional<ModelPeriod> findEffective(Long cargoTypeId, Long excavationAreaId, LocalDate date) {
        return findEffective(cargoTypeId, excavationAreaId, date, ModelPeriod.KIND_MODEL);
    }

    /** Như trên nhưng theo LOẠI GIÁ TRỊ (vd {@link ModelPeriod#KIND_MUD_LOOSE} — Bùn khối rời, 2026-12-03). */
    @Transactional(readOnly = true)
    public Optional<ModelPeriod> findEffective(Long cargoTypeId, Long excavationAreaId, LocalDate date, String valueKind) {
        return repository.findEffective(cargoTypeId, excavationAreaId, valueKind, date).stream()
                .min(Comparator.comparing(m -> m.getExcavationArea() == null));
    }

    @Transactional(readOnly = true)
    public ModelPeriodResponse lookup(Long cargoTypeId, Long excavationAreaId, LocalDate date) {
        return toResponse(resolve(cargoTypeId, excavationAreaId, date));
    }

    // ── phụ trợ ─────────────────────────────────────────────────────────────

    private ModelPeriod build(ModelPeriod entity, ModelPeriodRequest r, Long selfId) {
        if (r.getEffectiveFrom().isAfter(r.getEffectiveTo())) {
            throw new BadRequestException("Từ ngày phải nhỏ hơn hoặc bằng Đến ngày");
        }

        CargoType cargoType = cargoTypeRepository.findById(r.getCargoTypeId()).orElseThrow(
                () -> new ResourceNotFoundException(
                        "Không tìm thấy chủng loại hàng id: " + r.getCargoTypeId()));

        ExcavationArea area = null;
        if (r.getExcavationAreaId() != null) {
            area = excavationAreaRepository.findById(r.getExcavationAreaId()).orElseThrow(
                    () -> new ResourceNotFoundException(
                            "Không tìm thấy khu vực xúc id: " + r.getExcavationAreaId()));
        }

        String kind = kindOf(r);
        List<ModelPeriod> clashes = repository.findOverlapping(
                r.getCargoTypeId(), r.getExcavationAreaId(), kind, r.getEffectiveFrom(), r.getEffectiveTo(), selfId);
        if (!clashes.isEmpty()) {
            ModelPeriod c = clashes.get(0);
            throw new BadRequestException("Đã có " + kindLabel(kind) + " cho \"" + cargoType.getName() + "\" ("
                    + (area != null ? area.getName() : ALL_AREAS)
                    + ") chồng khoảng ngày: " + c.getEffectiveFrom() + " - " + c.getEffectiveTo());
        }

        entity.setValueKind(kind);
        entity.setCargoType(cargoType);
        entity.setExcavationArea(area);
        entity.setEffectiveFrom(r.getEffectiveFrom());
        entity.setEffectiveTo(r.getEffectiveTo());
        entity.setNote(r.getNote());

        // Mutate ĐÚNG list instance đang có (không gán list mới) — có
        // orphanRemoval=true nên Hibernate chỉ tự xoá được các giá trị cũ
        // không còn trong yêu cầu mới khi collection được sửa tại chỗ.
        entity.getValues().clear();
        r.getValues().forEach((vehicleKey, value) -> {
            ModelPeriodValue v = new ModelPeriodValue();
            v.setModelPeriod(entity);
            v.setVehicleKey(vehicleKey);
            v.setValue(value);
            entity.getValues().add(v);
        });

        return entity;
    }

    /** Loại giá trị của yêu cầu: trống = Mô hình; chỉ nhận MO_HINH / BUN_KR (2026-12-03). */
    static String kindOf(ModelPeriodRequest r) {
        String k = r.getValueKind() == null ? "" : r.getValueKind().trim().toUpperCase();
        if (k.isEmpty() || k.equals(ModelPeriod.KIND_MODEL)) return ModelPeriod.KIND_MODEL;
        if (k.equals(ModelPeriod.KIND_MUD_LOOSE)) return ModelPeriod.KIND_MUD_LOOSE;
        throw new BadRequestException("Loại giá trị không hợp lệ: " + r.getValueKind() + " (chỉ MO_HINH hoặc BUN_KR)");
    }

    private static String kindLabel(String kind) {
        return ModelPeriod.KIND_MUD_LOOSE.equals(kind) ? "Bùn khối rời" : "Mô hình";
    }

    private static boolean sameKey(ModelPeriodRequest a, ModelPeriodRequest b) {
        if (!a.getCargoTypeId().equals(b.getCargoTypeId())) return false;
        if (!kindOf(a).equals(kindOf(b))) return false;
        Long x = a.getExcavationAreaId();
        Long y = b.getExcavationAreaId();
        return x == null ? y == null : x.equals(y);
    }

    private static boolean overlaps(ModelPeriodRequest a, ModelPeriodRequest b) {
        return !a.getEffectiveFrom().isAfter(b.getEffectiveTo())
                && !a.getEffectiveTo().isBefore(b.getEffectiveFrom());
    }

    private ModelPeriodResponse toResponse(ModelPeriod m) {
        CargoType ct = m.getCargoType();
        ExcavationArea ea = m.getExcavationArea();
        Map<String, java.math.BigDecimal> values = new LinkedHashMap<>();
        m.getValues().forEach(v -> values.put(v.getVehicleKey(), v.getValue()));
        return ModelPeriodResponse.builder()
                .id(m.getId())
                .cargoTypeId(ct.getId())
                .cargoTypeCode(ct.getCode())
                .cargoTypeName(ct.getName())
                .excavationAreaId(ea != null ? ea.getId() : null)
                .excavationAreaName(ea != null ? ea.getName() : ALL_AREAS)
                .effectiveFrom(m.getEffectiveFrom())
                .effectiveTo(m.getEffectiveTo())
                .note(m.getNote())
                .valueKind(m.getValueKind())
                .values(values)
                .createdAt(m.getCreatedAt())
                .updatedAt(m.getUpdatedAt())
                .build();
    }

    private ModelPeriod find(Long id) {
        return repository.findById(id).orElseThrow(
                () -> new ResourceNotFoundException("Không tìm thấy mô hình với id: " + id));
    }
}
