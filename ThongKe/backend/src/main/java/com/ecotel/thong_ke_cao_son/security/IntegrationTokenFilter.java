package com.ecotel.thong_ke_cao_son.security;

import com.ecotel.thong_ke_cao_son.model.IntegrationToken;
import com.ecotel.thong_ke_cao_son.permission.PermissionDto;
import com.ecotel.thong_ke_cao_son.service.IntegrationTokenService;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * Xác thực TOKEN LIÊN THÔNG chỉ-đọc cấp cho Điều phối (2026-12-26) — {@code Authorization: Bearer tkx_...}.
 *
 * <p>Đặt TRƯỚC {@code BearerTokenAuthenticationFilter} của Spring (xem {@link SecurityConfig}); token {@code tkx_} cũng được
 * {@link #bearerTokenResolver} loại khỏi bộ giải mã JWT để Spring không thử đọc nó như JWT rồi trả 401.
 *
 * <p>PHẠM VI TỐI THIỂU, cứng trong code: chỉ {@code GET} đúng các đường dẫn trong {@link #ALLOWED_PATHS}; mọi đường dẫn/phương
 * thức khác → 403 (so sánh BẰNG NHAU với đường dẫn, không prefix/regex nên {@code ;x=1}, {@code //}, đuôi {@code /} đều bị từ
 * chối). Quyền sinh ra chỉ gồm {@code production:r} và {@code transport-reports:r}; phạm vi dữ liệu "toàn bộ" như tài khoản
 * Điều phối (số liệu tổng hợp cho Năng suất PXVT / Digital Twin).
 */
@Component
public class IntegrationTokenFilter extends OncePerRequestFilter {

    /** Năng suất PXVT; sản lượng từng chuyến (Digital Twin, Tài sản); nhiên liệu thực tế từng xe (Tài sản, 2026-12-26). */
    static final Set<String> ALLOWED_PATHS = Set.of(
            "/api/production/fuel-settlement",
            "/api/transport-reports/quick-production",
            "/api/transport-reports/fuel-usage");

    private static final String BEARER = "Bearer ";

    private final IntegrationTokenService service;

    public IntegrationTokenFilter(IntegrationTokenService service) {
        this.service = service;
    }

    /** true nếu header là token liên thông ({@code Bearer tkx_...}) — dùng cả ở bộ lọc này lẫn bearerTokenResolver. */
    public static boolean isIntegrationHeader(String authorization) {
        return authorization != null
                && authorization.regionMatches(true, 0, BEARER, 0, BEARER.length())
                && authorization.startsWith(IntegrationTokenService.PREFIX, BEARER.length());
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String header = request.getHeader("Authorization");
        if (!isIntegrationHeader(header)) {
            chain.doFilter(request, response);
            return;
        }

        Optional<IntegrationToken> token = service.authenticate(header.substring(BEARER.length()).trim());
        if (token.isEmpty()) {
            response.sendError(HttpServletResponse.SC_UNAUTHORIZED, "Token liên thông không hợp lệ, đã hết hạn hoặc đã bị thu hồi.");
            return;
        }
        if (!"GET".equals(request.getMethod()) || !ALLOWED_PATHS.contains(pathWithinApp(request))) {
            response.sendError(HttpServletResponse.SC_FORBIDDEN, "Token liên thông chỉ được đọc (GET) các API: "
                    + String.join(", ", ALLOWED_PATHS));
            return;
        }

        PermissionDto read = PermissionDto.builder().r(true).build();
        AppUserDetails principal = AppUserDetails.builder()
                .userId("integration:" + token.get().getId())
                .username("dieu-phoi-integration")
                .fullName("Điều phối (token liên thông: " + token.get().getName() + ")")
                .app("integration")
                .permissions(Map.of("production", read, "transport-reports", read))
                .fullDataScope(true)
                .ownUnitView(false)
                .dataScopes(Map.of())
                .build();
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities()));
        chain.doFilter(request, response);
    }

    /** Đường dẫn gốc ứng dụng, KHÔNG chuẩn hoá thêm (xem javadoc lớp: so sánh bằng nhau để không lọt biến thể). */
    private static String pathWithinApp(HttpServletRequest request) {
        String uri = request.getRequestURI();
        String ctx = request.getContextPath();
        return ctx != null && !ctx.isEmpty() && uri.startsWith(ctx) ? uri.substring(ctx.length()) : uri;
    }
}
