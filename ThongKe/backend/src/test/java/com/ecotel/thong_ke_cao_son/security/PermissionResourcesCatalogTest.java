package com.ecotel.thong_ke_cao_son.security;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class PermissionResourcesCatalogTest {

    @Test
    @DisplayName("danh sách quyền có 3 danh mục mới và không trùng tên")
    void newCatalogsRegistered() {
        assertThat(PermissionResources.ALL)
                .contains("warehouse-export-groups", "warehouse-import-groups", "import-floors")
                .doesNotHaveDuplicates();
    }
}
