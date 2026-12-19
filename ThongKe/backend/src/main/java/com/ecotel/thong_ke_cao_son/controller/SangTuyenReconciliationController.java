package com.ecotel.thong_ke_cao_son.controller;

import com.ecotel.thong_ke_cao_son.annotation.RequirePermission;
import com.ecotel.thong_ke_cao_son.dto.response.ApiResponse;
import com.ecotel.thong_ke_cao_son.service.SangTuyenReconciliationService;
import com.ecotel.thong_ke_cao_son.service.grid.GridEngine;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

/** Đối chiếu Vận tải ↔ Sàng tuyển tiêu thụ (2026-12-19): chỉ xem, cùng quyền Xem của màn Đối chiếu. */
@RestController
@RequestMapping("/api/reconciliation/sang-tuyen")
@RequiredArgsConstructor
@RequirePermission(resource = "reconciliation", action = "r")
public class SangTuyenReconciliationController {

    private final SangTuyenReconciliationService service;

    @PostMapping("/grid")
    public ApiResponse<SangTuyenReconciliationService.Page> grid(@RequestBody GridEngine.Request request) {
        return ApiResponse.success(service.grid(request));
    }

    @PostMapping("/values")
    public ApiResponse<GridEngine.Values> values(@RequestBody GridEngine.Request request) {
        return ApiResponse.success(service.values(request));
    }
}
