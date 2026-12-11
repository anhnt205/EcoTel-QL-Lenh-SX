package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.repository.ProductionResultRepository;
import com.ecotel.thong_ke_cao_son.repository.TransportReportTripRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.util.List;

/**
 * Tính BÙ sản lượng lúc khởi động (2026-11-27; theo THÁNG, không dùng kỳ từ 2026-11-30).
 *
 * <p>Chuyến được duyệt trước khi có tự động tính (hoặc lúc tính lỗi) chưa từng được tính — sự kiện duyệt đã qua, không
 * bắn lại. Lúc ứng dụng sẵn sàng: lấy các ngày có chuyến Vận tải ĐÃ DUYỆT, và CHỈ tính những THÁNG CHƯA có kết quả
 * tính theo tháng (tháng đã có giữ nguyên — không ghi đè lúc khởi động; tháng chỉ có kết quả CŨ gắn kỳ thì tính lại theo
 * tháng, để xoá kỳ đó không làm mất sản lượng). Lỗi không làm hỏng khởi động.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class ProductionStartupCatchUp {

    private final TransportReportTripRepository tripRepository;
    private final ProductionResultRepository resultRepository;
    private final ProductionAutoRecalculateListener recalculateListener;

    @EventListener(ApplicationReadyEvent.class)
    public void catchUp() {
        try {
            List<LocalDate> dates = tripRepository.findDistinctReportedReportDates();
            if (dates.isEmpty()) {
                return;
            }
            log.info("Tính bù sản lượng lúc khởi động: {} ngày có chuyến đã báo", dates.size());
            recalculateListener.recalculateForDates(dates,
                    // 2026-12-12 (QĐ-33): luôn tính lại THÁNG NÀY và THÁNG TRƯỚC (đang nhập liệu, quy tắc tính đổi theo bản phát hành);
                    // tháng cũ hơn chỉ tính khi chưa có kết quả.
                    month -> !month.isBefore(java.time.YearMonth.now().minusMonths(1))
                            || !resultRepository.existsByProductionDateBetweenAndReportPeriodIsNull(month.atDay(1), month.atEndOfMonth()));
        } catch (Exception e) {
            log.error("Tính bù sản lượng lúc khởi động thất bại", e);
        }
    }
}
