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
            List<LocalDate> dates = new java.util.ArrayList<>(tripRepository.findDistinctApprovedReportDates());
            if (dates.isEmpty()) {
                return;
            }
            log.info("Tính bù sản lượng lúc khởi động: {} ngày có chuyến đã duyệt", dates.size());
            // 2026-12-23: tháng còn dòng tính theo công thức trắc địa CŨ (có TĐ.Tổng m3 mà chưa có TĐ.tanL1) cũng tính lại một lần.
            recalculateListener.recalculateForDates(dates,
                    month -> !resultRepository.existsByProductionDateBetweenAndReportPeriodIsNull(
                            month.atDay(1), month.atEndOfMonth())
                            || resultRepository.existsByProductionDateBetweenAndSurveyM3IsNotNullAndTdTonL1IsNull(
                            month.atDay(1), month.atEndOfMonth())
                            // 2026-12-23 chiều: TĐ.Tổng m3 làm tròn 3 chữ số — tháng còn số 6 chữ số tính lại một lần.
                            || resultRepository.existsUnroundedSurveyM3(month.atDay(1), month.atEndOfMonth())
                            // 2026-12-28: Tổng m3 của dòng DaXit.NK làm tròn 3 chữ số như bảng tính.
                            || resultRepository.existsUnroundedTotalM3(month.atDay(1), month.atEndOfMonth())
                            // 2026-12-24: tháng chưa lưu tấn trước khi nhân Hệ số than nhập kho (mẫu số của Hệ số than nhập kho / Hệ số trừ đá) tính lại một lần.
                            || resultRepository.existsByProductionDateBetweenAndTotalTonIsNotNullAndTotalTonBeforeCoalIsNull(month.atDay(1), month.atEndOfMonth()));
        } catch (Exception e) {
            log.error("Tính bù sản lượng lúc khởi động thất bại", e);
        }
    }
}
