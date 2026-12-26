package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.KhaiThacCatalogRequests;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.model.ExcavatorProductivity;
import com.ecotel.thong_ke_cao_son.model.ExcavatorType;
import com.ecotel.thong_ke_cao_son.repository.ExcavatorProductivityRepository;
import com.ecotel.thong_ke_cao_son.repository.ExcavatorTypeRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** Danh mục Năng suất xúc (966): năng suất + đơn giá theo hạng máy A/B/C, Gầu xúc theo chủng loại máy xúc, không chồng lấn thời gian. */
class ExcavatorProductivityServiceTest {

    private ExcavatorProductivityRepository repo;
    private ExcavatorTypeRepository types;
    private ExcavatorProductivityService svc;
    private ExcavatorType pc850;

    @BeforeEach
    void setUp() {
        repo = mock(ExcavatorProductivityRepository.class);
        types = mock(ExcavatorTypeRepository.class);
        svc = new ExcavatorProductivityService(repo, types);
        pc850 = new ExcavatorType();
        pc850.setId(7L);
        pc850.setCode("PC850");
        pc850.setName("KomatsuPC850");
        pc850.setBucketCapacity(new BigDecimal("3.4"));
        when(types.findById(7L)).thenReturn(Optional.of(pc850));
        when(repo.findOverlapping(eq(7L), any(), any(), any())).thenReturn(List.of());
        when(repo.save(any(ExcavatorProductivity.class))).thenAnswer(i -> i.getArgument(0));
    }

    private KhaiThacCatalogRequests.ExcavatorProductivityReq req() {
        var r = new KhaiThacCatalogRequests.ExcavatorProductivityReq();
        r.setPeriod("01/2026 - 12/2026");
        r.setExcavatorTypeId(7L);
        r.setProductivityA(new BigDecimal("1100"));
        r.setProductivityB(new BigDecimal("1000"));
        r.setProductivityC(new BigDecimal("900"));
        r.setPriceB(new BigDecimal("215.8"));
        r.setPriceC(new BigDecimal("237.3"));
        return r;
    }

    @Test
    void luuNangSuatVaDonGiaTheoHangMay_GauXucLayTheoChungLoaiMayXuc() {
        Map<String, Object> out = svc.create(req());
        assertEquals("PC850", out.get("excavatorTypeName")); // đọc theo mã, không theo tên
        assertEquals(new BigDecimal("3.4"), out.get("bucketCapacity"));
        assertEquals(new BigDecimal("1100"), out.get("productivityA"));
        assertEquals(new BigDecimal("900"), out.get("productivityC"));
        assertEquals(new BigDecimal("215.8"), out.get("priceB"));
        assertEquals(null, out.get("priceA")); // hạng A chưa có đơn giá (ô trống như Excel)
        assertEquals("01/2026 - 12/2026", out.get("period"));
    }

    @Test
    void khongChoGiaTriAm() {
        var r = req();
        r.setPriceC(new BigDecimal("-1"));
        assertThrows(BadRequestException.class, () -> svc.create(r));
    }

    @Test
    void cungChungLoaiMayXucKhongChongLanThoiGian() {
        var other = new ExcavatorProductivity();
        other.setEffectiveFrom(LocalDate.of(2026, 6, 1));
        other.setEffectiveTo(LocalDate.of(2026, 12, 1));
        when(repo.findOverlapping(eq(7L), any(), any(), any())).thenReturn(List.of(other));
        assertThrows(BadRequestException.class, () -> svc.create(req()));
    }

    // 2026-12-27 (chủ dự án: "search đọc dữ liệu ấy"): tìm kiếm khớp cả CHỮ (mã chủng loại máy xúc, ghi chú) lẫn SỐ (gầu xúc, năng suất, đơn giá)
    @Test
    void timKiemKhopMaVaSoTrongBang() {
        var e = new ExcavatorProductivity();
        e.setId(99L);
        e.setEffectiveFrom(LocalDate.of(2026, 1, 1));
        e.setEffectiveTo(LocalDate.of(2026, 12, 1));
        e.setExcavatorType(pc850);
        e.setBucketCapacity(pc850.getBucketCapacity());
        e.setProductivityB(new BigDecimal("1000"));
        e.setPriceC(new BigDecimal("237.30"));
        e.setNote("PC850 xuc than");
        when(repo.findAll()).thenReturn(List.of(e));
        var page = org.springframework.data.domain.PageRequest.of(0, 10);
        assertEquals(1, svc.getAll("pc850", page).getContent().size()); // theo mã
        assertEquals(1, svc.getAll("237.3", page).getContent().size()); // theo đơn giá (số)
        assertEquals(1, svc.getAll("3.4", page).getContent().size()); // theo gầu xúc (số)
        assertEquals(1, svc.getAll("1000", page).getContent().size()); // theo năng suất (số)
        assertEquals(0, svc.getAll("99", page).getContent().size()); // id nội bộ không được tìm
        assertEquals(0, svc.getAll("khong-co", page).getContent().size());
    }
}
