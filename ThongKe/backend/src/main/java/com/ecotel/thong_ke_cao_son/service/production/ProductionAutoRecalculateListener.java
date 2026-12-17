package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.event.ReconciliationApprovedEvent;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.exception.PeriodNotFullyApprovedException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.LocalDate;
import java.time.YearMonth;
import java.util.Collection;
import java.util.Set;
import java.util.TreeSet;
import java.util.function.Predicate;
import java.util.function.Supplier;

/**
 * Đối chiếu duyệt xong thì sản lượng TỰ TÍNH (chủ dự án chốt 2026-09-10; nhắc lại 2026-11-27: "sau khi duyệt sẽ tự động
 * tính sản lượng trong tab Thống kê sản lượng").
 *
 * <p><b>Từ 2026-11-30 KHÔNG còn dùng Kỳ báo cáo</b> (chủ dự án: "xoá hết logic kỳ"; "kỳ = khoảng thời gian chọn khi xuất
 * báo cáo, phần mềm tự lấy số liệu theo khoảng đó"; "hiện tại muốn xây dựng số liệu lên đã"): tính lại theo THÁNG của các
 * ngày vừa duyệt ({@link ProductionCalculationService#calculateMonth}), không tạo kỳ, không tìm kỳ, không bị chặn bởi kỳ
 * đã chốt. Chỉ chuyến ĐÃ DUYỆT được tính (QĐ-25).
 *
 * <p>Chạy SAU KHI giao dịch duyệt đã COMMIT ({@code AFTER_COMMIT}) để đọc được dữ liệu vừa duyệt; mỗi tháng tính trong
 * GIAO DỊCH MỚI (REQUIRES_NEW) — gọi thẳng hàm {@code @Transactional} (REQUIRED) lúc này sẽ "tham gia" giao dịch đã
 * commit và thay đổi KHÔNG được ghi xuống CSDL (lỗi thật 2026-11-27).
 *
 * <p>Lỗi: "tháng chưa có chuyến nào đã duyệt" ({@link PeriodNotFullyApprovedException}) là bình thường → chỉ log debug.
 * Lỗi nghiệp vụ/dữ liệu thật (thiếu STD, tỷ trọng…) → log ERROR để biết mà khai bổ sung; giao dịch duyệt gốc đã commit,
 * không rollback được, không ném tiếp. Lần duyệt sau (hoặc khởi động lại — {@link ProductionStartupCatchUp}) tính lại.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class ProductionAutoRecalculateListener {

    private final ProductionCalculationService productionCalculationService;
    /** Chạy từng tháng trong giao dịch MỚI — null trong test đơn vị thì chạy thẳng. */
    private final PlatformTransactionManager transactionManager;

    /**
     * Kết quả lần tự tính GẦN NHẤT của từng tháng (2026-12-05, chủ dự án bỏ nút tính: "Mọi thứ được cập nhật tự động tính")
     * — để màn Sản lượng / Dashboard báo "tháng 12 chưa tính được vì thiếu STD…" thay vì chỉ ghi log máy chủ.
     */
    public record MonthStatus(String month, boolean ok, String message, int tripCount, int excludedTripCount,
                              java.time.LocalDateTime at) {}

    private final java.util.Map<YearMonth, MonthStatus> statuses = new java.util.concurrent.ConcurrentHashMap<>();

    /** Trạng thái tự tính của các tháng đã thử tính, tháng mới nhất trước. */
    public java.util.List<MonthStatus> statuses() {
        return statuses.entrySet().stream()
                .sorted(java.util.Map.Entry.<YearMonth, MonthStatus>comparingByKey().reversed())
                .map(java.util.Map.Entry::getValue)
                .toList();
    }

    public MonthStatus statusOf(YearMonth month) {
        return statuses.get(month);
    }

    /**
     * Chờ gom bao nhiêu ms trước khi tính — nhiều lần lưu liên tiếp trong khoảng này chỉ tính mỗi tháng MỘT lần.
     */
    static final long COALESCE_MS = 1500;

    /** Các tháng đang chờ tính nền (sau duyệt / lưu chuyến). */
    private final Set<YearMonth> pendingMonths = java.util.concurrent.ConcurrentHashMap.newKeySet();
    private final java.util.concurrent.atomic.AtomicBoolean drainScheduled = new java.util.concurrent.atomic.AtomicBoolean();
    private volatile java.util.concurrent.ScheduledExecutorService background;
    /** Chỉ test đơn vị đặt true: tính ngay trên luồng gọi thay vì luồng nền. */
    boolean inline;

    /**
     * Sau khi duyệt / lưu chuyến: CHỈ ghi nhận tháng cần tính rồi trả về ngay — việc tính (2–3 giây mỗi tháng) chạy trên
     * luồng nền, gom các lần lưu liên tiếp. Lỗi thật 2026-12-17: tính đồng bộ trên luồng request + {@code synchronized}
     * khiến mỗi lần lưu chuyến ở Nhập liệu khai thác xếp hàng 10–16 giây, trình duyệt bỏ đợi (499) → "không lưu được".
     */
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onApproved(ReconciliationApprovedEvent event) {
        if (inline) {
            recalculateForDates(event.getReportDates(), month -> true);
            return;
        }
        for (LocalDate d : event.getReportDates()) {
            if (d != null) pendingMonths.add(YearMonth.from(d));
        }
        if (!pendingMonths.isEmpty() && drainScheduled.compareAndSet(false, true)) {
            background().schedule(this::drainPending, COALESCE_MS, java.util.concurrent.TimeUnit.MILLISECONDS);
        }
    }

    /** Hạ cờ TRƯỚC khi lấy tháng: lần lưu đến giữa lúc đang tính sẽ tự lên lịch lượt tiếp theo (luồng nền chỉ có một). */
    private void drainPending() {
        drainScheduled.set(false);
        for (YearMonth month : new TreeSet<>(pendingMonths)) {
            pendingMonths.remove(month);
            recalculateQuietly(month);
        }
    }

    private java.util.concurrent.ScheduledExecutorService background() {
        java.util.concurrent.ScheduledExecutorService ex = background;
        if (ex == null) {
            synchronized (pendingMonths) {
                ex = background;
                if (ex == null) {
                    ex = java.util.concurrent.Executors.newSingleThreadScheduledExecutor(r -> {
                        Thread t = new Thread(r, "production-after-save");
                        t.setDaemon(true);
                        return t;
                    });
                    background = ex;
                }
            }
        }
        return ex;
    }

    @jakarta.annotation.PreDestroy
    void shutdown() {
        java.util.concurrent.ScheduledExecutorService ex = background;
        if (ex != null) ex.shutdownNow();
    }

    /**
     * Tính lại các THÁNG chứa những ngày cho trước (mỗi tháng đúng một lần).
     * {@code shouldCalc} lọc tháng — lượt tính bù lúc khởi động chỉ tính tháng CHƯA có kết quả.
     */
    public void recalculateForDates(Collection<LocalDate> dates, Predicate<YearMonth> shouldCalc) {
        Set<YearMonth> months = new TreeSet<>();
        for (LocalDate d : dates) {
            if (d != null) months.add(YearMonth.from(d));
        }
        for (YearMonth month : months) {
            try {
                if (!inNewTx(() -> shouldCalc.test(month))) continue;
            } catch (Exception e) {
                log.error("Không kiểm tra được tháng {} để tự động tính sản lượng", month, e);
                continue;
            }
            recalculateQuietly(month);
        }
    }

    /**
     * Tính lại MỘT tháng, nuốt lỗi (ghi trạng thái + log). {@code synchronized}: lượt tính sau khi duyệt (luồng request),
     * lượt tự tính khi sửa danh mục (luồng nền) và nút làm mới KHÔNG chạy chồng nhau trên cùng dữ liệu kết quả.
     */
    public synchronized MonthStatus recalculateQuietly(YearMonth month) {
        MonthStatus st;
        try {
            ProductionCalculationService.CalculationSummary s =
                    inNewTx(() -> productionCalculationService.calculateMonth(month));
            int trips = s == null ? 0 : s.getTripCount();
            int excluded = s == null ? 0 : s.getExcludedTripCount();
            log.info("Tự động tính sản lượng tháng {}: {} chuyến đã duyệt, bỏ qua {} chuyến chưa duyệt", month, trips, excluded);
            st = new MonthStatus(month.toString(), true, null, trips, excluded, java.time.LocalDateTime.now());
        } catch (PeriodNotFullyApprovedException e) {
            // Bình thường: tháng chưa có chuyến nào đã duyệt đối chiếu. KHÔNG log lỗi.
            log.debug("Tháng {} chưa có chuyến đã duyệt để tính: {}", month, e.getMessage());
            st = new MonthStatus(month.toString(), true, e.getMessage(), 0, 0, java.time.LocalDateTime.now());
        } catch (BadRequestException e) {
            // Lỗi nghiệp vụ/dữ liệu THẬT (thiếu STD, tỷ trọng…) — phải thấy được để khai bổ sung.
            MonthStatus prev = statuses.get(month);
            if (prev == null || prev.ok() || !e.getMessage().equals(prev.message())) {
                log.error("Tự động tính sản lượng tháng {} thất bại (lỗi nghiệp vụ/dữ liệu): {}", month, e.getMessage());
            }
            st = new MonthStatus(month.toString(), false, e.getMessage(), 0, 0, java.time.LocalDateTime.now());
        } catch (Exception e) {
            log.error("Lỗi không mong đợi khi tự động tính sản lượng tháng {}", month, e);
            st = new MonthStatus(month.toString(), false, "Lỗi không mong đợi: " + e.getMessage(), 0, 0, java.time.LocalDateTime.now());
        }
        statuses.put(month, st);
        return st;
    }

    private <T> T inNewTx(Supplier<T> work) {
        if (transactionManager == null) {
            return work.get();
        }
        TransactionTemplate tx = new TransactionTemplate(transactionManager);
        tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        return tx.execute(status -> work.get());
    }
}
