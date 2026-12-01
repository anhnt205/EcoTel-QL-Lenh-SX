package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.KhaiThacCatalogRequests;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.model.Device;
import com.ecotel.thong_ke_cao_son.model.ShiftNorm;
import com.ecotel.thong_ke_cao_son.repository.DeviceRepository;
import com.ecotel.thong_ke_cao_son.repository.ShiftNormRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/** Danh mục Định mức ca theo máy xúc — xem {@link ShiftNorm}. */
@Service
@RequiredArgsConstructor
public class ShiftNormService extends MonthlyCatalogService<ShiftNorm, KhaiThacCatalogRequests.ShiftNormReq> {

    private final ShiftNormRepository repository;
    private final DeviceRepository deviceRepository;

    @Transactional(readOnly = true)
    public Optional<BigDecimal> normFor(Long excavatorId, YearMonth month) {
        if (excavatorId == null) return Optional.empty();
        return repository.findCovering(excavatorId, month.atDay(1)).stream().findFirst().map(ShiftNorm::getNorm);
    }

    @Override protected JpaRepository<ShiftNorm, Long> repo() { return repository; }
    @Override protected String noun() { return "định mức ca"; }
    @Override protected ShiftNorm newEntity() { return new ShiftNorm(); }
    @Override protected Long idOf(ShiftNorm e) { return e.getId(); }
    @Override protected LocalDate fromOf(ShiftNorm e) { return e.getEffectiveFrom(); }
    @Override protected LocalDate toOf(ShiftNorm e) { return e.getEffectiveTo(); }
    @Override protected String noteOf(ShiftNorm e) { return e.getNote(); }
    @Override protected String periodOf(KhaiThacCatalogRequests.ShiftNormReq r) { return r.getPeriod(); }
    @Override protected String keyOf(KhaiThacCatalogRequests.ShiftNormReq r) { return String.valueOf(r.getExcavatorId()); }

    @Override
    protected void apply(ShiftNorm e, KhaiThacCatalogRequests.ShiftNormReq r, LocalDate from, LocalDate to, Long selfId) {
        if (r.getNorm().signum() < 0) {
            throw new BadRequestException("Định mức ca không được âm");
        }
        Device excavator = require(deviceRepository, r.getExcavatorId(), "máy xúc");
        List<ShiftNorm> other = repository.findOverlapping(excavator.getId(), from, to, selfId);
        if (!other.isEmpty()) {
            clash("Máy xúc \"" + excavator.getCode() + "\"", other.get(0).getEffectiveFrom(), other.get(0).getEffectiveTo(), from, to);
        }
        e.setEffectiveFrom(from);
        e.setEffectiveTo(to);
        e.setExcavator(excavator);
        e.setNorm(r.getNorm());
        e.setNote(r.getNote());
    }

    @Override
    protected void fill(Map<String, Object> out, ShiftNorm e) {
        out.put("excavatorId", e.getExcavator() != null ? e.getExcavator().getId() : null);
        out.put("excavatorName", e.getExcavator() != null ? e.getExcavator().getCode() : null);
        out.put("norm", e.getNorm());
    }
}
