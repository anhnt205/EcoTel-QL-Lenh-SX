package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.ReconciliationSearchRequest;
import com.ecotel.thong_ke_cao_son.dto.response.ReconciliationRowResponse;
import com.ecotel.thong_ke_cao_son.model.ProductionResult;
import com.ecotel.thong_ke_cao_son.model.ReportPeriodAudit;
import com.ecotel.thong_ke_cao_son.model.SurveyCoefficient;
import com.ecotel.thong_ke_cao_son.model.UserUiLayout;
import com.ecotel.thong_ke_cao_son.security.AppUserDetails;
import com.ecotel.thong_ke_cao_son.security.SecurityUtils;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import jakarta.persistence.EntityManagerFactory;
import lombok.extern.slf4j.Slf4j;
import org.hibernate.engine.spi.SessionFactoryImplementor;
import org.hibernate.event.service.spi.EventListenerRegistry;
import org.hibernate.event.spi.EventType;
import org.hibernate.event.spi.PostDeleteEvent;
import org.hibernate.event.spi.PostDeleteEventListener;
import org.hibernate.event.spi.PostInsertEvent;
import org.hibernate.event.spi.PostInsertEventListener;
import org.hibernate.event.spi.PostUpdateEvent;
import org.hibernate.event.spi.PostUpdateEventListener;
import org.hibernate.persister.entity.EntityPersister;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.Supplier;

/**
 * Bộ nhớ đệm DÒNG ĐỐI CHIẾU (2026-12-06, chủ dự án: "Chỗ đối chiếu ấn vào load vẫn chậm mất khoảng 3s. Hãy nghiên cứu kỹ
 * lại cho tôi. Tăng tốc độ < 1s").
 *
 * <p>Dựng ~11.000 dòng (đọc chuyến, ghép cặp, tra quyết định/lịch sử) mất ~1 giây mỗi lần mở trang. Kết quả chỉ đổi khi
 * DỮ LIỆU đổi, nên giữ lại theo khoá (bộ lọc + phạm vi đơn vị của người xem) và dùng lại tới khi có thay đổi:
 * <ul>
 *   <li>{@link #version} tăng mỗi khi Hibernate ghi BẤT KỲ thực thể nào (trừ {@link #IGNORED}: kết quả sản lượng, hệ số
 *       trắc địa, bố cục giao diện, nhật ký kỳ — không ảnh hưởng dòng đối chiếu), và tăng LẦN NỮA sau khi giao dịch
 *       kết thúc — tránh trường hợp một lượt đọc chen giữa lúc ghi và lúc commit giữ lại số liệu cũ.</li>
 *   <li>Mục đệm chỉ dùng khi phiên bản lúc dựng = phiên bản hiện tại; khác → dựng lại.</li>
 *   <li>Sau mỗi đợt thay đổi (gom {@link #WARM_DELAY_MS} ms) và lúc khởi động: dựng SẴN bộ lọc mặc định của trang
 *       (tất cả thời gian, phạm vi toàn bộ) trên luồng nền → người dùng bấm vào là có ngay.</li>
 * </ul>
 * Câu lệnh JPQL/SQL hàng loạt (@Modifying) không phát sự kiện Hibernate — nơi nào dùng phải gọi {@link #invalidate()}.
 */
@Component
@Slf4j
public class ReconciliationRowsCache implements PostInsertEventListener, PostUpdateEventListener, PostDeleteEventListener {

    static final Set<Class<?>> IGNORED = Set.of(ProductionResult.class, SurveyCoefficient.class, UserUiLayout.class,
            ReportPeriodAudit.class);
    static final long WARM_DELAY_MS = 1500;
    static final int MAX_ENTRIES = 6;
    /** Bộ lọc mặc định của trang Đối chiếu (ô ngày trống = tất cả thời gian) — xem lib/utils ALL_TIME_FROM/TO. */
    static final LocalDate ALL_FROM = LocalDate.of(2000, 1, 1);
    static final LocalDate ALL_TO = LocalDate.of(2099, 12, 31);

    private record Entry(long version, List<ReconciliationRowResponse> rows) {}

    private final ReconciliationService service;
    private final EntityManagerFactory entityManagerFactory;
    private final PlatformTransactionManager transactionManager;

    private final AtomicLong version = new AtomicLong();
    private final Map<String, Entry> entries = new LinkedHashMap<>(16, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<String, Entry> eldest) {
            return size() > MAX_ENTRIES;
        }
    };
    private final AtomicBoolean warmScheduled = new AtomicBoolean();
    private final ScheduledExecutorService executor = Executors.newSingleThreadScheduledExecutor(r -> {
        Thread t = new Thread(r, "reconciliation-cache-warm");
        t.setDaemon(true);
        return t;
    });

    public ReconciliationRowsCache(ReconciliationService service, EntityManagerFactory entityManagerFactory,
                                   PlatformTransactionManager transactionManager) {
        this.service = service;
        this.entityManagerFactory = entityManagerFactory;
        this.transactionManager = transactionManager;
    }

    @PostConstruct
    void registerHibernateListeners() {
        if (entityManagerFactory == null) return; // test đơn vị
        EventListenerRegistry registry = entityManagerFactory.unwrap(SessionFactoryImplementor.class)
                .getServiceRegistry().getService(EventListenerRegistry.class);
        registry.appendListeners(EventType.POST_INSERT, this);
        registry.appendListeners(EventType.POST_UPDATE, this);
        registry.appendListeners(EventType.POST_DELETE, this);
    }

    @PreDestroy
    void shutdown() {
        executor.shutdownNow();
    }

    @EventListener(ApplicationReadyEvent.class)
    public void warmOnStartup() {
        scheduleWarm();
    }

    // ── theo dõi thay đổi ───────────────────────────────────────────────

    static boolean affectsRows(Object entity) {
        if (entity == null) return false;
        for (Class<?> c = entity.getClass(); c != null && c != Object.class; c = c.getSuperclass()) {
            if (IGNORED.contains(c)) return false;
        }
        return true;
    }

    @Override
    public void onPostInsert(PostInsertEvent event) {
        if (affectsRows(event.getEntity())) invalidate();
    }

    @Override
    public void onPostUpdate(PostUpdateEvent event) {
        if (affectsRows(event.getEntity())) invalidate();
    }

    @Override
    public void onPostDelete(PostDeleteEvent event) {
        if (affectsRows(event.getEntity())) invalidate();
    }

    @Override
    public boolean requiresPostCommitHandling(EntityPersister persister) {
        return false;
    }

    /** Dữ liệu đã đổi: bỏ mọi mục đệm (ngay và một lần nữa khi giao dịch hiện tại kết thúc), rồi dựng sẵn lại. */
    public void invalidate() {
        version.incrementAndGet();
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCompletion(int status) {
                    version.incrementAndGet();
                    scheduleWarm();
                }
            });
        } else {
            scheduleWarm();
        }
    }

    public long version() {
        return version.get();
    }

    // ── đọc ─────────────────────────────────────────────────────────────

    /** Dòng đối chiếu (đã sắp xếp, chưa lọc trạng thái/phân trang) cho bộ lọc + phạm vi người đang đăng nhập. */
    public List<ReconciliationRowResponse> rows(ReconciliationSearchRequest request) {
        return get(keyOf(request, scopeKey(SecurityUtils.currentUser())), () -> service.buildRows(request));
    }

    List<ReconciliationRowResponse> get(String key, Supplier<List<ReconciliationRowResponse>> build) {
        long v = version.get();
        synchronized (entries) {
            Entry e = entries.get(key);
            if (e != null && e.version() == v) return e.rows();
        }
        List<ReconciliationRowResponse> rows = build.get();
        synchronized (entries) {
            // chỉ giữ nếu không có thay đổi nào trong lúc dựng (nếu có, lần sau dựng lại)
            if (version.get() == v) entries.put(key, new Entry(v, rows));
        }
        return rows;
    }

    /** Phạm vi dữ liệu Đối chiếu của người xem (2026-12-08: toàn bộ / đơn vị / của tôi) — dòng thấy được chỉ phụ thuộc phạm vi. */
    public static String scopeKey(AppUserDetails user) {
        if (user == null) return "ALL";
        return DataScope.of(DataScope.RECONCILIATION, user).key();
    }

    static String keyOf(ReconciliationSearchRequest r, String scope) {
        return r.getFromDate() + "|" + r.getToDate() + "|" + sorted(r.getShiftIds()) + "|" + sorted(r.getDeviceIds())
                + "|" + sorted(r.getExcavatorIds()) + "|" + scope;
    }

    private static String sorted(List<Long> ids) {
        return ids == null || ids.isEmpty() ? "*" : new TreeSet<>(ids).toString();
    }

    // ── dựng sẵn ────────────────────────────────────────────────────────

    void scheduleWarm() {
        if (warmScheduled.compareAndSet(false, true)) {
            executor.schedule(this::warmDefault, WARM_DELAY_MS, TimeUnit.MILLISECONDS);
        }
    }

    /**
     * Dựng sẵn bộ lọc mặc định, phạm vi toàn bộ đơn vị (luồng nền không có người đăng nhập). 2026-12-08: dựng THÁNG HIỆN TẠI
     * (= khoảng mặc định của màn Đối chiếu, khớp khoá bộ nhớ đệm) thay vì toàn bộ lịch sử — mỗi lần dữ liệu đổi chỉ dựng lại
     * một tháng, không lớn dần theo năm.
     */
    void warmDefault() {
        warmScheduled.set(false);
        try {
            ReconciliationSearchRequest req = new ReconciliationSearchRequest();
            LocalDate today = LocalDate.now();
            req.setFromDate(today.withDayOfMonth(1));
            req.setToDate(today.withDayOfMonth(today.lengthOfMonth()));
            long t0 = System.nanoTime();
            Supplier<List<ReconciliationRowResponse>> build = () -> service.buildRows(req);
            List<ReconciliationRowResponse> rows = transactionManager == null ? get(keyOf(req, "ALL"), build)
                    : readOnlyTx(() -> get(keyOf(req, "ALL"), build));
            log.info("Đối chiếu: dựng sẵn {} dòng trong {} ms", rows.size(), (System.nanoTime() - t0) / 1_000_000);
        } catch (Exception e) {
            log.warn("Đối chiếu: dựng sẵn bộ nhớ đệm thất bại: {}", e.getMessage());
        }
    }

    private <T> T readOnlyTx(Supplier<T> work) {
        TransactionTemplate tx = new TransactionTemplate(transactionManager);
        tx.setReadOnly(true);
        return tx.execute(s -> work.get());
    }
}
