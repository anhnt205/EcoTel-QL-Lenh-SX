package com.ecotel.thong_ke_cao_son.enums;

import java.util.Arrays;
import java.util.Optional;

/**
 * Loại Nhập liệu phân xưởng (2026-12-09): Sàng tuyển tiêu thụ, Khoan, Cơ khí cầu đường — dùng chung bảng {@code dept_entries}.
 * {@code slug} = đoạn đường dẫn API (/api/dept-entries/{slug}); {@code resource} = tên quyền chức năng (PermissionResources).
 */
public enum DeptEntryKind {
    SANG_TUYEN("sang-tuyen", "entry-sang-tuyen"),
    KHOAN("khoan", "entry-khoan"),
    CO_KHI("co-khi", "entry-co-khi");

    private final String slug;
    private final String resource;

    DeptEntryKind(String slug, String resource) {
        this.slug = slug;
        this.resource = resource;
    }

    public String slug() {
        return slug;
    }

    public String resource() {
        return resource;
    }

    public static Optional<DeptEntryKind> fromSlug(String slug) {
        return Arrays.stream(values()).filter(k -> k.slug.equals(slug)).findFirst();
    }
}
