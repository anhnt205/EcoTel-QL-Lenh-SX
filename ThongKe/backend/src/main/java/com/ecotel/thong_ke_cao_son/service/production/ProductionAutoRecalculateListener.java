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

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onApproved(ReconciliationApprovedEvent event) {
        recalculateForDates(event.getReportDates(), month -> true);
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

    private void recalculateQuietly(YearMonth month) {
        try {
            ProductionCalculationService.CalculationSummary s =
                    inNewTx(() -> productionCalculationService.calculateMonth(month));
            log.info("Tự động tính sản lượng tháng {}: {} chuyến đã duyệt, bỏ qua {} chuyến chưa duyệt",
                    month, s == null ? 0 : s.getTripCount(), s == null ? 0 : s.getExcludedTripCount());
        } catch (PeriodNotFullyApprovedException e) {
            // Bình thường: tháng chưa có chuyến nào đã duyệt đối chiếu. KHÔNG log lỗi.
            log.debug("Tháng {} chưa có chuyến đã duyệt để tính: {}", month, e.getMessage());
        } catch (BadRequestException e) {
            // Lỗi nghiệp vụ/dữ liệu THẬT (thiếu STD, tỷ trọng…) — phải thấy được để khai bổ sung.
            log.error("Tự động tính sản lượng tháng {} thất bại (lỗi nghiệp vụ/dữ liệu): {}", month, e.getMessage());
        } catch (Exception e) {
            log.error("Lỗi không mong đợi khi tự động tính sản lượng tháng {}", month, e);
        }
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
