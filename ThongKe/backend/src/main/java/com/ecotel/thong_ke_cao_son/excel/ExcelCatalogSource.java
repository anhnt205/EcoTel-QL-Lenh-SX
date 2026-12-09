package com.ecotel.thong_ke_cao_son.excel;

import com.ecotel.thong_ke_cao_son.enums.DeviceGroup;
import com.ecotel.thong_ke_cao_son.excel.ExcelCatalogDropdowns.Item;
import com.ecotel.thong_ke_cao_son.model.Device;
import com.ecotel.thong_ke_cao_son.repository.*;
import com.ecotel.thong_ke_cao_son.service.CatalogDeletionService;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Set;
import java.util.function.Function;

/**
 * Danh mục cho các sheet + ô chọn của file Excel tải xuống ({@link ExcelCatalogDropdowns}) — đúng các danh sách ô chọn ở form
 * Nhập liệu: xe = thiết bị nhóm XE, máy xúc = nhóm MÁY chủng loại "Máy xúc" (như masterDataService ở giao diện).
 */
@Component
@RequiredArgsConstructor
public class ExcelCatalogSource {

    private final ShiftRepository shiftRepository;
    private final UserRepository userRepository;
    private final DeviceRepository deviceRepository;
    private final ExcavationAreaRepository excavationAreaRepository;
    private final ReceivingPointRepository receivingPointRepository;
    private final UnloadingPointRepository unloadingPointRepository;
    private final PickupPointRepository pickupPointRepository;
    private final CargoTypeRepository cargoTypeRepository;
    private final CatalogDeletionService deletions;

    @Transactional(readOnly = true)
    public List<Item> shifts() {
        return shiftRepository.findAll().stream().map(s -> new Item(s.getName(), "Ca " + s.getName())).toList();
    }

    /** Người có Số thẻ lương (đang hoạt động). */
    @Transactional(readOnly = true)
    public List<Item> employees() {
        return userRepository.findAll().stream()
                .filter(u -> u.getSalaryCode() != null && !u.getSalaryCode().isBlank() && !Boolean.FALSE.equals(u.getActive()))
                .map(u -> new Item(u.getSalaryCode().trim(), u.getFullName()))
                .toList();
    }

    @Transactional(readOnly = true)
    public List<Item> vehicles() {
        return vehicleItems(deviceRepository.search(null, null, DeviceGroup.XE, null, Pageable.unpaged()).getContent());
    }

    @Transactional(readOnly = true)
    public List<Item> excavators() {
        return excavatorItems(deviceRepository.search(null, "Máy xúc", DeviceGroup.MAY, null, Pageable.unpaged()).getContent());
    }

    @Transactional(readOnly = true)
    public List<Item> excavationAreas() {
        return alive("excavation_areas", excavationAreaRepository.findAll(), x -> x.getId()).stream().map(x -> new Item(x.getCode(), x.getName(), List.of(com.ecotel.thong_ke_cao_son.service.production.ProductionKeys.areaGroup(x.getAreaGroup(), x.getCode())))).toList();
    }

    @Transactional(readOnly = true)
    public List<Item> receivingPoints() {
        return alive("receiving_points", receivingPointRepository.findAll(), x -> x.getId()).stream().map(x -> new Item(x.getCode(), x.getName(), List.of(x.getSeamGroup() != null ? nz(x.getSeamGroup().getCode()) : ""))).toList();
    }

    @Transactional(readOnly = true)
    public List<Item> unloadingPoints() {
        return alive("unloading_points", unloadingPointRepository.findAll(), x -> x.getId()).stream().map(x -> new Item(x.getCode(), x.getName())).toList();
    }

    @Transactional(readOnly = true)
    public List<Item> pickupPoints() {
        return alive("pickup_points", pickupPointRepository.findAll(), x -> x.getId()).stream().map(x -> new Item(x.getCode(), x.getName())).toList();
    }

    @Transactional(readOnly = true)
    public List<Item> cargoTypes() {
        return alive("cargo_types", cargoTypeRepository.findAll(), x -> x.getId()).stream().map(x -> new Item(x.getCode(), x.getName(), List.of(
                x.getCargoGroup() != null ? nz(x.getCargoGroup().getName()) : "",
                switch (String.valueOf(com.ecotel.thong_ke_cao_son.service.ExcavationTripMetricsService.kindOfCargo(x))) {
                    case "THAN" -> "Than";
                    case "DAT" -> "Đất";
                    default -> "";
                }))).toList();
    }

    /** Bỏ mục đã xoá khỏi danh mục (xoá mềm): ô chọn trong file Excel không được mời chọn lại. */
    private <T> List<T> alive(String table, List<T> all, Function<T, Long> id) {
        Set<Long> hidden = deletions.deletedIds(table);
        return all.stream().filter(x -> !hidden.contains(id.apply(x))).toList();
    }

    private static String nz(String s) {
        return s == null ? "" : s;
    }

    /** Xe: cột phụ = ĐVQL xe (mã đơn vị), Chủng loại xe (mã) — như bảng trên màn hình. */
    private static List<Item> vehicleItems(List<Device> list) {
        return list.stream().map(d -> new Item(d.getCode(), d.getName(), List.of(
                d.getDepartment() != null ? nz(d.getDepartment().getCode()) : "",
                d.getVehicleType() != null ? nz(d.getVehicleType().getCode()) : ""))).toList();
    }

    /** Máy xúc: cột phụ = ĐVQL máy (mã đơn vị). */
    private static List<Item> excavatorItems(List<Device> list) {
        return list.stream().map(d -> new Item(d.getCode(), d.getName(), List.of(
                d.getDepartment() != null ? nz(d.getDepartment().getCode()) : ""))).toList();
    }
}
