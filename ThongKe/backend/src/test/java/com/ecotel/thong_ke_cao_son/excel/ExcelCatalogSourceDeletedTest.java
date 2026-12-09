package com.ecotel.thong_ke_cao_son.excel;

import com.ecotel.thong_ke_cao_son.excel.ExcelCatalogDropdowns.Item;
import com.ecotel.thong_ke_cao_son.model.CargoType;
import com.ecotel.thong_ke_cao_son.repository.*;
import com.ecotel.thong_ke_cao_son.service.CatalogDeletionService;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** 2026-12-09: bỏ NK1. / B.TRON.cũ khỏi danh mục (xoá mềm) nhưng file Excel tải xuống vẫn mời chọn. */
class ExcelCatalogSourceDeletedTest {

    @Test
    void deletedCargoTypeIsNotOfferedInExcelDropdown() {
        CargoTypeRepository cargoTypes = mock(CargoTypeRepository.class);
        CargoType kept = cargoType(277L, "NKSXLĐ.");
        CargoType deleted = cargoType(302L, "NK1.");
        when(cargoTypes.findAll()).thenReturn(List.of(kept, deleted));
        CatalogDeletionService deletions = mock(CatalogDeletionService.class);
        when(deletions.deletedIds("cargo_types")).thenReturn(Set.of(302L));

        ExcelCatalogSource source = new ExcelCatalogSource(mock(ShiftRepository.class), mock(UserRepository.class),
                mock(DeviceRepository.class), mock(ExcavationAreaRepository.class), mock(ReceivingPointRepository.class),
                mock(UnloadingPointRepository.class), mock(PickupPointRepository.class), cargoTypes, deletions);

        assertThat(source.cargoTypes()).extracting(Item::code).containsExactly("NKSXLĐ.");
    }

    private static CargoType cargoType(Long id, String code) {
        CargoType c = new CargoType();
        c.setId(id);
        c.setCode(code);
        c.setName("Than vỉa nguyên khai");
        return c;
    }
}
