package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.service.ReconciliationRowsCache;
import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityManagerFactory;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.orm.jpa.EntityManagerFactoryUtils;
import org.springframework.orm.jpa.EntityManagerHolder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Bộ nhớ đệm DASHBOARD sản lượng (2026-12-10, chủ dự án: "dashboard load đang rất chậm" — đo trên server 8–15 giây mỗi lần
 * đổi khoảng ngày vì dựng lại toàn bộ chuyến Vận tải + Khai thác của khoảng ngày).
 *
 * <p>Kết quả chỉ đổi khi DỮ LIỆU đổi → giữ theo khoá (từ ngày, đến ngày) và dùng lại tới khi {@link ReconciliationRowsCache#version()}
 * (tăng mỗi lần Hibernate ghi một thực thể ảnh hưởng chuyến/danh mục) đổi. Nhiều người mở cùng lúc / bấm lại cùng khoảng chỉ
 * dựng MỘT lần (các lượt sau chờ chung kết quả).
 *
 * <p>2026-12-15 (chủ dự án: "Dashboard load rất lâu"): ban ngày có người nhập liệu liên tục nên số liệu luôn "cũ" → gần như
 * lần mở nào cũng phải dựng lại 1,5–4 giây (43 giây khi máy chủ đang bận). Nay: khoảng ngày ĐÃ từng dựng mà dữ liệu vừa đổi thì
 * trả NGAY bản cũ (đánh dấu {@code stale}) và dựng lại NGẦM một lần (một luồng, phiên đọc dữ liệu riêng) — trình duyệt thấy cờ
 * {@code stale} sẽ tự hỏi lại sau vài giây để lấy số mới. Bản cũ quá {@link #MAX_STALE_MS} thì không dùng (dựng thẳng như trước).
 * Lúc khởi động dựng sẵn tháng hiện tại (đầu tháng → hôm nay) để lần mở đầu tiên sau mỗi lần deploy không phải chờ.
 */
@Component
@Slf4j
public class DashboardCache {

    static final int MAX_ENTRIES = 12;
    /** Bản cũ quá bấy lâu thì không đem ra dùng tạm nữa. */
    static final long MAX_STALE_MS = 10 * 60_000L;

    private record Entry(long version, long builtAt, CompletableFuture<QuickProductionService.Dashboard> result) {}

    private final QuickProductionService service;
    private final ReconciliationRowsCache changeTracker;
    private final EntityManagerFactory emf; // null khi chạy test đơn vị
    private final ExecutorService refresher = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "dashboard-refresh");
        t.setDaemon(true);
        return t;
    });
    private final Map<String, Entry> entries = new LinkedHashMap<>(16, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<String, Entry> eldest) {
            return size() > MAX_ENTRIES;
        }
    };

    @Autowired
    public DashboardCache(QuickProductionService service, ReconciliationRowsCache changeTracker, EntityManagerFactory emf) {
        this.service = service;
        this.changeTracker = changeTracker;
        this.emf = emf;
    }

    DashboardCache(QuickProductionService service, ReconciliationRowsCache changeTracker) {
        this(service, changeTracker, null);
    }

    /** Dựng sẵn tháng hiện tại ngay khi ứng dụng sẵn sàng (không chặn khởi động). */
    @EventListener(ApplicationReadyEvent.class)
    public void warmUp() {
        LocalDate today = LocalDate.now();
        LocalDate[] r = QuickProductionService.range(today.withDayOfMonth(1), today);
        String key = r[0] + "|" + r[1];
        CompletableFuture<QuickProductionService.Dashboard> f = new CompletableFuture<>();
        long v = changeTracker.version();
        synchronized (entries) {
            if (entries.containsKey(key)) return;
            entries.put(key, new Entry(v, System.currentTimeMillis(), f));
        }
        refresher.execute(() -> build(key, r[0], r[1], v, f));
    }

    public QuickProductionService.Dashboard get(LocalDate from, LocalDate to) {
        LocalDate[] r = QuickProductionService.range(from, to);
        String key = r[0] + "|" + r[1];
        long v = changeTracker.version();
        long now = System.currentTimeMillis();
        CompletableFuture<QuickProductionService.Dashboard> mine = null;
        QuickProductionService.Dashboard stale = null;
        Entry hit;
        synchronized (entries) {
            hit = entries.get(key);
            if (hit != null && hit.version() != v) {
                // dữ liệu đã đổi: có sẵn bản cũ (đã dựng xong, chưa quá cũ) → dùng tạm và dựng lại ngầm
                QuickProductionService.Dashboard old = hit.result().isDone() && !hit.result().isCompletedExceptionally()
                        && now - hit.builtAt() < MAX_STALE_MS ? hit.result().join() : null;
                if (old != null) {
                    mine = new CompletableFuture<>();
                    entries.put(key, new Entry(v, now, mine));
                    stale = old;
                    CompletableFuture<QuickProductionService.Dashboard> f = mine;
                    refresher.execute(() -> build(key, r[0], r[1], v, f));
                    return stale.asStale();
                }
            }
            if (hit == null || hit.version() != v) {
                mine = new CompletableFuture<>();
                entries.put(key, new Entry(v, now, mine));
                hit = null;
            }
        }
        if (hit != null) {
            // đang dựng ngầm cho phiên bản này mà chưa xong → chờ chung kết quả (như các lượt cùng lúc)
            return hit.result().join();
        }
        return build(key, r[0], r[1], v, mine, false);
    }

    /** Dựng ngầm trong luồng riêng, có phiên đọc dữ liệu của riêng nó (quan hệ LAZY cần phiên — như open-in-view của yêu cầu). */
    private QuickProductionService.Dashboard build(String key, LocalDate from, LocalDate to, long v, CompletableFuture<QuickProductionService.Dashboard> f) {
        return build(key, from, to, v, f, true);
    }

    private QuickProductionService.Dashboard build(String key, LocalDate from, LocalDate to, long v,
                                                   CompletableFuture<QuickProductionService.Dashboard> f, boolean ownSession) {
        EntityManager em = null;
        try {
            if (ownSession && emf != null && !TransactionSynchronizationManager.hasResource(emf)) {
                em = emf.createEntityManager();
                TransactionSynchronizationManager.bindResource(emf, new EntityManagerHolder(em));
            }
            QuickProductionService.Dashboard d = service.transportDashboard(from, to);
            f.complete(d);
            // dữ liệu đổi trong lúc dựng → kết quả có thể đã cũ: để mục lại (lần sau là bản cũ + dựng ngầm), người đang chờ vẫn nhận kết quả này
            return d;
        } catch (RuntimeException e) {
            f.completeExceptionally(e);
            drop(key, f);
            if (ownSession) {
                log.warn("[DASHBOARD] dựng ngầm {} → {} lỗi: {}", from, to, e.toString());
                return null;
            }
            throw e;
        } finally {
            if (em != null) {
                TransactionSynchronizationManager.unbindResource(emf);
                EntityManagerFactoryUtils.closeEntityManager(em);
            }
        }
    }

    private void drop(String key, CompletableFuture<?> f) {
        synchronized (entries) {
            Entry e = entries.get(key);
            if (e != null && e.result() == f) entries.remove(key);
        }
    }
}
