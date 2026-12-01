package com.ecotel.thong_ke_cao_son.service;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.jdbc.core.JdbcTemplate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** Xoá mềm danh mục (2026-11-30): chỉ áp cho bảng danh mục hợp lệ, không bao giờ cho các bảng nghiệp vụ / đồng bộ ngoài. */
@ExtendWith(MockitoExtension.class)
class CatalogDeletionServiceTest {

    @Mock private JdbcTemplate jdbc;

    @Test
    @DisplayName("Đường dẫn danh mục → tên bảng (kebab → snake), chỉ khi bảng có cột id")
    void mapsSegmentToTable() {
        when(jdbc.queryForObject(any(String.class), eq(Boolean.class), eq("unloading_points"))).thenReturn(true);
        assertThat(new CatalogDeletionService(jdbc).tableFor("unloading-points")).contains("unloading_points");
    }

    @Test
    @DisplayName("Bảng loại trừ (người dùng, ca, thiết bị, phiếu, kỳ báo cáo…) và tên lạ → không áp, không chạm CSDL")
    void excludedOrUnsafe() {
        CatalogDeletionService s = new CatalogDeletionService(jdbc);
        assertThat(s.tableFor("users")).isEmpty();
        assertThat(s.tableFor("shifts")).isEmpty();
        assertThat(s.tableFor("devices")).isEmpty();
        assertThat(s.tableFor("excavation-reports")).isEmpty();
        assertThat(s.tableFor("report-periods")).isEmpty();
        assertThat(s.tableFor("x; drop table users")).isEmpty();
        verifyNoInteractions(jdbc);
    }
}
