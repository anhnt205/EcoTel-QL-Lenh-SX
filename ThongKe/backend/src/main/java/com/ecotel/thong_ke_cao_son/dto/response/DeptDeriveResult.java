package com.ecotel.thong_ke_cao_son.dto.response;

import java.math.BigDecimal;
import java.util.List;

/** Các cột suy luận của một dòng Sàng tuyển (null = chưa tính được, lý do ở {@code warnings}). */
public record DeptDeriveResult(
        BigDecimal model,
        BigDecimal densityQa,
        BigDecimal densityNoQa,
        BigDecimal totalM3,
        BigDecimal totalTonQa,
        List<String> warnings) {

    public static DeptDeriveResult empty() {
        return new DeptDeriveResult(null, null, null, null, null, List.of());
    }
}
