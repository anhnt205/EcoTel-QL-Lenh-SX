package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.exception.ResourceNotFoundException;
import com.ecotel.thong_ke_cao_son.model.ReportVersion;
import com.ecotel.thong_ke_cao_son.repository.ReportVersionRepository;
import org.junit.jupiter.api.Test;

import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** Phiên bản báo cáo: Ver.NN nhảy theo thứ tự tạo trong từng tháng; bản mới cũng ghi chữ vào bản hiện hành của tháng. */
class ReportVersionServiceTest {

    private final ReportVersionRepository repo = mock(ReportVersionRepository.class);
    private final ReportDocumentService documents = mock(ReportDocumentService.class);
    private final ReportVersionService service = new ReportVersionService(repo, documents);

    @Test
    void banMoiLaSoLonNhatCongMot() {
        when(repo.maxVersion("bang-tai", "2026-12")).thenReturn(2);
        var d = service.create("bang-tai", "2026-12", Map.of("title", "A"), Map.of("rows", 1), "An");
        assertEquals(3, d.version());
        assertEquals("2026-12", d.period());
        verify(documents).save("bang-tai", "2026-12", Map.of("title", "A"), "An");
    }

    @Test
    void thangChuaCoBanThiLaVer1() {
        when(repo.maxVersion("bang-tai", "2027-01")).thenReturn(0);
        assertEquals(1, service.create("bang-tai", "2027-01", null, null, null).version());
    }

    @Test
    void suaGiuNguyenSoPhienBanVaXoaBanKhongCoThi404() {
        ReportVersion v = new ReportVersion();
        v.setId(9L);
        v.setReportKey("bang-tai");
        v.setPeriod("2026-12");
        v.setVersion(2);
        when(repo.findByIdAndReportKey(9L, "bang-tai")).thenReturn(Optional.of(v));
        var d = service.update("bang-tai", 9L, Map.of("title", "B"), null, "An");
        assertEquals(2, d.version());
        assertEquals("B", d.data().get("title"));
        assertNotNull(d.updatedAt());
        when(repo.findByIdAndReportKey(404L, "bang-tai")).thenReturn(Optional.empty());
        assertThrows(ResourceNotFoundException.class, () -> service.delete("bang-tai", 404L));
        verify(repo, never()).delete(any());
    }

    @Test
    void noiDungTrungMotPhienBanDaCoThiKhongTaoThem() {
        ReportVersion old = new ReportVersion();
        old.setId(3L);
        old.setReportKey("bang-tai");
        old.setPeriod("2026-12");
        old.setVersion(1);
        // đã lưu qua jsonb: số nguyên và số thực khác kiểu nhưng cùng giá trị
        old.setData(Map.of("title", "A", "extra", " "));
        old.setSnapshot(Map.of("rows", java.util.List.of(Map.of("m3", 10.0, "area", "VIA 10"))));
        when(repo.findByReportKeyAndPeriodOrderByVersionDesc("bang-tai", "2026-12")).thenReturn(java.util.List.of(old));
        var d = service.create("bang-tai", "2026-12", Map.of("title", "A "),
                Map.of("rows", java.util.List.of(Map.of("area", "VIA 10", "m3", 10))), "An");
        assertTrue(d.duplicate());
        assertEquals(1, d.version());
        assertEquals(3L, d.id());
        verify(repo, never()).save(any());
        verifyNoInteractions(documents);
    }

    @Test
    void khacMotConSoThiVanTaoBanMoi() {
        ReportVersion old = new ReportVersion();
        old.setPeriod("2026-12");
        old.setVersion(1);
        old.setData(Map.of("title", "A"));
        old.setSnapshot(Map.of("m3", 10));
        when(repo.findByReportKeyAndPeriodOrderByVersionDesc("bang-tai", "2026-12")).thenReturn(java.util.List.of(old));
        when(repo.maxVersion("bang-tai", "2026-12")).thenReturn(1);
        var d = service.create("bang-tai", "2026-12", Map.of("title", "A"), Map.of("m3", 11), "An");
        assertFalse(d.duplicate());
        assertEquals(2, d.version());
    }
}
