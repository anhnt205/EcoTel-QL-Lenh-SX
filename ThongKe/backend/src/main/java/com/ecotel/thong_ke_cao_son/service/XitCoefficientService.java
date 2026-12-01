package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.KhaiThacCatalogRequests;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.model.UnloadingPoint;
import com.ecotel.thong_ke_cao_son.model.XitCoefficient;
import com.ecotel.thong_ke_cao_son.repository.UnloadingPointRepository;
import com.ecotel.thong_ke_cao_son.repository.XitCoefficientRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;

/** Danh mục Hệ số xít — xem {@link XitCoefficient}. */
@Service
@RequiredArgsConstructor
public class XitCoefficientService extends MonthlyCatalogService<XitCoefficient, KhaiThacCatalogRequests.Xit> {

    private final XitCoefficientRepository repository;
    private final UnloadingPointRepository unloadingPointRepository;

    /** Hệ số xít của nơi chuyển đến trong tháng; trống = nơi này không phải sàng tuyển có xít (cột ST1/ST2 = 0). */
    @Transactional(readOnly = true)
    public Optional<XitCoefficient> find(Long unloadingPointId, YearMonth month) {
        if (unloadingPointId == null) return Optional.empty();
        return repository.findCovering(unloadingPointId, month.atDay(1)).stream().findFirst();
    }

    /** Xít (tấn) ÷ Than xít (tấn), 10 chữ số thập phân. */
    public static BigDecimal ratioOf(XitCoefficient c) {
        return c.getXitTon().divide(c.getCoalXitTon(), 10, RoundingMode.HALF_UP);
    }

    @Override protected JpaRepository<XitCoefficient, Long> repo() { return repository; }
    @Override protected String noun() { return "hệ số xít"; }
    @Override protected XitCoefficient newEntity() { return new XitCoefficient(); }
    @Override protected Long idOf(XitCoefficient e) { return e.getId(); }
    @Override protected LocalDate fromOf(XitCoefficient e) { return e.getEffectiveFrom(); }
    @Override protected LocalDate toOf(XitCoefficient e) { return e.getEffectiveTo(); }
    @Override protected String noteOf(XitCoefficient e) { return e.getNote(); }
    @Override protected String periodOf(KhaiThacCatalogRequests.Xit r) { return r.getPeriod(); }
    @Override protected String keyOf(KhaiThacCatalogRequests.Xit r) { return String.valueOf(r.getUnloadingPointId()); }

    @Override
    protected void apply(XitCoefficient e, KhaiThacCatalogRequests.Xit r, LocalDate from, LocalDate to, Long selfId) {
        String slot = r.getSlot() == null ? "" : r.getSlot().trim().toUpperCase(Locale.ROOT);
        if (!slot.equals("ST1") && !slot.equals("ST2")) {
            throw new BadRequestException("Cột phải là ST1 hoặc ST2");
        }
        if (r.getCoalXitTon().signum() <= 0) {
            throw new BadRequestException("Than xít (tấn) phải lớn hơn 0 (dùng làm mẫu số)");
        }
        if (r.getXitTon().signum() < 0) {
            throw new BadRequestException("Xít (tấn) không được âm");
        }
        UnloadingPoint point = require(unloadingPointRepository, r.getUnloadingPointId(), "nơi chuyển đến");
        List<XitCoefficient> other = repository.findOverlapping(point.getId(), from, to, selfId);
        if (!other.isEmpty()) {
            clash("Nơi chuyển đến \"" + point.getName() + "\"", other.get(0).getEffectiveFrom(), other.get(0).getEffectiveTo(), from, to);
        }
        e.setEffectiveFrom(from);
        e.setEffectiveTo(to);
        e.setUnloadingPoint(point);
        e.setSlot(slot);
        e.setXitTon(r.getXitTon());
        e.setCoalXitTon(r.getCoalXitTon());
        e.setNote(r.getNote());
    }

    @Override
    protected void fill(Map<String, Object> out, XitCoefficient e) {
        out.put("unloadingPointId", e.getUnloadingPoint() != null ? e.getUnloadingPoint().getId() : null);
        out.put("unloadingPointName", e.getUnloadingPoint() != null ? e.getUnloadingPoint().getName() : null);
        out.put("slot", e.getSlot());
        out.put("xitTon", e.getXitTon());
        out.put("coalXitTon", e.getCoalXitTon());
        out.put("ratio", ratioOf(e).setScale(6, RoundingMode.HALF_UP));
    }
}
