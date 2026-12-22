package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.model.TransportReport;
import com.ecotel.thong_ke_cao_son.model.TransportReportTrip;
import com.ecotel.thong_ke_cao_son.repository.TransportReportRepository;
import com.ecotel.thong_ke_cao_son.repository.TransportReportTripRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;

/**
 * SINH BÙ dòng DaXit.NK lúc khởi động (2026-12-22, chủ dự án: "pm phải sinh tự động chứ"): phiếu Vận tải từ
 * {@link DaXitSplitService#NET_FROM} có chuyến NKSXLĐ (khu vực CS) mà chưa có dòng DaXit.NK cùng chữ ký thì sinh — gồm các chuyến tháng 12
 * nhập TRƯỚC khi có tính năng tách đá (376 chuyến lúc triển khai). Chạy mỗi lần khởi động nhưng chỉ thêm dòng còn THIẾU (đã có thì thôi),
 * không gỡ / không sửa dòng nào. Có sinh thì báo Đối chiếu + tính lại sản lượng các ngày đó để dòng đá lên bảng Sản lượng thống kê.
 * Lỗi không làm hỏng khởi động.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class DaXitBackfill {

    private final TransportReportTripRepository tripRepository;
    private final TransportReportRepository reportRepository;
    private final DaXitSplitService daXitSplitService;
    private final ReconciliationEventPublisher eventPublisher;

    @EventListener(ApplicationReadyEvent.class)
    @Transactional
    public void onReady() {
        try {
            int n = backfill(LocalDate.now().plusDays(1));
            if (n > 0) log.info("Sinh bù dòng DaXit.NK: {} dòng", n);
            // Tấn NKSXLĐ trừ đá DaXit.NK áp mọi tháng (2026-12-22): ngày còn kết quả chưa trừ đá thì tính lại
            Set<LocalDate> stale = new TreeSet<>();
            for (Object d : tripRepository.findDatesWithCoalNotNetOfRock()) {
                if (d instanceof LocalDate ld) stale.add(ld);
                else if (d instanceof java.sql.Date sd) stale.add(sd.toLocalDate());
            }
            if (!stale.isEmpty()) {
                log.info("Tính lại {} ngày có tấn NKSXLĐ chưa trừ đá DaXit.NK", stale.size());
                eventPublisher.publishApproved(stale);
            }
        } catch (Exception e) {
            log.error("Sinh bù dòng DaXit.NK thất bại", e);
        }
    }

    /** @return số dòng DaXit.NK đã sinh */
    public int backfill(LocalDate to) {
        Map<Long, TransportReport> reports = new LinkedHashMap<>();
        for (TransportReportTrip t : tripRepository.findByReportDateBetween(DaXitSplitService.NET_FROM, to)) {
            if (DaXitSplitService.isCoal(t)) reports.putIfAbsent(t.getTransportReport().getId(), t.getTransportReport());
        }
        int created = 0;
        Set<LocalDate> dates = new TreeSet<>();
        for (TransportReport r : reports.values()) {
            int n = daXitSplitService.ensureTwins(r);
            if (n > 0) {
                reportRepository.save(r);
                dates.add(r.getReportDate());
                created += n;
            }
        }
        if (created > 0) {
            eventPublisher.publishChanged();
            eventPublisher.publishApproved(dates);
        }
        return created;
    }
}
