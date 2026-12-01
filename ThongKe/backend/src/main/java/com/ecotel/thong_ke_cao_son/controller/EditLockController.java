package com.ecotel.thong_ke_cao_son.controller;

import com.ecotel.thong_ke_cao_son.annotation.RequirePermission;
import com.ecotel.thong_ke_cao_son.dto.response.ApiResponse;
import com.ecotel.thong_ke_cao_son.service.EditLockService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.HashMap;
import java.util.Map;

/**
 * Cài đặt KHOÁ SỔ HẰNG THÁNG (2026-11-30) — xem {@link EditLockService}. Dùng chung quyền của danh mục Kỳ báo cáo
 * ({@code report-periods}): xem = r, đổi = u.
 */
@RestController
@RequestMapping("/api/system-settings/edit-lock")
@RequirePermission(resource = "report-periods")
@RequiredArgsConstructor
public class EditLockController {

    private final EditLockService service;

    @GetMapping
    public ApiResponse<Map<String, Object>> get() {
        Map<String, Object> body = new HashMap<>();
        body.put("lockDay", service.getLockDay());
        return ApiResponse.success(body);
    }

    @PutMapping
    public ApiResponse<Map<String, Object>> put(@RequestBody Map<String, Object> request) {
        Object raw = request == null ? null : request.get("lockDay");
        Integer day = null;
        if (raw != null && !String.valueOf(raw).isBlank()) {
            try {
                day = Integer.valueOf(String.valueOf(raw).trim());
            } catch (NumberFormatException e) {
                throw new com.ecotel.thong_ke_cao_son.exception.BadRequestException("Ngày khoá sổ phải là số từ 1 đến 28.");
            }
        }
        Map<String, Object> body = new HashMap<>();
        body.put("lockDay", service.setLockDay(day));
        return ApiResponse.success(body);
    }
}
