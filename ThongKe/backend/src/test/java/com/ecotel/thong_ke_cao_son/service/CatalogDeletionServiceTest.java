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
import static org.mockito.ArgumentMatchers.startsWith;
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

    @Test
    @DisplayName("Xoá mềm GIỮ NGUYÊN mã/tên (chỗ đang dùng hiện y như cũ) — chỉ ghi truy vết (2026-12-05)")
    void softDeleteKeepsCodeAndName() {
        lenient().when(jdbc.queryForObject(startsWith("select count(*) from vehicle_types"), eq(Integer.class), eq(255L))).thenReturn(1);
        lenient().when(jdbc.queryForObject(startsWith("select count(*) from catalog_deletions"), eq(Integer.class), any(), any())).thenReturn(0);
        lenient().when(jdbc.queryForObject(startsWith("select exists"), eq(Boolean.class), any(), any())).thenReturn(true);
        lenient().when(jdbc.queryForObject(startsWith("select data_type"), eq(String.class), any(), any())).thenReturn("character varying");
        lenient().when(jdbc.queryForObject(startsWith("select code"), eq(String.class), eq(255L))).thenReturn("HM-400");
        lenient().when(jdbc.queryForObject(startsWith("select name"), eq(String.class), eq(255L))).thenReturn("HM-400");

        assertThat(new CatalogDeletionService(jdbc).softDelete("vehicle_types", 255L)).isTrue();

        var updates = mockingDetails(jdbc).getInvocations().stream()
                .filter(i -> i.getMethod().getName().equals("update"))
                .map(i -> String.valueOf(i.getArguments()[0]).trim().toLowerCase())
                .toList();
        assertThat(updates).hasSize(1);
        assertThat(updates.get(0)).startsWith("insert into catalog_deletions");
    }
}
