package com.ecotel.thong_ke_cao_son.controller;

import com.ecotel.thong_ke_cao_son.annotation.RequirePermission;
import com.ecotel.thong_ke_cao_son.dto.response.ApiResponse;
import com.ecotel.thong_ke_cao_son.service.UiLayoutService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.HashMap;
import java.util.Map;

/**
 * Mẫu bố cục dùng chung của biểu Khoan (2026-12-17) — vd {@code nang-suat-cols}: tiêu đề / thứ tự cột biểu Năng suất, cả 3 ca và mọi
 * người dùng chung một mẫu. Xem {@link UiLayoutService}. Quyền theo nhập liệu Khoan: xem = r, sửa = u.
 */
@RestController
@RequestMapping("/api/dept-entries/khoan/layout")
@RequirePermission(resource = "entry-khoan")
@RequiredArgsConstructor
public class KhoanLayoutController {

    private final UiLayoutService layouts;

    @GetMapping("/{name}")
    @RequirePermission(resource = "entry-khoan", action = "r")
    public ApiResponse<Map<String, Object>> get(@PathVariable String name) {
        Map<String, Object> body = new HashMap<>();
        body.put("value", layouts.get("khoan", name));
        return ApiResponse.success(body);
    }

    @PutMapping("/{name}")
    @RequirePermission(resource = "entry-khoan", action = "u")
    public ApiResponse<Map<String, Object>> put(@PathVariable String name, @RequestBody Map<String, Object> request) {
        Object raw = request == null ? null : request.get("value");
        Map<String, Object> body = new HashMap<>();
        body.put("value", layouts.put("khoan", name, raw == null ? null : String.valueOf(raw)));
        return ApiResponse.success(body);
    }
}
