package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.DeptEntryRequest;
import com.ecotel.thong_ke_cao_son.dto.response.BulkDeleteResponse;
import com.ecotel.thong_ke_cao_son.dto.response.DeptEntryResponse;
import com.ecotel.thong_ke_cao_son.enums.DeptEntryKind;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.exception.ResourceNotFoundException;
import com.ecotel.thong_ke_cao_son.model.DeptEntry;
import com.ecotel.thong_ke_cao_son.model.Shift;
import com.ecotel.thong_ke_cao_son.model.User;
import com.ecotel.thong_ke_cao_son.repository.DeptEntryGridRepository;
import com.ecotel.thong_ke_cao_son.repository.DeptEntryRepository;
import com.ecotel.thong_ke_cao_son.repository.ShiftRepository;
import com.ecotel.thong_ke_cao_son.service.grid.GridEngine;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.*;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** Nhập liệu phân xưởng: kiểm tra đầu vào, kiểu (kind) của dòng, hình dạng trang trả về, cắt giá trị lọc. */
class DeptEntryServiceTest {

    private final DeptEntryRepository repo = mock(DeptEntryRepository.class);
    private final DeptEntryGridRepository grid = mock(DeptEntryGridRepository.class);
    private final ShiftRepository shifts = mock(ShiftRepository.class);
    private final TripOwnership owner = mock(TripOwnership.class);
    private final DeptEntryService service = new DeptEntryService(repo, grid, shifts, owner);

    private static DeptEntryRequest req(LocalDate d, Long shiftId, String note, Map<String, Object> data) {
        DeptEntryRequest r = new DeptEntryRequest();
        r.setReportDate(d);
        r.setShiftId(shiftId);
        r.setNote(note);
        r.setData(data);
        return r;
    }

    private static GridEngine.Request range() {
        return new GridEngine.Request(LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 31), null, null, null, null, null, null, null, null, null, 0, 15, null);
    }

    @BeforeEach
    void stubs() {
        User me = new User();
        me.setId(7L);
        me.setSalaryCode("1234");
        me.setFullName("Nguyễn A");
        when(owner.currentUser()).thenReturn(me);
    }

    @Test
    void bulkCreateSavesAllInOneCallWithKindAndCreator() {
        Shift s2 = new Shift();
        s2.setId(5L);
        s2.setName(2);
        when(shifts.findAllById(any())).thenReturn(List.of(s2));
        List<DeptEntryResponse> out = service.bulkCreate(DeptEntryKind.KHOAN, List.of(
                req(LocalDate.of(2026, 12, 9), 5L, " ghi chú ", Map.of("so_gio", 7.50, "dat", true)),
                req(LocalDate.of(2026, 12, 9), null, null, null)));
        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<DeptEntry>> cap = ArgumentCaptor.forClass(List.class);
        verify(repo, times(1)).saveAll(cap.capture());
        verify(repo, times(1)).flush();
        assertThat(cap.getValue()).hasSize(2).allSatisfy(e -> {
            assertThat(e.getKind()).isEqualTo(DeptEntryKind.KHOAN);
            assertThat(e.getCreatedById()).isEqualTo(7L);
            assertThat(e.getCreatedByName()).isEqualTo("1234 - Nguyễn A");
        });
        assertThat(cap.getValue().get(0).getData().get("so_gio")).isEqualTo(new BigDecimal("7.5"));
        assertThat(cap.getValue().get(1).getData()).isEmpty();
        assertThat(out.get(0).getKind()).isEqualTo("KHOAN");
        assertThat(out.get(0).getShiftName()).isEqualTo(2);
        assertThat(out.get(1).getShiftId()).isNull();
    }

    @Test
    void bulkCreateRejectsBadInputBeforeSavingAnything() {
        LocalDate d = LocalDate.of(2026, 12, 9);
        assertThatThrownBy(() -> service.bulkCreate(DeptEntryKind.KHOAN, List.of())).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> service.bulkCreate(DeptEntryKind.KHOAN, null)).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> service.bulkCreate(DeptEntryKind.KHOAN, List.of(req(null, null, null, null)))).isInstanceOf(BadRequestException.class);
        // ca không tồn tại
        when(shifts.findAllById(any())).thenReturn(List.of());
        assertThatThrownBy(() -> service.bulkCreate(DeptEntryKind.KHOAN, List.of(req(d, 99L, null, null)))).isInstanceOf(BadRequestException.class)
                .hasMessageContaining("99");
        // một dòng hỏng trong lô → cả lô bị từ chối, chưa lưu gì
        assertThatThrownBy(() -> service.bulkCreate(DeptEntryKind.KHOAN, List.of(req(d, null, null, null), req(d, null, null, Map.of("bad key", 1)))))
                .isInstanceOf(BadRequestException.class);
        // quá nhiều dòng một lần
        List<DeptEntryRequest> many = IntStream.range(0, 1001).mapToObj(i -> req(d, null, null, null)).toList();
        assertThatThrownBy(() -> service.bulkCreate(DeptEntryKind.KHOAN, many)).isInstanceOf(BadRequestException.class);
        verify(repo, never()).saveAll(any());
    }

    @Test
    void creatorNameFallsBackToTokenWhenNoLocalAccount() {
        when(owner.currentUser()).thenReturn(null);
        assertThat(DeptEntryService.creatorName(null)).isNull(); // không có người đăng nhập
        service.bulkCreate(DeptEntryKind.CO_KHI, List.of(req(LocalDate.of(2026, 12, 9), null, null, null)));
        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<DeptEntry>> cap = ArgumentCaptor.forClass(List.class);
        verify(repo).saveAll(cap.capture());
        assertThat(cap.getValue().get(0).getCreatedById()).isNull();
    }

    @Test
    void getAndUpdateOnlyReachRowsOfTheSameKind() {
        when(repo.findByIdAndKind(3L, DeptEntryKind.KHOAN)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.get(DeptEntryKind.KHOAN, 3L)).isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.update(DeptEntryKind.KHOAN, 3L, req(LocalDate.of(2026, 12, 9), null, null, null)))
                .isInstanceOf(ResourceNotFoundException.class);

        DeptEntry e = new DeptEntry();
        e.setId(4L);
        e.setKind(DeptEntryKind.SANG_TUYEN);
        e.setReportDate(LocalDate.of(2026, 12, 1));
        e.setData(new LinkedHashMap<>(Map.of("cu", "x")));
        e.setCreatedByName("Người nhập");
        when(repo.findByIdAndKind(4L, DeptEntryKind.SANG_TUYEN)).thenReturn(Optional.of(e));
        DeptEntryResponse r = service.update(DeptEntryKind.SANG_TUYEN, 4L, req(LocalDate.of(2026, 12, 2), null, "mới", Map.of("moi", "y")));
        assertThat(r.getReportDate()).isEqualTo(LocalDate.of(2026, 12, 2));
        assertThat(r.getData()).containsOnlyKeys("moi"); // thay HẲN data, không trộn với cũ
        assertThat(r.getCreatedByName()).isEqualTo("Người nhập"); // người nhập giữ nguyên
        assertThat(r.getKind()).isEqualTo("SANG_TUYEN");
    }

    @Test
    void bulkDeleteScopedToKindAndDeduplicated() {
        when(repo.deleteByKindAndIds(eq(DeptEntryKind.KHOAN), any())).thenReturn(2);
        BulkDeleteResponse r = service.bulkDelete(DeptEntryKind.KHOAN, Arrays.asList(1L, 2L, 2L, null, 9L));
        assertThat(r.getRequestedCount()).isEqualTo(3);
        assertThat(r.getDeletedCount()).isEqualTo(2);
        verify(repo).deleteByKindAndIds(DeptEntryKind.KHOAN, new LinkedHashSet<>(List.of(1L, 2L, 9L)));
        assertThatThrownBy(() -> service.bulkDelete(DeptEntryKind.KHOAN, List.of())).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> service.bulkDelete(DeptEntryKind.KHOAN, Collections.singletonList(null))).isInstanceOf(BadRequestException.class);
        List<Long> many = IntStream.rangeClosed(1, 5001).mapToObj(Long::valueOf).toList();
        assertThatThrownBy(() -> service.bulkDelete(DeptEntryKind.KHOAN, many)).isInstanceOf(BadRequestException.class);
    }

    @Test
    void gridReturnsCellsAndReportsInTransportGridShape() {
        when(grid.count(eq(DeptEntryKind.KHOAN), any())).thenReturn(31L);
        when(grid.page(eq(DeptEntryKind.KHOAN), any())).thenReturn(List.of(new DeptEntryGridRepository.RawRow(
                12L, LocalDate.of(2026, 12, 9), 5L, 2, "ghi chú", "{\"so_gio\": 7.50, \"dat\": true}", "1234 - A", null, null)));
        GridEngine.Page p = service.grid(DeptEntryKind.KHOAN, range());
        assertThat(p.total()).isEqualTo(31);
        assertThat(p.page()).isZero();
        assertThat(p.size()).isEqualTo(15);
        assertThat(p.rows()).hasSize(1);
        GridEngine.RowOut row = p.rows().get(0);
        assertThat(row.id()).isEqualTo("e_12");
        assertThat(row.reportId()).isEqualTo(12L);
        assertThat(row.tripId()).isNull();
        assertThat(row.canModify()).isTrue();
        assertThat(row.cells()).containsEntry("year", "2026").containsEntry("month", "12").containsEntry("day", "9")
                .containsEntry("shift", "2").containsEntry("note", "ghi chú").containsEntry("so_gio", "7.5").containsEntry("dat", "Có");
        assertThat(p.reports()).hasSize(1);
        DeptEntryResponse rep = (DeptEntryResponse) p.reports().get(0);
        assertThat(rep.getId()).isEqualTo(12L);
        assertThat(rep.getKind()).isEqualTo("KHOAN");
        assertThat(rep.getShiftId()).isEqualTo(5L);
        assertThat(rep.getData().get("dat")).isEqualTo(true);
    }

    @Test
    void gridPastTheEndDoesNotQueryPage() {
        when(grid.count(eq(DeptEntryKind.KHOAN), any())).thenReturn(10L);
        GridEngine.Request far = new GridEngine.Request(LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 31), null, null, null, null, null, null, null, null, null, 5, 15, null);
        GridEngine.Page p = service.grid(DeptEntryKind.KHOAN, far);
        assertThat(p.rows()).isEmpty();
        assertThat(p.total()).isEqualTo(10);
        verify(grid, never()).page(any(), any());
    }

    @Test
    void valuesSortedNaturallyAndTruncatedAtLimit() {
        when(grid.values(eq(DeptEntryKind.KHOAN), any(), eq("a"))).thenReturn(List.of("10", "2", "", "1"));
        GridEngine.Values v = service.values(DeptEntryKind.KHOAN, new GridEngine.Request(LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 31),
                null, null, null, null, null, null, null, null, null, 0, 15, "a"));
        assertThat(v.values()).containsExactly("", "1", "2", "10");
        assertThat(v.truncated()).isFalse();

        List<String> many = IntStream.rangeClosed(1, 501).mapToObj(String::valueOf).toList();
        when(grid.values(eq(DeptEntryKind.KHOAN), any(), eq("b"))).thenReturn(many);
        GridEngine.Values cut = service.values(DeptEntryKind.KHOAN, new GridEngine.Request(LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 31),
                null, null, null, null, null, null, null, null, null, 0, 15, "b"));
        assertThat(cut.values()).hasSize(500);
        assertThat(cut.truncated()).isTrue();
    }
}
