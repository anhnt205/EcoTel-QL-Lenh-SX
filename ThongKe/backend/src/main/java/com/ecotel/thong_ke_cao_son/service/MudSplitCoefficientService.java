package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.KhaiThacCatalogRequests;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.model.CargoType;
import com.ecotel.thong_ke_cao_son.model.Device;
import com.ecotel.thong_ke_cao_son.model.MudSplitCoefficient;
import com.ecotel.thong_ke_cao_son.repository.CargoTypeRepository;
import com.ecotel.thong_ke_cao_son.repository.DeviceRepository;
import com.ecotel.thong_ke_cao_son.repository.MudSplitCoefficientRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/** Danh mục Hệ số tách bùn theo xe — xem {@link MudSplitCoefficient}. */
@Service
@RequiredArgsConstructor
public class MudSplitCoefficientService extends MonthlyCatalogService<MudSplitCoefficient, KhaiThacCatalogRequests.MudSplit> {

    private final MudSplitCoefficientRepository repository;
    private final DeviceRepository deviceRepository;
    private final CargoTypeRepository cargoTypeRepository;

    /** Dòng hệ số của xe + chủng loại hàng có hiệu lực trong tháng; trống nếu chưa khai. */
    @Transactional(readOnly = true)
    public Optional<MudSplitCoefficient> find(Long vehicleId, Long cargoTypeId, YearMonth month) {
        if (vehicleId == null || cargoTypeId == null) return Optional.empty();
        return repository.findCovering(vehicleId, cargoTypeId, month.atDay(1)).stream().findFirst();
    }

    @Override protected JpaRepository<MudSplitCoefficient, Long> repo() { return repository; }
    @Override protected String noun() { return "hệ số tách bùn"; }
    @Override protected MudSplitCoefficient newEntity() { return new MudSplitCoefficient(); }
    @Override protected Long idOf(MudSplitCoefficient e) { return e.getId(); }
    @Override protected LocalDate fromOf(MudSplitCoefficient e) { return e.getEffectiveFrom(); }
    @Override protected LocalDate toOf(MudSplitCoefficient e) { return e.getEffectiveTo(); }
    @Override protected String noteOf(MudSplitCoefficient e) { return e.getNote(); }
    @Override protected String periodOf(KhaiThacCatalogRequests.MudSplit r) { return r.getPeriod(); }
    @Override protected String keyOf(KhaiThacCatalogRequests.MudSplit r) { return r.getVehicleId() + "|" + r.getCargoTypeId(); }

    @Override
    protected void apply(MudSplitCoefficient e, KhaiThacCatalogRequests.MudSplit r, LocalDate from, LocalDate to, Long selfId) {
        if (r.getMudBlock() == null && r.getMudLoose() == null) {
            throw new BadRequestException("Cần nhập ít nhất một trong hai giá trị Bùn nguyên khối / Bùn khối rời (m3/chuyến)");
        }
        if ((r.getMudBlock() != null && r.getMudBlock().signum() < 0) || (r.getMudLoose() != null && r.getMudLoose().signum() < 0)) {
            throw new BadRequestException("Giá trị m3/chuyến không được âm");
        }
        Device vehicle = require(deviceRepository, r.getVehicleId(), "số xe");
        CargoType cargo = require(cargoTypeRepository, r.getCargoTypeId(), "chủng loại hàng");
        List<MudSplitCoefficient> other = repository.findOverlapping(vehicle.getId(), cargo.getId(), from, to, selfId);
        if (!other.isEmpty()) {
            clash("Xe \"" + vehicle.getCode() + "\" + chủng loại hàng \"" + cargo.getName() + "\"",
                    other.get(0).getEffectiveFrom(), other.get(0).getEffectiveTo(), from, to);
        }
        e.setEffectiveFrom(from);
        e.setEffectiveTo(to);
        e.setVehicle(vehicle);
        e.setCargoType(cargo);
        e.setMudBlock(r.getMudBlock());
        e.setMudLoose(r.getMudLoose());
        e.setNote(r.getNote());
    }

    @Override
    protected void fill(Map<String, Object> out, MudSplitCoefficient e) {
        out.put("vehicleId", e.getVehicle() != null ? e.getVehicle().getId() : null);
        out.put("vehicleName", e.getVehicle() != null ? e.getVehicle().getCode() : null);
        out.put("cargoTypeId", e.getCargoType() != null ? e.getCargoType().getId() : null);
        out.put("cargoTypeName", e.getCargoType() != null ? e.getCargoType().getName() : null);
        out.put("mudBlock", e.getMudBlock());
        out.put("mudLoose", e.getMudLoose());
    }
}
