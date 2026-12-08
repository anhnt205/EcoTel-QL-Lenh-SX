package com.ecotel.thong_ke_cao_son.security;

import com.ecotel.thong_ke_cao_son.enums.PermissionAction;
import com.ecotel.thong_ke_cao_son.permission.PermissionDto;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;

@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class AppUserDetails implements UserDetails {
    private String userId;
    private String username;
    private String fullName;
    private Long companyId;
    private String app;
    private Map<String, PermissionDto> permissions; // key: "nhan-su/nhan-vien"

    /** Đơn vị (Phòng ban) của tài khoản — null nếu chưa gán. Xem {@code Department.fullDataScope}. */
    private Long departmentId;
    /** true = bỏ qua lọc dữ liệu theo đơn vị (đơn vị kiểu Thống kê). */
    private Boolean fullDataScope;
    /**
     * true = chỉ XEM dữ liệu do mình / người cùng đơn vị nhập (tài khoản vai trò Nhân viên ở Điều phối — chủ dự án 2026-12-08:
     * "account phân quyền nhân viên thì chỉ nhìn được dữ liệu mình nhập/người trong đơn vị mình nhập thôi"). Chỉ thu hẹp phần
     * XEM; phần NHẬP vẫn theo {@link #fullDataScope} ("cho phép nhập tự do", 2026-12-01) và luật "ai nhập người đó sửa".
     */
    private Boolean ownUnitView;
    /**
     * Phạm vi XEM theo resource (2026-12-08, chủ dự án: "phân quyền thêm mục Phạm vi dữ liệu gồm option: Dữ liệu của chính
     * người dùng, Đơn vị của người dùng, Toàn bộ … cho từng module"): {@code "transport-reports" -> "own"|"unit"|"all"}.
     * Do Điều phối cấp theo cấu hình Phân quyền (claim {@code dataScopes}). Thiếu resource → theo {@link #ownUnitView}.
     */
    private Map<String, String> dataScopes;
    /** Id tài khoản Thống kê của người đăng nhập (tra theo username) — cần cho phạm vi "own". */
    private Long localUserId;

    public boolean hasFullDataScope() {
        return Boolean.TRUE.equals(fullDataScope);
    }

    /**
     * Phạm vi XEM dữ liệu của {@code resource}: "own" (chuyến mình nhập), "unit" (chuyến người cùng đơn vị nhập) hoặc "all".
     * Tài khoản không có {@link #fullDataScope} không bao giờ rộng hơn "unit" (đăng nhập cục bộ, đơn vị không "thấy toàn bộ").
     * Giá trị lạ → "unit" (an toàn).
     */
    public String viewScope(String resource) {
        String s = dataScopes == null ? null : dataScopes.get(resource);
        if (s == null) s = Boolean.TRUE.equals(ownUnitView) ? "unit" : "all";
        if (!"own".equals(s) && !"unit".equals(s) && !"all".equals(s)) s = "unit";
        if (!hasFullDataScope() && "all".equals(s)) return "unit";
        return s;
    }

    /**
     * Có được truy cập dữ liệu gắn với đơn vị {@code targetDepartmentId}
     * không.
     *
     * <p>Từ Quality Gate lượt 3 của Codex (2026-09-10) — sửa lại quyết định
     * SAI ở lượt trước: {@code targetDepartmentId == null} (thiết bị CHƯA
     * gán đơn vị) KHÔNG còn tự động cho phép. Lượt trước lý luận "không thể
     * lọc theo phạm vi không tồn tại" nhưng đó là lỗ hổng thật — CSDL brownfield
     * này phần lớn thiết bị/dữ liệu cũ chưa từng gán đơn vị, nên mọi tài
     * khoản scoped (không full-scope) vẫn đọc/sửa được HẦU HẾT dữ liệu hệ
     * thống qua đúng "khe hở" targetDepartmentId=null này — vô hiệu hoá gần
     * hết mục đích của tính năng phân quyền theo đơn vị. Giờ CHỈ tài khoản
     * full-scope (Thống kê/Admin) mới thấy được dữ liệu chưa gán đơn vị —
     * coi như "cách ly" (quarantine) cho tới khi đơn vị chủ quản thật của
     * thiết bị/dữ liệu đó được gán (việc backfill dữ liệu cũ là quyết định
     * nghiệp vụ của chủ dự án, ngoài phạm vi sửa code — không đoán bừa thiết
     * bị nào thuộc đơn vị nào).
     */
    public boolean canAccessDepartment(Long targetDepartmentId) {
        return hasFullDataScope()
                || (departmentId != null && departmentId.equals(targetDepartmentId));
    }

    public boolean hasPermission(String resource, String action) {
        PermissionDto perm = permissions.get(resource);
        if (perm == null) return false;
        return switch (action) {
            case "r" -> perm.isR();
            case "c" -> perm.isC();
            case "u" -> perm.isU();
            case "d" -> perm.isD();
            case "a" -> perm.isA();
            default  -> false;
        };
    }

    @Override
    public Collection<? extends GrantedAuthority> getAuthorities() {
        // Flatten permissions thành GrantedAuthority để tích hợp với Spring Security
        List<GrantedAuthority> authorities = new ArrayList<>();
        permissions.forEach((resource, perm) -> {
            for (PermissionAction action : PermissionAction.values()) {
                if (perm.has(action)) {
                    authorities.add(new SimpleGrantedAuthority(
                            "PERM_" + resource.toUpperCase().replace("/", "_") + "_" + action.name()
                    ));
                    // VD: PERM_NHAN_SU_NHAN_VIEN_R
                }
            }
        });
        return authorities;
    }

    @Override public String getPassword() { return null; }
    @Override public boolean isAccountNonExpired() { return true; }
    @Override public boolean isAccountNonLocked() { return true; }
    @Override public boolean isCredentialsNonExpired() { return true; }
    @Override public boolean isEnabled() { return true; }
}
