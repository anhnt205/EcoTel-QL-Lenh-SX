package com.ecotel.thong_ke_cao_son.controller;

import com.ecotel.thong_ke_cao_son.annotation.RequirePermission;
import com.ecotel.thong_ke_cao_son.enums.DeptEntryKind;
import com.ecotel.thong_ke_cao_son.permission.PermissionDto;
import com.ecotel.thong_ke_cao_son.security.AppUserDetails;
import com.ecotel.thong_ke_cao_son.security.PermissionFilter;
import com.ecotel.thong_ke_cao_son.security.PermissionResources;
import com.ecotel.thong_ke_cao_son.service.DeptEntryService;
import com.ecotel.thong_ke_cao_son.service.grid.GridEngine;
import jakarta.servlet.FilterChain;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerExecutionChain;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

import java.lang.reflect.Method;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

/**
 * Quyền của 3 Nhập liệu phân xưởng: mỗi loại một resource riêng, /grid và /grid/values (POST nhưng là ĐỌC) chỉ cần quyền Xem,
 * ghi cần Thêm / Sửa / Xoá, quyền của loại này không mở được loại kia — chạy qua PermissionFilter thật với HandlerMethod thật.
 */
class DeptEntryControllersPermissionTest {

    private final DeptEntryService service = mock(DeptEntryService.class);
    private final RequestMappingHandlerMapping mapping = mock(RequestMappingHandlerMapping.class);
    private final PermissionFilter filter = new PermissionFilter(mapping);

    @AfterEach
    void clear() {
        SecurityContextHolder.clearContext();
    }

    private record Case(DeptEntryKind kind, DeptEntryControllerBase controller) {
    }

    private List<Case> cases() {
        return List.of(
                new Case(DeptEntryKind.SANG_TUYEN, new DeptEntryControllers.SangTuyen(service)),
                new Case(DeptEntryKind.KHOAN, new DeptEntryControllers.Khoan(service)),
                new Case(DeptEntryKind.CO_KHI, new DeptEntryControllers.CoKhi(service)),
                new Case(DeptEntryKind.THE_KHO, new DeptEntryControllers.TheKho(service)),
                new Case(DeptEntryKind.NHIEN_LIEU, new DeptEntryControllers.NhienLieu(service)));
    }

    private void loginWith(String resource, boolean c, boolean r, boolean u, boolean d) {
        AppUserDetails user = AppUserDetails.builder().permissions(Map.of(resource,
                PermissionDto.builder().c(c).r(r).u(u).d(d).build())).build();
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(user, null, user.getAuthorities()));
    }

    private static Method method(Class<?> type, String name) {
        for (Method m : type.getMethods()) if (m.getName().equals(name)) return m;
        throw new IllegalArgumentException(name);
    }

    /** Trả HTTP status mà bộ lọc quyền cho (200 = cho qua). */
    private int run(Case c, String httpMethod, String methodName) throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest(httpMethod, "/api/dept-entries/" + c.kind().slug() + "/x");
        MockHttpServletResponse response = new MockHttpServletResponse();
        FilterChain chain = mock(FilterChain.class);
        when(mapping.getHandler(request)).thenReturn(new HandlerExecutionChain(
                new HandlerMethod(c.controller(), method(c.controller().getClass(), methodName))));
        filter.doFilter(request, response, chain);
        return response.getStatus();
    }

    @Test
    void everyKindHasItsOwnResourceRegisteredAndMatchingTheController() {
        for (Case c : cases()) {
            RequirePermission onClass = c.controller().getClass().getAnnotation(RequirePermission.class);
            assertThat(onClass.resource()).isEqualTo(c.kind().resource());
            assertThat(PermissionResources.ALL).contains(c.kind().resource());
            RequestMapping mappingOnClass = c.controller().getClass().getAnnotation(RequestMapping.class);
            assertThat(mappingOnClass.value()).containsExactly("/api/dept-entries/" + c.kind().slug());
            for (String m : List.of("grid", "gridValues")) {
                RequirePermission onMethod = method(c.controller().getClass(), m).getAnnotation(RequirePermission.class);
                assertThat(onMethod.resource()).as(m).isEqualTo(c.kind().resource());
                assertThat(onMethod.action()).as(m).isEqualTo("r");
            }
        }
        assertThat(List.of(DeptEntryKind.values()).stream().map(DeptEntryKind::resource).distinct()).hasSize(5);
        assertThat(DeptEntryKind.fromSlug("khoan")).contains(DeptEntryKind.KHOAN);
        assertThat(DeptEntryKind.fromSlug("sang-tuyen")).contains(DeptEntryKind.SANG_TUYEN);
        assertThat(DeptEntryKind.fromSlug("co-khi")).contains(DeptEntryKind.CO_KHI);
        assertThat(DeptEntryKind.fromSlug("the-kho")).contains(DeptEntryKind.THE_KHO);
        assertThat(DeptEntryKind.fromSlug("nhien-lieu")).contains(DeptEntryKind.NHIEN_LIEU);
        assertThat(DeptEntryKind.fromSlug("abc")).isEmpty();
        assertThat(DeptEntryKind.fromSlug(null)).isEmpty();
    }

    @Test
    void gridIsAReadOperationEvenThoughItIsPost() throws Exception {
        for (Case c : cases()) {
            loginWith(c.kind().resource(), false, true, false, false); // chỉ quyền Xem
            assertThat(run(c, "POST", "grid")).as(c.kind() + " grid").isEqualTo(200);
            assertThat(run(c, "POST", "gridValues")).as(c.kind() + " values").isEqualTo(200);
            assertThat(run(c, "GET", "getById")).as(c.kind() + " get").isEqualTo(200);
            assertThat(run(c, "POST", "bulkCreate")).as(c.kind() + " create needs c").isEqualTo(403);
            assertThat(run(c, "PUT", "update")).isEqualTo(403);
            assertThat(run(c, "DELETE", "bulkDelete")).isEqualTo(403);
        }
    }

    @Test
    void writeNeedsMatchingAction() throws Exception {
        for (Case c : cases()) {
            loginWith(c.kind().resource(), true, false, false, false);
            assertThat(run(c, "POST", "bulkCreate")).isEqualTo(200);
            assertThat(run(c, "POST", "grid")).as("thêm không phải xem").isEqualTo(403);
            loginWith(c.kind().resource(), false, false, true, false);
            assertThat(run(c, "PUT", "update")).isEqualTo(200);
            loginWith(c.kind().resource(), false, false, false, true);
            assertThat(run(c, "DELETE", "bulkDelete")).isEqualTo(200);
        }
    }

    @Test
    void permissionOfOneKindDoesNotOpenAnother() throws Exception {
        List<Case> all = cases();
        for (Case c : all) {
            for (Case other : all) {
                if (other == c) continue;
                loginWith(other.kind().resource(), true, true, true, true);
                assertThat(run(c, "POST", "grid")).as(c.kind() + " bằng quyền " + other.kind()).isEqualTo(403);
                assertThat(run(c, "POST", "bulkCreate")).isEqualTo(403);
                assertThat(run(c, "DELETE", "bulkDelete")).isEqualTo(403);
            }
        }
    }

    @Test
    void gridDelegatesToServiceWithTheRightKind() {
        GridEngine.Request req = new GridEngine.Request(null, null, null, null, null, null, null, null, null, null, null, 0, 15, null);
        new DeptEntryControllers.Khoan(service).grid(req);
        verify(service).grid(DeptEntryKind.KHOAN, req);
        new DeptEntryControllers.CoKhi(service).gridValues(req);
        verify(service).values(DeptEntryKind.CO_KHI, req);
    }
}
