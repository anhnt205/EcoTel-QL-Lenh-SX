package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.response.MatrixGridResponse;
import com.ecotel.thong_ke_cao_son.exception.ResourceNotFoundException;
import com.ecotel.thong_ke_cao_son.model.MatrixDefinition;
import com.ecotel.thong_ke_cao_son.repository.MatrixAxisEntryRepository;
import com.ecotel.thong_ke_cao_son.repository.MatrixCellRepository;
import com.ecotel.thong_ke_cao_son.repository.MatrixDefinitionRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Hồi quy: lưu "Thêm mới Định mức nhiên liệu" báo "Không tìm thấy lưới danh mục: DMNL" khi CSDL chưa có phiên bản lưới nào.
 * Phiên bản ĐẦU TIÊN phải dựng được từ khai báo mặc định của lưới.
 */
@ExtendWith(MockitoExtension.class)
class MatrixCatalogServiceFirstVersionTest {

    @Mock private MatrixDefinitionRepository definitions;
    @Mock private MatrixAxisEntryRepository axes;
    @Mock private MatrixCellRepository cells;

    @Test
    @DisplayName("Chưa có phiên bản nào của DMNL → tạo phiên bản đầu tiên từ khai báo mặc định")
    void createsFirstVersionFromDefaults() {
        when(definitions.findVersions("DMNL")).thenReturn(List.of());
        when(definitions.save(any(MatrixDefinition.class))).thenAnswer(inv -> {
            MatrixDefinition d = inv.getArgument(0);
            if (d.getId() == null) d.setId(7L);
            return d;
        });
        MatrixCatalogService service = new MatrixCatalogService(definitions, axes, cells);

        MatrixGridResponse grid = service.createVersion("DMNL", null, LocalDate.of(2026, 1, 1), LocalDate.of(2026, 12, 31), null, "Định mức nhiên liệu năm 2026", true);

        assertThat(grid.getCode()).isEqualTo("DMNL");
        assertThat(grid.getName()).isEqualTo("Định mức nhiên liệu");
        assertThat(grid.isNumericRowAxis()).isTrue();
        assertThat(grid.getEffectiveFrom()).isEqualTo(LocalDate.of(2026, 1, 1));
        // nguồn mặc định chưa lưu → không có trục/ô nào để sao chép
        verify(cells, never()).findByDefinitionId(null);
    }

    @Test
    @DisplayName("Mã lưới lạ, chưa có phiên bản → vẫn báo không tìm thấy")
    void unknownCodeStillNotFound() {
        when(definitions.findVersions("KHONG_CO")).thenReturn(List.of());
        MatrixCatalogService service = new MatrixCatalogService(definitions, axes, cells);

        assertThatThrownBy(() -> service.createVersion("KHONG_CO", null, LocalDate.of(2026, 1, 1), null, null, null, false))
                .isInstanceOf(ResourceNotFoundException.class);
    }
}
