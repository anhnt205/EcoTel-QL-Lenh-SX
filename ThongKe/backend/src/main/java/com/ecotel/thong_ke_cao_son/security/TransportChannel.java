package com.ecotel.thong_ke_cao_son.security;

/**
 * Kênh nhập liệu Vận tải của yêu cầu đang chạy (2026-12-28, chủ dự án: "Nhập liệu vận tải sẽ tách thành Nội bộ / Thuê ngoài;
 * tạm thời chỉ là nhập liệu thuê ngoài thôi, còn dữ liệu tính vào đâu tôi sẽ thiết kế sau").
 *
 * <p>Hai màn dùng chung một bộ API; đường dẫn {@link #OUTSOURCED_PATH} đặt kênh "thuê ngoài" (PermissionFilter), mọi đường khác
 * và việc chạy nền là "nội bộ". Phiếu thuê ngoài mang cờ {@code outsourced} và KHÔNG vào Đối chiếu, sản lượng, Dashboard, báo cáo:
 * mọi truy vấn phía công ty lọc cứng {@code outsourced = false}.
 */
public final class TransportChannel {

    public static final String COMPANY_RESOURCE = "transport-reports";
    public static final String OUTSOURCED_RESOURCE = "outsourced-transport-reports";
    public static final String COMPANY_PATH = "/api/transport-reports";
    public static final String OUTSOURCED_PATH = "/api/outsourced-transport-reports";

    private static final ThreadLocal<Boolean> CURRENT = new ThreadLocal<>();

    private TransportChannel() {}

    public static boolean outsourced() {
        return Boolean.TRUE.equals(CURRENT.get());
    }

    /** Tên quyền của kênh đang chạy. */
    public static String resource() {
        return outsourced() ? OUTSOURCED_RESOURCE : COMPANY_RESOURCE;
    }

    public interface Scope extends AutoCloseable {
        @Override
        void close();
    }

    /** Đặt kênh cho tới khi đóng (dùng với try-with-resources) rồi trả lại kênh trước đó. */
    public static Scope open(boolean outsourced) {
        Boolean before = CURRENT.get();
        CURRENT.set(outsourced);
        return () -> {
            if (before == null) CURRENT.remove();
            else CURRENT.set(before);
        };
    }
}
