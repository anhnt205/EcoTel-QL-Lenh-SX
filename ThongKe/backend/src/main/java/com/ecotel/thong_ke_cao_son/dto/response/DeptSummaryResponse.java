package com.ecotel.thong_ke_cao_son.dto.response;

import java.math.BigDecimal;
import java.util.List;

/**
 * Sản lượng Nhập liệu phân xưởng đã GOM tại máy chủ (không trả từng dòng nhập — docs/PERFORMANCE_CONVENTIONS.md): mỗi dòng =
 * một tổ hợp Máy xúc × Ca × Chủng loại hàng × Vị trí xuất × Vị trí nhập; kèm các giá trị cho ô lọc ĐVQL máy / Số xe của khoảng ngày.
 */
public record DeptSummaryResponse(List<Line> lines, List<String> excavatorDeptOptions, List<String> vehicleNoOptions) {

    /** {@code tonQa} = tổng "Tổng tấn (QA)"; {@code entries} = số dòng nhập gộp vào. */
    public record Line(String excavator, Integer shift, String cargoType, String fromPoint, String toPoint, BigDecimal tonQa, long entries) {
    }
}
