package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.event.ReconciliationChangedEvent;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

import java.sql.Date;
import java.time.YearMonth;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * QĐ-26 (2026-12-19): sản lượng tháng gồm cả chuyến Vận tải đã báo chưa duyệt (tạm tính) — nên khi nhập liệu Vận tải đổi
 * (báo chuyến, sửa, xoá, gửi lại) thì các tháng còn chuyến chưa duyệt phải TỰ tính lại, không chờ tới lúc duyệt.
 *
 * <p>Tải (docs/PERFORMANCE_CONVENTIONS.md): KHÔNG tính trên luồng request. Sự kiện "Đối chiếu đã đổi" chỉ hẹn MỘT lượt nền
 * sau {@link #DELAY_S} giây (mọi lần lưu trong khoảng đó gộp vào lượt này). Lượt nền lấy dấu vân tay dữ liệu Vận tải từng
 * tháng còn chuyến chưa duyệt (một câu SQL gộp, không nạp chuyến) và CHỈ tính lại tháng có dấu khác lần trước — tháng cũ
 * không ai sửa thì không tính lại. Lúc khởi động chạy một lượt (dấu trống → tính các tháng có chuyến chưa duyệt).
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class ProductionPendingRefresher {

    static final long DELAY_S = 60;

    /** Tháng có chuyến Vận tải đã báo (không nháp) chưa duyệt — dùng chỉ mục ix_transport_trip_pending. */
    static final String MONTHS_SQL = """
            SELECT DISTINCT date_trunc('month', tr.report_date)::date
            FROM transport_report_trips t JOIN transport_reports tr ON tr.id = t.transport_report_id
            WHERE t.status IN ('PENDING', 'REVISION_REQUESTED') AND tr.outsourced = false
            """;

    /** Dấu vân tay chuyến Vận tải (không nháp) của tháng: số chuyến + tổng băm nội dung chuyến và phiếu. */
    static final String FINGERPRINT_SQL = """
            SELECT count(*) || ':' || COALESCE(sum(hashtext(t::text || tr::text)::bigint), 0)
            FROM transport_report_trips t JOIN transport_reports tr ON tr.id = t.transport_report_id
            WHERE tr.report_date BETWEEN ? AND ? AND t.status <> 'DRAFT' AND tr.outsourced = false
            """;

    private final JdbcTemplate jdbc;
    private final ProductionAutoRecalculateListener recalculateListener;

    @Value("${thongke.production.include-pending:true}")
    private boolean enabled = true;

    private final Map<YearMonth, String> fingerprints = new ConcurrentHashMap<>();
    private final AtomicBoolean scheduled = new AtomicBoolean();
    private volatile ScheduledExecutorService executor;

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onChanged(ReconciliationChangedEvent event) {
        schedule(DELAY_S);
    }

    @EventListener(ApplicationReadyEvent.class)
    public void onStartup() {
        schedule(DELAY_S);
    }

    private void schedule(long delaySeconds) {
        if (!enabled || !scheduled.compareAndSet(false, true)) return;
        executor().schedule(() -> {
            scheduled.set(false); // thay đổi đến trong lúc đang chạy sẽ hẹn thêm một lượt
            try {
                refresh();
            } catch (Exception e) {
                log.error("Tự tính lại sản lượng tạm tính (chuyến chưa duyệt) thất bại", e);
            }
        }, delaySeconds, TimeUnit.SECONDS);
    }

    /** Tính lại các tháng còn chuyến chưa duyệt mà dữ liệu Vận tải đã đổi từ lượt trước. */
    void refresh() {
        List<java.time.LocalDate> months = jdbc.queryForList(MONTHS_SQL, java.time.LocalDate.class);
        for (java.time.LocalDate first : months) {
            YearMonth month = YearMonth.from(first);
            String fp = jdbc.queryForObject(FINGERPRINT_SQL, String.class,
                    Date.valueOf(month.atDay(1)), Date.valueOf(month.atEndOfMonth()));
            if (fp == null || fp.equals(fingerprints.get(month))) continue;
            log.info("Nhập liệu Vận tải tháng {} đã đổi → tính lại sản lượng (gồm chuyến chưa duyệt, QĐ-26)", month);
            // Chỉ nhớ dấu khi tính được — tính lỗi thì lượt sau (khi có thay đổi tiếp) thử lại.
            if (recalculateListener.recalculateQuietly(month).ok()) fingerprints.put(month, fp);
        }
    }

    private ScheduledExecutorService executor() {
        ScheduledExecutorService ex = executor;
        if (ex == null) {
            synchronized (fingerprints) {
                ex = executor;
                if (ex == null) {
                    ex = Executors.newSingleThreadScheduledExecutor(r -> {
                        Thread t = new Thread(r, "production-pending-refresh");
                        t.setDaemon(true);
                        return t;
                    });
                    executor = ex;
                }
            }
        }
        return ex;
    }

    @jakarta.annotation.PreDestroy
    void shutdown() {
        ScheduledExecutorService ex = executor;
        if (ex != null) ex.shutdownNow();
    }
}
