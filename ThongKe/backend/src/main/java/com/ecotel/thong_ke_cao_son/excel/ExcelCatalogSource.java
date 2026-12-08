package com.ecotel.thong_ke_cao_son.excel;

import com.ecotel.thong_ke_cao_son.enums.DeviceGroup;
import com.ecotel.thong_ke_cao_son.excel.ExcelCatalogDropdowns.Item;
import com.ecotel.thong_ke_cao_son.model.Device;
import com.ecotel.thong_ke_cao_son.repository.*;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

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
        return devices(deviceRepository.search(null, null, DeviceGroup.XE, null, Pageable.unpaged()).getContent());
    }

    @Transactional(readOnly = true)
    public List<Item> excavators() {
        return devices(deviceRepository.search(null, "Máy xúc", DeviceGroup.MAY, null, Pageable.unpaged()).getContent());
    }

    @Transactional(readOnly = true)
    public List<Item> excavationAreas() {
        return excavationAreaRepository.findAll().stream().map(x -> new Item(x.getCode(), x.getName())).toList();
    }

    @Transactional(readOnly = true)
    public List<Item> receivingPoints() {
        return receivingPointRepository.findAll().stream().map(x -> new Item(x.getCode(), x.getName())).toList();
    }

    @Transactional(readOnly = true)
    public List<Item> unloadingPoints() {
        return unloadingPointRepository.findAll().stream().map(x -> new Item(x.getCode(), x.getName())).toList();
    }

    @Transactional(readOnly = true)
    public List<Item> pickupPoints() {
        return pickupPointRepository.findAll().stream().map(x -> new Item(x.getCode(), x.getName())).toList();
    }

    @Transactional(readOnly = true)
    public List<Item> cargoTypes() {
        return cargoTypeRepository.findAll().stream().map(x -> new Item(x.getCode(), x.getName())).toList();
    }

    private static List<Item> devices(List<Device> list) {
        return list.stream().map(d -> new Item(d.getCode(), d.getName())).toList();
    }
}
