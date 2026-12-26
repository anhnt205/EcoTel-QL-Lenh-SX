package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.KhaiThacCatalogRequests;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.model.ExcavatorProductivity;
import com.ecotel.thong_ke_cao_son.model.ExcavatorType;
import com.ecotel.thong_ke_cao_son.repository.ExcavatorProductivityRepository;
import com.ecotel.thong_ke_cao_son.repository.ExcavatorTypeRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/** Danh mục Năng suất xúc (966) — xem {@link ExcavatorProductivity}. */
@Service
@RequiredArgsConstructor
public class ExcavatorProductivityService extends MonthlyCatalogService<ExcavatorProductivity, KhaiThacCatalogRequests.ExcavatorProductivityReq> {

    private final ExcavatorProductivityRepository repository;
    private final ExcavatorTypeRepository excavatorTypeRepository;

    @Override protected JpaRepository<ExcavatorProductivity, Long> repo() { return repository; }
    @Override protected String noun() { return "năng suất xúc"; }
    @Override protected ExcavatorProductivity newEntity() { return new ExcavatorProductivity(); }
    @Override protected Long idOf(ExcavatorProductivity e) { return e.getId(); }
    @Override protected LocalDate fromOf(ExcavatorProductivity e) { return e.getEffectiveFrom(); }
    @Override protected LocalDate toOf(ExcavatorProductivity e) { return e.getEffectiveTo(); }
    @Override protected String noteOf(ExcavatorProductivity e) { return e.getNote(); }
    @Override protected String periodOf(KhaiThacCatalogRequests.ExcavatorProductivityReq r) { return r.getPeriod(); }
    @Override protected String keyOf(KhaiThacCatalogRequests.ExcavatorProductivityReq r) { return String.valueOf(r.getExcavatorTypeId()); }

    @Override
    protected void apply(ExcavatorProductivity e, KhaiThacCatalogRequests.ExcavatorProductivityReq r, LocalDate from, LocalDate to, Long selfId) {
        for (BigDecimal v : new BigDecimal[]{r.getProductivityA(), r.getProductivityB(), r.getProductivityC(), r.getPriceA(), r.getPriceB(), r.getPriceC()}) {
            if (v != null && v.signum() < 0) throw new BadRequestException("Năng suất và đơn giá không được âm");
        }
        ExcavatorType type = require(excavatorTypeRepository, r.getExcavatorTypeId(), "chủng loại máy xúc");
        List<ExcavatorProductivity> other = repository.findOverlapping(type.getId(), from, to, selfId);
        if (!other.isEmpty()) {
            clash("Chủng loại máy xúc \"" + type.getName() + "\"", other.get(0).getEffectiveFrom(), other.get(0).getEffectiveTo(), from, to);
        }
        e.setEffectiveFrom(from);
        e.setEffectiveTo(to);
        e.setExcavatorType(type);
        e.setBucketCapacity(type.getBucketCapacity()); // Gầu xúc luôn theo chủng loại máy xúc
        e.setProductivityA(r.getProductivityA());
        e.setProductivityB(r.getProductivityB());
        e.setProductivityC(r.getProductivityC());
        e.setPriceA(r.getPriceA());
        e.setPriceB(r.getPriceB());
        e.setPriceC(r.getPriceC());
        e.setNote(r.getNote());
    }

    @Override
    protected void fill(Map<String, Object> out, ExcavatorProductivity e) {
        ExcavatorType t = e.getExcavatorType();
        out.put("excavatorTypeId", t != null ? t.getId() : null);
        // bảng hiển thị cột tham chiếu theo khoá "…Name"; chủ dự án 2026-12-27: Chủng loại máy xúc đọc theo MÃ
        out.put("excavatorTypeName", t != null ? t.getCode() : null);
        out.put("bucketCapacity", t != null ? t.getBucketCapacity() : e.getBucketCapacity());
        out.put("productivityA", e.getProductivityA());
        out.put("productivityB", e.getProductivityB());
        out.put("productivityC", e.getProductivityC());
        out.put("priceA", e.getPriceA());
        out.put("priceB", e.getPriceB());
        out.put("priceC", e.getPriceC());
    }
}
