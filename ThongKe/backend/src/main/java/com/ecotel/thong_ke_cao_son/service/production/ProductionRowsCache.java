package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.dto.response.ApiResponse;
import com.ecotel.thong_ke_cao_son.dto.response.ProductionReportRowResponse;
import com.ecotel.thong_ke_cao_son.service.ReconciliationRowsCache;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.zip.GZIPInputStream;
import java.util.zip.GZIPOutputStream;

/**
 * Bộ nhớ đệm DÒNG BÁO CÁO THỐNG KÊ SẢN LƯỢNG (2026-12-22, chủ dự án: "mở các màn thống kê sản lượng đơ quá").
 *
 * <p>Đo trên 6883: toàn bộ lịch sử = 41.000 dòng × 108 trường = 104 MB JSON, mỗi lần mở dựng ~5 giây và giữ ~hàng trăm MB bộ nhớ
 * trên máy chủ; mỗi lượt tự tính lại sản lượng lại khiến MỌI màn đang mở tải lại đúng khối đó cùng lúc.
 *
 * <p>Nay kết quả của một khoảng ngày được dựng MỘT lần, đã chuyển JSON + nén gzip (~7% dung lượng gốc) và giữ lại tới khi kết quả sản
 * lượng đổi ({@link #bump()}, gọi sau mỗi lần ghi/xoá {@code ProductionResult}) hoặc quá {@link #TTL_MS} (phòng đổi tên danh mục
 * không đi qua tính lại). Nhiều người / nhiều lượt tải lại cùng khoảng ngày chỉ dựng chung một lần (các lượt sau chờ kết quả).
 */
@Component
@Slf4j
public class ProductionRowsCache {

    static final int MAX_ENTRIES = 6;
    static final long TTL_MS = 120_000L;

    private static final java.util.concurrent.atomic.AtomicLong VERSION = new java.util.concurrent.atomic.AtomicLong();

    /** Kết quả sản lượng vừa đổi: bỏ mọi bản đệm. Trong giao dịch thì bump thêm một lần SAU commit (lượt đọc chen giữa không giữ số cũ). */
    public static void bump() {
        VERSION.incrementAndGet();
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    VERSION.incrementAndGet();
                }
            });
        }
    }

    private record Entry(long version, long builtAt, CompletableFuture<byte[]> gzip) {
    }

    private final ProductionReportService reportService;
    private final ObjectMapper mapper;
    private final ReconciliationRowsCache changeTracker;
    private final Map<String, Entry> entries = new LinkedHashMap<>(16, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<String, Entry> eldest) {
            return size() > MAX_ENTRIES;
        }
    };

    public ProductionRowsCache(ProductionReportService reportService, ObjectMapper mapper, ReconciliationRowsCache changeTracker) {
        this.reportService = reportService;
        this.mapper = mapper;
        this.changeTracker = changeTracker;
    }

    /** JSON {@code ApiResponse} của khoảng ngày, đã nén gzip — trả thẳng cho trình duyệt kèm {@code Content-Encoding: gzip}. */
    public byte[] gzipped(LocalDate from, LocalDate to) {
        String key = from + "|" + to;
        // đổi kết quả sản lượng HOẶC bất kỳ dữ liệu nguồn nào (chuyến xoá kéo theo dòng kết quả qua khoá ngoại CASCADE, danh mục đổi tên…)
        long v = VERSION.get() + changeTracker.version();
        long now = System.currentTimeMillis();
        CompletableFuture<byte[]> shared = null;
        CompletableFuture<byte[]> mine = null;
        synchronized (entries) {
            Entry e = entries.get(key);
            if (e != null && e.version() == v && now - e.builtAt() < TTL_MS && !e.gzip().isCompletedExceptionally()) {
                shared = e.gzip();
            } else {
                mine = new CompletableFuture<>();
                entries.put(key, new Entry(v, now, mine));
            }
        }
        if (shared != null) {
            try {
                return shared.join();
            } catch (CompletionException ex) {
                if (ex.getCause() instanceof RuntimeException re) throw re;
                throw ex;
            }
        }
        try {
            long t0 = System.nanoTime();
            java.util.List<ProductionReportRowResponse> rows = reportService.getRowsByDate(from, to);
            byte[] json = mapper.writeValueAsBytes(ApiResponse.success(rows));
            long t1 = System.nanoTime();
            byte[] gz = gzip(json);
            log.info("[SAN-LUONG-TK] {} → {}: {} dòng, JSON {} KB → gzip {} KB, dựng {} ms + nén {} ms",
                    from, to, rows.size(), json.length / 1024, gz.length / 1024, (t1 - t0) / 1_000_000, (System.nanoTime() - t1) / 1_000_000);
            mine.complete(gz);
            return gz;
        } catch (IOException ex) {
            UncheckedIOException wrapped = new UncheckedIOException(ex);
            fail(key, mine, wrapped);
            throw wrapped;
        } catch (RuntimeException ex) {
            fail(key, mine, ex);
            throw ex;
        }
    }

    private void fail(String key, CompletableFuture<byte[]> f, RuntimeException ex) {
        f.completeExceptionally(ex);
        synchronized (entries) {
            Entry e = entries.get(key);
            if (e != null && e.gzip() == f) entries.remove(key);
        }
    }

    /** Nén tốc độ cao (mức 1): JSON số liệu nén rất tốt, không cần mức cao tốn CPU. */
    static byte[] gzip(byte[] raw) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream(Math.max(1024, raw.length / 8));
        try (GZIPOutputStream gz = new GZIPOutputStream(out) {
            {
                def.setLevel(java.util.zip.Deflater.BEST_SPEED);
            }
        }) {
            gz.write(raw);
        }
        return out.toByteArray();
    }

    /** Khách không nhận gzip (hiếm) → giải nén trước khi trả. */
    public static byte[] gunzip(byte[] gz) {
        try (GZIPInputStream in = new GZIPInputStream(new ByteArrayInputStream(gz))) {
            return in.readAllBytes();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
