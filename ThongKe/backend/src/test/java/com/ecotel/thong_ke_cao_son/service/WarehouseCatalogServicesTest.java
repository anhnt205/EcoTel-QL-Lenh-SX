package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.ImportFloorRequest;
import com.ecotel.thong_ke_cao_son.dto.request.WarehouseExportGroupRequest;
import com.ecotel.thong_ke_cao_son.dto.request.WarehouseImportGroupRequest;
import com.ecotel.thong_ke_cao_son.dto.response.ImportFloorResponse;
import com.ecotel.thong_ke_cao_son.dto.response.WarehouseExportGroupResponse;
import com.ecotel.thong_ke_cao_son.dto.response.WarehouseImportGroupResponse;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.exception.ResourceNotFoundException;
import com.ecotel.thong_ke_cao_son.mapper.ImportFloorMapperImpl;
import com.ecotel.thong_ke_cao_son.mapper.WarehouseExportGroupMapperImpl;
import com.ecotel.thong_ke_cao_son.mapper.WarehouseImportGroupMapperImpl;
import com.ecotel.thong_ke_cao_son.model.ImportFloor;
import com.ecotel.thong_ke_cao_son.model.WarehouseExportGroup;
import com.ecotel.thong_ke_cao_son.model.WarehouseImportGroup;
import com.ecotel.thong_ke_cao_son.repository.ImportFloorRepository;
import com.ecotel.thong_ke_cao_son.repository.WarehouseExportGroupRepository;
import com.ecotel.thong_ke_cao_son.repository.WarehouseImportGroupRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Ba danh mục mới (2026-12-09) cùng khuôn Nhóm vỉa: mã duy nhất, báo lỗi tiếng Việt đúng tên danh mục. */
@ExtendWith(MockitoExtension.class)
class WarehouseCatalogServicesTest {

    @Mock private WarehouseExportGroupRepository exportRepo;
    @Mock private WarehouseImportGroupRepository importRepo;
    @Mock private ImportFloorRepository floorRepo;

    private WarehouseExportGroupService exportService() {
        return new WarehouseExportGroupService(exportRepo, new WarehouseExportGroupMapperImpl());
    }

    private WarehouseImportGroupService importService() {
        return new WarehouseImportGroupService(importRepo, new WarehouseImportGroupMapperImpl());
    }

    private ImportFloorService floorService() {
        return new ImportFloorService(floorRepo, new ImportFloorMapperImpl());
    }

    private static WarehouseExportGroupRequest exportReq(String code, String name) {
        WarehouseExportGroupRequest r = new WarehouseExportGroupRequest();
        r.setCode(code);
        r.setName(name);
        r.setNote("ghi chú");
        return r;
    }

    @Test
    @DisplayName("Nhóm kho xuất: tạo mới trả đủ mã/tên/ghi chú")
    void exportCreate() {
        when(exportRepo.findByCode("KX1")).thenReturn(Optional.empty());
        when(exportRepo.save(any(WarehouseExportGroup.class))).thenAnswer(i -> i.getArgument(0));

        WarehouseExportGroupResponse res = exportService().create(exportReq("KX1", "Kho xuất 1"));

        assertThat(res.getCode()).isEqualTo("KX1");
        assertThat(res.getName()).isEqualTo("Kho xuất 1");
        assertThat(res.getNote()).isEqualTo("ghi chú");
    }

    @Test
    @DisplayName("Nhóm kho xuất: trùng mã → lỗi tiếng Việt, không lưu")
    void exportDuplicateCode() {
        when(exportRepo.findByCode("KX1")).thenReturn(Optional.of(new WarehouseExportGroup()));

        assertThatThrownBy(() -> exportService().create(exportReq("KX1", "x")))
                .isInstanceOf(BadRequestException.class)
                .hasMessage("Mã nhóm kho xuất đã tồn tại: KX1");
        verify(exportRepo, never()).save(any());
    }

    @Test
    @DisplayName("Nhóm kho xuất: bulk có mã trùng ngay trong danh sách gửi lên → lỗi")
    void exportBulkDuplicateInList() {
        assertThatThrownBy(() -> exportService().bulkCreate(List.of(exportReq("A", "a"), exportReq("A", "b"))))
                .isInstanceOf(BadRequestException.class)
                .hasMessage("Có mã nhóm kho xuất bị trùng nhau trong danh sách gửi lên");
    }

    @Test
    @DisplayName("Nhóm kho xuất: sửa với mã đã thuộc mục khác → lỗi; id không tồn tại → 404")
    void exportUpdateRules() {
        when(exportRepo.findById(5L)).thenReturn(Optional.of(new WarehouseExportGroup()));
        when(exportRepo.existsByCodeAndIdNot("KX2", 5L)).thenReturn(true);
        when(exportRepo.findById(9L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> exportService().update(5L, exportReq("KX2", "x")))
                .isInstanceOf(BadRequestException.class).hasMessage("Mã nhóm kho xuất đã tồn tại: KX2");
        assertThatThrownBy(() -> exportService().getById(9L))
                .isInstanceOf(ResourceNotFoundException.class)
                .hasMessage("Không tìm thấy nhóm kho xuất với id: 9");
    }

    @Test
    @DisplayName("Nhóm kho nhập: tạo mới + trùng mã báo đúng tên danh mục")
    void importGroup() {
        WarehouseImportGroupRequest req = new WarehouseImportGroupRequest();
        req.setCode("KN1");
        req.setName("Kho nhập 1");
        when(importRepo.findByCode("KN1")).thenReturn(Optional.empty(), Optional.of(new WarehouseImportGroup()));
        when(importRepo.save(any(WarehouseImportGroup.class))).thenAnswer(i -> i.getArgument(0));

        WarehouseImportGroupResponse res = importService().create(req);
        assertThat(res.getCode()).isEqualTo("KN1");
        assertThat(res.getName()).isEqualTo("Kho nhập 1");

        assertThatThrownBy(() -> importService().create(req))
                .isInstanceOf(BadRequestException.class).hasMessage("Mã nhóm kho nhập đã tồn tại: KN1");
        when(importRepo.findById(3L)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> importService().getById(3L))
                .isInstanceOf(ResourceNotFoundException.class)
                .hasMessage("Không tìm thấy nhóm kho nhập với id: 3");
    }

    @Test
    @DisplayName("Tầng nhập: tạo mới + trùng mã + bulk trùng báo đúng tên danh mục")
    void importFloor() {
        ImportFloorRequest req = new ImportFloorRequest();
        req.setCode("T1");
        req.setName("Tầng 1");
        when(floorRepo.findByCode("T1")).thenReturn(Optional.empty(), Optional.of(new ImportFloor()));
        when(floorRepo.save(any(ImportFloor.class))).thenAnswer(i -> i.getArgument(0));

        ImportFloorResponse res = floorService().create(req);
        assertThat(res.getCode()).isEqualTo("T1");
        assertThat(res.getName()).isEqualTo("Tầng 1");

        assertThatThrownBy(() -> floorService().create(req))
                .isInstanceOf(BadRequestException.class).hasMessage("Mã tầng nhập đã tồn tại: T1");
        assertThatThrownBy(() -> floorService().bulkCreate(List.of(req, req)))
                .isInstanceOf(BadRequestException.class)
                .hasMessage("Có mã tầng nhập bị trùng nhau trong danh sách gửi lên");
    }
}
