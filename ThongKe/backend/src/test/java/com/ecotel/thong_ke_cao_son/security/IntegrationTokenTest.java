package com.ecotel.thong_ke_cao_son.security;

import com.ecotel.thong_ke_cao_son.annotation.RequirePermission;
import com.ecotel.thong_ke_cao_son.controller.IntegrationTokenController;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.model.IntegrationToken;
import com.ecotel.thong_ke_cao_son.repository.IntegrationTokenRepository;
import com.ecotel.thong_ke_cao_son.service.IntegrationTokenService;
import jakarta.servlet.FilterChain;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.RequestMapping;

import java.lang.reflect.Method;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Token liên thông chỉ-đọc cấp cho Điều phối (2026-12-26): sinh/hash, hạn/thu hồi, phạm vi 2 API đọc, quyền quản trị. */
class IntegrationTokenTest {

    private final List<IntegrationToken> store = new ArrayList<>();
    private final IntegrationTokenRepository repo = mock(IntegrationTokenRepository.class);
    private final IntegrationTokenService service = new IntegrationTokenService(repo);
    private final IntegrationTokenFilter filter = new IntegrationTokenFilter(service);
    private final FilterChain chain = mock(FilterChain.class);

    @BeforeEach
    void wire() {
        when(repo.save(any())).thenAnswer(inv -> {
            IntegrationToken t = inv.getArgument(0);
            if (t.getId() == null) t.setId((long) store.size() + 1);
            store.add(t);
            return t;
        });
        when(repo.findByTokenHash(any())).thenAnswer(inv ->
                store.stream().filter(t -> t.getTokenHash().equals(inv.getArgument(0))).findFirst());
        when(repo.findActive(any())).thenAnswer(inv ->
                store.stream().filter(t -> IntegrationTokenService.isActive(t, inv.getArgument(0))).toList());
    }

    @AfterEach
    void clear() {
        SecurityContextHolder.clearContext();
    }

    private MockHttpServletRequest req(String method, String uri, String auth) {
        MockHttpServletRequest r = new MockHttpServletRequest(method, uri);
        if (auth != null) r.addHeader("Authorization", auth);
        return r;
    }

    @Test
    void generateStoresOnlyHashAndReturnsPlainTokenOnce() {
        var g = service.generate("Điều phối bản thật", null, false, "admin");
        assertThat(g.token()).startsWith("tkx_").hasSize(4 + 43);
        IntegrationToken e = g.entity();
        assertThat(e.getTokenHash()).hasSize(64).doesNotContain(g.token()).isNotEqualTo(g.token());
        assertThat(e.getTokenPrefix()).isEqualTo(g.token().substring(0, 8));
        assertThat(e.getCreatedBy()).isEqualTo("admin");
        assertThat(e.getExpiresAt()).isAfter(LocalDateTime.now().plusDays(364));
        // hai lần sinh ra hai token khác nhau
        assertThat(service.generate("x", null, false, "admin").token()).isNotEqualTo(g.token());
    }

    @Test
    void generateValidatesNameAndLifetime() {
        assertThatThrownBy(() -> service.generate("  ", null, false, "a")).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> service.generate("x", 0, false, "a")).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> service.generate("x", 731, false, "a")).isInstanceOf(BadRequestException.class);
        assertThat(service.generate("x", 730, false, "a").token()).isNotBlank();
    }

    @Test
    void authenticateAcceptsActiveRejectsRevokedExpiredUnknown() {
        var g = service.generate("t", 30, false, "admin");
        assertThat(service.authenticate(g.token())).isPresent();

        assertThat(service.authenticate(g.token() + "x")).isEmpty();
        assertThat(service.authenticate("tkx_" + "A".repeat(43))).isEmpty();
        assertThat(service.authenticate("eyJhbGciOi.jwt.like")).isEmpty();
        assertThat(service.authenticate(null)).isEmpty();

        g.entity().setExpiresAt(LocalDateTime.now().minusSeconds(1));
        assertThat(service.authenticate(g.token())).isEmpty();
        assertThat(IntegrationTokenService.status(g.entity(), LocalDateTime.now())).isEqualTo("EXPIRED");

        g.entity().setExpiresAt(LocalDateTime.now().plusDays(1));
        when(repo.findById(1L)).thenReturn(Optional.of(g.entity()));
        service.revoke(1L, "admin");
        assertThat(service.authenticate(g.token())).isEmpty();
        assertThat(IntegrationTokenService.status(g.entity(), LocalDateTime.now())).isEqualTo("REVOKED");
        assertThat(g.entity().getRevokedBy()).isEqualTo("admin");
    }

    @Test
    void regenerateRevokesPreviousActiveTokens() {
        var old = service.generate("cũ", null, false, "admin");
        var fresh = service.generate("mới", null, true, "admin");
        assertThat(service.authenticate(old.token())).isEmpty();
        assertThat(service.authenticate(fresh.token())).isPresent();
    }

    @Test
    void lastUsedIsTouchedOnlyOncePerWindow() {
        var g = service.generate("t", null, false, "admin");
        service.authenticate(g.token());
        verify(repo).touch(anyLong(), any());
        g.entity().setLastUsedAt(LocalDateTime.now());
        org.mockito.Mockito.clearInvocations(repo);
        service.authenticate(g.token());
        verify(repo, never()).touch(anyLong(), any());
    }

    @Test
    void filterAllowsOnlyTheListedReadEndpointsWithReadOnlyPermissions() throws Exception {
        String token = service.generate("t", null, false, "admin").token();
        for (String path : List.of("/api/production/fuel-settlement", "/api/transport-reports/quick-production",
                "/api/transport-reports/fuel-usage")) {
            SecurityContextHolder.clearContext();
            MockHttpServletResponse res = new MockHttpServletResponse();
            filter.doFilter(req("GET", path, "Bearer " + token), res, chain);
            assertThat(res.getStatus()).isEqualTo(200);
            var user = (AppUserDetails) SecurityContextHolder.getContext().getAuthentication().getPrincipal();
            assertThat(user.hasPermission("production", "r")).isTrue();
            assertThat(user.hasPermission("transport-reports", "r")).isTrue();
            for (String a : List.of("c", "u", "d", "a")) {
                assertThat(user.hasPermission("production", a)).isFalse();
                assertThat(user.hasPermission("transport-reports", a)).isFalse();
            }
            assertThat(user.hasPermission("users", "a")).isFalse();
            assertThat(user.viewScope("transport-reports")).isEqualTo("all");
        }
    }

    @Test
    void filterRejectsEverythingElseWith403() throws Exception {
        String token = service.generate("t", null, false, "admin").token();
        String[][] cases = {
                {"PUT", "/api/production/fuel-settlement/actual"},
                {"POST", "/api/production/fuel-settlement"},
                {"DELETE", "/api/production/fuel-settlement/manual/1"},
                {"GET", "/api/transport-reports"},
                {"GET", "/api/transport-reports/1"},
                {"POST", "/api/transport-reports/fuel-usage"},
                {"DELETE", "/api/transport-reports/fuel/bulk"},
                {"GET", "/api/system-settings/integration-tokens"},
                {"GET", "/api/production/fuel-settlement/"},
                {"GET", "/api/production/fuel-settlement;x=1"},
                {"GET", "//api/production/fuel-settlement"},
                {"GET", "/api/excavation-reports/quick-production"},
        };
        for (String[] c : cases) {
            SecurityContextHolder.clearContext();
            MockHttpServletResponse res = new MockHttpServletResponse();
            filter.doFilter(req(c[0], c[1], "Bearer " + token), res, chain);
            assertThat(res.getStatus()).as(c[0] + " " + c[1]).isEqualTo(403);
            assertThat(SecurityContextHolder.getContext().getAuthentication()).as(c[1]).isNull();
        }
        verify(chain, never()).doFilter(any(), any());
    }

    @Test
    void filterRejectsBadTokenWith401AndIgnoresOtherBearers() throws Exception {
        MockHttpServletResponse res = new MockHttpServletResponse();
        filter.doFilter(req("GET", "/api/production/fuel-settlement", "Bearer tkx_" + "A".repeat(43)), res, chain);
        assertThat(res.getStatus()).isEqualTo(401);
        verify(chain, never()).doFilter(any(), any());

        // JWT thường / không có header: không đụng tới, đi tiếp chuỗi lọc
        MockHttpServletRequest jwt = req("GET", "/api/production/fuel-settlement", "Bearer eyJ.a.b");
        filter.doFilter(jwt, new MockHttpServletResponse(), chain);
        filter.doFilter(req("GET", "/api/production/fuel-settlement", null), new MockHttpServletResponse(), chain);
        verify(chain, org.mockito.Mockito.times(2)).doFilter(any(), any());
        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();
    }

    @Test
    void isIntegrationHeaderMatchesOnlyBearerTkx() {
        assertThat(IntegrationTokenFilter.isIntegrationHeader("Bearer tkx_abc")).isTrue();
        assertThat(IntegrationTokenFilter.isIntegrationHeader("bearer tkx_abc")).isTrue();
        assertThat(IntegrationTokenFilter.isIntegrationHeader("Bearer eyJ")).isFalse();
        assertThat(IntegrationTokenFilter.isIntegrationHeader("tkx_abc")).isFalse();
        assertThat(IntegrationTokenFilter.isIntegrationHeader(null)).isFalse();
    }

    /** PermissionFilter bỏ qua action khai ở LỚP → mỗi hàm xử lý PHẢI tự khai action "a" (chỉ quản trị), không để mặc định r/c/d. */
    @Test
    void everyAdminEndpointRequiresApprovePermissionOnUsers() {
        int checked = 0;
        for (Method m : IntegrationTokenController.class.getDeclaredMethods()) {
            boolean mapped = java.util.Arrays.stream(m.getAnnotations())
                    .anyMatch(a -> a.annotationType().getSimpleName().endsWith("Mapping"));
            if (!mapped) continue;
            RequirePermission p = m.getAnnotation(RequirePermission.class);
            assertThat(p).as(m.getName()).isNotNull();
            assertThat(p.resource()).isEqualTo("users");
            assertThat(p.action()).isEqualTo("a");
            checked++;
        }
        assertThat(checked).isEqualTo(3);
        assertThat(IntegrationTokenController.class.getAnnotation(RequestMapping.class).value())
                .containsExactly("/api/system-settings/integration-tokens");
    }
}
