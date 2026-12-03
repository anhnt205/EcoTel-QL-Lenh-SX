package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.enums.Role;
import com.ecotel.thong_ke_cao_son.model.User;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** 2026-12-03 — "ai nhập thì người đó mới được phép chỉnh sửa" (Vận tải + Khai thác). */
class TripOwnershipTest {

    private static User user(long id, Role role, String code, String name) {
        User u = new User();
        u.setId(id);
        u.setRole(role);
        u.setSalaryCode(code);
        u.setFullName(name);
        u.setUsername("u" + id);
        return u;
    }

    @Test
    void chiNguoiNhapHoacAdminDuocSua() {
        User a = user(1, Role.EMPLOYEE, "5769", "Lê Văn Thắng");
        User b = user(2, Role.MANAGER, "5652", "Ngô Thị Hương");
        User admin = user(3, Role.ADMIN, "0000", "Admin");
        assertThat(TripOwnership.canModify(a, a)).isTrue();
        assertThat(TripOwnership.canModify(a, b)).isFalse();
        assertThat(TripOwnership.canModify(a, admin)).isTrue();
        assertThat(TripOwnership.canModify(a, null)).isFalse();
    }

    @Test
    void chuyenCuChuaGhiNguoiNhapThiAiCungSuaDuoc() {
        assertThat(TripOwnership.canModify(null, user(2, Role.EMPLOYEE, "1", "X"))).isTrue();
        assertThat(TripOwnership.canModify(null, null)).isTrue();
    }

    @Test
    void donViCuaChuyenLaDonViNguoiNhapChuyenCuTheoXe() {
        com.ecotel.thong_ke_cao_son.model.Department vt1 = new com.ecotel.thong_ke_cao_son.model.Department();
        vt1.setId(1L);
        com.ecotel.thong_ke_cao_son.model.Department xe = new com.ecotel.thong_ke_cao_son.model.Department();
        xe.setId(3L);
        User a = user(1, Role.EMPLOYEE, "1234", "A");
        a.setDepartment(vt1);
        assertThat(TripOwnership.scopeDepartmentId(a, xe)).isEqualTo(1L);     // theo người nhập
        assertThat(TripOwnership.scopeDepartmentId(null, xe)).isEqualTo(3L);  // chuyến cũ → đơn vị xe
        assertThat(TripOwnership.scopeDepartmentId(user(2, Role.EMPLOYEE, "1", "B"), xe)).isEqualTo(3L); // người nhập chưa gán đơn vị
        assertThat(TripOwnership.scopeDepartmentId(null, null)).isNull();
    }

    @Test
    void nhanTheLuongTen() {
        assertThat(TripOwnership.label(user(1, Role.EMPLOYEE, "5769", "Lê Văn Thắng"))).isEqualTo("5769 - Lê Văn Thắng");
        assertThat(TripOwnership.label(user(1, Role.EMPLOYEE, null, "Lê Văn Thắng"))).isEqualTo("Lê Văn Thắng");
    }
}
