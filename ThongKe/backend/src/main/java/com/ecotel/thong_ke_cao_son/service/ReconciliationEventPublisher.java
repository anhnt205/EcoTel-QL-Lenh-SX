package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.event.ReconciliationApprovedEvent;
import com.ecotel.thong_ke_cao_son.event.ReconciliationChangedEvent;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.LocalDate;
import java.util.LinkedHashSet;
import java.util.Set;

/**
 * Cổng DUY NHẤT để báo "dữ liệu ảnh hưởng tới Đối chiếu vừa đổi" — tiêm vào
 * {@link TransportReportService}, {@link ExcavationReportService},
 * {@link ReconciliationService} thay vì mỗi nơi tự gọi thẳng
 * {@code SimpMessagingTemplate}, để đổi cơ chế thông báo sau này (nếu có) chỉ
 * sửa đúng 1 chỗ.
 *
 * <p>Publish qua {@link ApplicationEventPublisher} (sự kiện Spring nội bộ,
 * không phải gửi WebSocket ngay) để việc gửi thật sự có thể đợi tới khi
 * transaction COMMIT xong — xem {@code ReconciliationWebSocketNotifier}. Gửi
 * ngay trong lúc transaction đang chạy sẽ có khả năng client vừa nhận tín hiệu
 * "có đổi" đã gọi lại API TRƯỚC KHI dữ liệu thật sự nằm trong CSDL, đọc lại số
 * cũ, y hệt lỗi vẫn đang cố sửa.
 *
 * <p><b>MỘT sự kiện mỗi giao dịch</b> (2026-12-08, chủ dự án: "đang lưu dữ liệu rất chậm"): lưu hàng loạt N phiếu trong một
 * giao dịch trước đây phát N sự kiện "đã đổi" → sau commit chạy N lượt tự duyệt toàn bộ Đối chiếu (mỗi lượt 1–3 giây, ngay
 * trên request lưu) và gửi N tín hiệu realtime → mọi màn đang mở tải lại toàn bộ dữ liệu N lần. Thực tế 6883: lưu 1 lần mất
 * 234 giây. Nay trong cùng giao dịch chỉ phát một lần; "đã duyệt" thì GỘP ngày vào một sự kiện.
 */
@Component
@RequiredArgsConstructor
public class ReconciliationEventPublisher {

    private static final Object CHANGED_KEY = new Object();
    private static final Object APPROVED_KEY = new Object();

    private final ApplicationEventPublisher applicationEventPublisher;

    public void publishChanged() {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            if (markerOf(CHANGED_KEY) != null) return;
            TransactionSynchronizationManager.registerSynchronization(new Marker(CHANGED_KEY, Boolean.TRUE));
        }
        applicationEventPublisher.publishEvent(new ReconciliationChangedEvent(this));
    }

    /**
     * Báo "vừa duyệt xong ít nhất 1 chuyến của (các) ngày này" — kích hoạt tự
     * động tính lại báo cáo sản lượng của (các) kỳ chứa những ngày đó, xem
     * {@code ProductionAutoRecalculateListener}. Không gọi khi
     * {@code reportDates} rỗng (không có gì mới được DUYỆT trong lần gọi này).
     * Gọi nhiều lần trong một giao dịch → các ngày được gộp vào sự kiện đầu (listener chạy sau commit nên thấy đủ).
     */
    public void publishApproved(Set<LocalDate> reportDates) {
        if (reportDates == null || reportDates.isEmpty()) return;
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            Marker m = markerOf(APPROVED_KEY);
            if (m != null) {
                @SuppressWarnings("unchecked")
                Set<LocalDate> merged = (Set<LocalDate>) m.value;
                merged.addAll(reportDates);
                return;
            }
            Set<LocalDate> dates = new LinkedHashSet<>(reportDates);
            TransactionSynchronizationManager.registerSynchronization(new Marker(APPROVED_KEY, dates));
            applicationEventPublisher.publishEvent(new ReconciliationApprovedEvent(this, dates));
            return;
        }
        applicationEventPublisher.publishEvent(new ReconciliationApprovedEvent(this, reportDates));
    }

    /**
     * Dấu "giao dịch này đã phát" — đặt trong DANH SÁCH ĐỒNG BỘ của chính giao dịch (không dùng resource theo luồng): giao dịch
     * lồng REQUIRES_NEW (vd lượt tự duyệt chạy sau commit) được Spring cấp danh sách riêng nên vẫn phát sự kiện của nó bình thường.
     */
    private static Marker markerOf(Object key) {
        for (TransactionSynchronization s : TransactionSynchronizationManager.getSynchronizations()) {
            if (s instanceof Marker m && m.key == key) return m;
        }
        return null;
    }

    private record Marker(Object key, Object value) implements TransactionSynchronization {
    }
}
