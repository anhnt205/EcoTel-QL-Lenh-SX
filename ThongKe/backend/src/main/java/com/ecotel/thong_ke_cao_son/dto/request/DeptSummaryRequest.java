package com.ecotel.thong_ke_cao_son.dto.request;

import java.time.LocalDate;
import java.util.List;

/** Bộ lọc tab Sản lượng của Nhập liệu phân xưởng: khoảng ngày (bắt buộc, tối đa 93 ngày) + ĐVQL máy / Số xe (rỗng = tất cả). */
public record DeptSummaryRequest(LocalDate fromDate, LocalDate toDate, List<String> excavatorDepts, List<String> vehicleNos) {
}
