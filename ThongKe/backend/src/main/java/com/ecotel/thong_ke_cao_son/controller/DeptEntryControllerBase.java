package com.ecotel.thong_ke_cao_son.controller;

import com.ecotel.thong_ke_cao_son.dto.request.BulkDeleteRequest;
import com.ecotel.thong_ke_cao_son.dto.request.DeptEntryRequest;
import com.ecotel.thong_ke_cao_son.dto.response.ApiResponse;
import com.ecotel.thong_ke_cao_son.dto.response.BulkDeleteResponse;
import com.ecotel.thong_ke_cao_son.dto.response.DeptEntryResponse;
import com.ecotel.thong_ke_cao_son.enums.DeptEntryKind;
import com.ecotel.thong_ke_cao_son.service.DeptEntryService;
import com.ecotel.thong_ke_cao_son.service.grid.GridEngine;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * Các thao tác chung của 3 Nhập liệu phân xưởng. Lớp cơ sở KHÔNG gắn đường dẫn và quyền: mỗi controller con tự khai
 * {@code @RequestMapping} + {@code @RequirePermission} (bộ lọc quyền đọc annotation trên lớp cụ thể) — mỗi loại một resource riêng.
 *
 * <p>Hai thao tác ĐỌC dù dùng POST ({@code /grid}, {@code /grid/values}) PHẢI khai {@code action = "r"} ngay ở lớp con (annotation
 * trên method không mang được resource của lớp con nếu đặt ở lớp cơ sở) — nếu không bộ lọc suy POST = "c" (quyền Thêm).
 * Có test {@code DeptEntryControllersPermissionTest} giữ chỗ này.
 */
public abstract class DeptEntryControllerBase {

    private final DeptEntryService service;
    private final DeptEntryKind kind;

    protected DeptEntryControllerBase(DeptEntryService service, DeptEntryKind kind) {
        this.service = service;
        this.kind = kind;
    }

    /** Thân của {@code POST /grid} — lớp con gọi, kèm {@code @RequirePermission(action = "r")}. */
    protected ApiResponse<GridEngine.Page> gridPage(GridEngine.Request request) {
        return ApiResponse.success(service.grid(kind, request));
    }

    /** Thân của {@code POST /grid/values}. */
    protected ApiResponse<GridEngine.Values> gridColumnValues(GridEngine.Request request) {
        return ApiResponse.success(service.values(kind, request));
    }

    @PostMapping("/bulk")
    public ApiResponse<List<DeptEntryResponse>> bulkCreate(@Valid @RequestBody List<@Valid DeptEntryRequest> requests) {
        return ApiResponse.created(service.bulkCreate(kind, requests));
    }

    @GetMapping("/{id}")
    public ApiResponse<DeptEntryResponse> getById(@PathVariable Long id) {
        return ApiResponse.success(service.get(kind, id));
    }

    @PutMapping("/{id}")
    public ApiResponse<DeptEntryResponse> update(@PathVariable Long id, @Valid @RequestBody DeptEntryRequest request) {
        return ApiResponse.success(service.update(kind, id, request));
    }

    @DeleteMapping("/bulk")
    public ApiResponse<BulkDeleteResponse> bulkDelete(@Valid @RequestBody BulkDeleteRequest request) {
        return ApiResponse.success(service.bulkDelete(kind, request.getIds()));
    }
}
