package com.ecotel.thong_ke_cao_son.controller;

import com.ecotel.thong_ke_cao_son.annotation.PublicApi;
import com.ecotel.thong_ke_cao_son.dto.response.ApiResponse;
import com.ecotel.thong_ke_cao_son.exception.ForbiddenException;
import com.ecotel.thong_ke_cao_son.security.AppUserDetails;
import com.ecotel.thong_ke_cao_son.security.SecurityUtils;
import com.ecotel.thong_ke_cao_son.service.CatalogDeletionService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * "Danh mục này đang được dùng ở đâu" — hiện trong hộp xác nhận xoá (chủ dự án 2026-11-30). Một endpoint chung cho mọi danh
 * mục nên KHÔNG gắn được @RequirePermission cố định: đánh dấu @PublicApi để PermissionFilter cho qua, rồi TỰ kiểm tra đăng nhập
 * + quyền xem ("r") của chính danh mục đó (resource = đoạn đường dẫn, vd "unloading-points").
 */
@RestController
@RequestMapping("/api/catalog-usage")
@RequiredArgsConstructor
public class CatalogUsageController {

    private final CatalogDeletionService deletions;

    @PublicApi
    @GetMapping("/{segment}/{id}")
    public ApiResponse<Map<String, Object>> usage(@PathVariable String segment, @PathVariable long id) {
        AppUserDetails user = SecurityUtils.currentUser();
        if (user == null || !user.hasPermission(segment, "r")) {
            throw new ForbiddenException("Không có quyền xem danh mục " + segment);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        var table = deletions.tableFor(segment);
        List<CatalogDeletionService.Usage> usages = table.map(t -> deletions.usage(t, id)).orElse(List.of());
        out.put("softDeleteSupported", table.isPresent());
        out.put("usages", usages);
        out.put("total", usages.stream().mapToLong(CatalogDeletionService.Usage::count).sum());
        return ApiResponse.success(out);
    }
}
