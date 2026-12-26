package com.ecotel.thong_ke_cao_son.controller;

import com.ecotel.thong_ke_cao_son.annotation.RequirePermission;
import com.ecotel.thong_ke_cao_son.dto.request.KhaiThacCatalogRequests;
import com.ecotel.thong_ke_cao_son.service.MonthlyCatalogService;
import com.ecotel.thong_ke_cao_son.service.MudSplitCoefficientService;
import com.ecotel.thong_ke_cao_son.service.ShiftNormService;
import com.ecotel.thong_ke_cao_son.service.XitCoefficientService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** 3 danh mục phục vụ form Nhập liệu Khai thác (chủ dự án 2026-11-30). */
public final class KhaiThacCatalogControllers {

    private KhaiThacCatalogControllers() {}

    /** Hệ số tách bùn theo xe. */
    @RestController
    @RequestMapping("/api/mud-split-coefficients")
    @RequirePermission(resource = "mud-split-coefficients")
    @RequiredArgsConstructor
    public static class MudSplit extends MonthlyCatalogControllerBase<KhaiThacCatalogRequests.MudSplit> {
        private final MudSplitCoefficientService service;

        @Override
        protected MonthlyCatalogService<?, KhaiThacCatalogRequests.MudSplit> service() { return service; }
    }

    /** Định mức ca theo máy xúc. */
    @RestController
    @RequestMapping("/api/shift-norms")
    @RequirePermission(resource = "shift-norms")
    @RequiredArgsConstructor
    public static class ShiftNorms extends MonthlyCatalogControllerBase<KhaiThacCatalogRequests.ShiftNormReq> {
        private final ShiftNormService service;

        @Override
        protected MonthlyCatalogService<?, KhaiThacCatalogRequests.ShiftNormReq> service() { return service; }
    }

    /** Năng suất xúc (966): theo tháng, theo chủng loại máy xúc; năng suất + đơn giá theo hạng máy A/B/C. */
    @RestController
    @RequestMapping("/api/excavator-productivities-966")
    @RequirePermission(resource = "excavator-productivities-966")
    @RequiredArgsConstructor
    public static class ExcavatorProductivity966 extends MonthlyCatalogControllerBase<KhaiThacCatalogRequests.ExcavatorProductivityReq> {
        private final com.ecotel.thong_ke_cao_son.service.ExcavatorProductivityService service;

        @Override
        protected MonthlyCatalogService<?, KhaiThacCatalogRequests.ExcavatorProductivityReq> service() { return service; }
    }

    /** Hệ số tấn DDLT (theo tháng, theo chủng loại hàng). */
    @RestController
    @RequestMapping("/api/ddlt-coefficients")
    @RequirePermission(resource = "ddlt-coefficients")
    @RequiredArgsConstructor
    public static class Ddlt extends MonthlyCatalogControllerBase<KhaiThacCatalogRequests.Ddlt> {
        private final com.ecotel.thong_ke_cao_son.service.DdltCoefficientService service;

        @Override
        protected MonthlyCatalogService<?, KhaiThacCatalogRequests.Ddlt> service() { return service; }
    }

    /** Hệ số xít (theo tháng, theo nơi chuyển đến). */
    @RestController
    @RequestMapping("/api/xit-coefficients")
    @RequirePermission(resource = "xit-coefficients")
    @RequiredArgsConstructor
    public static class Xit extends MonthlyCatalogControllerBase<KhaiThacCatalogRequests.Xit> {
        private final XitCoefficientService service;

        @Override
        protected MonthlyCatalogService<?, KhaiThacCatalogRequests.Xit> service() { return service; }
    }
}
