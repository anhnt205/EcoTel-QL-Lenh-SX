package com.ecotel.thong_ke_cao_son.config;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.ecotel.thong_ke_cao_son.dto.response.ApiResponse;
import com.ecotel.thong_ke_cao_son.dto.response.PageResponse;
import com.ecotel.thong_ke_cao_son.service.CatalogDeletionService;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ReadListener;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletInputStream;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.MethodParameter;
import org.springframework.http.MediaType;
import org.springframework.http.converter.HttpMessageConverter;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.http.server.ServletServerHttpRequest;
import org.springframework.stereotype.Component;
import org.springframework.web.bind.annotation.ControllerAdvice;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.servlet.mvc.method.annotation.ResponseBodyAdvice;
import org.springframework.web.util.WebUtils;

import java.io.*;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Nối {@link CatalogDeletionService} vào các API danh mục SẴN CÓ mà không sửa từng controller (2026-11-30, chủ dự án: "cho
 * phép xóa ... vẫn lưu truy vết ở những chỗ liên quan thay vì mất dữ liệu"):
 * <ul>
 *   <li>{@code DELETE /api/{danh-mục}/{id}} và {@code /bulk}: mục đang được dùng → XOÁ MỀM (trước đây lỗi khoá ngoại "Data
 *       integrity violation"); mục không ai dùng → để controller xoá hẳn như cũ.</li>
 *   <li>{@code GET /api/{danh-mục}} (danh sách, nguồn của trang danh mục và các ô chọn): ẩn các mục đã xoá mềm.</li>
 * </ul>
 * Quyền: PermissionFilter (servlet filter) đã kiểm quyền "d"/"r" của danh mục TRƯỚC khi tới đây.
 */
@Configuration
@RequiredArgsConstructor
public class CatalogSoftDeleteWeb implements WebMvcConfigurer {

    private static final Pattern ONE = Pattern.compile("^/api/([a-z0-9-]+)/(\\d+)$");
    private static final Pattern BULK = Pattern.compile("^/api/([a-z0-9-]+)/bulk$");
    private static final Pattern LIST = Pattern.compile("^/api/([a-z0-9-]+)/?$");
    private static final Pattern IDS = Pattern.compile("\"ids\"\\s*:\\s*\\[([^\\]]*)\\]");

    private final CatalogDeletionService deletions;

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(new DeleteInterceptor(deletions)).addPathPatterns("/api/**");
    }

    static String pathOf(HttpServletRequest req) {
        String uri = req.getRequestURI();
        String ctx = req.getContextPath();
        return ctx != null && !ctx.isEmpty() && uri.startsWith(ctx) ? uri.substring(ctx.length()) : uri;
    }

    private static void writeJson(HttpServletResponse res, String json) throws IOException {
        res.setStatus(200);
        res.setContentType(MediaType.APPLICATION_JSON_VALUE);
        res.setCharacterEncoding("UTF-8");
        res.getWriter().write(json);
    }

    // ── DELETE ───────────────────────────────────────────────────────────────────────────

    @RequiredArgsConstructor
    static class DeleteInterceptor implements HandlerInterceptor {
        private final CatalogDeletionService deletions;

        @Override
        public boolean preHandle(HttpServletRequest req, HttpServletResponse res, Object handler) throws Exception {
            if (isWrite(req)) {
                releaseReusedCodes(req);
                return true;
            }
            if (!"DELETE".equalsIgnoreCase(req.getMethod())) return true;
            String path = pathOf(req);
            Matcher one = ONE.matcher(path);
            if (one.matches()) {
                Optional<String> table = deletions.tableFor(one.group(1));
                long id = Long.parseLong(one.group(2));
                if (table.isEmpty() || deletions.usage(table.get(), id).isEmpty()) return true; // không ai dùng → xoá hẳn như cũ
                deletions.softDelete(table.get(), id);
                writeJson(res, "{\"status\":200,\"success\":true,\"message\":\"Đã xoá khỏi danh mục — mục đang được dùng nên "
                        + "vẫn giữ truy vết ở các nơi liên quan\",\"data\":null}");
                return false;
            }
            Matcher bulk = BULK.matcher(path);
            if (!bulk.matches()) return true;
            Optional<String> table = deletions.tableFor(bulk.group(1));
            MutableBodyRequest body = WebUtils.getNativeRequest(req, MutableBodyRequest.class);
            if (table.isEmpty() || body == null) return true;
            Matcher ids = IDS.matcher(body.text());
            if (!ids.find()) return true;
            List<Long> all = new ArrayList<>();
            for (String s : ids.group(1).split(",")) if (s.trim().matches("\\d+")) all.add(Long.parseLong(s.trim()));
            List<Long> free = new ArrayList<>();
            int soft = 0;
            for (Long id : all) {
                if (deletions.usage(table.get(), id).isEmpty()) free.add(id);
                else if (deletions.softDelete(table.get(), id)) soft++;
            }
            if (soft == 0) return true;
            if (free.isEmpty()) {
                writeJson(res, "{\"status\":200,\"success\":true,\"message\":\"Đã xoá " + soft + " mục (đang được dùng nên vẫn "
                        + "giữ truy vết)\",\"data\":{\"requestedCount\":" + all.size() + ",\"deletedCount\":" + soft + "}}");
                return false;
            }
            // còn mục không ai dùng → để controller xoá hẳn đúng các mục đó
            body.replace("{\"ids\":" + free + "}");
            return true;
        }

        /**
         * Tạo/sửa danh mục (POST /api/x, /api/x/bulk, PUT /api/x/{id}) với mã trùng mục ĐÃ XOÁ MỀM → nhả mã của mục đã xoá
         * trước khi controller kiểm trùng (mã/tên mục đã xoá giữ nguyên cho tới lúc này — 2026-12-05).
         */
        private void releaseReusedCodes(HttpServletRequest req) {
            String path = pathOf(req);
            Matcher m = ONE.matcher(path);
            if (!m.matches()) m = BULK.matcher(path);
            if (!m.matches()) m = LIST.matcher(path);
            if (!m.matches()) return;
            Optional<String> table = deletions.tableFor(m.group(1));
            MutableBodyRequest body = WebUtils.getNativeRequest(req, MutableBodyRequest.class);
            if (table.isEmpty() || body == null) return;
            try {
                JsonNode root = JSON.readTree(body.text());
                Map<String, Set<String>> values = new HashMap<>();
                collect(root, values);
                collect(root == null ? null : root.get("items"), values);
                if (!values.isEmpty()) deletions.releaseForReuse(table.get(), values);
            } catch (Exception ignored) {
                // thân không phải JSON đúng dạng → để controller tự báo như cũ
            }
        }

        private static void collect(JsonNode node, Map<String, Set<String>> out) {
            if (node == null) return;
            if (node.isArray()) {
                node.forEach(n -> collect(n, out));
                return;
            }
            if (!node.isObject()) return;
            for (String col : List.of("code", "name")) {
                JsonNode v = node.get(col);
                if (v != null && v.isTextual() && !v.asText().isBlank()) {
                    out.computeIfAbsent(col, k -> new HashSet<>()).add(v.asText().trim());
                    out.get(col).add(v.asText());
                }
            }
        }
    }

    private static final ObjectMapper JSON = new ObjectMapper();

    static boolean isWrite(HttpServletRequest req) {
        String method = req.getMethod();
        String ct = req.getContentType();
        if (!"POST".equalsIgnoreCase(method) && !"PUT".equalsIgnoreCase(method)) return false;
        if (ct == null || !ct.toLowerCase(Locale.ROOT).contains("json")) return false;
        String path = pathOf(req);
        return ONE.matcher(path).matches() || BULK.matcher(path).matches() || LIST.matcher(path).matches();
    }

    /** Bọc thân DELETE …/bulk để đọc trước (và thay bằng danh sách id còn lại) mà controller vẫn đọc được. */
    @Component
    public static class BulkBodyFilter extends OncePerRequestFilter {
        @Override
        protected boolean shouldNotFilter(HttpServletRequest request) {
            if (isWrite(request)) return false; // tạo/sửa danh mục: đọc trước mã để nhả mã của mục đã xoá mềm
            return !"DELETE".equalsIgnoreCase(request.getMethod()) || !BULK.matcher(pathOf(request)).matches();
        }

        @Override
        protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
                throws ServletException, IOException {
            chain.doFilter(new MutableBodyRequest(req), res);
        }
    }

    static class MutableBodyRequest extends HttpServletRequestWrapper {
        private byte[] body;

        MutableBodyRequest(HttpServletRequest req) throws IOException {
            super(req);
            this.body = req.getInputStream().readAllBytes();
        }

        String text() {
            return new String(body, StandardCharsets.UTF_8);
        }

        void replace(String json) {
            body = json.getBytes(StandardCharsets.UTF_8);
        }

        @Override
        public int getContentLength() {
            return body.length;
        }

        @Override
        public long getContentLengthLong() {
            return body.length;
        }

        @Override
        public ServletInputStream getInputStream() {
            ByteArrayInputStream in = new ByteArrayInputStream(body);
            return new ServletInputStream() {
                @Override public boolean isFinished() { return in.available() == 0; }
                @Override public boolean isReady() { return true; }
                @Override public void setReadListener(ReadListener l) { }
                @Override public int read() { return in.read(); }
            };
        }

        @Override
        public BufferedReader getReader() {
            return new BufferedReader(new InputStreamReader(getInputStream(), StandardCharsets.UTF_8));
        }
    }

    // ── GET danh sách: ẩn mục đã xoá mềm ─────────────────────────────────────────────────

    @ControllerAdvice
    @RequiredArgsConstructor
    public static class HideDeletedAdvice implements ResponseBodyAdvice<Object> {
        private final CatalogDeletionService deletions;

        @Override
        public boolean supports(MethodParameter returnType, Class<? extends HttpMessageConverter<?>> converterType) {
            return true;
        }

        @Override
        public Object beforeBodyWrite(Object body, MethodParameter returnType, MediaType contentType,
                                      Class<? extends HttpMessageConverter<?>> converterType,
                                      ServerHttpRequest request, ServerHttpResponse response) {
            if (!(body instanceof ApiResponse<?> api) || !(request instanceof ServletServerHttpRequest sr)) return body;
            HttpServletRequest req = sr.getServletRequest();
            if (!"GET".equalsIgnoreCase(req.getMethod())) return body;
            Matcher m = LIST.matcher(pathOf(req));
            if (!m.matches()) return body;
            Optional<String> table = deletions.tableFor(m.group(1));
            if (table.isEmpty()) return body;
            Set<Long> hidden = deletions.deletedIds(table.get());
            if (hidden.isEmpty()) return body;
            Object data = api.getData();
            try {
                if (data instanceof PageResponse<?> page) {
                    List<?> kept = filter(page.getContent(), hidden);
                    long removed = page.getContent().size() - kept.size();
                    set(page, "content", kept);
                    set(page, "totalElements", Math.max(0, page.getTotalElements() - removed));
                } else if (data instanceof List<?> list) {
                    set(api, "data", filter(list, hidden));
                }
            } catch (ReflectiveOperationException ignored) {
                // không lọc được thì trả nguyên (an toàn hơn chặn danh sách)
            }
            return body;
        }

        private static List<?> filter(List<?> items, Set<Long> hidden) {
            List<Object> out = new ArrayList<>(items.size());
            for (Object o : items) {
                Long id = idOf(o);
                if (id == null || !hidden.contains(id)) out.add(o);
            }
            return out;
        }

        private static Long idOf(Object o) {
            try {
                Object v = o instanceof Map<?, ?> map ? map.get("id") : null;
                if (v == null && !(o instanceof Map<?, ?>)) {
                    Method g = o.getClass().getMethod("getId");
                    v = g.invoke(o);
                }
                return v instanceof Number n ? n.longValue() : null;
            } catch (ReflectiveOperationException e) {
                return null;
            }
        }

        private static void set(Object target, String field, Object value) throws ReflectiveOperationException {
            Field f = target.getClass().getDeclaredField(field);
            f.setAccessible(true);
            f.set(target, value);
        }
    }
}
