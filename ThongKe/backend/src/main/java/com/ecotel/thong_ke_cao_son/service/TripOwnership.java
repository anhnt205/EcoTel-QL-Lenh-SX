package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.enums.Role;
import com.ecotel.thong_ke_cao_son.exception.ForbiddenException;
import com.ecotel.thong_ke_cao_son.model.User;
import com.ecotel.thong_ke_cao_son.repository.UserRepository;
import com.ecotel.thong_ke_cao_son.security.AppUserDetails;
import com.ecotel.thong_ke_cao_son.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.Objects;

/**
 * Người nhập chuyến — 2026-12-03 (chủ dự án: "thêm cho tôi cột Người nhập chuyến ở cuối bảng nhé (thẻ lương - Tên)",
 * "ai nhập thì người đó mới được phép chỉnh sửa", "áp dụng cho cả khai thác").
 *
 * <p>Luật sửa/xoá chuyến Vận tải và Khai thác ở màn Nhập liệu:
 * <ul>
 *   <li>chuyến đã ghi người nhập → chỉ người đó hoặc tài khoản ADMIN được sửa/xoá;</li>
 *   <li>chuyến cũ chưa ghi người nhập (trước 2026-12-03) → như trước (ai có quyền sửa đều sửa được).</li>
 * </ul>
 * Màn Đối chiếu cũng áp luật này từ 2026-12-22 (trước đó không áp — Vận tải sửa nhầm chuyến Khai thác). Riêng sửa từ bảng
 * Thống kê sản lượng (phòng Thống kê, quyền Sửa sản lượng) không áp.
 */
@Component
@RequiredArgsConstructor
public class TripOwnership {

    private final UserRepository userRepository;

    /** Tài khoản Thống kê của người đang đăng nhập (tra theo username); null nếu không xác định được. */
    public User currentUser() {
        AppUserDetails u = SecurityUtils.currentUser();
        if (u == null || u.getUsername() == null || u.getUsername().isBlank()) return null;
        return userRepository.findByUsername(u.getUsername()).orElse(null);
    }

    /** Người đang đăng nhập là ADMIN (sửa/xoá chuyến của mọi người). */
    public boolean currentUserIsAdmin() {
        User me = currentUser();
        return me != null && me.getRole() == Role.ADMIN;
    }

    /** Nhãn "thẻ lương - Tên" của người nhập. */
    public static String label(User user) {
        if (user == null) return null;
        String code = user.getSalaryCode() == null ? "" : user.getSalaryCode().trim();
        String name = user.getFullName() == null ? "" : user.getFullName().trim();
        if (code.isEmpty()) return name.isEmpty() ? user.getUsername() : name;
        return name.isEmpty() ? code : code + " - " + name;
    }

    /** Pure rule (dễ test): người {@code me} có được sửa/xoá chuyến do {@code createdBy} nhập không. */
    public static boolean canModify(User createdBy, User me) {
        if (createdBy == null) return true;                 // chuyến cũ chưa ghi người nhập
        if (me == null) return false;
        if (me.getRole() == Role.ADMIN) return true;
        return Objects.equals(me.getId(), createdBy.getId());
    }

    /**
     * Đơn vị "sở hữu" chuyến để lọc XEM — 2026-12-03 (chủ dự án: "lấy theo đơn vị của người nhập nhé, lái xe và người
     * nhập thường thuộc 1 đơn vị"): đơn vị của NGƯỜI NHẬP chuyến; chuyến cũ chưa ghi người nhập (hoặc người nhập chưa gán
     * đơn vị) thì như trước — đơn vị của xe (Vận tải) / máy xúc (Khai thác), truyền qua {@code fallback}.
     */
    public static Long scopeDepartmentId(User createdBy, com.ecotel.thong_ke_cao_son.model.Department fallback) {
        if (createdBy != null && createdBy.getDepartment() != null) return createdBy.getDepartment().getId();
        return fallback != null ? fallback.getId() : null;
    }

    /** Ném 403 nếu người đang đăng nhập không được {@code action} ("sửa"/"xoá") chuyến do {@code createdBy} nhập. */
    public void assertCanModify(User createdBy, String action) {
        if (createdBy == null) return;
        if (!canModify(createdBy, currentUser())) {
            throw new ForbiddenException("Chỉ người nhập chuyến (" + label(createdBy) + ") mới được " + action + " chuyến này.");
        }
    }

    /** Như {@link #assertCanModify} cho nhiều chuyến (người nhập lấy qua {@code creators}). */
    public void assertCanModifyAll(Collection<User> creators, String action) {
        if (creators == null || creators.stream().allMatch(Objects::isNull)) return;
        User me = currentUser();
        for (User c : creators) {
            if (c != null && !canModify(c, me)) {
                throw new ForbiddenException("Chỉ người nhập chuyến (" + label(c) + ") mới được " + action + " chuyến này.");
            }
        }
    }
}
