package com.ecotel.thong_ke_cao_son.dto.request;

import jakarta.validation.constraints.NotNull;
import lombok.Getter;
import lombok.Setter;

import java.time.LocalDate;
import java.util.Map;

/**
 * Một dòng Nhập liệu phân xưởng (Sàng tuyển / Khoan / Cơ khí). {@code data} = các trường nghiệp vụ (chuỗi / số / đúng-sai / null) —
 * kiểm tra chi tiết ở DeptEntryValidator (tối đa 60 khoá, khoá chữ-số-gạch dưới ≤ 40 ký tự, chuỗi ≤ 500 ký tự).
 */
@Getter
@Setter
public class DeptEntryRequest {
    @NotNull(message = "Ngày là bắt buộc")
    private LocalDate reportDate;
    private Long shiftId;
    private String note;
    private Map<String, Object> data;
}
