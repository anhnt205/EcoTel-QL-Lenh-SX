package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.KhaiThacCatalogRequests;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.model.CargoType;
import com.ecotel.thong_ke_cao_son.model.DdltCoefficient;
import com.ecotel.thong_ke_cao_son.repository.CargoTypeRepository;
import com.ecotel.thong_ke_cao_son.repository.DdltCoefficientRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/** Danh mục Hệ số tấn DDLT — xem {@link DdltCoefficient}. */
@Service
@RequiredArgsConstructor
public class DdltCoefficientService extends MonthlyCatalogService<DdltCoefficient, KhaiThacCatalogRequests.Ddlt> {

    private final DdltCoefficientRepository repository;
    private final CargoTypeRepository cargoTypeRepository;

    @Transactional(readOnly = true)
    public Optional<DdltCoefficient> find(Long cargoTypeId, YearMonth month) {
        if (cargoTypeId == null) return Optional.empty();
        return repository.findCovering(cargoTypeId, month.atDay(1)).stream().findFirst();
    }

    @Override protected JpaRepository<DdltCoefficient, Long> repo() { return repository; }
    @Override protected String noun() { return "hệ số tấn DDLT"; }
    @Override protected DdltCoefficient newEntity() { return new DdltCoefficient(); }
    @Override protected Long idOf(DdltCoefficient e) { return e.getId(); }
    @Override protected LocalDate fromOf(DdltCoefficient e) { return e.getEffectiveFrom(); }
    @Override protected LocalDate toOf(DdltCoefficient e) { return e.getEffectiveTo(); }
    @Override protected String noteOf(DdltCoefficient e) { return e.getNote(); }
    @Override protected String periodOf(KhaiThacCatalogRequests.Ddlt r) { return r.getPeriod(); }
    @Override protected String keyOf(KhaiThacCatalogRequests.Ddlt r) { return String.valueOf(r.getCargoTypeId()); }

    @Override
    protected void apply(DdltCoefficient e, KhaiThacCatalogRequests.Ddlt r, LocalDate from, LocalDate to, Long selfId) {
        if (r.getTonFactor().signum() < 0 || r.getSurveyTonFactor().signum() < 0) {
            throw new BadRequestException("Hệ số không được âm");
        }
        CargoType cargo = require(cargoTypeRepository, r.getCargoTypeId(), "chủng loại hàng");
        List<DdltCoefficient> other = repository.findOverlapping(cargo.getId(), from, to, selfId);
        if (!other.isEmpty()) {
            clash("Chủng loại hàng \"" + cargo.getName() + "\"", other.get(0).getEffectiveFrom(), other.get(0).getEffectiveTo(), from, to);
        }
        e.setEffectiveFrom(from);
        e.setEffectiveTo(to);
        e.setCargoType(cargo);
        e.setTonFactor(r.getTonFactor());
        e.setSurveyTonFactor(r.getSurveyTonFactor());
        e.setNote(r.getNote());
    }

    @Override
    protected void fill(Map<String, Object> out, DdltCoefficient e) {
        out.put("cargoTypeId", e.getCargoType() != null ? e.getCargoType().getId() : null);
        out.put("cargoTypeName", e.getCargoType() != null ? e.getCargoType().getName() : null);
        out.put("tonFactor", e.getTonFactor());
        out.put("surveyTonFactor", e.getSurveyTonFactor());
    }
}
