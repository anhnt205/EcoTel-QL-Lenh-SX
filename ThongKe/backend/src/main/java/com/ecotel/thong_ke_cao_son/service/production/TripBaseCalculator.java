package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.model.*;
import com.ecotel.thong_ke_cao_son.service.CoalCoefficientService;
import com.ecotel.thong_ke_cao_son.service.DensityParameterService;
import com.ecotel.thong_ke_cao_son.service.MatrixCatalogService;
import com.ecotel.thong_ke_cao_son.service.SeamGroupExcavatorKeys;
import com.ecotel.thong_ke_cao_son.service.WasteRockCoefficientService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

/**
 * LƯỢT 1 — tính các chỉ tiêu của từng chuyến, chưa áp hệ số trắc địa.
 *
 * <p>Công thức lấy từ dòng 5 sheet {@code tinh toan} (nguồn quyết định khi
 * docx và Excel lệch nhau), đã đối chiếu với docx dòng 301–320:
 *
 * <pre>
 * AJ (Mô hình)   = ROUND( số chuyến=0 ? 0
 *                        : (Mô hình tạm tính ≠ 0 ? tạm tính : tra lưới Mô hình)
 *                          × hệ số Roda , 3)
 * AI (Tỷ trọng)  = Tỷ trọng tạm tính ≠ 0 ? tạm tính : tra danh mục Tỷ trọng
 * AL (Tổng m3)   = Khối lượng qua cân > 0
 *                    ? Khối lượng qua cân / Tỷ trọng
 *                    : ROUND( ROUND(Mô hình, Nhóm CLH bắt đầu "D" ? 1 : 3) × Số chuyến
 *                             − (Phân loại = DAT ? Trừ vơi : 0) , 3)
 * AM (Tổng tấn)  = (Tổng m3 × Tỷ trọng − Đá thải − (Phân loại = THAN ? Trừ vơi : 0))
 *                  × (SPNT = than_sx ? Hệ số KCS ÷ Hệ số Than TKE trừ đá (theo tháng) : 1)
 *                  — khu vực xúc CS, tháng có Hệ số trừ đá: × 1, Đá thải = Hệ số trừ đá × CK (2026-12-24)
 * AN (Tổng Tkm)  = Khối lượng qua cân ≠ 0 ? Khối lượng qua cân × Cung độ
 *                                          : ROUND(Tổng tấn × Cung độ, 4)
 * </pre>
 *
 * <p><b>Lưu ý về QĐ-02:</b> quyết định đó nói về cột <i>"Tổng KLVC Thống kê
 * (m3) ban đầu"</i>, là một cột KHÁC với {@code Tổng m3} ở đây. Ở
 * {@code Tổng m3}, Trừ vơi được trừ thẳng, không chia cho tỷ trọng — đúng
 * như công thức {@code AL5} của bảng tính thật.
 */
@Component
@RequiredArgsConstructor
public class TripBaseCalculator {

    /** Mã lưới Mô hình, khớp {@code backend/seed-matrix-catalogs.sql}. */
    private static final String MATRIX_MO_HINH = "MO_HINH";

    private static final BigDecimal TWO_THIRDS =
            new BigDecimal(2).divide(new BigDecimal(3), 10, RoundingMode.HALF_UP);

    private final DensityParameterService densityService;
    private final MatrixCatalogService matrixService;
    private final CoalCoefficientService coalCoefficientService;
    private final WasteRockCoefficientService wasteRockCoefficientService;
    /** Danh mục Mô hình MỚI (theo chủng loại hàng + khu vực xúc + kỳ hiệu lực, giá trị theo Chủng loại xe) — 2026-11-27. */
    private final com.ecotel.thong_ke_cao_son.service.ModelPeriodService modelPeriodService;

    /**
     * Bộ nhớ tạm cho tra danh mục (Tỷ trọng, Mô hình, hệ số than/đá thải) trong MỘT lượt tính nhiều chuyến — CHỈ bật
     * khi gọi qua {@link #withMemo} (sản lượng nhanh, 2026-12-06: hàng nghìn chuyến/tháng, mỗi chuyến 2–4 truy vấn trùng
     * khoá). Lượt tính sản lượng chính thức không bật → hành vi không đổi.
     */
    private static final ThreadLocal<java.util.Map<String, Object>> MEMO = new ThreadLocal<>();

    public static <T> T withMemo(java.util.function.Supplier<T> work) {
        java.util.Map<String, Object> prev = MEMO.get();
        MEMO.set(new java.util.HashMap<>());
        try {
            return work.get();
        } finally {
            if (prev == null) MEMO.remove(); else MEMO.set(prev);
        }
    }

    @SuppressWarnings("unchecked")
    private static <T> T memo(String key, java.util.function.Supplier<T> load) {
        java.util.Map<String, Object> m = MEMO.get();
        if (m == null) return load.get();
        if (m.containsKey(key)) return (T) m.get(key);
        T v = load.get();
        m.put(key, v);
        return v;
    }

    /** Danh mục Hệ số trừ đá (2026-12-23) — tiêm qua trường để các test cũ dựng calculator bằng constructor không phải đổi; null = chưa có. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.ecotel.thong_ke_cao_son.service.RockDeductionCoefficientService rockDeductionService;

    void setRockDeductionService(com.ecotel.thong_ke_cao_son.service.RockDeductionCoefficientService s) {
        this.rockDeductionService = s;
    }

    /**
     * Hệ số trừ đá theo THÁNG do lượt tính sản lượng tính sẵn ({@link #useRockCoefficients}) — lượt tính xoá kết quả cũ của tháng trước khi ghi
     * lại nên không đọc được tổng tấn từ bảng kết quả; tháng không có trong map thì tra danh mục như thường.
     */
    private static final ThreadLocal<java.util.Map<java.time.YearMonth, Optional<BigDecimal>>> ROCK = new ThreadLocal<>();

    public static void useRockCoefficients(java.util.Map<java.time.YearMonth, Optional<BigDecimal>> byMonth) {
        ROCK.set(byMonth);
    }

    public static void clearRockCoefficients() {
        ROCK.remove();
        COAL.remove();
    }

    /**
     * Hệ số than nhập kho theo "tháng|loại" do lượt tính sản lượng tính sẵn (2026-12-24): mẫu số "Khối lượng than sau khi trừ đá" gồm chính các chuyến
     * đang tính (kết quả cũ của tháng bị xoá trước khi ghi lại) — xem ProductionCalculationService#prepareCoalCoefficients. Khoá không có trong map
     * thì tra danh mục như thường.
     */
    private static final ThreadLocal<java.util.Map<String, BigDecimal>> COAL = new ThreadLocal<>();

    public static void useCoalCoefficients(java.util.Map<String, BigDecimal> byMonthType) {
        COAL.set(byMonthType);
    }

    /** Loại Hệ số than nhập kho của chuyến theo nhóm khu vực xúc: CS → 1, KC → 2. */
    public static String coalTypeOf(TransportReportTrip trip) {
        var a = trip.getExcavationArea();
        return CoalCoefficientService.typeForArea(a == null ? null : ProductionKeys.areaGroup(a.getAreaGroup(), a.getCode()));
    }

    /**
     * Hệ số trừ đá áp cho chuyến (2026-12-23, công thức chủ dự án gửi: "Nhóm chủng loại hàng = THANV, Khu vực xúc = CS > Đá thải (tấn) = Hệ số trừ
     * đá"): chỉ khu vực xúc nhóm CS; trống nếu danh mục chưa khai tháng đó / tổng tấn bằng 0.
     */
    private Optional<BigDecimal> rockRatio(TransportReportTrip trip, LocalDate date) {
        var a = trip.getExcavationArea();
        if (a == null || !ProductionKeys.AREA_CS.equals(ProductionKeys.areaGroup(a.getAreaGroup(), a.getCode()))) return Optional.empty();
        java.time.YearMonth ym = java.time.YearMonth.from(date);
        var byMonth = ROCK.get();
        if (byMonth != null && byMonth.containsKey(ym)) return byMonth.get(ym);
        if (rockDeductionService == null) return Optional.empty();
        return memo("r|" + ym, () -> rockDeductionService.coefficientFor(ym));
    }

    /**
     * Tổng KLVC (tấn) TRƯỚC trừ đá của chuyến = Tổng m3 × Tỷ trọng − [Than: Trừ vơi], KHÔNG nhân hệ số than — tháng có Hệ số trừ đá thì Hệ số trừ đá
     * thay KCS ÷ TKE (2026-12-24, chủ dự án: "Hệ số trừ đá (thay KCS:TKE)") nên số tab "Sản lượng thống kê (Trước trừ đá)" = Tổng KLVC + Đá thải đúng
     * bằng số này. Không cần Đá thải nên không phụ thuộc Hệ số trừ đá. Dùng làm mẫu số của Hệ số trừ đá.
     */
    public BigDecimal coalTonBeforeRock(TransportReportTrip trip) {
        LocalDate date = productionDateOf(trip);
        CargoType cargoType = require(trip.getCargoType(), "Chủng loại hàng", trip);
        String acceptanceProduct = acceptanceProductOf(trip, cargoType);
        boolean coal = isCoal(acceptanceProduct);
        boolean earth = isEarth(acceptanceProduct);
        Long areaId = trip.getExcavationArea() != null ? trip.getExcavationArea().getId() : null;
        Optional<DensityParameter> catalogDensity =
                memo("d|" + cargoType.getId() + "|" + areaId + "|" + date, () -> densityService.findEffective(cargoType.getId(), areaId, date));
        BigDecimal density = resolveDensity(trip, catalogDensity, cargoType, areaId, date);
        BigDecimal model = resolveModel(trip, cargoType);
        BigDecimal tripCount = BigDecimal.valueOf(trip.getTripCount() != null ? trip.getTripCount() : 0);
        BigDecimal deduction = rockSignedDeduction(trip, nz(effectiveDeduction(trip, date)));
        BigDecimal totalM3 = computeTotalM3(trip, cargoType, model, tripCount, deduction, nz(trip.getWeighedWeightTon()), density, earth, 3);
        return computeTotalTon(totalM3, density, BigDecimal.ZERO, deduction, coal, null);
    }

    /** Trừ vơi dùng để tính: dòng DaXit.NK tự lấy số đá thải m3 (xem {@link #autoRockDeduction}); chuyến khác = số đã nhập. Từ 2026-12-24 (chủ dự
     * án: "bỏ Trừ vơi tự điền đi nhé, lấy theo công thức phần mềm") số này CHỈ dùng khi tính, không ghi vào ô Trừ vơi của chuyến. */
    private BigDecimal effectiveDeduction(TransportReportTrip trip, LocalDate date) {
        BigDecimal auto = autoRockDeduction(trip);
        return auto != null ? auto : trip.getDeductionAmount();
    }

    /**
     * Trừ vơi TỰ ĐỘNG của dòng DaXit.NK (2026-12-23, chủ dự án: "Phần trừ vơi của daxit.nk tự động lấy số đá thải m3") = tổng Đá thải (m3) của các
     * chuyến NKSXLĐ cùng phiếu, cùng chữ ký (xem {@code DaXitSplitService}), mỗi chuyến: Đá thải (tấn) = Hệ số trừ đá × Tổng KLVC TKE ban đầu chưa
     * trừ đá, Đá thải (m3) = Đá thải (tấn) ÷ Hệ số đá thải của khu vực xúc; làm tròn 3 số lẻ như ô nhập.
     *
     * <p>Mọi tháng danh mục Hệ số trừ đá có số (2026-12-24 bỏ giới hạn từ {@code DaXitSplitService.NET_FROM} — chủ dự án: "số trừ vơi nhập tay thì bỏ
     * đi"); tháng chưa có Hệ số trừ đá / thiếu Hệ số đá thải thì trả null (chưa có công thức, dùng số đã nhập).
     *
     * @return null nếu không tự tính (giữ Trừ vơi đã nhập)
     */
    public BigDecimal autoRockDeduction(TransportReportTrip twin) {
        // 2026-12-24 (chủ dự án: "số trừ vơi nhập tay thì bỏ đi nhé, phải lấy số theo công thức"): mọi tháng có Hệ số trừ đá, kể cả trước NET_FROM
        if (!com.ecotel.thong_ke_cao_son.service.DaXitSplitService.isDaXit(twin) || twin.getTransportReport() == null
                || twin.getTransportReport().getTrips() == null || twin.getTransportReport().getReportDate() == null) {
            return null;
        }
        LocalDate date = productionDateOf(twin);
        if (rockRatio(twin, date).isEmpty()) return null;
        // 2026-12-26 (chủ dự án: "có bao nhiêu chuyến NKSXLĐ thì tách đúng số dòng DaXit.NK … NKSXLĐ thì có đá thải"): mỗi dòng NKSXLĐ có MỘT
        // dòng đá riêng, Trừ vơi của dòng đá = Đá thải (m3) của chính dòng NKSXLĐ ghép cặp (dòng đá thứ k ↔ dòng NKSXLĐ thứ k của nhóm chữ ký,
        // xem DaXitSplitService.groupOf). Trước đó mỗi nhóm một dòng đá nhận tổng đá cả nhóm.
        List<Object> sig = com.ecotel.thong_ke_cao_son.service.DaXitSplitService.signatureOf(twin);
        List<List<TransportReportTrip>> group = com.ecotel.thong_ke_cao_son.service.DaXitSplitService.groupOf(twin.getTransportReport(), sig);
        List<TransportReportTrip> coals = group.get(0);
        List<TransportReportTrip> twins = group.get(1);
        int j = com.ecotel.thong_ke_cao_son.service.DaXitSplitService.indexIn(twins, twin);
        if (j < 0 || coals.isEmpty()) return null;
        BigDecimal sum = BigDecimal.ZERO;
        boolean any = false;
        for (int i : com.ecotel.thong_ke_cao_son.service.DaXitSplitService.coalIndexesOfTwin(j, coals.size(), twins.size())) {
            BigDecimal m3 = formulaWasteRockM3(coals.get(i));
            if (m3 == null) return null;
            sum = sum.add(m3);
            any = true;
        }
        if (!any) return null;
        // không làm tròn 3 số lẻ (2026-12-24, chủ dự án: "Trừ vơi và Đá thải (m3) giữ nguyên, không làm tròn") — giữ 6 = độ chính xác cột lưu
        return sum.setScale(6, RoundingMode.HALF_UP);
    }

    /** Đá thải (m3) của chuyến theo công thức (không qua dòng DaXit.NK): Đá thải (tấn) ÷ Hệ số đá thải; null nếu chưa khai Hệ số đá thải. */
    private BigDecimal formulaWasteRockM3(TransportReportTrip trip) {
        LocalDate date = productionDateOf(trip);
        CargoType cargoType = require(trip.getCargoType(), "Chủng loại hàng", trip);
        boolean coal = isCoal(acceptanceProductOf(trip, cargoType));
        Long areaId = trip.getExcavationArea() != null ? trip.getExcavationArea().getId() : null;
        BigDecimal densityOriginal = memo("d|" + cargoType.getId() + "|" + areaId + "|" + date,
                () -> densityService.findEffective(cargoType.getId(), areaId, date)).map(DensityParameter::getDensityWet).orElse(null);
        BigDecimal model = resolveModel(trip, cargoType);
        BigDecimal tripCount = BigDecimal.valueOf(trip.getTripCount() != null ? trip.getTripCount() : 0);
        BigDecimal deduction = rockSignedDeduction(trip, nz(trip.getDeductionAmount()));
        BigDecimal ck = computeTonOriginalBeforeWaste(densityOriginal, model, tripCount, deduction, coal);
        return computeWasteRockM3(trip, computeWasteRockTon(trip, cargoType, ck, date), date);
    }

    public TripBaseResult calculate(TransportReportTrip trip) {
        LocalDate date = productionDateOf(trip);
        CargoType cargoType = require(trip.getCargoType(), "Chủng loại hàng", trip);

        String acceptanceProduct = acceptanceProductOf(trip, cargoType);
        boolean coal = isCoal(acceptanceProduct);
        boolean earth = isEarth(acceptanceProduct);

        // Dòng danh mục Tỷ trọng, tra MỘT lần và dùng cho cả ba mục đích:
        // tỷ trọng đang dùng (AI), tỷ trọng ban đầu (CF), không quy ẩm (CC).
        Long areaId = trip.getExcavationArea() != null ? trip.getExcavationArea().getId() : null;
        Optional<DensityParameter> catalogDensity =
                memo("d|" + cargoType.getId() + "|" + areaId + "|" + date, () -> densityService.findEffective(cargoType.getId(), areaId, date));

        BigDecimal density = resolveDensity(trip, catalogDensity, cargoType, areaId, date);
        BigDecimal densityOriginal = catalogDensity.map(DensityParameter::getDensityWet).orElse(null);
        BigDecimal densityNoMoisture = catalogDensity.map(DensityParameter::getDensityDry).orElse(null);

        BigDecimal model = resolveModel(trip, cargoType);

        BigDecimal tripCount = BigDecimal.valueOf(
                trip.getTripCount() != null ? trip.getTripCount() : 0);
        // dòng DaXit.NK: Trừ vơi tự lấy số đá thải m3 khi danh mục Hệ số trừ đá có số (2026-12-23)
        BigDecimal deduction = rockSignedDeduction(trip, nz(effectiveDeduction(trip, date)));
        BigDecimal weighed = nz(trip.getWeighedWeightTon());

        // Đá thải: giá trị người dùng nhập ở Báo chuyến × Tổng KLVC TKE ban đầu CHƯA trừ đá (CK5) — chỉ cho
        // nhóm chủng loại hàng THANV; nhóm khác = 0. Tính TRƯỚC Tổng KLVC vì Tổng KLVC trừ đá thải (FK5).
        BigDecimal tonOriginalBeforeWaste =
                computeTonOriginalBeforeWaste(densityOriginal, model, tripCount, deduction, coal);
        // Tách đá lẫn than nguyên khai (2026-12-22): NKSXLĐ có dòng DaXit.NK đi kèm thì đá của dòng đó được TRỪ khỏi tấn than — xem splitRockTon.
        BigDecimal splitRock = splitRockTon(trip, date);
        BigDecimal wasteRock = splitRock != null ? splitRock : computeWasteRockTon(trip, cargoType, tonOriginalBeforeWaste, date);
        BigDecimal wasteRockM3 = computeWasteRockM3(trip, wasteRock, date);

        BigDecimal totalM3 = computeTotalM3(trip, cargoType, model, tripCount, deduction, weighed, density, earth, 3);
        // Hệ số "Than tke trừ đá" chỉ áp cho than sản xuất (docx dòng 315).
        // Nhân Hệ số KCS ÷ Hệ số Than TKE trừ đá của THÁNG sản xuất (danh mục Hệ số Than; chưa khai = 1).
        BigDecimal coalCoefficient = "than_sx".equalsIgnoreCase(acceptanceProduct)
                ? coalMultiplier(trip, date) : null; // theo LOẠI: khu vực xúc CS → loại 1, KC → loại 2
        BigDecimal totalTon = computeTotalTon(totalM3, density, wasteRock, deduction, coal, coalCoefficient);
        // Đá của dòng DaXit.NK đem TRỪ khỏi than lấy từ m³ CHƯA làm tròn (2026-12-28) — Đá thải của NKSXLĐ giữ đúng theo Hệ số trừ đá như bảng tính
        BigDecimal rockTonExact = !com.ecotel.thong_ke_cao_son.service.DaXitSplitService.isDaXit(trip) ? totalTon
                : computeTotalTon(computeTotalM3(trip, cargoType, model, tripCount, deduction, weighed, density, earth, 6),
                        density, wasteRock, deduction, coal, coalCoefficient);
        BigDecimal totalTonBeforeCoal = coalCoefficient == null ? totalTon : computeTotalTon(totalM3, density, wasteRock, deduction, coal, null);
        BigDecimal totalTkm = computeTotalTkm(trip, weighed, totalTon);

        // ── Nhóm TKE "ban đầu" / "không quy ẩm" (CC…CG) ─────────────────────
        BigDecimal totalM3Original =
                computeTotalM3Original(model, tripCount, deduction, densityOriginal, earth);
        // CD5 = ROUND(CC5 * CG5, 5); CE5 = ROUND(CD5 * L5, 3)
        BigDecimal totalTonNoMoisture = densityNoMoisture == null ? null
                : densityNoMoisture.multiply(totalM3Original).setScale(5, RoundingMode.HALF_UP);
        BigDecimal distance = trip.getTotalRouteDistanceKm() != null
                ? BigDecimal.valueOf(trip.getTotalRouteDistanceKm()) : BigDecimal.ZERO;
        BigDecimal totalTkmNoMoisture = totalTonNoMoisture == null ? null
                : totalTonNoMoisture.multiply(distance).setScale(3, RoundingMode.HALF_UP);

        // Ba cột mã hoá hàng (BT/BU/BV) — suy hoàn toàn từ dữ liệu đã có.
        String cargoCode = CargoCoding.cargoCode(
                cargoType.getTtlClh() != null ? cargoType.getTtlClh().getName() : null);
        String receivingPointName = trip.getLoadingPoint() != null
                ? trip.getLoadingPoint().getName() : null;
        String seamGroupCode = trip.getLoadingPoint() != null
                && trip.getLoadingPoint().getSeamGroup() != null
                ? trip.getLoadingPoint().getSeamGroup().getCode() : null;

        return TripBaseResult.builder()
                .trip(trip)
                .productionDate(date)
                .seamGroupExcavatorKey(buildKey(trip, cargoType, density))
                .acceptanceProduct(acceptanceProduct)
                .coal(coal)
                .density(density)
                .model(model)
                .totalM3(totalM3)
                .totalTon(totalTon)
                .totalTonBeforeCoal(totalTonBeforeCoal)
                .totalTkm(totalTkm)
                .coalCoefficient(coalCoefficient)
                .densityOriginal(densityOriginal)
                .densityNoMoisture(densityNoMoisture)
                .totalM3Original(totalM3Original)
                .totalTonNoMoisture(totalTonNoMoisture)
                .totalTkmNoMoisture(totalTkmNoMoisture)
                .cargoCode(cargoCode)
                .cargoTtlCode(CargoCoding.cargoTtlCode(cargoCode, receivingPointName, seamGroupCode))
                .seamKpmb(CargoCoding.seamKpmb(seamGroupCode))
                .wasteRockTon(wasteRock)
                .wasteRockM3(wasteRockM3)
                .rockTonExact(rockTonExact)
                .tonOriginalBeforeWaste(tonOriginalBeforeWaste)
                .build();
    }

    /**
     * Hệ số than nhập kho của THÁNG sản xuất theo LOẠI (khu vực xúc CS → loại 1, KC → loại 2) = Khối lượng than nhập kho thực tế ÷ Khối lượng than sau
     * khi trừ đá (2026-12-24, chủ dự án: "Hệ số than nhập kho chính là Hệ số kcs/ than tke trừ đá"). Áp cả tháng có Hệ số trừ đá (công thức Tổng KLVC
     * chủ dự án gửi: trừ Đá thải, Trừ vơi rồi "Nếu Sản phẩm nghiệm thu là THAN > * Hệ số than nhập kho").
     */
    private BigDecimal coalMultiplier(TransportReportTrip trip, LocalDate date) {
        String type = coalTypeOf(trip);
        java.time.YearMonth ym = java.time.YearMonth.from(date);
        var prepared = COAL.get();
        if (prepared != null && prepared.containsKey(ym + "|" + type)) return prepared.get(ym + "|" + type);
        return memo("c|" + ym + "|" + type, () -> coalCoefficientService.tonMultiplier(ym, type));
    }

    /**
     * Đá của dòng DaXit.NK đi kèm (2026-12-22, chủ dự án: "phải trừ đi"): chuyến NKSXLĐ có dòng DaXit.NK CÙNG PHIẾU và cùng chữ ký chuyến
     * (xem {@code DaXitSplitService}) thì Đá thải (tấn) = tấn của dòng DaXit.NK đó (m³ = |Trừ vơi| × tỷ trọng DaXit — nhập số dương, theo chính công thức
     * của dòng đá), chia cho các dòng NKSXLĐ cùng chữ ký theo Số chuyến. Dòng NKSXLĐ không bị sửa — chỉ số tính ra (Tổng KLVC, Tkm,
     * Đá thải tấn / m³) thay đổi; "Tổng KLVC TE ban đầu, chưa trừ đá" vẫn là số gộp. Áp MỌI tháng (2026-12-22, chủ dự án chỉ dòng T10/T11: "tính lại công
     * thức chỗ này … daxit đúng rồi, công thức như nhau" — tấn = m3 × tỷ trọng − tấn đá thải − Trừ vơi nếu Phân loại THAN, × hệ số than
     * KCS/TKE trừ đá nếu than_sx); trước đó chỉ từ {@code DaXitSplitService.NET_FROM}.
     *
     * @return null nếu không áp dụng (không phải NKSXLĐ, hoặc không có dòng đá đi kèm) → dùng cách Đá thải cũ
     */
    private BigDecimal splitRockTon(TransportReportTrip trip, LocalDate date) {
        if (!com.ecotel.thong_ke_cao_son.service.DaXitSplitService.isCoal(trip)
                || trip.getTransportReport() == null || trip.getTransportReport().getTrips() == null) {
            return null;
        }
        // 2026-12-26: mỗi dòng NKSXLĐ có dòng đá riêng (dòng đá thứ k ↔ dòng NKSXLĐ thứ k) → trừ ĐÚNG tấn của dòng đá ghép cặp. Nhóm còn thiếu dòng
        // đá (chưa sinh bù) thì dòng đá cuối chia cho các dòng NKSXLĐ còn lại theo Số chuyến (cách cũ) — tổng đá không đổi.
        List<Object> sig = com.ecotel.thong_ke_cao_son.service.DaXitSplitService.signatureOf(trip);
        List<List<TransportReportTrip>> group = com.ecotel.thong_ke_cao_son.service.DaXitSplitService.groupOf(trip.getTransportReport(), sig);
        List<TransportReportTrip> coals = group.get(0);
        List<TransportReportTrip> twins = group.get(1);
        if (twins.isEmpty()) return null;
        int i = com.ecotel.thong_ke_cao_son.service.DaXitSplitService.indexIn(coals, trip);
        if (i < 0) return null;
        int j = com.ecotel.thong_ke_cao_son.service.DaXitSplitService.twinIndexOfCoal(i, twins.size());
        // dòng đá thừa (nhiều hơn dòng NKSXLĐ) không ghép với dòng NKSXLĐ nào nên không trừ
        if (j >= coals.size()) return BigDecimal.ZERO;
        BigDecimal rockTon = BigDecimal.ZERO;
        try {
            rockTon = calculate(twins.get(j)).getRockTonExact();
        } catch (RuntimeException e) {
            // dòng đá lỗi (thiếu tỷ trọng...) tự báo lỗi ở chính chuyến của nó; không làm hỏng luôn dòng than
        }
        long coalTrips = 0;
        for (int k : com.ecotel.thong_ke_cao_son.service.DaXitSplitService.coalIndexesOfTwin(j, coals.size(), twins.size())) {
            coalTrips += coals.get(k).getTripCount() == null ? 0 : coals.get(k).getTripCount();
        }
        long mine = trip.getTripCount() == null ? 0 : trip.getTripCount();
        if (coalTrips <= 0 || mine <= 0) return BigDecimal.ZERO;
        return rockTon.multiply(BigDecimal.valueOf(mine)).divide(BigDecimal.valueOf(coalTrips), 6, RoundingMode.HALF_UP);
    }

    /**
     * Trừ vơi của dòng DaXit.NK NHẬP SỐ DƯƠNG (2026-12-22, chủ dự án: "trừ vơi để số dương cho tôi, bạn lấy đâu ra số âm thế"): dòng đá có
     * Số chuyến 0 nên công thức chung cho m³ = −Trừ vơi; Trừ vơi dương thì ra số ÂM. Lấy −|Trừ vơi| đưa vào công thức → m³ = +|Trừ vơi|,
     * dù nhập dương (từ nay) hay âm (624 dòng T11 nhập trước đây) — số đã chốt T11 không đổi. Chuyến khác giữ nguyên Trừ vơi.
     */
    static BigDecimal rockSignedDeduction(TransportReportTrip trip, BigDecimal deduction) {
        return com.ecotel.thong_ke_cao_son.service.DaXitSplitService.isDaXit(trip) ? deduction.abs().negate() : deduction;
    }

    /** Nhóm chủng loại hàng áp dụng đá thải (cột J của bảng tính). */
    private static final String WASTE_ROCK_CARGO_GROUP = "THANV";

    /**
     * CK5 — Tổng KLVC TKE (tấn) ban đầu CHƯA trừ đá:
     * {@code ROUND(CF × AJ × R − IF(AD = "than", AH, AH × CF), 5)}.
     *
     * <p>CF = Tỷ trọng (ban đầu) lấy từ danh mục; chưa có thì trả {@code null} — chỗ gọi quyết định có chặn hay không
     * (chỉ chặn khi chuyến THANV thật sự nhập đá thải).
     */
    private BigDecimal computeTonOriginalBeforeWaste(BigDecimal densityOriginal, BigDecimal model,
                                                     BigDecimal tripCount, BigDecimal deduction, boolean coal) {
        if (densityOriginal == null) {
            return null;
        }
        BigDecimal subtracted = coal ? deduction : deduction.multiply(densityOriginal);
        return densityOriginal.multiply(model).multiply(tripCount).subtract(subtracted)
                .setScale(5, RoundingMode.HALF_UP);
    }

    /**
     * Đá thải (tấn): Nhóm chủng loại hàng ≠ THANV → 0; = THANV → giá trị tự nhập (Báo chuyến) × CK5.
     * Khu vực xúc nhóm CS, tháng có <b>Hệ số trừ đá</b> (danh mục Hệ số trừ đá): giá trị = Hệ số trừ đá (2026-12-24, chủ dự án gửi lại công thức:
     * "Khu vực xúc = CS > Đá thải (tấn) = Hệ số trừ đá; Sau đó Đá thải (tấn) = Hệ số trừ đá * Tổng KLVC TKE ban đầu chưa trừ đá (tấn)"; Hệ số trừ đá
     * = Khối lượng KCS ÷ Tổng KLVC NKSXLĐ trước trừ đá) → tổng đá của kỳ = Khối lượng KCS; hệ số &gt; 1 thì coi = 1 (đá không vượt quá tấn chở).
     * Danh mục chưa có tháng đó, hoặc khu vực khác: vẫn lấy giá trị tự nhập.
     */
    private BigDecimal computeWasteRockTon(TransportReportTrip trip, CargoType cargoType, BigDecimal tonOriginalBeforeWaste, LocalDate date) {
        String group = cargoType.getCargoGroup() != null ? cargoType.getCargoGroup().getName() : null;
        if (group == null || !WASTE_ROCK_CARGO_GROUP.equalsIgnoreCase(group.trim())) {
            return BigDecimal.ZERO;
        }
        BigDecimal value = rockRatio(trip, date).map(h -> h.min(BigDecimal.ONE).max(BigDecimal.ZERO))
                .orElseGet(() -> nz(trip.getWasteRockTon()));
        if (value.signum() == 0) {
            return BigDecimal.ZERO;
        }
        if (tonOriginalBeforeWaste == null) {
            throw missing(trip, "có nhập Đá thải nhưng chủng loại hàng chưa có Tỷ trọng (quy ẩm) trong danh mục Tỷ trọng"
                    + " nên không tính được Tổng KLVC TKE ban đầu chưa trừ đá");
        }
        return value.multiply(tonOriginalBeforeWaste).setScale(6, RoundingMode.HALF_UP);
    }

    /**
     * Đá thải (m3) = Đá thải (tấn) ÷ Hệ số đá thải của KHU VỰC XÚC của chuyến trong tháng sản xuất (danh mục Hệ số đá
     * thải; bảng tính gốc dùng 2,625 cho KC và 2,617 cho CS). Đá thải (tấn) bằng 0 thì m3 bằng 0; danh mục chưa khai
     * hệ số cho khu vực + tháng đó thì để TRỐNG (không phải 0, không tự lấy số khác).
     */
    private BigDecimal computeWasteRockM3(TransportReportTrip trip, BigDecimal wasteRockTon, LocalDate date) {
        if (wasteRockTon.signum() == 0) {
            return BigDecimal.ZERO;
        }
        Long areaId = trip.getExcavationArea() != null ? trip.getExcavationArea().getId() : null;
        return memo("w|" + areaId + "|" + java.time.YearMonth.from(date), () -> wasteRockCoefficientService.coefficientFor(areaId, java.time.YearMonth.from(date)))
                .map(divisor -> wasteRockTon.divide(divisor, 6, RoundingMode.HALF_UP))
                .orElse(null);
    }

    // ── từng bước ───────────────────────────────────────────────────────────

    /**
     * AJ5 — Mô hình (m3/chuyến).
     *
     * <p>Số chuyến bằng 0 thì Mô hình bằng 0 luôn, không tra lưới: tra lưới
     * lúc đó chỉ tổ ra lỗi "thiếu khai báo" cho một chuyến vốn không có gì
     * để tính.
     */
    private BigDecimal resolveModel(TransportReportTrip trip, CargoType cargoType) {
        if (trip.getTripCount() == null || trip.getTripCount() == 0) {
            return BigDecimal.ZERO;
        }
        BigDecimal base = isPositive(trip.getProvisionalModel())
                ? trip.getProvisionalModel()
                : lookupModelFromMatrix(trip, cargoType);
        return base.multiply(rodaFactor(trip)).setScale(3, RoundingMode.HALF_UP);
    }

    private BigDecimal lookupModelFromMatrix(TransportReportTrip trip, CargoType cargoType) {
        Device vehicle = trip.getTransportReport() != null
                ? trip.getTransportReport().getVehicle() : null;
        if (vehicle == null) {
            throw missing(trip, "phiếu vận tải chưa gắn Số xe nên không tra được lưới Mô hình");
        }
        // 2026-11-27: ưu tiên danh mục Mô hình MỚI (ModelPeriod — có trường Khu vực xúc riêng). Trước đây engine chỉ tra
        // lưới MO_HINH cũ — người dùng khai Mô hình ở danh mục mới nên tính sản lượng luôn lỗi "Lưới MO_HINH chưa có phiên
        // bản nào có hiệu lực".
        // 2026-12-10: khoá giá trị = CHỦNG LOẠI XE của Số xe trên phiếu (trước đó: số xe, dự phòng chủng loại) —
        // ModelPeriodService.valueFor. Chủng loại xe là "Chủng loại xe" (cột DA), KHÔNG phải "(NL)" — QĐ-11.
        LocalDate date = productionDateOf(trip);
        String vehicleTypeCode = vehicle.getVehicleType() != null ? vehicle.getVehicleType().getCode() : null;
        Long areaId = trip.getExcavationArea() != null ? trip.getExcavationArea().getId() : null;
        if (modelPeriodService != null) {
            Optional<com.ecotel.thong_ke_cao_son.model.ModelPeriod> period =
                    memo("m|" + cargoType.getId() + "|" + areaId + "|" + date, () -> modelPeriodService.findEffective(cargoType.getId(), areaId, date));
            if (period.isPresent()) {
                return com.ecotel.thong_ke_cao_son.service.ModelPeriodService.valueFor(period.get(), vehicleTypeCode)
                        .orElseThrow(() -> missing(trip, "danh mục Mô hình (chủng loại hàng \"" + cargoType.getCode()
                                + "\", hiệu lực " + period.get().getEffectiveFrom() + " – " + period.get().getEffectiveTo()
                                + ") chưa có giá trị cho " + (vehicleTypeCode != null ? "chủng loại xe \"" + vehicleTypeCode.trim() + "\" (của Số xe \"" + vehicle.getCode() + "\")"
                                        : "Số xe \"" + vehicle.getCode() + "\" (xe chưa khai Chủng loại xe)")));
            }
        }
        // Không có bản Mô hình mới nào → giữ đường cũ (lưới MO_HINH theo Chủng loại xe, khoá có hậu tố khu vực:
        // DA5 = mã & IF(D5="CS",".CS",".KC") → "CAT777E.CS" / "CAT777E.KC").
        if (vehicle.getVehicleType() == null) {
            throw missing(trip, "xe \"" + vehicle.getCode()
                    + "\" chưa khai Chủng loại xe (màn Thuộc tính sản lượng — Xe)");
        }
        String columnKey = ProductionKeys.modelColumnKey(vehicleTypeCode, areaGroupOf(trip));
        try {
            return matrixService.requireCell(MATRIX_MO_HINH, cargoType.getCode(), columnKey, date);
        } catch (com.ecotel.thong_ke_cao_son.exception.ResourceNotFoundException e) {
            throw missing(trip, "chưa khai danh mục Mô hình có hiệu lực ngày " + date + " cho chủng loại hàng \""
                    + cargoType.getCode() + "\"" + (trip.getExcavationArea() != null
                    ? " (khu vực xúc \"" + trip.getExcavationArea().getCode() + "\")" : ""));
        }
    }

    /** Z5 — hệ số mức tải: Roda = 2/3, đủ tải = 1, khác = phân số tự nhập. */
    private BigDecimal rodaFactor(TransportReportTrip trip) {
        LoadLevel level = trip.getLoadLevel();
        if (level == null || level.getType() == null) return BigDecimal.ONE;
        return switch (level.getType()) {
            case RODA_2_3 -> TWO_THIRDS;
            case FULL_LOAD -> BigDecimal.ONE;
            case OTHER -> parseFraction(level.getCustomValue(), trip);
        };
    }

    private BigDecimal parseFraction(String raw, TransportReportTrip trip) {
        if (raw == null || !raw.contains("/")) {
            throw missing(trip, "mức tải \"Khác\" nhưng thiếu giá trị dạng x/y");
        }
        String[] parts = raw.split("/", 2);
        try {
            BigDecimal denominator = new BigDecimal(parts[1].trim());
            if (denominator.signum() == 0) {
                throw missing(trip, "mức tải \"" + raw + "\" có mẫu số bằng 0");
            }
            return new BigDecimal(parts[0].trim())
                    .divide(denominator, 10, RoundingMode.HALF_UP);
        } catch (NumberFormatException e) {
            throw missing(trip, "mức tải \"" + raw + "\" không đọc được thành phân số");
        }
    }

    /** AI5 — Tỷ trọng: giá trị tạm tính thắng, không thì tra danh mục (QĐ-04). */
    private BigDecimal resolveDensity(TransportReportTrip trip, Optional<DensityParameter> catalog,
                                      CargoType cargoType, Long areaId, LocalDate date) {
        if (isPositive(trip.getProvisionalDensity())) {
            return trip.getProvisionalDensity();
        }
        // Không có tạm tính mà cũng không có danh mục thì đây LÀ lỗi chặn —
        // giữ nguyên thông báo cũ của QĐ-04 thay vì trả 0.
        DensityParameter p = catalog.orElseGet(() -> densityService.resolve(cargoType.getId(), areaId, date));
        // Danh mục cho phép bỏ trống từng cột tỷ trọng; công thức dùng Tỷ trọng (QA) nên thiếu thì báo rõ, không trả null
        if (p.getDensityWet() == null) {
            throw missing(trip, "danh mục Tỷ trọng của chủng loại hàng \"" + cargoType.getCode() + "\" chưa nhập Tỷ trọng (QA)");
        }
        return p.getDensityWet();
    }

    /**
     * CG5 — Tổng KLVC TKE (m3) ban đầu. <b>Đây là cột mà QĐ-02 nói tới.</b>
     *
     * <pre>
     * CG5 = ROUND( ROUND(AJ5,3)*R5 − IF(AD5="DAT", AH5, AH5/CF5), 3)
     * </pre>
     *
     * <p>Trừ vơi chia cho Tỷ trọng ban đầu — đúng như QĐ-02 đã chốt — nhưng
     * <b>chỉ khi phân loại KHÁC {@code DAT}</b>. Phân loại là ĐẤT thì trừ
     * thẳng. Chi tiết này không có trong QĐ-02, chỉ lộ ra ở công thức thật.
     *
     * <p>Khác {@code AL5} (Tổng m3): ở đó Trừ vơi luôn trừ thẳng và chỉ trừ
     * khi phân loại là ĐẤT. Hai cột khác nhau, đừng gộp.
     */
    private BigDecimal computeTotalM3Original(BigDecimal model, BigDecimal tripCount,
                                              BigDecimal deduction, BigDecimal densityOriginal,
                                              boolean earth) {
        BigDecimal base = model.setScale(3, RoundingMode.HALF_UP).multiply(tripCount);
        BigDecimal subtracted;
        if (earth) {
            subtracted = deduction;
        } else if (densityOriginal == null || densityOriginal.signum() == 0) {
            // Thiếu tỷ trọng ban đầu thì không chia được. Trừ thẳng còn hơn
            // ném lỗi cho một cột phụ, nhưng phải nói rõ trong tài liệu.
            subtracted = deduction;
        } else {
            subtracted = deduction.divide(densityOriginal, 10, RoundingMode.HALF_UP);
        }
        return base.subtract(subtracted).setScale(3, RoundingMode.HALF_UP);
    }

    /** AL5 — Tổng m3. */
    private BigDecimal computeTotalM3(TransportReportTrip trip, CargoType cargoType,
                                      BigDecimal model, BigDecimal tripCount, BigDecimal deduction,
                                      BigDecimal weighed, BigDecimal density, boolean earth, int scale) {
        if (weighed.signum() > 0) {
            if (density.signum() == 0) {
                throw missing(trip, "có Khối lượng qua cân nhưng Tỷ trọng bằng 0 nên không chia được");
            }
            return weighed.divide(density, 3, RoundingMode.HALF_UP);
        }
        // Nhóm CLH bắt đầu bằng "D" thì làm tròn Mô hình tới 1 chữ số thập
        // phân, còn lại 3 — docx dòng 305–306, khớp LEFT(J5,1)="D" của Excel.
        String cargoGroupName = cargoType.getCargoGroup() != null
                ? cargoType.getCargoGroup().getName() : "";
        int modelScale = cargoGroupName.toUpperCase().startsWith("D") ? 1 : 3;

        BigDecimal rounded = model.setScale(modelScale, RoundingMode.HALF_UP);
        BigDecimal result = rounded.multiply(tripCount);
        if (earth) {
            // Chỉ phân loại ĐẤT mới trừ vơi ở bước m3; than trừ ở bước tấn.
            result = result.subtract(deduction);
        }
        // scale = 3 cho Tổng m3 (cột AL: ROUND(…, 3), kể cả dòng DaXit.NK — 2026-12-28 chủ dự án: "sửa lại số liệu theo Excel");
        // scale = 6 chỉ để tính đá thải đem trừ khỏi than (xem rockTonExact)
        return result.setScale(scale, RoundingMode.HALF_UP);
    }

    /** AM5 — Tổng KLVC (tấn). */
    private BigDecimal computeTotalTon(BigDecimal totalM3, BigDecimal density, BigDecimal wasteRock,
                                       BigDecimal deduction, boolean coal, BigDecimal coalCoefficient) {
        BigDecimal result = totalM3.multiply(density).subtract(wasteRock);
        if (coal) {
            result = result.subtract(deduction);
        }
        // Hệ số "Than tke trừ đá" (chỉ than_sx — null với sản phẩm khác).
        if (coalCoefficient != null) {
            result = result.multiply(coalCoefficient);
        }
        return result.setScale(6, RoundingMode.HALF_UP);
    }

    /** AN5 — Tổng Tkm. */
    private BigDecimal computeTotalTkm(TransportReportTrip trip, BigDecimal weighed, BigDecimal totalTon) {
        BigDecimal distance = trip.getTotalRouteDistanceKm() != null
                ? BigDecimal.valueOf(trip.getTotalRouteDistanceKm()) : BigDecimal.ZERO;
        if (weighed.signum() != 0) {
            // làm tròn 4 chữ số thập phân như nhánh Tổng KLVC (2026-12-24, chủ dự án gửi công thức Tổng Tkm)
            return weighed.multiply(distance).setScale(4, RoundingMode.HALF_UP);
        }
        return totalTon.multiply(distance).setScale(4, RoundingMode.HALF_UP);
    }

    /** Khoá ghép Nhóm vỉa + Máy xúc, hậu tố do hệ TỰ SUY từ dữ liệu chuyến. */
    private String buildKey(TransportReportTrip trip, CargoType cargoType, BigDecimal density) {
        // Dùng MÃ nhóm vỉa, đồng bộ với máy xúc và khu vực xúc phía sau cũng
        // dùng mã. Mã ổn định khi đổi tên hiển thị, nên khoá đã sinh không bị
        // hỏng — điều mà chuỗi tự do trước đây không bảo đảm được.
        SeamGroup seamGroupRef = trip.getLoadingPoint() != null
                ? trip.getLoadingPoint().getSeamGroup() : null;
        String seamGroup = seamGroupRef != null ? seamGroupRef.getCode() : null;
        String excavator = trip.getExcavator() != null ? trip.getExcavator().getCode() : null;
        String area = trip.getExcavationArea() != null ? trip.getExcavationArea().getCode() : null;
        String benchGroup = trip.getReceivingFloorGroup() != null
                ? String.valueOf(trip.getReceivingFloorGroup()) : null;

        // Cột "Hậu tố" của 3 danh mục (Nơi dỡ tải, Nhóm CLH, Chủng loại hàng) — trống thì dùng quy tắc cố định (2026-12-25).
        var unloading = trip.getUnloadingPoint();
        var cargoGroup = cargoType.getCargoGroup();
        List<String> suffixes = SeamGroupExcavatorKeys.deriveSuffixes(
                unloading != null ? unloading.getName() : null,
                unloading != null ? unloading.getSuffix() : null,
                cargoGroup != null ? cargoGroup.getName() : null,
                cargoGroup != null ? cargoGroup.getSuffix() : null,
                density,
                cargoType.getCode(),
                cargoType.getName(),
                cargoType.getSuffix());

        // Ký hiệu bùn (cột BW) là THÀNH PHẦN của khoá, không phải hậu tố —
        // bảng tính nối nó ngay sau Máy xúc. Trước đây truyền null nên chuyến
        // chở bùn sinh ra khoá thiếu "_Bun" và không khớp dòng STD.
        String mudMark = SeamGroupExcavatorKeys.mudMark(cargoType.getCode(), cargoType.getName());

        return SeamGroupExcavatorKeys.compose(seamGroup, benchGroup, excavator, mudMark, area, suffixes);
    }

    // ── phụ trợ ─────────────────────────────────────────────────────────────

    /**
     * Nhóm khu vực xúc (CS/KC) của chuyến — QĐ-13.
     *
     * <p>Mọi công thức Excel so {@code D5="CS"}/{@code "KC"}, nhưng danh mục
     * thật có nhiều khu vực. Ưu tiên thuộc tính "Nhóm khu vực" đã khai, chưa
     * khai thì lùi về so mã để dữ liệu cũ không đứt.
     */
    static String areaGroupOf(TransportReportTrip trip) {
        ExcavationArea area = trip.getExcavationArea();
        return area == null
                ? ProductionKeys.AREA_KC
                : ProductionKeys.areaGroup(area.getAreaGroup(), area.getCode());
    }

    /**
     * Sản phẩm nghiệm thu (AG5).
     *
     * <p>Ngoại lệ trong công thức: Khu vực xúc = CS và Chủng loại hàng =
     * DaXit.NK thì luôn là {@code Dat_SX}, bất kể danh mục ghi gì.
     */
    /** "DaXit.NK" — mã chủng loại (danh mục nay: tên là mô tả tiếng Việt "Đá thải trong than vỉa", mã giữ ký hiệu cột K của bảng tính). */
    static boolean isDaXitNk(String v) {
        return v != null && "DaXit.NK".equalsIgnoreCase(v.strip());
    }

    private String acceptanceProductOf(TransportReportTrip trip, CargoType cargoType) {
        // So theo NHÓM khu vực (CS/KC), không so mã khu vực — danh mục thật có
        // nhiều khu vực, bảng tính chỉ biết hai nhóm (QĐ-13).
        if (ProductionKeys.AREA_CS.equals(areaGroupOf(trip))
                && (isDaXitNk(cargoType.getCode()) || isDaXitNk(cargoType.getName()))) {
            return "Dat_SX";
        }
        AcceptanceProduct product = cargoType.getAcceptanceProduct();
        if (product == null) {
            throw missing(trip, "chủng loại hàng \"" + cargoType.getName()
                    + "\" chưa khai Sản phẩm nghiệm thu");
        }
        // Dùng TÊN chứ không dùng mã: công thức so giá trị này với các hằng
        // nghiệp vụ (Dat_SX, Than_SX, Dat_CN…), mà những hằng đó chính là TÊN
        // trong danh mục Sản phẩm nghiệm thu, không phải mã SPNT001…
        return ProductionKeys.canonicalProduct(product.getName()); // danh mục ghi "Dat CN" / "Than  SX" → "Dat_CN" / "Than_SX"
    }

    /**
     * Phân loại Đất/Than — nay theo đúng công thức {@code AD5} của bảng tính.
     *
     * <p>Trước đây suy từ tiền tố {@code Dat_}/{@code Than_} và được ghi là
     * "giả định chờ xác nhận". Đọc kỹ bảng tính thì công thức đã có sẵn:
     * xét <b>chữ cái đầu</b> của Sản phẩm nghiệm thu, {@code S} hoặc {@code D}
     * là ĐẤT, còn lại là THAN. Khác biệt là thật — {@code SP than sạch} bắt
     * đầu bằng {@code S} nên là ĐẤT, dù trong tên có chữ "than"; cách suy cũ
     * thì không xếp nó vào đâu cả. Xem {@link ProductionKeys#classify}.
     */
    private static boolean isCoal(String acceptanceProduct) {
        return ProductionKeys.isCoal(acceptanceProduct);
    }

    private static boolean isEarth(String acceptanceProduct) {
        return ProductionKeys.isEarth(acceptanceProduct);
    }

    private static LocalDate productionDateOf(TransportReportTrip trip) {
        TransportReport report = trip.getTransportReport();
        if (report == null || report.getReportDate() == null) {
            throw new BadRequestException("Chuyến id=" + trip.getId() + " không có ngày sản xuất");
        }
        return report.getReportDate();
    }

    private static BigDecimal nz(BigDecimal v) {
        return v == null ? BigDecimal.ZERO : v;
    }

    private static boolean isPositive(BigDecimal v) {
        return v != null && v.signum() != 0;
    }

    private static <T> T require(T value, String label, TransportReportTrip trip) {
        if (value == null) throw missing(trip, "thiếu " + label);
        return value;
    }

    private static BadRequestException missing(TransportReportTrip trip, String reason) {
        return new BadRequestException("Chuyến id=" + trip.getId() + ": " + reason);
    }
}
