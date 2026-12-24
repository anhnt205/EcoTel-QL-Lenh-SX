package com.ecotel.thong_ke_cao_son.controller;

import com.ecotel.thong_ke_cao_son.annotation.RequirePermission;
import com.ecotel.thong_ke_cao_son.dto.request.BulkDeleteRequest;
import com.ecotel.thong_ke_cao_son.dto.request.VehicleRankPeriodRequests;
import com.ecotel.thong_ke_cao_son.dto.response.ApiResponse;
import com.ecotel.thong_ke_cao_son.dto.response.BulkDeleteResponse;
import com.ecotel.thong_ke_cao_son.dto.response.PageResponse;
import com.ecotel.thong_ke_cao_son.service.VehicleRankPeriodService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springdoc.core.annotations.ParameterObject;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.web.PageableDefault;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/** Danh mục Hạng xe theo thời gian (2026-12-24). */
@RestController
@RequestMapping("/api/vehicle-rank-periods")
@RequirePermission(resource = "vehicle-rank-periods")
@RequiredArgsConstructor
public class VehicleRankPeriodController {

    private final VehicleRankPeriodService service;

    @GetMapping
    public ApiResponse<PageResponse<Map<String, Object>>> getAll(
            @RequestParam(required = false, defaultValue = "") String keyword,
            @ParameterObject @PageableDefault(size = 10, sort = "id", direction = Sort.Direction.DESC) Pageable pageable) {
        return ApiResponse.success(service.getAll(keyword, pageable));
    }

    /** Lưu một lượt (Thêm mới / Sửa / Sao chép) — POST vì có thể thêm dòng mới. */
    @PostMapping("/batch")
    public ApiResponse<List<Map<String, Object>>> saveBatch(@Valid @RequestBody VehicleRankPeriodRequests.Batch request) {
        return ApiResponse.success(service.saveBatch(request));
    }

    @DeleteMapping("/bulk")
    public ApiResponse<BulkDeleteResponse> bulkDelete(@Valid @RequestBody BulkDeleteRequest request) {
        return ApiResponse.success(service.bulkDelete(request.getIds()));
    }
}
