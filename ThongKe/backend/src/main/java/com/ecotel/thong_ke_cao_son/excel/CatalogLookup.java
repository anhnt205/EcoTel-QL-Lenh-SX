package com.ecotel.thong_ke_cao_son.excel;

import java.util.List;
import java.util.Optional;
import java.util.function.Function;

/**
 * Tra mục danh mục từ chữ trong file nhập (2026-12-08, chủ dự án: "bạn phải tra theo mã chứ, mã là duy nhất. tất cả danh mục nhập
 * liệu luôn tra theo mã. tên mang tính hiển thị cho dễ nhớ"): MÃ trước; TÊN chỉ khi đúng MỘT mục mang tên đó. Trước đây tra
 * {@code findByName} — hai mục trùng tên (vd ĐĐLT.VIA / SPNT_UOT.VIA cùng "Đất đá lẫn than vỉa") thì lỗi hoặc lấy nhầm.
 */
public final class CatalogLookup {

    private CatalogLookup() {
    }

    public static <T> Optional<T> byCodeThenName(String value, Function<String, Optional<T>> byCode,
                                                 Function<String, List<T>> allByName) {
        if (value == null || value.isBlank()) return Optional.empty();
        String v = value.trim();
        Optional<T> hit = byCode.apply(v);
        if (hit.isPresent()) return hit;
        List<T> named = allByName.apply(v);
        return named.size() == 1 ? Optional.of(named.get(0)) : Optional.empty();
    }
}
