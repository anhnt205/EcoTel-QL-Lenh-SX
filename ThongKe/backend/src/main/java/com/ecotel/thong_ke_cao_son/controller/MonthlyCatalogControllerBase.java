package com.ecotel.thong_ke_cao_son.controller;

import com.ecotel.thong_ke_cao_son.dto.request.BulkDeleteRequest;
import com.ecotel.thong_ke_cao_son.dto.response.ApiResponse;
import com.ecotel.thong_ke_cao_son.dto.response.BulkDeleteResponse;
import com.ecotel.thong_ke_cao_son.dto.response.PageResponse;
import com.ecotel.thong_ke_cao_son.service.MonthlyCatalogService;
import jakarta.validation.Valid;
import org.springdoc.core.annotations.ParameterObject;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.web.PageableDefault;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/** Các API CRUD chung của danh mục theo tháng (xem {@link MonthlyCatalogService}). Lớp con gắn đường dẫn + quyền. */
public abstract class MonthlyCatalogControllerBase<R> {

    protected abstract MonthlyCatalogService<?, R> service();

    @GetMapping
    public ApiResponse<PageResponse<Map<String, Object>>> getAll(
            @RequestParam(required = false, defaultValue = "") String keyword,
            @ParameterObject @PageableDefault(size = 10, sort = "id", direction = Sort.Direction.DESC) Pageable pageable) {
        return ApiResponse.success(service().getAll(keyword, pageable));
    }

    @GetMapping("/{id}")
    public ApiResponse<Map<String, Object>> getById(@PathVariable Long id) {
        return ApiResponse.success(service().getById(id));
    }

    @PostMapping
    public ApiResponse<Map<String, Object>> create(@Valid @RequestBody R request) {
        return ApiResponse.success(service().create(request));
    }

    @PostMapping("/bulk")
    public ApiResponse<List<Map<String, Object>>> bulkCreate(@Valid @RequestBody List<R> requests) {
        return ApiResponse.success(service().bulkCreate(requests));
    }

    @PutMapping("/{id}")
    public ApiResponse<Map<String, Object>> update(@PathVariable Long id, @Valid @RequestBody R request) {
        return ApiResponse.success(service().update(id, request));
    }

    @DeleteMapping("/{id}")
    public ApiResponse<Void> delete(@PathVariable Long id) {
        service().delete(id);
        return ApiResponse.success(null);
    }

    @DeleteMapping("/bulk")
    public ApiResponse<BulkDeleteResponse> bulkDelete(@Valid @RequestBody BulkDeleteRequest request) {
        return ApiResponse.success(service().bulkDelete(request.getIds()));
    }
}
