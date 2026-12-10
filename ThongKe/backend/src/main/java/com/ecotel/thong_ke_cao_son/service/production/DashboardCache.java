package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.service.ReconciliationRowsCache;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.CompletableFuture;

/**
 * Bộ nhớ đệm DASHBOARD sản lượng (2026-12-10, chủ dự án: "dashboard load đang rất chậm" — đo trên server 8–15 giây mỗi lần
 * đổi khoảng ngày vì dựng lại toàn bộ chuyến Vận tải + Khai thác của khoảng ngày).
 *
 * <p>Kết quả chỉ đổi khi DỮ LIỆU đổi → giữ theo khoá (từ ngày, đến ngày) và dùng lại tới khi {@link ReconciliationRowsCache#version()}
 * (tăng mỗi lần Hibernate ghi một thực thể ảnh hưởng chuyến/danh mục) đổi. Nhiều người mở cùng lúc / bấm lại cùng khoảng chỉ
 * dựng MỘT lần (các lượt sau chờ chung kết quả). (Không dựng sẵn ngoài luồng yêu cầu: tra danh mục cần phiên đọc của yêu cầu.)
 */
@Component
@Slf4j
public class DashboardCache {

    static final int MAX_ENTRIES = 12;

    private record Entry(long version, CompletableFuture<QuickProductionService.Dashboard> result) {}

    private final QuickProductionService service;
    private final ReconciliationRowsCache changeTracker;
    private final Map<String, Entry> entries = new LinkedHashMap<>(16, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<String, Entry> eldest) {
            return size() > MAX_ENTRIES;
        }
    };

    public DashboardCache(QuickProductionService service, ReconciliationRowsCache changeTracker) {
        this.service = service;
        this.changeTracker = changeTracker;
    }

    public QuickProductionService.Dashboard get(LocalDate from, LocalDate to) {
        LocalDate[] r = QuickProductionService.range(from, to);
        String key = r[0] + "|" + r[1];
        long v = changeTracker.version();
        CompletableFuture<QuickProductionService.Dashboard> mine = null;
        Entry hit;
        synchronized (entries) {
            hit = entries.get(key);
            if (hit == null || hit.version() != v) {
                mine = new CompletableFuture<>();
                entries.put(key, new Entry(v, mine));
                hit = null;
            }
        }
        if (hit != null) return hit.result().join();
        try {
            QuickProductionService.Dashboard d = service.transportDashboard(r[0], r[1]);
            mine.complete(d);
            // dữ liệu đổi trong lúc dựng → kết quả có thể đã cũ: bỏ mục, lần sau dựng lại (người đang chờ vẫn nhận kết quả này)
            if (changeTracker.version() != v) drop(key, mine);
            return d;
        } catch (RuntimeException e) {
            mine.completeExceptionally(e);
            drop(key, mine);
            throw e;
        }
    }

    private void drop(String key, CompletableFuture<?> f) {
        synchronized (entries) {
            Entry e = entries.get(key);
            if (e != null && e.result() == f) entries.remove(key);
        }
    }
}
