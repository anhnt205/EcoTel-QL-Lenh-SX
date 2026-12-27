package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.enums.ApprovalStatus;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.exception.PeriodNotFullyApprovedException;
import com.ecotel.thong_ke_cao_son.exception.ResourceNotFoundException;
import com.ecotel.thong_ke_cao_son.model.*;
import com.ecotel.thong_ke_cao_son.repository.*;
import com.ecotel.thong_ke_cao_son.dto.response.MatrixGridResponse;
import com.ecotel.thong_ke_cao_son.service.SurveyStandardService;
import jakarta.persistence.EntityManager;
import jakarta.persistence.FlushModeType;
import jakarta.persistence.PersistenceContext;
import lombok.Getter;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.*;

/**
 * Engine tính sản lượng cho MỘT KỲ.
 *
 * <h2>Vì sao không tính từng chuyến một</h2>
 *
 * Hệ số trắc địa bằng <i>số trắc địa ÷ tổng cộng dồn của cả kỳ</i>, mà tổng
 * ấy lại cộng từ chính kết quả của từng chuyến. Rồi hệ số đó được áp NGƯỢC
 * trở lại từng chuyến. Nên phép tính có <b>hai lượt trên chuyến, xen giữa là
 * một rào chắn tổng hợp</b>:
 *
 * <pre>
 * Lượt 1   AL, AM, AN                       (từng chuyến)
 *   ├─ gộp theo (khoá, SPNT) → sinh AP Tdia; HS = STD ÷ Σ (m3: ΣAL, tấn: ΣAM, tkm: ΣAN)
 * Lượt 2   DS = AL × HS m3
 *          DW = AM × HS tấn
 *          DX = AN × HS tkm                 (từng chuyến; CTNB: nhân hệ số chênh lệch riêng)
 * </pre>
 *
 * <p>Tổng DS/DW/DX theo khoá = STD tương ứng, và bảng Áp trắc địa (tổng + hệ số) chính là dữ liệu
 * của báo cáo thống kê — hai màn là MỘT nguồn (chủ dự án chốt 2026-11-16).
 *
 * <p>2026-11-16 (chủ dự án): BỎ chế độ TKE và BỎ lượt 3 (Tấn cuối cùng / Tkm cuối cùng, kèm rào chắn
 * Ap Tkm) — chốt Báo chuyến là chốt luôn Thống kê sản lượng. Dữ liệu cũ (kỳ đã tính trước đó) còn các
 * cột đó cho tới khi tính lại.
 *
 * <p>Hệ quả cần nhớ: <b>kết quả của một chuyến phụ thuộc các chuyến khác
 * cùng kỳ.</b> Sửa một chuyến thì phải tính lại cả kỳ, không thể tính bù
 * riêng chuyến đó.
 */
@Service
@RequiredArgsConstructor
public class ProductionCalculationService {

    private static final Logger log = LoggerFactory.getLogger(ProductionCalculationService.class);

    /** Nhóm chủng loại hàng bắt đầu bằng chuỗi này thì đi nhánh CTNB. */
    private static final String CTNB_PREFIX = "TCN";

    /**
     * Hệ số TĐ (HSTĐ m3 / tấn / tkm) giữ gần như NGUYÊN BẢN khi nhân (2026-12-25, chủ dự án: "hiển thị 3 chữ số thập phân nhưng khi nhân
     * thì nhân số nguyên bản, không làm tròn") — thay chốt 2026-12-21 (làm tròn 3 số lẻ). Màn hình chỉ HIỆN 3 chữ số; 10 = độ chính xác
     * cột hs_* trong CSDL.
     */
    private static final int HS_SCALE = 10;
    private static final int VALUE_SCALE = 6;
    /** Tổng m3 (AL) và TĐ.Tổng m3 (DS) làm tròn 3 chữ số thập phân. */
    private static final int M3_SCALE = 3;

    /** Không đưa vào constructor để các test thuần Mockito dựng service không phải đổi; null trong test. */
    @PersistenceContext
    private EntityManager entityManager;

    private final ReportPeriodRepository periodRepository;
    private final TransportReportTripRepository tripRepository;
    private final SurveyStandardRepository surveyStandardRepository;
    private final SurveyCoefficientRepository coefficientRepository;
    private final ProductionResultRepository resultRepository;
    private final ReconciliationDecisionRepository reconciliationDecisionRepository;
    private final TripBaseCalculator baseCalculator;
    private final FuelCalculator fuelCalculator;
    private final com.ecotel.thong_ke_cao_son.service.MatrixCatalogService matrixService;

    /**
     * QĐ-26 (chủ dự án chốt 2026-12-19: "dữ liệu báo cáo hãy lấy theo thông tin của nhập liệu vận tải"): tính theo THÁNG
     * thì gồm cả chuyến Vận tải đã báo (không nháp) chưa duyệt đối chiếu — dòng kết quả đánh dấu {@code provisional}.
     * {@code false} = trở lại QĐ-25 (chỉ chuyến đã duyệt). Tính theo KỲ (đường cũ) luôn giữ QĐ-16/QĐ-25.
     */
    @org.springframework.beans.factory.annotation.Value("${thongke.production.include-pending:true}")
    private boolean includePending = true;

    void setIncludePending(boolean includePending) {
        this.includePending = includePending;
    }

    private boolean includesPending(Scope scope) {
        return includePending && scope.period() == null;
    }

    /** Tóm tắt một lần chạy, trả về cho người bấm nút tính. */
    @Getter
    public static class CalculationSummary {
        private final int tripCount;
        private final int coefficientRowCount;
        private final List<String> warnings;
        /** Số chuyến Vận tải bị BỎ QUA vì chưa duyệt đối chiếu (QĐ-25); luôn 0 ở chế độ nghiêm ngặt. */
        private final int excludedTripCount;

        CalculationSummary(int tripCount, int coefficientRowCount, List<String> warnings,
                           int excludedTripCount) {
            this.tripCount = tripCount;
            this.coefficientRowCount = coefficientRowCount;
            this.warnings = warnings;
            this.excludedTripCount = excludedTripCount;
        }
    }

    /**
     * Tính lại toàn bộ một kỳ — chế độ NGHIÊM NGẶT (QĐ-16): còn chuyến chưa
     * duyệt thì từ chối. Đây là chế độ của tính lại TỰ ĐỘNG sau mỗi lần duyệt
     * ({@link ProductionAutoRecalculateListener}).
     */
    @Transactional
    public CalculationSummary calculatePeriod(Long periodId) {
        return calculatePeriod(periodId, false);
    }

    /**
     * Tính lại toàn bộ một kỳ.
     *
     * <p>Luôn xoá kết quả cũ của kỳ trước khi tính: giữ lại sẽ sinh ra hai
     * thế hệ số liệu lẫn lộn trong cùng một kỳ.
     *
     * @param onlyApproved QĐ-25 (nới QĐ-16, chủ dự án chốt 2026-11-04): {@code true} =
     *     chỉ tính các chuyến Vận tải ĐÃ DUYỆT đối chiếu (cả hai bên khớp cặp), BỎ QUA
     *     chuyến chưa duyệt thay vì từ chối cả kỳ — số chuyến bị bỏ qua được báo lại
     *     trong {@link CalculationSummary#getExcludedTripCount()} và cảnh báo, không
     *     âm thầm. {@code false} = nghiêm ngặt như QĐ-16 gốc.
     */
    @Transactional
    public CalculationSummary calculatePeriod(Long periodId, boolean onlyApproved) {
        // Vài chục nghìn thực thể (chuyến + quan hệ + quyết định đối chiếu) nằm trong persistence
        // context suốt lần tính, mà mỗi chuyến lại tra DB (tỷ trọng, hệ số...) → mặc định mỗi truy
        // vấn kích hoạt một lượt auto-flush + dirty-check TOÀN BỘ thực thể đó: chi phí tăng theo
        // bình phương số chuyến (kỳ ~10 nghìn chuyến chạy hơn 15 phút, nginx cắt 504 sau 300 s).
        // Trong lúc tính KHÔNG có thay đổi nào cần flush trước truy vấn (xoá kết quả cũ là DELETE
        // JPQL chạy ngay; kết quả mới chỉ ghi ở cuối) → chuyển sang FlushMode.COMMIT: vẫn flush
        // đủ một lần khi commit, chỉ bỏ các lượt flush giữa chừng.
        FlushModeType previousFlushMode = null;
        if (entityManager != null) {
            previousFlushMode = entityManager.getFlushMode();
            entityManager.setFlushMode(FlushModeType.COMMIT);
        }
        try {
            return doCalculatePeriod(periodId, onlyApproved);
        } finally {
            if (entityManager != null && previousFlushMode != null) {
                entityManager.setFlushMode(previousFlushMode);
            }
        }
    }

    private CalculationSummary doCalculatePeriod(Long periodId, boolean onlyApproved) {
        ReportPeriod period = periodRepository.findById(periodId).orElseThrow(
                () -> new ResourceNotFoundException("Không tìm thấy kỳ báo cáo id: " + periodId));

        // QĐ-03: kỳ đã CHỐT là bất biến — không cho tính lại cho tới khi mở
        // khoá qua endpoint riêng, có quyền riêng, ghi vết. Trước 2026-09-07
        // hàm này ghi đè kết quả một kỳ đã chốt bất cứ lúc nào, không ai
        // ngăn, không ai biết. Phát hiện qua Quality Gate của Codex.
        if (period.isLocked()) {
            throw new BadRequestException("Kỳ " + period.getDisplayName()
                    + " đã chốt — mở khoá trước khi tính lại (mục Kỳ báo cáo).");
        }

        // QĐ-05 ràng buộc 2 ("không hở") cố tình để kiểm tra Ở ĐÂY, không lúc
        // khai báo danh mục — vì "lúc đang khai báo dở dang thì hở là chuyện
        // bình thường". Trước 2026-09-07 hàm này chưa từng được gọi (dead
        // code `requirePeriodOf`), nên chuyến rơi vào ngày chưa khai kỳ nào
        // âm thầm biến mất khỏi mọi báo cáo — không kỳ nào (kể cả kỳ liền kề)
        // từng đọc tới nó. Phát hiện qua Quality Gate của Codex.
        assertNoGapInMonth(period);
        return calculateScope(new Scope("Kỳ " + period.getDisplayName(), period.getFromDate(), period.getToDate(),
                period, null), onlyApproved);
    }

    /**
     * Phạm vi một lượt tính: theo KỲ ({@code period} khác null — đường cũ) hoặc theo THÁNG ({@code period} null,
     * {@code calcMonth} = ngày đầu tháng — 2026-11-30, không gắn kỳ). Cùng một bộ công thức.
     */
    private record Scope(String label, java.time.LocalDate from, java.time.LocalDate to,
                         ReportPeriod period, java.time.LocalDate calcMonth) {}

    /**
     * Tính sản lượng TỰ ĐỘNG theo THÁNG, KHÔNG cần Kỳ báo cáo (2026-11-30, chủ dự án: "xoá hết logic kỳ"; "kỳ = khoảng
     * thời gian chọn khi xuất báo cáo"; "hiện tại muốn xây dựng số liệu lên đã").
     *
     * <p>Tháng là đơn vị gộp của công thức (HSTĐ = STD ÷ tổng của khoá trong tháng; STD, định mức đổi theo tháng), không
     * phải "kỳ". Chỉ tính chuyến ĐÃ DUYỆT (QĐ-25). Kết quả KHÔNG gắn kỳ ({@code report_period_id} trống), hệ số Áp trắc địa
     * ghi {@code calc_month}. Xoá MỌI kết quả cũ có ngày sản xuất trong tháng trước khi ghi (kể cả dòng cũ gắn kỳ) để
     * màn Báo cáo thống kê (đọc theo ngày) không bị trùng.
     */
    @Transactional
    public CalculationSummary calculateMonth(java.time.YearMonth month) {
        FlushModeType previousFlushMode = null;
        if (entityManager != null) {
            previousFlushMode = entityManager.getFlushMode();
            entityManager.setFlushMode(FlushModeType.COMMIT);
        }
        try {
            return calculateScope(new Scope("Tháng " + month.getMonthValue() + "/" + month.getYear(),
                    month.atDay(1), month.atEndOfMonth(), null, month.atDay(1)), true);
        } finally {
            if (entityManager != null && previousFlushMode != null) {
                entityManager.setFlushMode(previousFlushMode);
            }
        }
    }

    /** Danh mục Hệ số trừ đá (2026-12-23) — tiêm qua trường để các test cũ dựng service không phải đổi; null = bỏ qua. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.ecotel.thong_ke_cao_son.service.RockDeductionCoefficientService rockDeductionService;
    /** Danh mục Hệ số than nhập kho (2026-12-24) — tiêm qua trường như trên; null = bỏ qua (tra danh mục như thường). */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.ecotel.thong_ke_cao_son.service.CoalCoefficientService coalCoefficientService;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.ecotel.thong_ke_cao_son.service.ReconciliationEventPublisher reconciliationEventPublisher;

    private CalculationSummary calculateScope(Scope scope, boolean onlyApproved) {
        try {
            return calculateScopeInner(scope, onlyApproved);
        } finally {
            TripBaseCalculator.clearRockCoefficients();
        }
    }

    /**
     * Hệ số trừ đá của tháng đang tính (2026-12-23): mẫu số = Tổng tấn NKSXLĐ trước trừ đá — phần tháng này cộng từ CHÍNH các chuyến sẽ vào kết
     * quả (kết quả cũ của tháng bị xoá trước khi ghi lại nên không đọc từ bảng được), phần tháng khác của khoảng thời gian dòng danh mục đọc bảng kết
     * quả. Tấn trước trừ đá không phụ thuộc Đá thải nên tính một lượt là đúng.
     */
    private void prepareRockCoefficients(Scope scope, List<TransportReportTrip> included) {
        if (rockDeductionService == null) return;
        java.time.YearMonth ym = java.time.YearMonth.from(scope.from());
        if (rockDeductionService.rowFor(ym).isEmpty()) return;
        BigDecimal sum = BigDecimal.ZERO;
        for (TransportReportTrip t : included) {
            if (!com.ecotel.thong_ke_cao_son.service.DaXitSplitService.isCoal(t)) continue;
            try {
                BigDecimal ton = baseCalculator.coalTonBeforeRock(t);
                if (ton != null) sum = sum.add(ton);
            } catch (RuntimeException e) {
                // chuyến thiếu dữ liệu tự báo lỗi ở lượt tính chính
            }
        }
        Map<java.time.YearMonth, java.util.Optional<BigDecimal>> byMonth = new java.util.HashMap<>();
        byMonth.put(ym, rockDeductionService.coefficientFor(ym, scope.from(), scope.to(), sum));
        TripBaseCalculator.useRockCoefficients(byMonth);
    }

    /**
     * Hệ số than nhập kho của tháng đang tính (2026-12-24, chủ dự án: "nhân than nhập kho thực tế/ than sau khi trừ đá"): mẫu số = Khối lượng than
     * sau khi trừ đá = Tổng KLVC (tấn) NKSXLĐ CHƯA nhân hệ số — phần tháng này cộng từ chính các chuyến sẽ vào kết quả (tính một lượt với hệ số tạm
     * = 1; Đá thải đã có Hệ số trừ đá chuẩn bị ở trên), phần tháng khác của khoảng thời gian dòng danh mục đọc bảng kết quả. Mỗi loại (CS / KC) riêng.
     */
    private void prepareCoalCoefficients(Scope scope, List<TransportReportTrip> included) {
        if (coalCoefficientService == null) return;
        java.time.YearMonth ym = java.time.YearMonth.from(scope.from());
        List<String> types = new ArrayList<>();
        for (String type : List.of(com.ecotel.thong_ke_cao_son.service.CoalCoefficientService.TYPE_CS, com.ecotel.thong_ke_cao_son.service.CoalCoefficientService.TYPE_KC)) {
            if (coalCoefficientService.rowFor(ym, type).isPresent()) types.add(type);
        }
        if (types.isEmpty()) return;
        Map<String, BigDecimal> one = new java.util.HashMap<>();
        for (String type : types) one.put(ym + "|" + type, BigDecimal.ONE);
        TripBaseCalculator.useCoalCoefficients(one);
        Map<String, BigDecimal> sum = new java.util.HashMap<>();
        for (TransportReportTrip t : included) {
            if (!com.ecotel.thong_ke_cao_son.service.DaXitSplitService.isCoal(t)) continue;
            try {
                BigDecimal ton = baseCalculator.calculate(t).getTotalTonBeforeCoal();
                if (ton != null) sum.merge(TripBaseCalculator.coalTypeOf(t), ton, BigDecimal::add);
            } catch (RuntimeException e) {
                // chuyến thiếu dữ liệu tự báo lỗi ở lượt tính chính
            }
        }
        Map<String, BigDecimal> real = new java.util.HashMap<>();
        for (String type : types) {
            coalCoefficientService.multiplierFor(ym, type, scope.from(), scope.to(), sum.getOrDefault(type, BigDecimal.ZERO))
                    .ifPresent(m -> real.put(ym + "|" + type, m));
        }
        TripBaseCalculator.useCoalCoefficients(real);
    }

    /**
     * Ghi Trừ vơi theo công thức vào dòng DaXit.NK để Báo chuyến / Thống kê sản lượng / Đối chiếu HIỆN số đã dùng khi tính (2026-12-23: "Phần trừ vơi
     * của daxit.nk tự động lấy số đá thải m3"; gỡ sáng 2026-12-24, bật lại cùng ngày — chủ dự án: "đá thải hiện ở nksxlđ, còn trừ vơi hiện ở daxit.nk").
     * Khi tính vẫn lấy số công thức (TripBaseCalculator.effectiveDeduction), số ghi vào chỉ để hiện. Chỉ ghi khi khác số đang lưu. @return số dòng đã đổi
     */
    private int writeAutoRockDeductions(List<TripBaseResult> base) {
        int changed = 0;
        for (TripBaseResult r : base) {
            TransportReportTrip t = r.getTrip();
            if (!com.ecotel.thong_ke_cao_son.service.DaXitSplitService.isDaXit(t)) continue;
            BigDecimal auto = baseCalculator.autoRockDeduction(t);
            if (auto == null || (t.getDeductionAmount() != null && t.getDeductionAmount().compareTo(auto) == 0)) continue;
            t.setDeductionAmount(auto);
            changed++;
        }
        if (changed > 0) {
            tripRepository.saveAll(base.stream().map(TripBaseResult::getTrip)
                    .filter(com.ecotel.thong_ke_cao_son.service.DaXitSplitService::isDaXit).toList());
            if (reconciliationEventPublisher != null) reconciliationEventPublisher.publishChanged();
        }
        return changed;
    }

    private CalculationSummary calculateScopeInner(Scope scope, boolean onlyApproved) {
        ReportPeriod period = scope.period(); // null khi tính theo tháng

        List<TransportReportTrip> trips = tripRepository.findByReportDateBetween(scope.from(), scope.to());
        if (trips.isEmpty()) {
            throw new BadRequestException(scope.label()
                    + " (" + scope.from() + " - " + scope.to()
                    + ") chưa có chuyến vận tải nào để tính.");
        }

        // Chủ dự án chốt trực tiếp (2026-09-08): CHỈ dữ liệu ĐÃ ĐƯỢC THỐNG KÊ
        // DUYỆT qua màn Đối chiếu mới là "chuẩn" để tính sản lượng — trước đây
        // engine tính từ MỌI chuyến bất kể trạng thái duyệt, không đúng nghiệp
        // vụ (dữ liệu tạm dùng để đối chiếu sai lệch không được coi là chuẩn).
        // Đúng phong cách QĐ-04/QĐ-06 đã có trong file này: báo lỗi TỔNG HỢP rõ
        // ràng, không âm thầm tính thiếu chuyến chưa duyệt. Áp dụng ngay cho MỌI
        // kỳ kể cả kỳ cũ — chủ dự án đã xác nhận chấp nhận rủi ro kỳ cũ tạm
        // không tính lại được cho tới khi duyệt bù qua Đối chiếu.
        //
        // Quality Gate lượt 7 của Codex (2026-09-16) — lỗ hổng thật: kiểm tra
        // BAN ĐẦU chỉ đọc {@code TransportReportTrip.status}, hoàn toàn không
        // xác minh chuyến Khai thác GHÉP CẶP có tồn tại hay đã duyệt hay chưa.
        // ReconciliationService.buildDecision() trước đây chỉ gọi
        // assertValidPair() khi request gửi ĐỦ CẢ HAI id — request chỉ gửi
        // transportReportTripId vẫn duyệt được TransportReportTrip riêng lẻ
        // (giờ đã chặn ở ReconciliationService, xem assertValidPair/
        // buildDecision), nhưng engine này vẫn phải tự vệ ĐỘC LẬP (defense in
        // depth) — không được tin dữ liệu cũ/dữ liệu tạo qua đường khác chỉ vì
        // cờ APPROVED đã bật trên 1 phía. Tra CÙNG quyết định đối chiếu
        // (ReconciliationDecision) đã gắn cho từng chuyến Vận tải: phải có
        // chuyến Khai thác ghép cặp VÀ chuyến đó cũng đã APPROVED.
        Map<Long, ReconciliationDecision> decisionByTransportTripId =
                reconciliationDecisionRepository
                        .findByTransportReportTrip_IdIn(trips.stream().map(TransportReportTrip::getId).toList())
                        .stream()
                        .collect(java.util.stream.Collectors.toMap(
                                d -> d.getTransportReportTrip().getId(), d -> d));

        List<String> notApprovedIssues = trips.stream()
                .map(t -> describeProductionApprovalIssue(t, decisionByTransportTripId.get(t.getId())))
                .filter(Objects::nonNull)
                .distinct()
                .toList();
        if (!notApprovedIssues.isEmpty() && !onlyApproved) {
            throw new PeriodNotFullyApprovedException(buildAggregateError(
                    scope.label() + " chưa thể tính vì còn "
                            + notApprovedIssues.size() + " chuyến VẬN TẢI CHƯA ĐƯỢC DUYỆT ĐỐI CHIẾU"
                            + " (chỉ dữ liệu đã duyệt mới là \"chuẩn\" để tính sản lượng):",
                    notApprovedIssues));
        }

        // QĐ-25: chế độ "chỉ tính phần đã duyệt" — giữ lại ĐÚNG những chuyến vượt
        // qua cùng bộ kiểm tra ở trên (APPROVED + có chuyến Khai thác ghép cặp
        // cũng APPROVED), phần còn lại nằm ngoài kỳ và được đếm để báo lại.
        // Hệ số trừ đá của tháng — tính TRƯỚC mọi lượt calculate (kể cả chuyến tạm tính) trên đúng tập chuyến sẽ vào kết quả.
        List<TransportReportTrip> included = trips;
        if (!notApprovedIssues.isEmpty()) {
            included = new ArrayList<>(selectApprovedTrips(trips, decisionByTransportTripId));
            if (includesPending(scope)) {
                java.util.Set<Long> ids = new java.util.HashSet<>();
                for (TransportReportTrip t : included) ids.add(t.getId());
                for (TransportReportTrip t : trips) {
                    if (!ids.contains(t.getId()) && t.getStatus() != ApprovalStatus.DRAFT) included.add(t);
                }
            }
        }
        prepareRockCoefficients(scope, included);
        prepareCoalCoefficients(scope, included);

        List<TransportReportTrip> eligibleTrips = trips;
        int excludedTripCount = 0;
        // QĐ-26 (2026-12-19): tính theo THÁNG thì đưa cả chuyến đã báo (không nháp) chưa duyệt vào, đánh dấu tạm tính.
        List<TripBaseResult> provisionalBase = new ArrayList<>();
        Map<String, Integer> provisionalFailures = new LinkedHashMap<>();
        if (!notApprovedIssues.isEmpty()) {
            eligibleTrips = selectApprovedTrips(trips, decisionByTransportTripId);
            excludedTripCount = trips.size() - eligibleTrips.size();
            if (includesPending(scope)) {
                java.util.Set<Long> approvedIds = new java.util.HashSet<>();
                for (TransportReportTrip t : eligibleTrips) approvedIds.add(t.getId());
                for (TransportReportTrip t : trips) {
                    if (approvedIds.contains(t.getId()) || t.getStatus() == ApprovalStatus.DRAFT) continue;
                    try {
                        provisionalBase.add(baseCalculator.calculate(t));
                    } catch (RuntimeException e) {
                        // Chuyến chưa duyệt thiếu dữ liệu → bỏ riêng chuyến đó (đếm + lý do), KHÔNG chặn cả tháng.
                        provisionalFailures.merge(String.valueOf(e.getMessage()).replaceFirst("^Chuyến id=\\d+: ", ""), 1, Integer::sum);
                    }
                }
                excludedTripCount -= provisionalBase.size();
            }
            if (eligibleTrips.isEmpty() && provisionalBase.isEmpty()) {
                throw new PeriodNotFullyApprovedException(buildAggregateError(
                        scope.label() + " chưa có chuyến Vận tải nào đã duyệt đối chiếu"
                                + " — không có gì để tính (còn " + excludedTripCount + " chuyến chưa duyệt):",
                        notApprovedIssues));
            }
        }

        if (period != null) {
            resultRepository.deleteByPeriod(period.getId());
            coefficientRepository.deleteByPeriod(period.getId());
        } else {
            // Theo tháng: xoá MỌI kết quả trong tháng (cả dòng cũ gắn kỳ) — màn Báo cáo đọc theo ngày, tránh trùng.
            resultRepository.deleteByProductionDateBetween(scope.from(), scope.to());
            coefficientRepository.deleteByCalcMonth(scope.calcMonth());
        }
        ProductionRowsCache.bump();

        // Tên gọi "warnings" giữ nguyên vì đã lan khắp FuelCalculator và các
        // hàm dưới đây, nhưng NGỮ NGHĨA đã đổi (2026-09-07, sau Quality Gate
        // của Codex): mọi dòng thêm vào đây là TRA TRƯỢT MỘT THAM SỐ ĐỊNH MỨC
        // BẮT BUỘC (STD, Tỷ trọng, Thể trọng, ĐMNL, Năng suất xe, HS điều
        // chỉnh, hệ số bùn…). QĐ-04 và QĐ-06 đều nói rõ: tra trượt phải "báo
        // lỗi nghiệp vụ rõ ràng, tuyệt đối không âm thầm lấy 0" — nên list
        // này không còn là "cảnh báo rồi vẫn lưu" nữa. Cuối hàm, nếu list còn
        // phần tử thì NÉM LỖI TỔNG HỢP thay vì lưu — xem khối kiểm tra ngay
        // trước `coefficientRepository.saveAll(...)`.
        List<String> warnings = new ArrayList<>();
        // 2026-12-08 (chủ dự án: "Sản lượng thống kê đâu cần STD, cứ lên những số liệu nào có trước, khi có STD thì update sau"):
        // thiếu STD KHÔNG còn chặn cả tháng — các cột theo STD (m3/tấn/tkm trắc địa, HSTĐ, Thể trọng) của khoá đó để TRỐNG (null,
        // không phải 0), các cột khác vẫn tính; danh sách khoá thiếu báo lại ở thông báo. Khai STD xong, ProductionAutoCalcService
        // thấy danh mục đổi và tự tính lại tháng. Các tham số khác (tỷ trọng, mô hình…) thiếu vẫn chặn như QĐ-04/QĐ-06.
        List<String> stdMissing = new ArrayList<>();
        // STD CÓ khoá nhưng thiếu số (m3 / tấn / tkm) hoặc không có gì để chia: cột theo STD để TRỐNG (không phải 0) và báo lại
        List<String> stdIncomplete = new ArrayList<>();

        // ── LƯỢT 1 ──────────────────────────────────────────────────────────
        List<TripBaseResult> base = new ArrayList<>(eligibleTrips.stream().map(baseCalculator::calculate).toList());
        // QĐ-26: chuyến tạm tính tham gia Áp trắc địa như chuyến đã duyệt — tổng mỗi khoá vẫn khớp STD, chỉ chia đều hơn.
        java.util.Set<TransportReportTrip> provisionalTrips = java.util.Collections.newSetFromMap(new java.util.IdentityHashMap<>());
        for (TripBaseResult r : provisionalBase) provisionalTrips.add(r.getTrip());
        base.addAll(provisionalBase);
        writeAutoRockDeductions(base);
        canonicalizeKeys(base, scope.from());

        // ── RÀO CHẮN 1: gộp theo (khoá, SPNT) → AP Tdia ─────────────────────
        Map<GroupKey, List<TripBaseResult>> groups = new LinkedHashMap<>();
        for (TripBaseResult r : base) {
            groups.computeIfAbsent(
                    new GroupKey(r.getSeamGroupExcavatorKey(), r.getAcceptanceProduct()),
                    k -> new ArrayList<>()).add(r);
        }

        Map<GroupKey, SurveyCoefficient> apTdia = new LinkedHashMap<>();
        for (Map.Entry<GroupKey, List<TripBaseResult>> e : groups.entrySet()) {
            apTdia.put(e.getKey(),
                    buildApTdia(scope, e.getKey(), e.getValue(), stdMissing, stdIncomplete));
        }

        // ── LƯỢT 2 ──────────────────────────────────────────────────────────
        List<Stage2> stage2 = new ArrayList<>();
        for (TripBaseResult r : base) {
            GroupKey gk = new GroupKey(r.getSeamGroupExcavatorKey(), r.getAcceptanceProduct());
            stage2.add(applyStage2(r, apTdia.get(gk), stdMissing));
        }

        // ── RÀO CHẮN 2 + LƯỢT 3 (2026-12-23, chủ dự án gửi công thức): HS.Tdia.Tan = STD tấn ÷ Σ TĐ.tanL1, HS.Tdia.Tkm = STD tkm ÷
        // Σ TĐ.tkmL1 — gom theo (khoá, SPNT); TĐ.Tổng KLVC (tấn) = tanL1 × HS.Tdia.Tan, TĐ.Tổng Tkm = tkmL1 × HS.Tdia.Tkm. Nhóm hàng TCN → HS = 1.
        Map<GroupKey, BigDecimal[]> l1Sums = new LinkedHashMap<>();
        for (Stage2 s : stage2) {
            BigDecimal[] acc = l1Sums.computeIfAbsent(new GroupKey(s.base().getSeamGroupExcavatorKey(), s.base().getAcceptanceProduct()),
                    k -> new BigDecimal[]{BigDecimal.ZERO, BigDecimal.ZERO});
            if (s.tanL1() != null) acc[0] = acc[0].add(s.tanL1());
            if (s.tkmL1() != null) acc[1] = acc[1].add(s.tkmL1());
        }
        for (Map.Entry<GroupKey, SurveyCoefficient> e : apTdia.entrySet()) {
            SurveyCoefficient c = e.getValue();
            if (c.getHsM3() == null) continue; // chưa có STD → để trống
            BigDecimal[] sums = l1Sums.getOrDefault(e.getKey(), new BigDecimal[]{BigDecimal.ZERO, BigDecimal.ZERO});
            c.setHsTon(ratio(c.getSurveyTon(), sums[0]));
            c.setHsTkm(ratio(c.getSurveyTkm(), sums[1]));
            if (c.getSurveyTon() != null && c.getHsTon() == null) stdIncomplete.add(e.getKey().key() + " / " + e.getKey().product() + " (STD tấn nhưng không có tanL1 để chia)");
            if (c.getSurveyTkm() != null && c.getHsTkm() == null) stdIncomplete.add(e.getKey().key() + " / " + e.getKey().product() + " (STD tkm nhưng không có tkmL1 để chia — thiếu cung độ?)");
        }

        // ── Nhánh nhiên liệu: nạp ba lưới MỘT LẦN cho cả kỳ ─────────────────
        // Nạp trong vòng lặp thì mỗi chuyến một lần đọc cả lưới — kỳ vài nghìn
        // chuyến sẽ đọc lại cùng dữ liệu vài nghìn lần.
        // Kỳ nằm gọn trong một tháng (QĐ-05) và định mức đổi theo tháng, nên
        // một kỳ chỉ ứng với một phiên bản — nạp theo ngày đầu kỳ là đủ.
        //
        // QĐ-25: ở chế độ "chỉ tính chuyến đã duyệt", thiếu định mức NHIÊN LIỆU /
        // NĂNG SUẤT (DMNL, HS điều chỉnh, Năng suất xe) KHÔNG chặn sản lượng
        // (m3/tấn/Tkm không dùng các định mức này — đúng ý đồ ghi ở FuelCalculator).
        // Ô nhiên liệu của chuyến đó để TRỐNG (null, không phải 0 — giống #N/A của
        // Excel) và số chuyến + nguyên nhân được báo lại ở cảnh báo, không âm thầm.
        // Chế độ nghiêm ngặt giữ nguyên QĐ-04/QĐ-06: thiếu là từ chối.
        List<String> fuelWarnings = onlyApproved ? new ArrayList<>() : warnings;
        Map<String, MatrixGridResponse> grids = loadFuelGrids(scope.from(), fuelWarnings);
        // Hệ số ĐMNL / BSNL từ các danh mục (theo mùa, hạng xe, cải tạo ben, HS Than, BSNL) — nạp MỘT lần cho cả kỳ.
        FuelNormFactorSet factors = fuelCalculator.loadFactors();

        // ── Dựng kết quả từng chuyến (không còn lượt 3) ─────────────────────
        List<ProductionResult> results = new ArrayList<>();
        LocalDateTime now = LocalDateTime.now();
        for (Stage2 s : stage2) {
            GroupKey gk = new GroupKey(s.base.getSeamGroupExcavatorKey(), s.base.getAcceptanceProduct());
            ProductionResult result = buildResult(period, s, apTdia.get(gk), now);
            result.setProvisional(provisionalTrips.contains(s.base().getTrip()));
            applyFuel(result, s.base(), grids, factors, fuelWarnings);
            applyCoalConversion(result, s.base(), factors);
            results.add(result);
        }

        // Tra trượt tham số bắt buộc ở BẤT KỲ chuyến/nhóm nào → KHÔNG lưu gì
        // hết, ném MỘT lỗi tổng hợp liệt kê đủ các chỗ thiếu (QĐ-04/QĐ-06:
        // "tuyệt đối không âm thầm lấy 0"). @Transactional cuộn lại cả hai
        // deleteByPeriod ở trên, nên kết quả kỳ trước đó vẫn nguyên vẹn.
        //
        // Cố tình gom hết rồi báo MỘT LẦN thay vì dừng ở lỗi đầu tiên: người
        // dùng cần biết TOÀN BỘ danh sách còn thiếu để đi khai đủ trong một
        // lượt, không phải sửa-chạy-lại từng cái một.
        if (!warnings.isEmpty()) {
            throw new BadRequestException(buildAggregateError(
                    "Chưa tính được " + scope.label() + " vì còn " + warnings.stream().distinct().count()
                            + " chỗ thiếu khai báo:", warnings));
        }

        if (!stdMissing.isEmpty()) {
            List<String> keys = stdMissing.stream().distinct().toList();
            log.info("Tính sản lượng {}: {} khoá chưa có STD — để trống các cột theo STD", scope.label(), keys.size());
        }

        coefficientRepository.saveAll(apTdia.values());
        resultRepository.saveAll(results);
        ProductionRowsCache.bump();

        // Tính THÀNH CÔNG -> báo cáo đang hiển thị không còn lỗi thời nữa,
        // dù trước đó có bị đánh dấu stale vì lần TỰ ĐỘNG tính lại nào đó
        // thất bại (xem ProductionAutoRecalculateListener, Quality Gate lượt
        // 3 của Codex, 2026-09-10) hay vì vừa mở khoá (QĐ-03). Không tắt cờ
        // này thì "stale" sẽ kẹt true mãi sau khi sửa lỗi + tính lại thành
        // công — chỉ báo lỗi được nửa vòng đời, không đóng được vòng lặp.
        if (period != null && period.isStale()) {
            period.setStale(false);
            periodRepository.save(period);
        }

        log.info("Tính sản lượng {}: {} chuyến ({} tạm tính chưa duyệt), {} dòng hệ số, bỏ qua {} chuyến",
                scope.label(), results.size(), provisionalBase.size(), apTdia.size(), excludedTripCount);

        List<String> notices = new ArrayList<>(warnings);
        if (!stdMissing.isEmpty()) {
            List<String> keys = stdMissing.stream().distinct().toList();
            notices.add(buildAggregateError("Chưa có STD cho " + keys.size() + " khoá — đã tính các số liệu khác; cột m3/tấn/tkm trắc địa,"
                    + " HSTĐ và Thể trọng của các khoá này để TRỐNG, khai STD xong hệ thống tự tính lại:", keys));
        }
        if (!stdIncomplete.isEmpty()) {
            notices.add(buildAggregateError("STD của " + stdIncomplete.stream().distinct().count() + " khoá còn thiếu số hoặc không có gì để chia — các cột theo STD tương ứng"
                    + " (m3 / tấn / tkm trắc địa, HS.Tdia) để TRỐNG, không phải 0; khai đủ STD xong hệ thống tự tính lại:", stdIncomplete.stream().distinct().toList()));
        }
        if (onlyApproved && !fuelWarnings.isEmpty()) {
            notices.add(summarizeFuelWarnings(fuelWarnings));
        }
        // Danh mục hệ số ĐMNL/BSNL chưa có dòng nào → hệ số đang là mặc định (ĐMNL = 1, BSNL = 0); nói rõ để không ai
        // đọc nhầm số nhiên liệu là đã áp đủ hệ số.
        if (factors != null && !factors.missingKinds().isEmpty()) {
            notices.add("Danh mục hệ số nhiên liệu chưa khai dòng nào: " + factors.missingKinds().stream()
                    .map(ProductionCalculationService::factorKindLabel).collect(java.util.stream.Collectors.joining(", "))
                    + " — hệ số ĐMNL đang là 1, BSNL đang là 0 cho các nhóm đó.");
        }
        if (!provisionalBase.isEmpty()) {
            notices.add(scope.label() + ": " + provisionalBase.size() + " chuyến Vận tải đã báo nhưng CHƯA DUYỆT đối chiếu được"
                    + " tạm tính theo nhập liệu vận tải (QĐ-26) — duyệt xong số liệu tự cập nhật.");
        }
        if (!provisionalFailures.isEmpty()) {
            notices.add(buildAggregateError(scope.label() + ": " + provisionalFailures.values().stream().mapToInt(Integer::intValue).sum()
                    + " chuyến chưa duyệt chưa tạm tính được (thiếu dữ liệu):",
                    provisionalFailures.entrySet().stream().map(e -> e.getKey() + " (" + e.getValue() + " chuyến)").toList()));
        }
        if (excludedTripCount > 0 && !includesPending(scope)) {
            notices.add(scope.label() + " mới được tính trên phần ĐÃ DUYỆT đối chiếu: " + results.size()
                    + " chuyến Vận tải đã tính, " + excludedTripCount
                    + " chuyến chưa duyệt đối chiếu KHÔNG nằm trong số liệu (duyệt thêm rồi tính lại kỳ để đưa vào).");
        }
        return new CalculationSummary(results.size(), apTdia.size(), notices, excludedTripCount);
    }

    private static String factorKindLabel(com.ecotel.thong_ke_cao_son.enums.FuelNormFactorKind kind) {
        return switch (kind) {
            case SEASON -> "Hệ số ĐMNL theo mùa";
            case VEHICLE_RANK -> "Hệ số ĐMNL theo hạng xe";
            case CAR_RENOVATION -> "Hệ số ĐMNL theo cải tạo ben";
            case COAL_CN_NK -> "Hệ số Than (CN-NK)";
            case BSNL -> "Hệ số BSNL";
            case COAL_CONVERT -> "Hệ số than quy đổi";
        };
    }

    private static final int MAX_FUEL_REASONS_IN_NOTICE = 5;

    /**
     * Gộp cảnh báo nhiên liệu/năng suất theo NGUYÊN NHÂN (bỏ tiền tố "Chuyến id=N: ") và đếm số
     * chuyến, để một dòng cảnh báo nói được "thiếu gì, bao nhiêu chuyến" thay vì hàng nghìn dòng.
     */
    static String summarizeFuelWarnings(List<String> fuelWarnings) {
        Map<String, Integer> byReason = new LinkedHashMap<>();
        for (String w : fuelWarnings) {
            byReason.merge(w.replaceFirst("^Chuyến id=\\d+: ", ""), 1, Integer::sum);
        }
        String top = byReason.entrySet().stream()
                .sorted(Map.Entry.<String, Integer>comparingByValue().reversed())
                .limit(MAX_FUEL_REASONS_IN_NOTICE)
                .map(e -> e.getKey() + " (" + e.getValue() + " chuyến)")
                .collect(java.util.stream.Collectors.joining("; "));
        String more = byReason.size() > MAX_FUEL_REASONS_IN_NOTICE
                ? " … và " + (byReason.size() - MAX_FUEL_REASONS_IN_NOTICE) + " nguyên nhân khác" : "";
        return "Nhiên liệu/năng suất để TRỐNG (thiếu định mức, như #N/A của Excel — không phải 0) ở "
                + fuelWarnings.size() + " lượt tra; sản lượng m3/tấn/Tkm không bị ảnh hưởng: " + top + more + ".";
    }

    /**
     * Các chuyến đủ điều kiện tính sản lượng (QĐ-16/QĐ-25): cùng tiêu chí với
     * {@link #describeProductionApprovalIssue}, giữ nguyên thứ tự đầu vào.
     */
    private List<TransportReportTrip> selectApprovedTrips(
            List<TransportReportTrip> trips, Map<Long, ReconciliationDecision> decisionByTransportTripId) {
        return trips.stream()
                .filter(t -> describeProductionApprovalIssue(t, decisionByTransportTripId.get(t.getId())) == null)
                .toList();
    }

    /**
     * Trả về mô tả lỗi nếu chuyến Vận tải {@code t} CHƯA đủ điều kiện tính sản
     * lượng, hoặc {@code null} nếu đã đủ (Quality Gate lượt 7 của Codex,
     * 2026-09-16 — xem chú thích ở {@link #calculatePeriod}). Ba trường hợp bị
     * chặn:
     * <ol>
     *   <li>{@code t.status != APPROVED} — như cũ.</li>
     *   <li>{@code t.status == APPROVED} nhưng KHÔNG có {@link ReconciliationDecision}
     *       nào gắn chuyến Khai thác ghép cặp — tức từng được duyệt RIÊNG LẺ
     *       một phía (lỗ hổng thật đã chặn ở nguồn tại
     *       {@code ReconciliationService}, nhưng ở đây tự vệ độc lập, không
     *       tin ngược lại dữ liệu cũ/đường ghi khác).</li>
     *   <li>Có chuyến Khai thác ghép cặp nhưng CHÍNH chuyến đó chưa
     *       {@code APPROVED} — 2 bên phải CÙNG duyệt mới coi là "chuẩn".</li>
     * </ol>
     */
    private String describeProductionApprovalIssue(TransportReportTrip t, ReconciliationDecision decision) {
        if (t.getStatus() != ApprovalStatus.APPROVED) {
            return "Chuyến #" + t.getId() + " ngày " + t.getTransportReport().getReportDate()
                    + ", xe " + t.getTransportReport().getVehicle().getCode()
                    + " — trạng thái đối chiếu: " + t.getStatus();
        }
        // GỘP CHUYẾN (2026-12-04): chuyến trong nhóm gộp do người dùng gộp ở Đối chiếu (tổng hai bên bằng nhau, 4 ô khớp)
        // không có quyết định 1–1; nhóm hết hợp lệ thì ReconciliationService.dissolveBrokenMergeGroups đã đưa về PENDING.
        if (t.getMergeGroup() != null) {
            return null;
        }
        // DUYỆT TAY (2026-12-04, chủ dự án: "user sẽ tự so và duyệt thôi… dựa theo từng chuyến của vận tải để tính sản
        // lượng"): người có quyền Duyệt đã so và duyệt chuyến Vận tải này — không đòi chuyến Khai thác ghép 1–1.
        if (decision != null && decision.isManual() && decision.getStatus() == ApprovalStatus.APPROVED) {
            return null;
        }
        ExcavationReportTrip excavationTrip = decision != null ? decision.getExcavationReportTrip() : null;
        if (excavationTrip == null) {
            return "Chuyến #" + t.getId() + " ngày " + t.getTransportReport().getReportDate()
                    + ", xe " + t.getTransportReport().getVehicle().getCode()
                    + " — ĐÃ DUYỆT Vận tải nhưng CHƯA có chuyến Khai thác ghép cặp tương ứng"
                    + " (duyệt một phía không hợp lệ, cần đối chiếu đủ cả hai bên).";
        }
        if (excavationTrip.getStatus() != ApprovalStatus.APPROVED) {
            return "Chuyến #" + t.getId() + " ngày " + t.getTransportReport().getReportDate()
                    + ", xe " + t.getTransportReport().getVehicle().getCode()
                    + " — chuyến Khai thác ghép cặp #" + excavationTrip.getId()
                    + " CHƯA được duyệt (trạng thái: " + excavationTrip.getStatus() + ").";
        }
        return null;
    }

    private static final int MAX_ERRORS_IN_MESSAGE = 15;

    /** Gộp danh sách lỗi thành một thông báo dưới {@code header} — cắt bớt nếu quá dài. */
    private String buildAggregateError(String header, List<String> issues) {
        List<String> distinct = issues.stream().distinct().toList();
        StringBuilder sb = new StringBuilder(header).append("\n");
        distinct.stream().limit(MAX_ERRORS_IN_MESSAGE).forEach(w -> sb.append("- ").append(w).append("\n"));
        if (distinct.size() > MAX_ERRORS_IN_MESSAGE) {
            sb.append("… và ").append(distinct.size() - MAX_ERRORS_IN_MESSAGE).append(" chỗ khác.");
        }
        return sb.toString();
    }

    /**
     * QĐ-05 ràng buộc 2 — mọi ngày trong tháng của {@code period} phải thuộc
     * ĐÚNG MỘT kỳ đã khai, không hở. Không kiểm tra chồng lấn ở đây: đã chặn
     * lúc khai báo (xem {@code ReportPeriodService.validate}); ở đây chỉ lo
     * phần còn lại — khoảng trống mà lúc khai báo không thể tự phát hiện
     * (vd người dùng xoá bớt kỳ giữa tháng sau khi đã khai đủ).
     */
    private void assertNoGapInMonth(ReportPeriod period) {
        List<ReportPeriod> monthPeriods = periodRepository
                .findByYearAndMonthOrderByPeriodIndexAsc(period.getYear(), period.getMonth())
                .stream()
                .sorted(Comparator.comparing(ReportPeriod::getFromDate))
                .toList();

        java.time.YearMonth ym = java.time.YearMonth.of(period.getYear(), period.getMonth());
        java.time.LocalDate cursor = ym.atDay(1);
        for (ReportPeriod p : monthPeriods) {
            if (p.getFromDate().isAfter(cursor)) {
                throw gapError(period, cursor, p.getFromDate().minusDays(1));
            }
            // fromDate < cursor nghĩa là chồng lấn với kỳ trước — đã bị chặn
            // lúc khai báo, không lặp lại kiểm tra ở đây; chỉ đẩy cursor tới
            // biên xa nhất đã phủ được để dò tiếp phần còn lại của tháng.
            if (p.getToDate().plusDays(1).isAfter(cursor)) {
                cursor = p.getToDate().plusDays(1);
            }
        }
        java.time.LocalDate monthEnd = ym.atEndOfMonth();
        if (!cursor.isAfter(monthEnd)) {
            throw gapError(period, cursor, monthEnd);
        }
    }

    private BadRequestException gapError(ReportPeriod period, java.time.LocalDate from, java.time.LocalDate to) {
        String range = from.equals(to) ? ("ngày " + from) : ("từ " + from + " đến " + to);
        return new BadRequestException("Tháng " + period.getMonth() + "/" + period.getYear()
                + " đang HỞ " + range + " — chưa có Kỳ báo cáo nào phủ khoảng này, nên chuyến vận tải"
                + " rơi vào đó sẽ không bao giờ được tính bởi kỳ nào cả. Khai đủ Kỳ báo cáo cho"
                + " khoảng này rồi tính lại (không phải riêng kỳ đang chọn).");
    }

    // ── nhánh nhiên liệu ────────────────────────────────────────────────────

    /**
     * Nạp ba lưới của nhánh nhiên liệu.
     *
     * <p>Lưới chưa khai báo thì KHÔNG ném lỗi ngay tại đây — chỉ ghi vào
     * {@code warnings} — để một lượt chạy báo được ĐỦ mọi chỗ thiếu cùng lúc
     * (STD, ĐMNL, Năng suất xe, HS điều chỉnh…) thay vì dừng ở lỗi đầu tiên.
     * Nhưng {@code warnings} không còn "chỉ cảnh báo": {@link #calculatePeriod}
     * ném lỗi tổng hợp và KHÔNG lưu gì nếu list này còn phần tử sau khi tính
     * xong cả kỳ (QĐ-04/QĐ-06 — DE/EA là hai khoá được QĐ-06 nêu đích danh).
     */
    private Map<String, MatrixGridResponse> loadFuelGrids(java.time.LocalDate date, List<String> warnings) {
        Map<String, MatrixGridResponse> grids = new LinkedHashMap<>();
        for (String code : List.of("DMNL", "NANG_SUAT_XE", "HS_DIEU_CHINH_NLDM")) {
            try {
                // Tra theo NGÀY SẢN XUẤT, không phải phiên bản mới nhất: định
                // mức đổi theo tháng, chạy lại báo cáo cũ phải ra số cũ.
                grids.put(code, matrixService.getGridAt(code, date));
            } catch (RuntimeException e) {
                warnings.add("Chưa dùng được lưới " + code + " — nhánh nhiên liệu bỏ trống.");
            }
        }
        // HSDML không bắt buộc: năm chưa khai thì các cột dùng HSDML để trống, KHÔNG cảnh báo (cảnh báo sẽ chặn lưu cả kỳ)
        try {
            grids.put("HSDML", matrixService.getGridAt("HSDML", date));
        } catch (RuntimeException ignored) {
            // chưa có phiên bản của năm
        }
        return grids;
    }

    /**
     * M3 than quy đổi + M3 tính vượt (2026-12-27, chủ dự án): Phân loại THAN → M3 than quy đổi = Tổng KLVC (tấn) ÷ Hệ số than quy đổi (danh mục, vd 2,03); không phải
     * than hoặc chưa khai hệ số → 0. M3 tính vượt = M3 than quy đổi nếu khác 0, không thì Tổng m3 (số của báo cáo Vượt máy xúc).
     */
    private void applyCoalConversion(ProductionResult result, TripBaseResult base, FuelNormFactorSet factors) {
        BigDecimal conv = BigDecimal.ZERO;
        BigDecimal factor = null;
        if (factors != null && base.getProductionDate() != null && result.getTotalTon() != null
                && ProductionKeys.CLASS_COAL.equals(ProductionKeys.classify(base.getAcceptanceProduct()))) {
            String cargo = base.getTrip() != null && base.getTrip().getCargoType() != null ? base.getTrip().getCargoType().getName() : null;
            factor = factors.coalConvertFactor(cargo, java.time.YearMonth.from(base.getProductionDate()));
            if (factor != null && factor.signum() > 0) {
                conv = result.getTotalTon().divide(factor, 6, java.math.RoundingMode.HALF_UP);
            } else {
                factor = null;
            }
        }
        result.setM3CoalConverted(conv);
        result.setCoalConvertFactor(factor);
        result.setM3Excess(conv.signum() != 0 ? conv : result.getTotalM3());
    }

    private void applyFuel(ProductionResult result, TripBaseResult base,
                           Map<String, MatrixGridResponse> grids, FuelNormFactorSet factors, List<String> warnings) {
        if (grids.isEmpty()) return;
        FuelResult fuel = fuelCalculator.calculate(base.getTrip(), base, grids, factors);

        result.setFuelHb(fuel.getInterpDistanceLow());
        result.setFuelHa(fuel.getInterpDistanceHigh());
        result.setFuelH1(fuel.getInterpSlopeLow());
        result.setFuelH2(fuel.getInterpSlopeHigh());
        result.setFuelNbH1(fuel.getInterpNbH1());
        result.setFuelNbH2(fuel.getInterpNbH2());
        result.setFuelNb(fuel.getInterpNb());
        result.setFuelNaH1(fuel.getInterpNaH1());
        result.setFuelNaH2(fuel.getInterpNaH2());
        result.setFuelNa(fuel.getInterpNa());
        result.setFuelNt(fuel.getNormInterpolated());
        result.setBsnlRoda(fuel.getBsnlRoda());
        result.setBsnlRainyDay(fuel.getBsnlRainyDay());
        result.setBsnlSupplementary(fuel.getBsnlSupplementary());
        result.setBsnlMaintenance(fuel.getBsnlMaintenance());
        result.setBsnlOther(fuel.getBsnlOther());
        result.setBsnlSpnt(fuel.getBsnlSpnt());
        result.setBsnlMud(fuel.getBsnlMud());
        result.setBsnlDuot(fuel.getBsnlDuot());
        result.setFuelNormSeasonal(fuel.getNormSeasonal());
        result.setFuelNormVehicleClass(fuel.getNormVehicleClass());
        result.setFuelNormCarRenovation(fuel.getNormCarRenovation());
        result.setFuelCoalCnNkFactor(fuel.getCoalCnNkFactor());

        result.setFuelNorm(fuel.getNormFinal());
        result.setFuelBaseConsumption(fuel.getBaseConsumption());
        result.setFuelTotalBeforeAdjustment(fuel.getTotalBeforeAdjustment());
        result.setFuelAdjustFactor(fuel.getAdjustmentFactor());
        result.setHsdmlFactor(fuel.getHsdmlFactor());
        result.setFuelCurrentNorm(fuel.getCurrentNorm());
        result.setProductivityNorm(fuel.getProductivityNorm());

        if (fuel.getWarnings() != null) warnings.addAll(fuel.getWarnings());
    }

    // ── rào chắn 1 ──────────────────────────────────────────────────────────

    private SurveyCoefficient buildApTdia(Scope scope, GroupKey key,
                                          List<TripBaseResult> rows,
                                          List<String> warnings,
                                          List<String> incomplete) {
        BigDecimal totalM3 = sum(rows, TripBaseResult::getTotalM3);
        BigDecimal totalTon = sum(rows, TripBaseResult::getTotalTon);
        BigDecimal totalTkm = sum(rows, TripBaseResult::getTotalTkm);

        SurveyCoefficient c = new SurveyCoefficient();
        c.setKind(SurveyCoefficient.Kind.AP_TDIA);
        c.setReportPeriod(scope.period());
        c.setCalcMonth(scope.calcMonth());
        c.setSeamGroupExcavatorKey(key.key());
        c.setAcceptanceProduct(key.product());
        c.setTotalM3(totalM3);
        c.setTotalTon(totalTon);
        c.setTotalTkm(totalTkm);
        c.setTripCount(rows.size());
        c.setGeneratedAt(LocalDateTime.now());

        Optional<SurveyStandard> std = findStandard(key, scope.from());
        if (std.isEmpty()) {
            // Không có số trắc địa: docx dòng 253–255 nói "Tổng m3 = 0 > Đất
            // CN = 0 và HS = 0", nhưng QĐ-04 chốt rõ hơn — tra trượt tham số
            // định mức phải BÁO LỖI NGHIỆP VỤ, "tuyệt đối không âm thầm lấy
            // 0". Ghi vào `warnings`; `calculatePeriod` ném lỗi tổng hợp và
            // không lưu gì nếu list này còn phần tử sau khi tính xong cả kỳ.
            // 2026-12-08: không chặn nữa — ghi vào danh sách "thiếu STD" (báo lại), HS + số trắc địa để TRỐNG (null) tới khi có STD
            warnings.add("Chưa khai báo STD cho khoá \"" + key.key()
                    + "\" / " + key.product() + ".");
            c.setHsM3(null);
            c.setHsTon(null);
            c.setHsTkm(null);
            return c;
        }

        SurveyStandard s = std.get();
        boolean coalBlock = isCoalProduct(key.product());
        c.setSurveyM3(coalBlock ? s.getCoalM3() : s.getEarthM3());
        // STD để trống ô tấn nhưng có m3 + thể trọng → tấn = m3 × thể trọng (nhân số nguyên bản)
        // Đất: tấn tính đủ số lẻ (m3 × thể trọng). Than: bảng tính nhập tấn là số nguyên nên giữ số đã khai.
        c.setSurveyTon(coalBlock ? effectiveStdTon(s.getCoalTon(), c.getSurveyM3(), s.getCoalBulkDensity()) : earthStdTon(s));
        // 2026-12-26 (chủ dự án: "đang ko tính được TĐ Tổng tkm"): STD khai tấn + cung độ nhưng để trống ô tkm → tkm = STD tấn × cung độ STD
        c.setSurveyTkm(effectiveStdTkm(coalBlock ? s.getCoalTkm() : s.getEarthTkm(), c.getSurveyTon(),
                coalBlock ? s.getCoalHaulDistance() : s.getEarthHaulDistance()));

        c.setHsM3(ratio(c.getSurveyM3(), totalM3));
        String label = key.key() + " / " + key.product();
        if (c.getSurveyM3() == null) incomplete.add(label + " (STD thiếu m3)");
        else if (c.getHsM3() == null) incomplete.add(label + " (STD có m3 nhưng khoá không có m3 chuyến để chia)");
        if (c.getSurveyTon() == null) incomplete.add(label + " (STD thiếu tấn)");
        if (c.getSurveyTkm() == null) incomplete.add(label + " (STD thiếu tkm và cung độ)");
        // HS tấn / tkm tính ở rào chắn 2 (STD ÷ Σ TĐ.tanL1 / Σ TĐ.tkmL1), không phải STD ÷ Σ tấn / tkm thống kê.
        return c;
    }

    /** STD tkm: ô tkm có giá trị thì dùng; trống mà có STD tấn và cung độ thì tấn × cung độ (nhân số nguyên bản, không làm tròn); thiếu thì null. */
    /** STD tấn: ô tấn có giá trị thì dùng; trống mà có STD m3 và thể trọng thì m3 × thể trọng (nhân số nguyên bản); thiếu thì null. */
    static BigDecimal effectiveStdTon(BigDecimal ton, BigDecimal m3, BigDecimal bulkDensity) {
        if (ton != null) return ton;
        if (m3 == null || bulkDensity == null) return null;
        return m3.multiply(bulkDensity);
    }

    /**
     * STD tấn ĐẤT dùng để TÍNH (2026-12-28, chủ dự án: "số tính toán để nguyên, hiển thị làm tròn"), đúng cột E của sheet STD:
     * {@code m3 × thể trọng}, riêng khoá SX đuôi BK / SPNT thì {@code ROUND(…, 0)}. Ô tấn đã lưu chỉ là số LÀM TRÒN của phép nhân
     * (form STD lưu số nguyên: 744 thay cho 282 × 2,639 = 744,198) thì lấy lại số đủ; khai tấn lệch quá 0,5 thì theo số khai.
     */
    public static BigDecimal earthStdTon(SurveyStandard s) {
        String key = s.getSeamGroupExcavatorKey() == null ? "" : s.getSeamGroupExcavatorKey().trim().toUpperCase(java.util.Locale.ROOT);
        boolean whole = s.getCatalogType() != SurveyStandard.CatalogType.DAT_CN && (key.endsWith("BK") || key.endsWith("SPNT"));
        BigDecimal ton = s.getEarthTon();
        if (s.getEarthM3() == null || s.getEarthBulkDensity() == null) return ton;
        BigDecimal exact = s.getEarthM3().multiply(s.getEarthBulkDensity());
        if (whole) exact = exact.setScale(0, java.math.RoundingMode.HALF_UP);
        if (ton == null) return exact;
        boolean onlyRounded = ton.stripTrailingZeros().scale() <= 0 && ton.subtract(exact).abs().compareTo(new BigDecimal("0.5")) <= 0;
        return onlyRounded ? exact : ton;
    }

    static BigDecimal effectiveStdTkm(BigDecimal tkm, BigDecimal ton, BigDecimal haulDistance) {
        if (tkm != null) return tkm;
        if (ton == null || haulDistance == null) return null;
        return ton.multiply(haulDistance); // nhân số nguyên bản, không làm tròn (chủ dự án 2026-12-26: "hiển thị số làm tròn thôi")
    }

    // ── lượt 2 ──────────────────────────────────────────────────────────────

    /** Kết quả trung gian của lượt 2, chưa lưu xuống CSDL: DS (TĐ.Tổng m3), DW (TĐ.tanL1), DX (TĐ.tkmL1). */
    private record Stage2(TripBaseResult base, boolean ctnb, BigDecimal ds, BigDecimal tanL1,
                          BigDecimal tkmL1, BigDecimal bulkDensity) {}

    /**
     * Công thức chủ dự án gửi 2026-12-23 (đúng chuỗi DS → DW → DX → DY/DZ → DT/DU của bảng tính):
     * <pre>
     * TĐ.Tổng m3  (DS) = nhóm hàng TCN ? HS áp cho than CTNB × Tổng m3 : HSTĐ (m3) × Tổng m3
     * TĐ.tanL1    (DW) = nhóm hàng TCN ? Tổng tấn × HS áp cho than CTNB : TĐ.Tổng m3 × Thể trọng TĐ
     * TĐ.tkmL1    (DX) = TĐ.tanL1 × Cung độ toàn tuyến
     * </pre>
     * HS.Tdia.Tan / Tkm và TĐ.Tổng KLVC / Tkm tính ở rào chắn 2 (cần Σ tanL1 / tkmL1 cả khoá).
     */
    private Stage2 applyStage2(TripBaseResult r, SurveyCoefficient apTdia, List<String> warnings) {
        TransportReportTrip trip = r.getTrip();
        boolean ctnb = isCtnb(trip);

        // Nhánh CTNB dùng hệ số chênh lệch của chính chuyến, KHÔNG dùng hệ số
        // trắc địa — DS5 = IF(LEFT(J5,3)="TCN", AF5*AL5, AL5*S5).
        BigDecimal ctnbFactor = ctnbFactor(trip);
        // 2026-12-08: khoá chưa có STD → HS = null → số trắc địa của chuyến để TRỐNG (CTNB dùng hệ số riêng nên vẫn tính)
        boolean noStd = !ctnb && apTdia.getHsM3() == null;

        // 2026-12-23 (chủ dự án: "Tổng m3 làm tròn 3 chữ số thập phân"): TĐ.Tổng m3 làm tròn 3 chữ số như Tổng m3 (AL);
        // TĐ.tanL1 tính tiếp từ số ĐÃ làm tròn (số hiện trên màn × Thể trọng TĐ).
        BigDecimal ds = ctnb
                ? r.getTotalM3().multiply(ctnbFactor)
                : noStd ? null : r.getTotalM3().multiply(nz(apTdia.getHsM3()));
        if (ds != null) ds = ds.setScale(M3_SCALE, RoundingMode.HALF_UP);

        // AC5 — Thể trọng TĐ (theo khoá trong STD).
        BigDecimal bulkDensity = resolveBulkDensity(r, warnings);

        // DW5 = IF(LEFT(J5,3)="TCN", AM5*AF5, DS5*AC5)
        BigDecimal tanL1 = ctnb
                ? r.getTotalTon().multiply(ctnbFactor)
                : ds == null || bulkDensity == null ? null : ds.multiply(bulkDensity);

        BigDecimal distance = trip.getTotalRouteDistanceKm() != null
                ? BigDecimal.valueOf(trip.getTotalRouteDistanceKm()) : BigDecimal.ZERO;
        // DX5 = DW5 * L5
        BigDecimal tkmL1 = tanL1 == null ? null : tanL1.multiply(distance);

        return new Stage2(r, ctnb, scaled(ds), scaled(tanL1), scaled(tkmL1), bulkDensity);
    }

    /**
     * AC5 — Thể trọng (TĐ) dùng để quy m3 trắc địa sang tấn.
     *
     * <p>Docx dòng 269–273: sản phẩm {@code Dat_TCN}/{@code Than_CN} thì dùng
     * chính Tỷ trọng thường; {@code Dat_SX}/{@code Than_SX}/{@code Dat_CN}
     * thì lấy cột Thể trọng tương ứng trong danh mục STD; còn lại bằng 0.
     */
    private BigDecimal resolveBulkDensity(TripBaseResult r, List<String> warnings) {
        String product = ProductionKeys.canonicalProduct(r.getAcceptanceProduct());
        if (equalsAny(product, "Dat_TCN", "Than_CN")) {
            return r.getDensity();
        }
        if (!equalsAny(product, "Dat_SX", "Than_SX", "Dat_CN")) {
            // KHÔNG phải tra trượt — đây là quy tắc nghiệp vụ thật (docx dòng
            // 269–273): thể trọng chỉ có nghĩa với 4 sản phẩm liệt kê ở trên,
            // sản phẩm khác thì 0 là giá trị ĐÚNG, không phải thiếu khai báo.
            return BigDecimal.ZERO;
        }
        Optional<SurveyStandard> std = effectiveStandard(standardTypeOf(product), r.getSeamGroupExcavatorKey(), r.getProductionDate());
        if (std.isEmpty()) {
            // Đây MỚI là tra trượt thật (QĐ-04) — trước 2026-09-07 hàm này
            // âm thầm trả 0 mà không hề báo, im lặng hơn cả hai chỗ kia cùng
            // tra STD trong file này. Phát hiện qua Quality Gate của Codex.
            // 2026-12-08: báo vào danh sách "thiếu STD" (không chặn), Thể trọng để TRỐNG tới khi có STD
            warnings.add("Chưa khai báo STD (Thể trọng) cho khoá \""
                    + r.getSeamGroupExcavatorKey() + "\" / " + product + ".");
            return null;
        }

        SurveyStandard s = std.get();
        BigDecimal value = "Than_SX".equalsIgnoreCase(product)
                ? s.getCoalBulkDensity()
                : s.getEarthBulkDensity();
        return nz(value);
    }

    // ── dựng kết quả từng chuyến ───────────────────────────────────────────

    private ProductionResult buildResult(ReportPeriod period, Stage2 s, SurveyCoefficient apTdia, LocalDateTime now) {
        TripBaseResult r = s.base();

        ProductionResult out = new ProductionResult();
        out.setReportPeriod(period);
        out.setTransportTrip(r.getTrip());
        out.setProductionDate(r.getProductionDate());
        out.setSeamGroupExcavatorKey(r.getSeamGroupExcavatorKey());
        out.setAcceptanceProduct(r.getAcceptanceProduct());
        out.setDensityOriginal(r.getDensityOriginal());
        out.setDensityNoMoisture(r.getDensityNoMoisture());
        out.setTotalM3Original(r.getTotalM3Original());
        out.setTotalTonNoMoisture(r.getTotalTonNoMoisture());
        out.setTotalTkmNoMoisture(r.getTotalTkmNoMoisture());
        out.setTotalTonOriginalBeforeWaste(r.getTonOriginalBeforeWaste());
        out.setTotalTonBeforeCoal(r.getTotalTonBeforeCoal()); // mẫu số Hệ số than nhập kho (2026-12-24)
        out.setWasteRockTon(r.getWasteRockTon());
        out.setWasteRockM3(r.getWasteRockM3());
        out.setCargoCode(r.getCargoCode());
        out.setCargoTtlCode(r.getCargoTtlCode());
        out.setSeamKpmb(r.getSeamKpmb());

        out.setTotalM3(r.getTotalM3());
        out.setTotalTon(r.getTotalTon());
        out.setTotalTkm(r.getTotalTkm());

        // HS.Tdia.Tan / Tkm (DY / DZ): nhóm hàng TCN → 1; còn không = STD ÷ Σ tanL1 / tkmL1 của khoá; chưa có STD → TRỐNG.
        BigDecimal hsTan = s.ctnb() ? BigDecimal.ONE : apTdia.getHsTon();
        BigDecimal hsTkm = s.ctnb() ? BigDecimal.ONE : apTdia.getHsTkm();
        out.setSurveyM3(s.ds());
        out.setTdTonL1(s.tanL1());
        out.setTdTkmL1(s.tkmL1());
        // DT = DW × DY ; DU = DX × DZ
        out.setSurveyTon(s.tanL1() == null || hsTan == null ? null : scaled(s.tanL1().multiply(hsTan)));
        out.setSurveyTkm(s.tkmL1() == null || hsTkm == null ? null : scaled(s.tkmL1().multiply(hsTkm)));

        out.setDensityUsed(r.getDensity());
        out.setModelUsed(r.getModel());
        out.setBulkDensityUsed(s.bulkDensity());
        // HS đã áp cho chuyến: m3 = HSTĐ (m3) của khoá (màn Áp Trắc địa); tấn / tkm = HS.Tdia.Tan / Tkm.
        // 2026-12-08: khoá chưa có STD → để TRỐNG (null), không ghi 0
        out.setHsM3(apTdia.getHsM3());
        out.setHsTon(hsTan);
        out.setHsTkm(hsTkm);
        out.setCalculatedAt(now);
        return out;
    }

    // ── phụ trợ ─────────────────────────────────────────────────────────────

    private record GroupKey(String key, String product) {}

    private Optional<SurveyStandard> findStandard(GroupKey key, java.time.LocalDate fromDate) {
        SurveyStandard.CatalogType type = standardTypeOf(key.product());
        // Tra theo ngày ĐẦU phạm vi (kỳ hoặc tháng): nằm gọn trong một tháng nên
        // khoảng hiệu lực của STD không đổi giữa chừng.
        return effectiveStandard(type, key.key(), fromDate);
    }

    /**
     * 2026-12-21 (chủ dự án: "bảng Áp TĐ là tổng hợp khoá của 2 bảng STD"): chuyến có khoá khớp một dòng STD (kể cả khi khác dấu chấm cuối
     * đoạn, vd "…_P19._CS" với "…_P19_CS") thì quy về ĐÚNG khoá của dòng STD đó — để mọi chuyến cùng một dòng STD gộp một nhóm, HSTĐ = số
     * trắc địa ÷ tổng của cả dòng STD, và bảng Áp trắc địa hiện đúng khoá STD.
     */
    private void canonicalizeKeys(List<TripBaseResult> base, java.time.LocalDate from) {
        Map<String, String> cache = new HashMap<>();
        for (int i = 0; i < base.size(); i++) {
            TripBaseResult r = base.get(i);
            String key = r.getSeamGroupExcavatorKey();
            if (key == null || key.isBlank()) continue;
            SurveyStandard.CatalogType type = standardTypeOf(r.getAcceptanceProduct());
            String canonical = cache.computeIfAbsent(type + "|" + key,
                    x -> effectiveStandard(type, key, from).map(SurveyStandard::getSeamGroupExcavatorKey).orElse(key));
            if (!canonical.equals(key)) base.set(i, r.toBuilder().seamGroupExcavatorKey(canonical).build());
        }
    }

    /** Tra đúng khoá trước; không ra thì tra bỏ qua dấu chấm cuối đoạn ("P19." = "P19"). */
    private Optional<SurveyStandard> effectiveStandard(SurveyStandard.CatalogType type, String key, java.time.LocalDate date) {
        Optional<SurveyStandard> exact = surveyStandardRepository.findEffective(type, key, date);
        if (exact.isPresent() || key == null || date == null) return exact;
        List<SurveyStandard> loose = surveyStandardRepository.findBySeamGroupExcavatorKeyIn(
                new ArrayList<>(SurveyStandardRepository.keyVariants(key)));
        if (loose == null) return Optional.empty();
        return loose.stream()
                .filter(s -> s.getCatalogType() == type
                        && !s.getEffectiveFrom().isAfter(date) && !s.getEffectiveTo().isBefore(date))
                .min(java.util.Comparator.comparing(SurveyStandard::getId));
    }

    private static SurveyStandard.CatalogType standardTypeOf(String product) {
        return "Dat_CN".equals(ProductionKeys.canonicalProduct(product))
                ? SurveyStandard.CatalogType.DAT_CN
                : SurveyStandard.CatalogType.DAT_SX_THAN_SX;
    }

    private static boolean isCoalProduct(String product) {
        return product != null && product.toLowerCase().startsWith("than");
    }

    private static boolean isCtnb(TransportReportTrip trip) {
        CargoGroup group = trip.getCargoGroup();
        return group != null && group.getName() != null
                && group.getName().toUpperCase().startsWith(CTNB_PREFIX);
    }

    /** AF5 — HS áp cho than CTNB: bằng 1 khi hệ số chênh lệch bằng 0/trống. */
    static BigDecimal ctnbFactor(TransportReportTrip trip) {
        BigDecimal v = trip.getCtnbDeviationCoefficient();
        return (v == null || v.signum() == 0) ? BigDecimal.ONE : v;
    }

    /**
     * Hệ số = tử ÷ mẫu. Tử trống hoặc mẫu bằng 0 (mà tử khác 0) → null (TRỐNG); tử bằng 0 → 0.
     *
     * <p>Trả 0 chứ không ném lỗi chia-cho-0: docx nói rõ tổng bằng 0 thì hệ
     * số bằng 0. Nhưng chỗ gọi có trách nhiệm cảnh báo khi thiếu STD.
     */
    static BigDecimal ratio(BigDecimal numerator, BigDecimal denominator) {
        // Thiếu số (STD trống) hoặc không có gì để chia (mẫu số 0) → null = TRỐNG, KHÔNG phải 0: 0 làm cả khoá hiện 0 như đã tính xong (2026-12-26).
        // STD bằng đúng 0 thì hệ số 0 (docx: tổng bằng 0 thì hệ số bằng 0).
        if (numerator == null) return null;
        if (denominator == null || denominator.signum() == 0) return numerator.signum() == 0 ? BigDecimal.ZERO : null;
        return numerator.divide(denominator, HS_SCALE, RoundingMode.HALF_UP);
    }

    private static BigDecimal sum(List<TripBaseResult> rows,
                                  java.util.function.Function<TripBaseResult, BigDecimal> f) {
        return rows.stream().map(f).filter(Objects::nonNull)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    private static BigDecimal nz(BigDecimal v) {
        return v == null ? BigDecimal.ZERO : v;
    }

    private static BigDecimal scaled(BigDecimal v) {
        return v == null ? null : v.setScale(VALUE_SCALE, RoundingMode.HALF_UP);
    }

    private static boolean equalsAny(String value, String... candidates) {
        if (value == null) return false;
        for (String c : candidates) {
            if (c.equalsIgnoreCase(value)) return true;
        }
        return false;
    }
}
