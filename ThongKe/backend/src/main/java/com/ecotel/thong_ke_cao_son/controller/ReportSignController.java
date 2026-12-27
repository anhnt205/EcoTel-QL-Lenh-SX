package com.ecotel.thong_ke_cao_son.controller;

import com.ecotel.thong_ke_cao_son.annotation.PublicApi;
import com.ecotel.thong_ke_cao_son.dto.response.ApiResponse;
import com.ecotel.thong_ke_cao_son.security.AppUserDetails;
import com.ecotel.thong_ke_cao_son.service.ReportSignService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * Trình ký / Ký duyệt báo cáo. {@code @PublicApi} chỉ bỏ kiểm quyền theo module: vẫn PHẢI đăng nhập (SecurityConfig), và quyền trên từng
 * biên bản / chữ ký do {@link ReportSignService} kiểm (người trình, người được gửi ký, chủ chữ ký).
 */
@PublicApi
@RestController
@RequestMapping("/api/report-signs")
@RequiredArgsConstructor
public class ReportSignController {

    private final ReportSignService service;

    @GetMapping("/people")
    public ApiResponse<List<ReportSignService.Person>> people(@RequestParam(required = false, defaultValue = "") String keyword) {
        return ApiResponse.success(service.people(keyword));
    }

    @PostMapping
    public ApiResponse<ReportSignService.RequestView> create(@RequestBody ReportSignService.CreateInput body,
                                                            @AuthenticationPrincipal AppUserDetails me) {
        return ApiResponse.success(service.create(body, me));
    }

    @GetMapping("/inbox")
    public ApiResponse<List<ReportSignService.RequestView>> inbox(@AuthenticationPrincipal AppUserDetails me) {
        return ApiResponse.success(service.inbox(me));
    }

    @GetMapping("/sent")
    public ApiResponse<List<ReportSignService.RequestView>> sent(@AuthenticationPrincipal AppUserDetails me) {
        return ApiResponse.success(service.sent(me));
    }

    @GetMapping("/{id:[0-9]{1,18}}")
    public ApiResponse<ReportSignService.Detail> detail(@PathVariable Long id, @AuthenticationPrincipal AppUserDetails me) {
        return ApiResponse.success(service.detail(id, me));
    }

    @PostMapping("/{id:[0-9]{1,18}}/sign")
    public ApiResponse<ReportSignService.RequestView> sign(@PathVariable Long id, @AuthenticationPrincipal AppUserDetails me) {
        return ApiResponse.success(service.sign(id, me));
    }

    @PostMapping("/{id:[0-9]{1,18}}/reject")
    public ApiResponse<ReportSignService.RequestView> reject(@PathVariable Long id, @RequestBody Map<String, String> body,
                                                            @AuthenticationPrincipal AppUserDetails me) {
        return ApiResponse.success(service.reject(id, body == null ? null : body.get("note"), me));
    }

    @PostMapping("/{id:[0-9]{1,18}}/cancel")
    public ApiResponse<ReportSignService.RequestView> cancel(@PathVariable Long id, @AuthenticationPrincipal AppUserDetails me) {
        return ApiResponse.success(service.cancel(id, me));
    }

    @GetMapping("/signatures/me")
    public ApiResponse<ReportSignService.SignatureView> mySignature(@AuthenticationPrincipal AppUserDetails me) {
        return ApiResponse.success(service.mySignature(me));
    }

    @GetMapping("/signatures/{mongoId:[0-9a-fA-F]{24}}")
    public ApiResponse<ReportSignService.SignatureView> signature(@PathVariable String mongoId, @AuthenticationPrincipal AppUserDetails me) {
        return ApiResponse.success(service.signature(mongoId, me));
    }

    @PutMapping("/signatures/{mongoId:[0-9a-fA-F]{24}}")
    public ApiResponse<ReportSignService.SignatureView> saveSignature(@PathVariable String mongoId, @RequestBody Map<String, String> body,
                                                                     @AuthenticationPrincipal AppUserDetails me) {
        return ApiResponse.success(service.saveSignature(mongoId, body == null ? null : body.get("image"), me));
    }

    @DeleteMapping("/signatures/{mongoId:[0-9a-fA-F]{24}}")
    public ApiResponse<Void> deleteSignature(@PathVariable String mongoId, @AuthenticationPrincipal AppUserDetails me) {
        service.deleteSignature(mongoId, me);
        return ApiResponse.success(null);
    }
}
