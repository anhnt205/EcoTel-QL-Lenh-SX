package com.ecotel.thong_ke_cao_son.excel;

import java.util.List;
import java.util.Optional;
import java.util.function.Function;

/**
 * Tra mục danh mục từ chữ trong file nhập (2026-12-08, chủ dự án: "bạn phải tra theo mã chứ, mã là duy nhất. tất cả danh mục nhập
 * liệu luôn tra theo mã. tên mang tính hiển thị cho dễ nhớ"): MÃ trước; TÊN chỉ khi đúng MỘT mục mang tên đó. Trước đây tra
 * {@code findByName} — hai mục trùng tên (vd ĐĐLT.VIA / SPNT_UOT.VIA cùng "Đất đá lẫn than vỉa") thì lỗi hoặc lấy nhầm.
 *
 * <p>2026-12-20: mã đúng từng chữ thì lấy ngay; không có thì thử KHÔNG PHÂN BIỆT HOA/THƯỜNG, nhận khi chỉ đúng một mục
 * (file ghi {@code s4822}, danh mục là {@code S4822}). Hai mục chỉ khác hoa/thường thì coi như không tìm thấy, không đoán.
 */
public final class CatalogLookup {

    private CatalogLookup() {
    }

    /** Chỉ theo mã (thiết bị): đúng từng chữ, rồi không phân biệt hoa/thường nếu duy nhất. */
    public static <T> Optional<T> byCode(String value, Function<String, Optional<T>> byCode,
                                         Function<String, List<T>> allByCodeIgnoreCase) {
        if (value == null || value.isBlank()) return Optional.empty();
        String v = value.trim();
        Optional<T> hit = byCode.apply(v);
        if (hit.isPresent()) return hit;
        List<T> loose = allByCodeIgnoreCase.apply(v);
        return loose.size() == 1 ? Optional.of(loose.get(0)) : Optional.empty();
    }

    public static <T> Optional<T> byCodeThenName(String value, Function<String, Optional<T>> byCode,
                                                 Function<String, List<T>> allByName) {
        return byCodeThenName(value, byCode, v -> List.of(), allByName);
    }

    public static <T> Optional<T> byCodeThenName(String value, Function<String, Optional<T>> byCode,
                                                 Function<String, List<T>> allByCodeIgnoreCase,
                                                 Function<String, List<T>> allByName) {
        if (value == null || value.isBlank()) return Optional.empty();
        String v = value.trim();
        Optional<T> hit = byCode(v, byCode, allByCodeIgnoreCase);
        if (hit.isPresent()) return hit;
        List<T> named = allByName.apply(v);
        return named.size() == 1 ? Optional.of(named.get(0)) : Optional.empty();
    }
}
