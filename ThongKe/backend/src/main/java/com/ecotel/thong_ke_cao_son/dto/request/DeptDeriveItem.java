package com.ecotel.thong_ke_cao_son.dto.request;

import java.math.BigDecimal;
import java.time.LocalDate;

/**
 * Một dòng đang nhập của Nhập liệu Sàng tuyển tiêu thụ cần tính các cột suy luận (Mô hình, Tỷ trọng, Tổng m3, Tổng tấn). Các
 * danh mục gửi bằng MÃ — đúng giá trị ô chọn trên biểu. Thiếu ô nào thì cột phụ thuộc ô đó để trống.
 */
public record DeptDeriveItem(
        LocalDate reportDate,
        String cargoType,
        String vehicleNo,
        String excavator,
        String excavationArea,
        Integer tripCount,
        BigDecimal deduction,
        BigDecimal weighedTon) {
}
