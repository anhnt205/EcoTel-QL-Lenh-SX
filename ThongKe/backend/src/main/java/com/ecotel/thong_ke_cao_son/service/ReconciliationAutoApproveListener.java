package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.event.ReconciliationChangedEvent;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.LocalDate;
import java.util.Set;

/**
 * Tự duyệt cặp Vận tải–Khai thác KHỚP (2026-11-30, chủ dự án: "bỏ phần duyệt; Đối chiếu hiển thị sai lệch là được,
 * chuyến nào không sai lệch sẽ tự động được tính sản lượng").
 *
 * <p>Chạy sau MỌI thay đổi ảnh hưởng Đối chiếu (báo chuyến, sửa, gửi lại… — {@link ReconciliationChangedEvent}, SAU KHI
 * giao dịch đó commit) và một lần lúc khởi động. Cặp vừa duyệt → phát {@code publishApproved} để sản lượng tháng đó tự
 * tính lại ({@code ProductionAutoRecalculateListener}) và {@code publishChanged} để màn Đối chiếu tự làm mới. Lần chạy
 * kế tiếp do chính {@code publishChanged} đó gây ra không duyệt thêm gì (đã hết cặp PENDING khớp) nên không lặp mãi.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class ReconciliationAutoApproveListener {

    private final ReconciliationService reconciliationService;
    private final ReconciliationEventPublisher eventPublisher;
    private final PlatformTransactionManager transactionManager;

    /**
     * 2026-12-08 (chủ dự án: "đang lưu dữ liệu rất chậm, xử lý chỉnh sửa cũng chậm"): trước đây lượt tự duyệt (quét toàn bộ Đối
     * chiếu, 1–3 giây) chạy NGAY TRÊN request lưu/sửa — mỗi lần lưu phải chờ thêm. Nay chạy trên MỘT luồng nền, GỘP các lần gọi
     * dồn dập (nhiều lần lưu trong ~0,3 giây = một lượt; đang chạy mà có thay đổi mới thì chạy thêm đúng một lượt sau đó).
     */
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onChanged(ReconciliationChangedEvent event) {
        requestRun();
    }

    private final java.util.concurrent.ScheduledExecutorService executor =
            java.util.concurrent.Executors.newSingleThreadScheduledExecutor(r -> {
                Thread t = new Thread(r, "reconciliation-auto-approve");
                t.setDaemon(true);
                return t;
            });
    private final java.util.concurrent.atomic.AtomicBoolean scheduled = new java.util.concurrent.atomic.AtomicBoolean(false);

    void requestRun() {
        if (!scheduled.compareAndSet(false, true)) return; // đã hẹn một lượt chưa chạy → lượt đó sẽ thấy cả thay đổi này
        executor.schedule(() -> {
            scheduled.set(false); // từ đây thay đổi mới sẽ hẹn thêm một lượt (chạy sau lượt này trên cùng luồng)
            run();
        }, 300, java.util.concurrent.TimeUnit.MILLISECONDS);
    }

    @jakarta.annotation.PreDestroy
    void shutdown() {
        executor.shutdownNow();
    }

    @EventListener(ApplicationReadyEvent.class)
    public void onStartup() {
        run();
    }

    void run() {
        try {
            TransactionTemplate tx = new TransactionTemplate(transactionManager);
            tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
            tx.executeWithoutResult(status -> {
                Set<LocalDate> dates = reconciliationService.autoApproveMatched();
                if (!dates.isEmpty()) {
                    log.info("Tự duyệt cặp chuyến khớp ở {} ngày: {}", dates.size(), dates);
                    // phát TRONG giao dịch -> các listener AFTER_COMMIT chạy khi giao dịch này commit
                    eventPublisher.publishApproved(dates);
                    eventPublisher.publishChanged();
                }
            });
        } catch (Exception e) {
            log.error("Tự duyệt cặp chuyến khớp thất bại", e);
        }
    }
}
