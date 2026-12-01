package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.MatrixCellUpsertRequest;
import com.ecotel.thong_ke_cao_son.model.MatrixAxisEntry;
import com.ecotel.thong_ke_cao_son.model.MatrixCell;
import com.ecotel.thong_ke_cao_son.model.MatrixDefinition;
import com.ecotel.thong_ke_cao_son.repository.MatrixAxisEntryRepository;
import com.ecotel.thong_ke_cao_son.repository.MatrixCellRepository;
import com.ecotel.thong_ke_cao_son.repository.MatrixDefinitionRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Hồi quy: "Data integrity violation" khi lưu Định mức nhiên liệu có Độ dốc TRÙNG — hai dòng cùng khoá dòng sinh hai yêu cầu
 * ghi cùng một ô trong một lượt, INSERT hai lần và vi phạm uk_matrix_cell.
 */
@ExtendWith(MockitoExtension.class)
class MatrixCatalogServiceDuplicateCellsTest {

    @Mock private MatrixDefinitionRepository definitions;
    @Mock private MatrixAxisEntryRepository axes;
    @Mock private MatrixCellRepository cells;

    private static MatrixCellUpsertRequest req(String row, String col, String value) {
        MatrixCellUpsertRequest r = new MatrixCellUpsertRequest();
        r.setRowKey(row);
        r.setColKey(col);
        r.setValue(value == null ? null : new BigDecimal(value));
        return r;
    }

    private static MatrixAxisEntry axis(MatrixAxisEntry.Axis a, String key) {
        MatrixAxisEntry e = new MatrixAxisEntry();
        e.setAxis(a);
        e.setKey(key);
        return e;
    }

    @Test
    @DisplayName("Cùng một ô gửi hai lần trong một lượt → chỉ ghi MỘT lần, lần sau thắng")
    void sameCellTwiceIsWrittenOnceLastWins() {
        MatrixDefinition def = new MatrixDefinition();
        def.setId(155L);
        def.setCode("DMNL");
        when(definitions.findById(155L)).thenReturn(Optional.of(def));
        when(axes.findByDefinitionId(155L)).thenReturn(List.of(axis(MatrixAxisEntry.Axis.ROW, "0"), axis(MatrixAxisEntry.Axis.COL, "HD785-7.BK_0.05")));
        when(cells.findByDefinitionId(155L)).thenReturn(List.of());
        MatrixCatalogService service = new MatrixCatalogService(definitions, axes, cells);

        int affected = service.upsertCells("DMNL", 155L, List.of(req("0", "HD785-7.BK_0.05", "171"), req("0", "HD785-7.BK_0.05", "172")));

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<MatrixCell>> saved = ArgumentCaptor.forClass(List.class);
        verify(cells).saveAll(saved.capture());
        assertThat(saved.getValue()).hasSize(1);
        assertThat(saved.getValue().get(0).getValue()).isEqualByComparingTo("172");
        assertThat(affected).isEqualTo(1);
        verify(cells).deleteAll(anyList());
    }

    @Test
    @DisplayName("Được xoá cả phiên bản CUỐI CÙNG của lưới (trước đây bị chặn)")
    void lastVersionCanBeDeleted() {
        MatrixDefinition def = new MatrixDefinition();
        def.setId(155L);
        def.setCode("DMNL");
        def.setName("Định mức nhiên liệu");
        when(definitions.findById(155L)).thenReturn(Optional.of(def));
        when(definitions.findVersions("DMNL")).thenReturn(List.of(def));
        MatrixCatalogService service = new MatrixCatalogService(definitions, axes, cells);

        service.deleteVersion("DMNL", 155L);

        verify(definitions).delete(def);
    }

    @Test
    @DisplayName("Độ dốc TRÙNG: hai dòng cùng độ dốc có khoá riêng, giữ Cung độ đi kèm và thứ tự")
    void duplicateSlopeRowsKeepOwnKeysAndAux() {
        MatrixDefinition def = new MatrixDefinition();
        def.setId(155L);
        def.setCode("DMNL");
        def.setNumericRowAxis(true);
        when(definitions.findById(155L)).thenReturn(Optional.of(def));
        when(axes.findByDefinitionId(155L)).thenReturn(List.of());
        MatrixCatalogService service = new MatrixCatalogService(definitions, axes, cells);

        service.addAxisEntries("DMNL", 155L, MatrixAxisEntry.Axis.ROW, List.of(rowReq("1000", 1, "9.5"), rowReq("1000#2", 2, "10")));

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<MatrixAxisEntry>> saved = ArgumentCaptor.forClass(List.class);
        verify(axes).saveAll(saved.capture());
        assertThat(saved.getValue()).extracting(MatrixAxisEntry::getKey).containsExactly("1000", "1000#2");
        assertThat(saved.getValue()).extracting(MatrixAxisEntry::getAux).containsExactly("9.5", "10");
        assertThat(saved.getValue()).allSatisfy(e -> assertThat(e.getNumericValue()).isEqualByComparingTo("1000"));
    }

    private static com.ecotel.thong_ke_cao_son.dto.request.MatrixAxisEntryRequest rowReq(String key, int order, String aux) {
        com.ecotel.thong_ke_cao_son.dto.request.MatrixAxisEntryRequest r = new com.ecotel.thong_ke_cao_son.dto.request.MatrixAxisEntryRequest();
        r.setKey(key);
        r.setLabel("1000");
        r.setNumericValue(new BigDecimal("1000"));
        r.setSortOrder(order);
        r.setAux(aux);
        return r;
    }
}
