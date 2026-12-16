package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.model.SystemSetting;
import com.ecotel.thong_ke_cao_son.repository.SystemSettingRepository;
import com.ecotel.thong_ke_cao_son.security.AppUserDetails;
import com.ecotel.thong_ke_cao_son.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.regex.Pattern;

/**
 * Mẫu bố cục biểu nhập DÙNG CHUNG cho mọi người (2026-12-17, chủ dự án: tiêu đề cột biểu Năng suất khoan "để dạng text nhập, có thể
 * thêm xoá được", "3 nhóm phải giống nhau"). Lưu trong {@code system_settings}, khoá {@code layout.<loại>.<tên>}, giá trị là chuỗi
 * (JSON do giao diện tự dựng / kiểm) — máy chủ chỉ kiểm tên khoá và độ dài.
 */
@Service
@RequiredArgsConstructor
public class UiLayoutService {

    private static final Pattern NAME = Pattern.compile("[a-z0-9-]{1,40}");
    static final int MAX_LEN = 20_000;

    private final SystemSettingRepository repository;

    static String key(String kind, String name) {
        if (name == null || !NAME.matcher(name).matches()) throw new BadRequestException("Tên mẫu không hợp lệ.");
        return "layout." + kind + "." + name;
    }

    @Transactional(readOnly = true)
    public String get(String kind, String name) {
        return repository.findById(key(kind, name)).map(SystemSetting::getValue).orElse(null);
    }

    @Transactional
    public String put(String kind, String name, String value) {
        if (value != null && value.length() > MAX_LEN) throw new BadRequestException("Mẫu quá dài.");
        String k = key(kind, name);
        SystemSetting s = repository.findById(k).orElseGet(() -> {
            SystemSetting n = new SystemSetting();
            n.setKey(k);
            return n;
        });
        s.setValue(value == null || value.isBlank() ? null : value);
        s.setUpdatedAt(LocalDateTime.now());
        AppUserDetails user = SecurityUtils.currentUser();
        s.setUpdatedBy(user != null ? (user.getFullName() != null ? user.getFullName() : user.getUsername()) : null);
        repository.save(s);
        return s.getValue();
    }
}
