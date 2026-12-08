package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.exception.ForbiddenException;
import com.ecotel.thong_ke_cao_son.model.Department;
import com.ecotel.thong_ke_cao_son.model.User;
import com.ecotel.thong_ke_cao_son.security.AppUserDetails;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** 2026-12-08: Phạm vi dữ liệu — Dữ liệu của chính người dùng / Đơn vị của người dùng / Toàn bộ, theo từng loại dữ liệu. */
class DataScopeTest {

    private static Department dept(long id) {
        Department d = new Department();
        d.setId(id);
        return d;
    }

    private static User user(long id, long deptId) {
        User u = new User();
        u.setId(id);
        u.setDepartment(dept(deptId));
        return u;
    }

    private static AppUserDetails login(String scope, Long dept, Long localUser) {
        return AppUserDetails.builder().fullDataScope(true).departmentId(dept).localUserId(localUser)
                .dataScopes(Map.of(DataScope.TRANSPORT, scope)).build();
    }

    @Test
    @DisplayName("Của tôi: chỉ chuyến chính mình nhập, kể cả người cùng đơn vị cũng không")
    void own() {
        DataScope s = DataScope.of(DataScope.TRANSPORT, login("own", 1L, 10L));
        assertThat(s.allows(user(10, 1), null)).isTrue();
        assertThat(s.allows(user(11, 1), null)).isFalse();
        assertThat(s.allows(null, dept(1))).isFalse(); // chuyến cũ chưa ghi người nhập
        assertThat(s.creatorFilter()).isEqualTo(10L);
        assertThat(s.departmentFilter()).isNull();
    }

    @Test
    @DisplayName("Đơn vị: chuyến người cùng đơn vị nhập; chuyến cũ chưa ghi người nhập theo đơn vị của xe")
    void unit() {
        DataScope s = DataScope.of(DataScope.TRANSPORT, login("unit", 1L, 10L));
        assertThat(s.allows(user(11, 1), null)).isTrue();
        assertThat(s.allows(user(12, 2), null)).isFalse();
        assertThat(s.allows(null, dept(1))).isTrue();
        assertThat(s.departmentFilter()).isEqualTo(1L);
    }

    @Test
    @DisplayName("Toàn bộ: thấy mọi chuyến; loại dữ liệu không cấu hình → Toàn bộ (giữ hành vi cũ)")
    void all() {
        AppUserDetails u = login("all", 1L, 10L);
        assertThat(DataScope.of(DataScope.TRANSPORT, u).allows(user(12, 2), null)).isTrue();
        assertThat(DataScope.of(DataScope.EXCAVATION, u).isAll()).isTrue();
    }

    @Test
    @DisplayName("Fail-closed: 'đơn vị' mà chưa gán đơn vị, 'của tôi' mà không có tài khoản Thống kê → 403")
    void failClosed() {
        assertThatThrownBy(() -> DataScope.of(DataScope.TRANSPORT, login("unit", null, 10L))).isInstanceOf(ForbiddenException.class);
        assertThatThrownBy(() -> DataScope.of(DataScope.TRANSPORT, login("own", 1L, null))).isInstanceOf(ForbiddenException.class);
        // đăng nhập cục bộ không "thấy toàn bộ" thì không rộng hơn đơn vị
        AppUserDetails local = AppUserDetails.builder().fullDataScope(false).departmentId(3L)
                .dataScopes(Map.of(DataScope.TRANSPORT, "all")).build();
        assertThat(DataScope.of(DataScope.TRANSPORT, local).level()).isEqualTo(DataScope.Level.UNIT);
    }
}
