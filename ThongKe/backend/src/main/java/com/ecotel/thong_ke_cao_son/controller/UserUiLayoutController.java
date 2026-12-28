package com.ecotel.thong_ke_cao_son.controller;

import com.ecotel.thong_ke_cao_son.annotation.PublicApi;
import com.ecotel.thong_ke_cao_son.dto.response.ApiResponse;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.exception.ForbiddenException;
import com.ecotel.thong_ke_cao_son.model.UserUiLayout;
import com.ecotel.thong_ke_cao_son.repository.UserUiLayoutRepository;
import com.ecotel.thong_ke_cao_son.security.AppUserDetails;
import com.ecotel.thong_ke_cao_son.security.SecurityUtils;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.Map;

/**
 * BỐ CỤC GIAO DIỆN THEO TÀI KHOẢN (2026-12-04, chủ dự án: "lưu theo từng account, ai sắp xếp kéo thả sao thì lưu dấu lại",
 * "để sau họ vào không cần kéo thả lại") — hiện dùng cho THỨ TỰ CỘT của bảng nhập liệu Vận tải / Khai thác.
 *
 * Mỗi tài khoản chỉ đọc/ghi bố cục CỦA CHÍNH MÌNH (khoá theo userId trong token). Chỉ nhận các khoá đã khai trong {@link #KEYS};
 * mỗi khoá cần quyền xem ("r") của màn tương ứng. Một endpoint cho nhiều màn nên không gắn @RequirePermission cố định:
 * @PublicApi để PermissionFilter cho qua rồi TỰ kiểm (cùng mẫu {@link CatalogUsageController}); đăng nhập vẫn bắt buộc
 * (SecurityConfig anyRequest().authenticated()).
 */
@RestController
@RequestMapping("/api/ui-layouts")
@RequiredArgsConstructor
public class UserUiLayoutController {

    /** khoá bố cục → resource cần quyền xem */
    static final Map<String, String> KEYS = Map.ofEntries(
            Map.entry("transport-flat-entry", "transport-reports"),
            Map.entry("outsourced-transport-flat-entry", "outsourced-transport-reports"),
            Map.entry("mining-flat-entry", "excavation-reports"),
            // 2026-12-22: thứ tự cột bảng Tạo mới / Chỉnh sửa nhiên liệu Khai thác (giống bảng nhập chuyến)
            Map.entry("mining-fuel-entry", "excavation-reports"),
            // 2026-12-17: thứ tự cột bảng Đối chiếu (kéo thả) — quên khai khoá này thì PUT bị 400 và thứ tự không được lưu
            Map.entry("recon-columns", "reconciliation"),
            // 2026-12-22: như trên cho bảng Đối chiếu Vận tải ↔ Sàng tuyển (khoá "sang-tuyen-columns" chưa được khai nên GET/PUT bị 400)
            Map.entry("sang-tuyen-columns", "reconciliation"),
            // 2026-12-18: thứ tự cột các bảng tab Sản lượng (kéo thả) theo tài khoản
            Map.entry("quick-transport-pivot", "transport-reports"), Map.entry("quick-transport-trips", "transport-reports"),
            Map.entry("quick-mining-pivot", "excavation-reports"), Map.entry("quick-mining-trips", "excavation-reports"),
            Map.entry("quick-sangTuyen-pivot", "entry-sang-tuyen"), Map.entry("quick-sangTuyen-trips", "entry-sang-tuyen"),
            // 2026-12-27: tab Nhiên liệu nhanh — thiếu khoá thì PUT bị 400, thứ tự cột không lưu được
            Map.entry("quick-transportFuel-pivot", "transport-reports"), Map.entry("quick-transportFuel-trips", "transport-reports"),
            Map.entry("quick-miningFuel-pivot", "excavation-reports"), Map.entry("quick-miningFuel-trips", "excavation-reports"));
    static final int MAX_LEN = 10_000;

    /** Chỉ để kiểm JSON hợp lệ. Tự tạo — ứng dụng KHÔNG có bean ObjectMapper (Jackson 2) để tiêm: tiêm vào làm backend không
     *  khởi động được (sự cố deploy 8f3abc3, 2026-12-04). */
    private static final ObjectMapper JSON = new ObjectMapper();

    private final UserUiLayoutRepository repository;

    private String userIdFor(String key) {
        String resource = KEYS.get(key);
        if (resource == null) throw new BadRequestException("Khoá bố cục không hợp lệ: " + key);
        AppUserDetails user = SecurityUtils.currentUser();
        if (user == null || !user.hasPermission(resource, "r")) throw new ForbiddenException("Không có quyền: " + resource + ":r");
        String id = user.getUserId() != null && !user.getUserId().isBlank() ? user.getUserId() : user.getUsername();
        if (id == null || id.isBlank()) throw new ForbiddenException("Không xác định được tài khoản");
        return id;
    }

    @PublicApi
    @GetMapping("/{key}")
    public ApiResponse<Map<String, Object>> get(@PathVariable String key) {
        String userId = userIdFor(key);
        Map<String, Object> body = new HashMap<>();
        body.put("value", repository.findById(new UserUiLayout.Key(userId, key)).map(UserUiLayout::getValue).orElse(null));
        return ApiResponse.success(body);
    }

    /** body {"value": "<JSON>"}; value trống/null = xoá (về bố cục mặc định). */
    @PublicApi
    @PutMapping("/{key}")
    public ApiResponse<Map<String, Object>> put(@PathVariable String key, @RequestBody(required = false) Map<String, Object> request) {
        String userId = userIdFor(key);
        Object raw = request == null ? null : request.get("value");
        String value = raw == null ? null : String.valueOf(raw);
        if (value == null || value.isBlank()) {
            repository.deleteById(new UserUiLayout.Key(userId, key));
        } else {
            if (value.length() > MAX_LEN) throw new BadRequestException("Bố cục quá dài");
            try {
                JSON.readTree(value);
            } catch (Exception e) {
                throw new BadRequestException("Bố cục không phải JSON hợp lệ");
            }
            repository.save(new UserUiLayout(userId, key, value, LocalDateTime.now()));
        }
        Map<String, Object> body = new HashMap<>();
        body.put("value", value == null || value.isBlank() ? null : value);
        return ApiResponse.success(body);
    }
}
