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

    // type = OTHER: giá trị x/y, ví dụ "1/2", "1/3".
    // type = RODA_2_3: "2/3T" nếu người nhập chọn nhãn 2/3T, null nếu chọn Roda (2026-12-01).
    @Column(name = "load_level_custom_value")
    private String customValue;

    /**
     * Nhãn "2/3T" — chủ dự án 2026-12-01: "Tải trọng > Roda; 2/3T; Khác", "chỉ đổi tên, tính như cũ".
     * Roda và 2/3T đều là RODA_2_3 (hệ số 2/3 + phụ cấp Roda); 2/3T chỉ khác NHÃN nên lưu ở customValue.
     */
    public static final String MARK_2_3T = "2/3T";

    /** Giá trị phụ hợp lệ để lưu cho từng loại mức tải (mọi chỗ ghi LoadLevel dùng chung). */
    public static String customValueFor(LoadLevelType type, String customValue) {
        if (type == LoadLevelType.OTHER) return customValue;
        if (type == LoadLevelType.RODA_2_3 && customValue != null && MARK_2_3T.equalsIgnoreCase(customValue.trim())) {
            return MARK_2_3T;
        }
        return null;
    }

    /** Nhãn hiển thị: Đủ tải / Roda / 2/3T / giá trị x/y (OTHER). */
    public static String label(LoadLevelType type, String customValue) {
        if (type == null) return null;
        return switch (type) {
            case FULL_LOAD -> "Đủ tải";
            case RODA_2_3 -> MARK_2_3T.equals(customValueFor(type, customValue)) ? MARK_2_3T : "Roda";
            case OTHER -> customValue;
        };
    }

    /**
     * Đọc nhãn chữ Roda / "Roda (2/3)" (cũ) / 2/3T → LoadLevel RODA_2_3; không phải thì trả null.
     * "2/3" trần KHÔNG thuộc đây — vẫn là mức Khác (QĐ-25 mục 2: ô số không có phụ cấp Roda).
     */
    public static LoadLevel parseRodaLabel(String raw) {
        String v = raw == null ? "" : raw.trim();
        if (v.equalsIgnoreCase("Roda") || v.equalsIgnoreCase("Roda (2/3)")) {
            return new LoadLevel(LoadLevelType.RODA_2_3, null);
        }
        if (v.replaceAll("\\s+", "").equalsIgnoreCase(MARK_2_3T)) {
            return new LoadLevel(LoadLevelType.RODA_2_3, MARK_2_3T);
        }
        return null;
    }
}