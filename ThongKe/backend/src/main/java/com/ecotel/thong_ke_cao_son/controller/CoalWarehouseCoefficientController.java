package com.ecotel.thong_ke_cao_son.controller;

import com.ecotel.thong_ke_cao_son.annotation.RequirePermission;
import com.ecotel.thong_ke_cao_son.dto.request.BulkDeleteRequest;
import com.ecotel.thong_ke_cao_son.dto.request.CoalWarehouseCoefficientRequest;
import com.ecotel.thong_ke_cao_son.dto.response.ApiResponse;
import com.ecotel.thong_ke_cao_son.dto.response.BulkDeleteResponse;
import com.ecotel.thong_ke_cao_son.dto.response.PageResponse;
import com.ecotel.thong_ke_cao_son.dto.response.CoalWarehouseCoefficientResponse;
import com.ecotel.thong_ke_cao_son.service.CoalWarehouseCoefficientService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springdoc.core.annotations.ParameterObject;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.web.PageableDefault;
import org.springframework.web.bind.annotation.*;
import java.util.List;

/** Danh mục Hệ số than nhập kho (Thời gian, Than nhập kho tự nhập; Tổng tấn NKSXLĐ sau trừ đá và Hệ số tự tính) — 2026-12-24. */
@RestController
@RequestMapping("/api/coal-warehouse-coefficients")
@RequirePermission(resource = "coal-warehouse-coefficients")
@RequiredArgsConstructor
public class CoalWarehouseCoefficientController {

    private final CoalWarehouseCoefficientService service;

    @GetMapping
    public ApiResponse<PageResponse<CoalWarehouseCoefficientResponse>> getAll(
            @RequestParam(required = false, defaultValue = "") String keyword,
            @ParameterObject
            @PageableDefault(size = 10, sort = "effectiveFrom", direction = Sort.Direction.DESC) Pageable pageable) {
        return ApiResponse.success(service.getAll(keyword, pageable));
    }

    @GetMapping("/{id}")
    public ApiResponse<CoalWarehouseCoefficientResponse> getById(@PathVariable Long id) {
        return ApiResponse.success(service.getById(id));
    }

    @PostMapping
    public ApiResponse<CoalWarehouseCoefficientResponse> create(@Valid @RequestBody CoalWarehouseCoefficientRequest request) {
        return ApiResponse.success(service.create(request));
    }

    @PostMapping("/bulk")
    public ApiResponse<List<CoalWarehouseCoefficientResponse>> bulkCreate(
            @Valid @RequestBody List<CoalWarehouseCoefficientRequest> requests) {
        return ApiResponse.success(service.bulkCreate(requests));
    }

    @PutMapping("/{id}")
    public ApiResponse<CoalWarehouseCoefficientResponse> update(
            @PathVariable Long id, @Valid @RequestBody CoalWarehouseCoefficientRequest request) {
        return ApiResponse.success(service.update(id, request));
    }

    @DeleteMapping("/{id}")
    public ApiResponse<Void> delete(@PathVariable Long id) {
        service.delete(id);
        return ApiResponse.success(null);
    }

    @DeleteMapping("/bulk")
    public ApiResponse<BulkDeleteResponse> bulkDelete(@Valid @RequestBody BulkDeleteRequest request) {
        return ApiResponse.success(service.bulkDelete(request.getIds()));
    }
}
