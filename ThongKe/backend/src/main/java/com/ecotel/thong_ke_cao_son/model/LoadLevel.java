package com.ecotel.thong_ke_cao_son.model;

import com.ecotel.thong_ke_cao_son.enums.LoadLevelType;
import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import lombok.Getter;
import lombok.Setter;
import lombok.NoArgsConstructor;
import lombok.AllArgsConstructor;

@Embeddable
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class LoadLevel {

    @Enumerated(EnumType.STRING)
    @Column(name = "load_level_type", nullable = false)
    private LoadLevelType type = LoadLevelType.FULL_LOAD;

    // type = OTHER: giá trị x/y, ví dụ "1/2", "1/3". Các loại khác: null.
    // (2026-12-01 → 12-03 RODA_2_3 từng lưu "2/3T" để tách nhãn; nay đã gộp — giá trị đó nếu còn thì bỏ qua.)
    @Column(name = "load_level_custom_value")
    private String customValue;

    /** Chữ "2/3T" — từ 2026-12-03 chỉ còn là một cách GHI khác của Roda khi đọc Excel/dán, không lưu riêng. */
    public static final String MARK_2_3T = "2/3T";

    /**
     * Nhãn duy nhất của mức RODA_2_3 — chủ dự án 2026-12-03: "bỏ chữ tải trọng, chuyển thành Roda(2/3T); Khác, trong đó
     * có 3 option: Đủ tải, Roda(2/3T), Khác, chọn mặc định là Đủ tải". 2026-12-28: tên hiện là "Roda" ("sửa option Roda 2/3 > Roda").
     * Tính như cũ (hệ số 2/3 + phụ cấp Roda).
     */
    public static final String RODA_LABEL = "Roda";

    /** Giá trị phụ hợp lệ để lưu cho từng loại mức tải (mọi chỗ ghi LoadLevel dùng chung): chỉ OTHER có x/y. */
    public static String customValueFor(LoadLevelType type, String customValue) {
        return type == LoadLevelType.OTHER ? customValue : null;
    }

    /** Nhãn hiển thị: Đủ tải / Roda / giá trị x/y (OTHER). */
    public static String label(LoadLevelType type, String customValue) {
        if (type == null) return null;
        return switch (type) {
            case FULL_LOAD -> "Đủ tải";
            case RODA_2_3 -> RODA_LABEL;
            case OTHER -> customValue;
        };
    }

    /**
     * Đọc chữ Roda(2/3T) / Roda / 2/3T / "Roda (2/3)" (cũ) → LoadLevel RODA_2_3; không phải thì trả null.
     * "2/3" trần KHÔNG thuộc đây — vẫn là mức Khác (QĐ-25 mục 2: ô số không có phụ cấp Roda).
     */
    public static LoadLevel parseRodaLabel(String raw) {
        String v = raw == null ? "" : raw.replaceAll("\\s+", "").toLowerCase();
        if (v.equals("roda") || v.equals("roda(2/3)") || v.equals("roda(2/3t)") || v.equals("2/3t")) {
            return new LoadLevel(LoadLevelType.RODA_2_3, null);
        }
        return null;
    }
}