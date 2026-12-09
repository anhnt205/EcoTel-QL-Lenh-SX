package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.ReceivingPointRequest;
import com.ecotel.thong_ke_cao_son.dto.request.UnloadingPointRequest;
import com.ecotel.thong_ke_cao_son.dto.response.ReceivingPointResponse;
import com.ecotel.thong_ke_cao_son.dto.response.UnloadingPointResponse;
import com.ecotel.thong_ke_cao_son.exception.ResourceNotFoundException;
import com.ecotel.thong_ke_cao_son.mapper.ReceivingPointMapperImpl;
import com.ecotel.thong_ke_cao_son.mapper.UnloadingPointMapperImpl;
import com.ecotel.thong_ke_cao_son.model.ImportFloor;
import com.ecotel.thong_ke_cao_son.model.ReceivingPoint;
import com.ecotel.thong_ke_cao_son.model.UnloadingPoint;
import com.ecotel.thong_ke_cao_son.model.WarehouseExportGroup;
import com.ecotel.thong_ke_cao_son.model.WarehouseImportGroup;
import com.ecotel.thong_ke_cao_son.repository.ImportFloorRepository;
import com.ecotel.thong_ke_cao_son.repository.ReceivingPointRepository;
import com.ecotel.thong_ke_cao_son.repository.SeamGroupRepository;
import com.ecotel.thong_ke_cao_son.repository.UnloadingPointRepository;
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
import static org.mockito.Mockito.when;

/**
 * Nơi nhận tải thêm Nhóm kho xuất; Nơi dỡ tải thêm Nhóm kho nhập + Tầng nhập (2026-12-09): lưu theo id, trả id + tên,
 * để trống được, id lạ → 404 — và Nơi nhận tải vẫn giữ Nhóm vỉa cũ.
 */
@ExtendWith(MockitoExtension.class)
class PlaceCatalogRefsTest {

    @Mock private ReceivingPointRepository receivingRepo;
    @Mock private SeamGroupRepository seamGroupRepo;
    @Mock private WarehouseExportGroupRepository exportGroupRepo;
    @Mock private UnloadingPointRepository unloadingRepo;
    @Mock private WarehouseImportGroupRepository importGroupRepo;
    @Mock private ImportFloorRepository floorRepo;

    private ReceivingPointService receiving() {
        return new ReceivingPointService(receivingRepo, new ReceivingPointMapperImpl(), seamGroupRepo, exportGroupRepo);
    }

    private UnloadingPointService unloading() {
        return new UnloadingPointService(unloadingRepo, new UnloadingPointMapperImpl(), importGroupRepo, floorRepo);
    }

    private static <T> T withId(T e, Long id, String name) {
        try {
            e.getClass().getMethod("setId", Long.class).invoke(e, id);
            e.getClass().getMethod("setName", String.class).invoke(e, name);
        } catch (ReflectiveOperationException ex) {
            throw new IllegalStateException(ex);
        }
        return e;
    }

    private static ReceivingPointRequest recvReq(Long exportGroupId) {
        ReceivingPointRequest r = new ReceivingPointRequest();
        r.setCode("NN1");
        r.setName("Nơi nhận 1");
        r.setWarehouseExportGroupId(exportGroupId);
        return r;
    }

    private static UnloadingPointRequest unloadReq(Long groupId, Long floorId) {
        UnloadingPointRequest r = new UnloadingPointRequest();
        r.setCode("ND1");
        r.setName("Nơi dỡ 1");
        r.setWarehouseImportGroupId(groupId);
        r.setImportFloorId(floorId);
        return r;
    }

    @Test
    @DisplayName("Nơi nhận tải: có Nhóm kho xuất → lưu và trả warehouseExportGroupId/Name")
    void receivingWithExportGroup() {
        when(receivingRepo.findByCode("NN1")).thenReturn(Optional.empty());
        when(exportGroupRepo.findById(7L)).thenReturn(Optional.of(withId(new WarehouseExportGroup(), 7L, "Kho X")));
        when(receivingRepo.save(any(ReceivingPoint.class))).thenAnswer(i -> i.getArgument(0));

        ReceivingPointResponse res = receiving().create(recvReq(7L));

        assertThat(res.getWarehouseExportGroupId()).isEqualTo(7L);
        assertThat(res.getWarehouseExportGroupName()).isEqualTo("Kho X");
        assertThat(res.getSeamGroupId()).isNull();
    }

    @Test
    @DisplayName("Nơi nhận tải: để trống Nhóm kho xuất → null; id không tồn tại → 404")
    void receivingEmptyOrUnknown() {
        when(receivingRepo.findByCode("NN1")).thenReturn(Optional.empty());
        when(receivingRepo.save(any(ReceivingPoint.class))).thenAnswer(i -> i.getArgument(0));
        ReceivingPointResponse res = receiving().create(recvReq(null));
        assertThat(res.getWarehouseExportGroupId()).isNull();
        assertThat(res.getWarehouseExportGroupName()).isNull();

        when(exportGroupRepo.findById(99L)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> receiving().create(recvReq(99L)))
                .isInstanceOf(ResourceNotFoundException.class)
                .hasMessage("Không tìm thấy nhóm kho xuất với id: 99");
    }

    @Test
    @DisplayName("Nơi nhận tải: bulk cũng gắn Nhóm kho xuất cho từng dòng")
    void receivingBulk() {
        ReceivingPointRequest a = recvReq(7L);
        ReceivingPointRequest b = recvReq(null);
        b.setCode("NN2");
        when(receivingRepo.findByCode(any())).thenReturn(Optional.empty());
        when(exportGroupRepo.findById(7L)).thenReturn(Optional.of(withId(new WarehouseExportGroup(), 7L, "Kho X")));
        when(receivingRepo.saveAll(any())).thenAnswer(i -> i.getArgument(0));

        List<ReceivingPointResponse> out = receiving().bulkCreate(List.of(a, b));

        assertThat(out).extracting(ReceivingPointResponse::getWarehouseExportGroupName).containsExactly("Kho X", null);
    }

    @Test
    @DisplayName("Nơi dỡ tải: có Nhóm kho nhập + Tầng nhập → lưu và trả id/tên của cả hai")
    void unloadingWithBoth() {
        when(unloadingRepo.findByCode("ND1")).thenReturn(Optional.empty());
        when(importGroupRepo.findById(3L)).thenReturn(Optional.of(withId(new WarehouseImportGroup(), 3L, "Kho N")));
        when(floorRepo.findById(4L)).thenReturn(Optional.of(withId(new ImportFloor(), 4L, "Tầng 4")));
        when(unloadingRepo.save(any(UnloadingPoint.class))).thenAnswer(i -> i.getArgument(0));

        UnloadingPointResponse res = unloading().create(unloadReq(3L, 4L));

        assertThat(res.getWarehouseImportGroupId()).isEqualTo(3L);
        assertThat(res.getWarehouseImportGroupName()).isEqualTo("Kho N");
        assertThat(res.getImportFloorId()).isEqualTo(4L);
        assertThat(res.getImportFloorName()).isEqualTo("Tầng 4");
    }

    @Test
    @DisplayName("Nơi dỡ tải: sửa để trống hai trường → gỡ liên kết; id lạ → 404")
    void unloadingUpdateClearsAndUnknown() {
        UnloadingPoint existing = new UnloadingPoint();
        existing.setWarehouseImportGroup(withId(new WarehouseImportGroup(), 3L, "Kho N"));
        existing.setImportFloor(withId(new ImportFloor(), 4L, "Tầng 4"));
        when(unloadingRepo.findById(1L)).thenReturn(Optional.of(existing));
        when(unloadingRepo.existsByCodeAndIdNot("ND1", 1L)).thenReturn(false);
        when(unloadingRepo.save(any(UnloadingPoint.class))).thenAnswer(i -> i.getArgument(0));

        UnloadingPointResponse res = unloading().update(1L, unloadReq(null, null));
        assertThat(res.getWarehouseImportGroupId()).isNull();
        assertThat(res.getImportFloorId()).isNull();

        when(floorRepo.findById(77L)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> unloading().update(1L, unloadReq(null, 77L)))
                .isInstanceOf(ResourceNotFoundException.class)
                .hasMessage("Không tìm thấy tầng nhập với id: 77");
    }
}
