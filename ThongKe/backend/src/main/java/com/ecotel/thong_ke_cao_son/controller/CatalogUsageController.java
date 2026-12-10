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
        // Bảng không xoá mềm (vd Xe) vẫn tra nơi đang dùng — để hộp xác nhận nói đúng cái sẽ xảy ra khi xoá (2026-12-10)
        List<CatalogDeletionService.Usage> usages = table.or(() -> deletions.tableForUsage(segment))
                .map(t -> deletions.usage(t, id)).orElse(List.of());
        out.put("softDeleteSupported", table.isPresent());
        out.put("usages", usages);
        out.put("total", usages.stream().mapToLong(CatalogDeletionService.Usage::count).sum());
        if (table.isEmpty() && "devices".equals(segment) && !usages.isEmpty()) {
            long real = usages.stream().filter(u -> com.ecotel.thong_ke_cao_son.service.DeviceService.BUSINESS_TABLES.contains(u.table()))
                    .mapToLong(CatalogDeletionService.Usage::count).sum();
            out.put("blocked", real > 0);
            out.put("note", real > 0
                    ? "KHÔNG xóa được: xe này đã có phiếu / chuyến thật. Hãy xóa hoặc chuyển các phiếu đó sang xe khác trước."
                    : "Các dòng cấu hình ở trên sẽ được xóa kèm theo xe.");
        }
        return ApiResponse.success(out);
    }
}
