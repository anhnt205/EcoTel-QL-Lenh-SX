package com.ecotel.thong_ke_cao_son.controller;

import com.ecotel.thong_ke_cao_son.annotation.RequirePermission;
import com.ecotel.thong_ke_cao_son.dto.response.ApiResponse;
import com.ecotel.thong_ke_cao_son.model.IntegrationToken;
import com.ecotel.thong_ke_cao_son.security.AppUserDetails;
import com.ecotel.thong_ke_cao_son.security.SecurityUtils;
import com.ecotel.thong_ke_cao_son.service.IntegrationTokenService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDateTime;
import java.util.List;

/**
 * Quản lý TOKEN LIÊN THÔNG cho Điều phối (2026-12-26): sinh / xem danh sách / thu hồi. Chỉ quản trị (quyền "Duyệt" {@code a}
 * của chức năng Tài khoản — Điều phối cấp {@code a} đầy đủ cho vai trò admin). Chính token liên thông KHÔNG gọi được các API
 * này (xem {@code IntegrationTokenFilter}: chỉ 2 API đọc).
 */
@RestController
@RequestMapping("/api/system-settings/integration-tokens")
@RequirePermission(resource = "users")
@RequiredArgsConstructor
public class IntegrationTokenController {

    private final IntegrationTokenService service;

    public record TokenView(Long id, String name, String tokenPrefix, String status,
                            LocalDateTime createdAt, String createdBy, LocalDateTime expiresAt,
                            LocalDateTime revokedAt, String revokedBy, LocalDateTime lastUsedAt) {
        static TokenView of(IntegrationToken t) {
            return new TokenView(t.getId(), t.getName(), t.getTokenPrefix(),
                    IntegrationTokenService.status(t, LocalDateTime.now()),
                    t.getCreatedAt(), t.getCreatedBy(), t.getExpiresAt(), t.getRevokedAt(), t.getRevokedBy(), t.getLastUsedAt());
        }
    }

    public record GenerateRequest(String name, Integer expiresInDays, Boolean revokeOthers) {
    }

    /** {@code token} là bản rõ DUY NHẤT — chỉ có trong phản hồi này, máy chủ không giữ để hiện lại. */
    public record GenerateResponse(TokenView info, String token) {
    }

    @RequirePermission(resource = "users", action = "a")
    @GetMapping
    public ApiResponse<List<TokenView>> list() {
        return ApiResponse.success(service.list().stream().map(TokenView::of).toList());
    }

    @RequirePermission(resource = "users", action = "a")
    @PostMapping
    public ApiResponse<GenerateResponse> generate(@RequestBody GenerateRequest request) {
        var g = service.generate(request.name(), request.expiresInDays(),
                Boolean.TRUE.equals(request.revokeOthers()), actor());
        return ApiResponse.success("Đã sinh token — sao chép ngay, sẽ không hiện lại.",
                new GenerateResponse(TokenView.of(g.entity()), g.token()));
    }

    @RequirePermission(resource = "users", action = "a")
    @DeleteMapping("/{id}")
    public ApiResponse<TokenView> revoke(@PathVariable Long id) {
        return ApiResponse.success("Đã thu hồi token", TokenView.of(service.revoke(id, actor())));
    }

    private static String actor() {
        AppUserDetails u = SecurityUtils.currentUser();
        return u == null ? null : u.getUsername();
    }
}
