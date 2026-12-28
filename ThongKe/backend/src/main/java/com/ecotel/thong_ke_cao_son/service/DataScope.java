package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.exception.ForbiddenException;
import com.ecotel.thong_ke_cao_son.model.Department;
import com.ecotel.thong_ke_cao_son.model.User;
import com.ecotel.thong_ke_cao_son.security.AppUserDetails;
import com.ecotel.thong_ke_cao_son.security.SecurityUtils;

/**
 * Phạm vi XEM dữ liệu chuyến của người đang đăng nhập cho 1 loại dữ liệu (resource) — 2026-12-08, chủ dự án: "phân quyền
 * thêm mục Phạm vi dữ liệu gồm option: Dữ liệu của chính người dùng, Đơn vị của người dùng, Toàn bộ, dựa vào đó để phân
 * quyền dữ liệu … cho từng module". Cấu hình ở Điều phối (Phân quyền → Chức vụ / Tài khoản), cấp qua claim {@code dataScopes}.
 *
 * <ul>
 *   <li>{@link Level#OWN}: chỉ chuyến do chính mình nhập;</li>
 *   <li>{@link Level#UNIT}: chuyến do người cùng đơn vị nhập (chuyến cũ chưa ghi người nhập → đơn vị của xe/máy xúc);</li>
 *   <li>{@link Level#ALL}: mọi chuyến.</li>
 * </ul>
 * Chỉ quyết định phần XEM. Sửa/xoá vẫn theo luật "ai nhập người đó sửa" ({@link TripOwnership}).
 */
public record DataScope(Level level, Long departmentId, Long userId) {

    public enum Level { OWN, UNIT, ALL }

    public static final String TRANSPORT = "transport-reports";
    public static final String EXCAVATION = "excavation-reports";
    public static final String RECONCILIATION = "reconciliation";

    public static DataScope of(String resource) {
        return of(resource, SecurityUtils.currentUser());
    }

    /** Fail-closed: không xác định được tài khoản / đơn vị / tài khoản Thống kê cần cho mức đã chọn → 403. */
    public static DataScope of(String resource, AppUserDetails user) {
        if (user == null) throw new ForbiddenException("Không xác định được tài khoản đăng nhập");
        // màn Vận tải (Thuê ngoài) có Phạm vi dữ liệu riêng theo quyền của nó (2026-12-28)
        if (TRANSPORT.equals(resource)) resource = com.ecotel.thong_ke_cao_son.security.TransportChannel.resource();
        Level level = switch (user.viewScope(resource)) {
            case "own" -> Level.OWN;
            case "all" -> Level.ALL;
            default -> Level.UNIT;
        };
        if (level == Level.UNIT && user.getDepartmentId() == null) {
            throw new ForbiddenException("Tài khoản chưa gán đơn vị — không có quyền xem dữ liệu theo đơn vị");
        }
        if (level == Level.OWN && user.getLocalUserId() == null) {
            throw new ForbiddenException("Không tìm thấy tài khoản Thống kê của bạn — không xem được dữ liệu mình nhập");
        }
        return new DataScope(level, user.getDepartmentId(), user.getLocalUserId());
    }

    public boolean isAll() {
        return level == Level.ALL;
    }

    /** Lọc theo đơn vị người nhập ở truy vấn (null = không lọc đơn vị). */
    public Long departmentFilter() {
        return level == Level.UNIT ? departmentId : null;
    }

    /** Lọc theo người nhập ở truy vấn (null = không lọc người nhập). */
    public Long creatorFilter() {
        return level == Level.OWN ? userId : null;
    }

    /** Chuyến do {@code creator} nhập (chuyến cũ chưa ghi người nhập → đơn vị {@code fallback}) có nằm trong phạm vi không. */
    public boolean allows(User creator, Department fallback) {
        return switch (level) {
            case ALL -> true;
            case UNIT -> departmentId != null && departmentId.equals(TripOwnership.scopeDepartmentId(creator, fallback));
            case OWN -> creator != null && userId != null && userId.equals(creator.getId());
        };
    }

    /** Khoá cache: hai người cùng khoá thì thấy đúng cùng một tập dòng. */
    public String key() {
        return switch (level) {
            case ALL -> "ALL";
            case UNIT -> "D" + departmentId;
            case OWN -> "U" + userId;
        };
    }
}
