package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.enums.ApprovalStatus;
import com.ecotel.thong_ke_cao_son.model.*;
import com.ecotel.thong_ke_cao_son.repository.TransportReportTripRepository;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import jakarta.persistence.EntityManagerFactory;
import lombok.extern.slf4j.Slf4j;
import org.hibernate.Hibernate;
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
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Sản lượng TỰ TÍNH khi dữ liệu đầu vào đổi (2026-12-05, chủ dự án: "Bỏ nút: Tính sản lượng ở màn sản lượng thống kê mà
 * cho tính tự động. Mọi thứ được cập nhật tự động tính. … Thêm icon (refresh) tương đương chính là nút tính sản lượng").
 *
 * <ul>
 *   <li>Duyệt ở Đối chiếu → đã tự tính (ProductionAutoRecalculateListener, giữ nguyên).</li>
 *   <li>Sửa/thêm/xoá DANH MỤC đầu vào (STD, Tỷ trọng, Mô hình, định mức, hệ số, thiết bị, điểm, chủng loại…) → đánh dấu
 *       "cần tính"; sau {@link #DEBOUNCE_SECONDS} giây (gom nhiều lần sửa liên tiếp) tự tính lại MỌI tháng có chuyến đã
 *       duyệt, trên một luồng nền riêng. Bắt sự kiện Hibernate post-insert/update/delete của các lớp trong
 *       {@link #INPUT_ENTITIES} — câu lệnh cập nhật hàng loạt (JPQL @Modifying) không phát sự kiện nên không bắt được.</li>
 *   <li>Nút làm mới (icon) → {@link #recalculateRange} tính ngay các tháng trong khoảng ngày.</li>
 * </ul>
 * Lớp KẾT QUẢ (ProductionResult, SurveyCoefficient) và chuyến/đối chiếu KHÔNG nằm trong danh sách → lượt tính không tự
 * kích hoạt lại chính nó; sửa chuyến chưa duyệt không gây tính lại (chỉ chuyến đã duyệt mới vào sản lượng).
 */
@Service
@Slf4j
public class ProductionAutoCalcService implements PostInsertEventListener, PostUpdateEventListener, PostDeleteEventListener {

    static final long DEBOUNCE_SECONDS = 10;

    /** Danh mục ĐẦU VÀO của công thức sản lượng — đổi một dòng ở đây thì sản lượng phải tính lại. */
    static final Set<Class<?>> INPUT_ENTITIES = Set.of(
            AcceptanceProduct.class, CargoCategory.class, CargoGroup.class, CargoType.class, Classification.class,
            CoalCoefficient.class, CoefficientItem.class, DdltCoefficient.class, DensityParameter.class, Department.class,
            Device.class, DeviceModel.class, DeviceType.class, ExcavationArea.class, ExcavatorBucket.class,
            ExcavatorType.class, FuelNormFactor.class, Location.class, MachineType.class, Material.class,
            MatrixAxisEntry.class, MatrixCell.class, MatrixDefinition.class, ModelPeriod.class, ModelPeriodValue.class,
            MudMark.class, MudSplitCoefficient.class, PickupPoint.class, ReceivingPoint.class, SeamGroup.class,
            Shift.class, ShiftNorm.class, Suffix.class, SurveyStandard.class, TtlClh.class, UnloadingPoint.class,
            VehicleCategoryClass.class, VehicleFuelClass.class, VehicleRank.class, VehicleRankGroup.class,
            VehicleType.class, WasteRockCoefficient.class, XitCoefficient.class);

    private final ProductionAutoRecalculateListener recalculator;
    private final TransportReportTripRepository tripRepository;
    private final EntityManagerFactory entityManagerFactory;

    private final AtomicBoolean dirty = new AtomicBoolean();
    /** Tháng có chuyến Vận tải vừa nhập/sửa/xoá — chỉ tính lại đúng các tháng này (2026-12-12). */
    private final Set<YearMonth> dirtyMonths = java.util.concurrent.ConcurrentHashMap.newKeySet();
    private final AtomicBoolean scheduled = new AtomicBoolean();
    private final ScheduledExecutorService executor = Executors.newSingleThreadScheduledExecutor(r -> {
        Thread t = new Thread(r, "production-auto-calc");
        t.setDaemon(true);
        return t;
    });

    @Autowired
    public ProductionAutoCalcService(ProductionAutoRecalculateListener recalculator,
                                     TransportReportTripRepository tripRepository,
                                     EntityManagerFactory entityManagerFactory) {
        this.recalculator = recalculator;
        this.tripRepository = tripRepository;
        this.entityManagerFactory = entityManagerFactory;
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

    /** Lớp thực thể có phải danh mục đầu vào không (bỏ lớp proxy Hibernate). */
    static boolean isInput(Object entity) {
        if (entity == null) return false;
        Class<?> c = entity.getClass();
        while (c != null && c != Object.class) {
            if (INPUT_ENTITIES.contains(c)) return true;
            c = c.getSuperclass();
        }
        return false;
    }

    @Override
    public void onPostInsert(PostInsertEvent event) {
        if (isInput(event.getEntity())) markDirty();
        else onTripData(event.getEntity(), null, null);
    }

    @Override
    public void onPostUpdate(PostUpdateEvent event) {
        if (isInput(event.getEntity())) markDirty();
        else onTripData(event.getEntity(), event.getOldState(), event.getPersister().getPropertyNames());
    }

    @Override
    public void onPostDelete(PostDeleteEvent event) {
        if (isInput(event.getEntity())) markDirty();
        else onTripData(event.getEntity(), null, null);
    }

    /**
     * Chuyến / phiếu Vận tải đổi (thêm, sửa, xoá) → tính lại THÁNG của ngày báo cáo (2026-12-12, QĐ-33: "Khai thác/Vận tải nhập → sản
     * lượng nhanh", không chờ khớp/duyệt). Bỏ chuyến nháp (chưa báo chuyến, không vào sản lượng). Phiếu đổi ngày → cả tháng cũ lẫn mới.
     */
    void onTripData(Object entity, Object[] oldState, String[] propertyNames) {
        LocalDate date;
        LocalDate oldDate = null;
        if (entity instanceof TransportReportTrip t) {
            if (t.getStatus() == ApprovalStatus.DRAFT) return;
            TransportReport r = t.getTransportReport();
            if (r == null || !Hibernate.isInitialized(r)) { // không đọc proxy trong lúc đang flush
                markDirty();
                return;
            }
            date = r.getReportDate();
        } else if (entity instanceof TransportReport r) {
            date = r.getReportDate();
            if (oldState != null && propertyNames != null) {
                for (int i = 0; i < propertyNames.length && i < oldState.length; i++) {
                    if ("reportDate".equals(propertyNames[i]) && oldState[i] instanceof LocalDate d) oldDate = d;
                }
            }
        } else {
            return;
        }
        markMonth(date);
        if (oldDate != null) markMonth(oldDate);
    }

    /** Đánh dấu một THÁNG cần tính lại (null = không rõ tháng → tính lại tất cả). */
    void markMonth(LocalDate date) {
        if (date == null) {
            markDirty();
            return;
        }
        dirtyMonths.add(YearMonth.from(date));
        schedule();
    }

    @Override
    public boolean requiresPostCommitHandling(EntityPersister persister) {
        return false;
    }

    /** Đánh dấu cần tính lại; lên lịch một lượt sau {@link #DEBOUNCE_SECONDS} giây nếu chưa có lượt nào chờ. */
    public void markDirty() {
        dirty.set(true);
        schedule();
    }

    private void schedule() {
        if (scheduled.compareAndSet(false, true)) {
            executor.schedule(this::runPending, DEBOUNCE_SECONDS, TimeUnit.SECONDS);
        }
    }

    void runPending() {
        try {
            while (dirty.get() || !dirtyMonths.isEmpty()) {
                if (dirty.getAndSet(false)) {
                    dirtyMonths.clear(); // tính lại mọi tháng thì đã gồm các tháng này
                    List<ProductionAutoRecalculateListener.MonthStatus> done = recalculateRange(null, null);
                    log.info("Tự tính lại sản lượng sau khi sửa danh mục: {} tháng", done.size());
                } else {
                    Set<YearMonth> months = new TreeSet<>(dirtyMonths);
                    dirtyMonths.removeAll(months);
                    months.forEach(recalculator::recalculateQuietly);
                    log.info("Tự tính lại sản lượng sau khi nhập/sửa chuyến: {} tháng {}", months.size(), months);
                }
            }
        } catch (Exception e) {
            log.error("Tự tính lại sản lượng sau khi sửa danh mục thất bại", e);
        } finally {
            scheduled.set(false);
            if (dirty.get() || !dirtyMonths.isEmpty()) schedule(); // có thay đổi mới trong lúc đang tính
        }
    }

    /**
     * Tính lại NGAY các tháng có chuyến Vận tải ĐÃ BÁO trong khoảng [from, to] (null = không giới hạn phía đó).
     * Trả trạng thái từng tháng (thành công / lý do chưa tính được).
     */
    public List<ProductionAutoRecalculateListener.MonthStatus> recalculateRange(LocalDate from, LocalDate to) {
        Set<YearMonth> months = new TreeSet<>();
        for (LocalDate d : tripRepository.findDistinctReportedReportDates()) {
            if (d == null) continue;
            if (from != null && d.isBefore(from)) continue;
            if (to != null && d.isAfter(to)) continue;
            months.add(YearMonth.from(d));
        }
        return months.stream().map(recalculator::recalculateQuietly).toList();
    }
}
