package com.ecotel.thong_ke_cao_son.controller;

import com.ecotel.thong_ke_cao_son.annotation.RequirePermission;
import com.ecotel.thong_ke_cao_son.dto.response.ApiResponse;
import com.ecotel.thong_ke_cao_son.enums.DeptEntryKind;
import com.ecotel.thong_ke_cao_son.service.DeptEntryService;
import com.ecotel.thong_ke_cao_son.service.grid.GridEngine;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 3 Nhập liệu phân xưởng (2026-12-09, chủ dự án: "giống Nhập liệu Vận tải"): mỗi loại một đường dẫn + một quyền riêng. Đường dẫn là
 * hằng ở đây nên slug lạ ({@code /api/dept-entries/abc/…}) không khớp controller nào → 404. Giữ resource ở annotation KHỚP
 * {@link DeptEntryKind#resource()} và {@code PermissionResources.ALL} (có test).
 */
public final class DeptEntryControllers {

    private DeptEntryControllers() {
    }

    /** Sàng tuyển tiêu thụ. */
    @RestController
    @RequestMapping("/api/dept-entries/sang-tuyen")
    @RequirePermission(resource = "entry-sang-tuyen")
    public static class SangTuyen extends DeptEntryControllerBase {
        public SangTuyen(DeptEntryService service) {
            super(service, DeptEntryKind.SANG_TUYEN);
        }

        @PostMapping("/grid")
        @RequirePermission(resource = "entry-sang-tuyen", action = "r")
        public ApiResponse<GridEngine.Page> grid(@RequestBody GridEngine.Request request) {
            return gridPage(request);
        }

        @PostMapping("/grid/values")
        @RequirePermission(resource = "entry-sang-tuyen", action = "r")
        public ApiResponse<GridEngine.Values> gridValues(@RequestBody GridEngine.Request request) {
            return gridColumnValues(request);
        }
    }

    /** Khoan. */
    @RestController
    @RequestMapping("/api/dept-entries/khoan")
    @RequirePermission(resource = "entry-khoan")
    public static class Khoan extends DeptEntryControllerBase {
        public Khoan(DeptEntryService service) {
            super(service, DeptEntryKind.KHOAN);
        }

        @PostMapping("/grid")
        @RequirePermission(resource = "entry-khoan", action = "r")
        public ApiResponse<GridEngine.Page> grid(@RequestBody GridEngine.Request request) {
            return gridPage(request);
        }

        @PostMapping("/grid/values")
        @RequirePermission(resource = "entry-khoan", action = "r")
        public ApiResponse<GridEngine.Values> gridValues(@RequestBody GridEngine.Request request) {
            return gridColumnValues(request);
        }
    }

    /** Cơ khí cầu đường. */
    @RestController
    @RequestMapping("/api/dept-entries/co-khi")
    @RequirePermission(resource = "entry-co-khi")
    public static class CoKhi extends DeptEntryControllerBase {
        public CoKhi(DeptEntryService service) {
            super(service, DeptEntryKind.CO_KHI);
        }

        @PostMapping("/grid")
        @RequirePermission(resource = "entry-co-khi", action = "r")
        public ApiResponse<GridEngine.Page> grid(@RequestBody GridEngine.Request request) {
            return gridPage(request);
        }

        @PostMapping("/grid/values")
        @RequirePermission(resource = "entry-co-khi", action = "r")
        public ApiResponse<GridEngine.Values> gridValues(@RequestBody GridEngine.Request request) {
            return gridColumnValues(request);
        }
    }
}
