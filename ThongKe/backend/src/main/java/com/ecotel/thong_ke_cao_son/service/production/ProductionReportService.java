package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.dto.response.AreaApplicationRowResponse;
import com.ecotel.thong_ke_cao_son.dto.response.PageResponse;
import com.ecotel.thong_ke_cao_son.dto.response.ProductionReportRowResponse;
import com.ecotel.thong_ke_cao_son.dto.response.ProductionReportSummaryResponse;
import com.ecotel.thong_ke_cao_son.exception.ResourceNotFoundException;
import com.ecotel.thong_ke_cao_son.model.*;
import com.ecotel.thong_ke_cao_son.repository.ProductionResultRepository;
import com.ecotel.thong_ke_cao_son.repository.ReportPeriodRepository;
import com.ecotel.thong_ke_cao_son.repository.TransportReportTripRepository;
import com.ecotel.thong_ke_cao_son.service.SeamGroupExcavatorKeys;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.YearMonth;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;

/** Đọc kết quả tính sản lượng cho màn "Báo cáo thống kê". */
@Service
@RequiredArgsConstructor
public class ProductionReportService {

    private final ProductionResultRepository resultRepository;
    private final ReportPeriodRepository periodRepository;
    private final TransportReportTripRepository tripRepository;
    private final AreaApplicationReportService areaApplicationReportService;
    /** Hệ số than nhập kho (Nhập kho ÷ Sau trừ đá) của tháng — để dựng số "Trước trừ đá"; null trong test đơn vị thì coi = 1. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.ecotel.thong_ke_cao_son.service.CoalCoefficientService coalCoefficientService;
    /** Hạng xe theo ngày (danh mục Hạng xe theo thời gian, 2026-12-24); null trong test đơn vị thì dùng hạng lưu trên xe. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.ecotel.thong_ke_cao_son.service.VehicleRankPeriodService vehicleRankPeriodService;

    @Transactional(readOnly = true)
    public PageResponse<ProductionReportRowResponse> getRows(Long periodId, String keyword, Pageable pageable) {
        Page<ProductionResult> page = resultRepository.search(periodId, keyword, pageable);
        return PageResponse.from(new PageImpl<>(toRows(page.getContent()), page.getPageable(), page.getTotalElements()));
    }

    /**
     * Dựng dòng báo cáo cho một danh sách kết quả. HSTĐ (m3/tấn/tkm) lấy từ báo cáo Áp Trắc địa của THÁNG chứa ngày
     * sản xuất (mỗi tháng gọi một lần) — đúng con số đang hiện ở màn Áp Trắc địa.
     */
    private List<ProductionReportRowResponse> toRows(List<ProductionResult> results) {
        Map<YearMonth, Map<String, AreaApplicationRowResponse>> areaByMonth = new HashMap<>();
        for (ProductionResult r : results) {
            if (r.getProductionDate() == null) continue;
            areaByMonth.computeIfAbsent(YearMonth.from(r.getProductionDate()), ym -> {
                Map<String, AreaApplicationRowResponse> byKey = new HashMap<>();
                for (AreaApplicationRowResponse a : areaApplicationReportService.getMonth(ym.getYear(), ym.getMonthValue(), null, null)) {
                    byKey.put(a.getSeamGroupExcavatorKey(), a);
                }
                return byKey;
            });
        }
        Map<String, BigDecimal> coalCoef = new HashMap<>();
        VehicleRankTimeline ranks = vehicleRankPeriodService != null && !results.isEmpty() ? vehicleRankPeriodService.timeline() : VehicleRankTimeline.empty();
        return results.stream().map(r -> {
            ProductionReportRowResponse row = withBeforeRock(toRow(r, areaByMonth, ranks), r, coalCoef);
            fillNormReconciliation(row, r);
            return row;
        }).toList();
    }

    /** Khối của Áp Trắc địa theo Sản phẩm nghiệm thu — cùng quy tắc chia khối với {@code AreaApplicationReportService}. */
    private static BigDecimal[] apHs(AreaApplicationRowResponse a, String product) {
        if (a == null) return new BigDecimal[]{null, null, null};
        if ("Dat_CN".equals(ProductionKeys.canonicalProduct(product))) return new BigDecimal[]{a.getEarthCnHsM3(), a.getEarthCnHsTon(), a.getEarthCnHsTkm()};
        if (ProductionKeys.isCoal(product)) return new BigDecimal[]{a.getCoalHsM3(), a.getCoalHsTon(), a.getCoalHsTkm()};
        return new BigDecimal[]{a.getEarthSxHsM3(), a.getEarthSxHsTon(), a.getEarthSxHsTkm()};
    }

    /**
     * Phần tổng của kỳ.
     *
     * <p>Cộng trên TOÀN BỘ kỳ, không phải trên trang đang xem — tổng của một
     * trang không có ý nghĩa nghiệp vụ nào.
     */
    @Transactional(readOnly = true)
    public ProductionReportSummaryResponse getSummary(Long periodId) {
        ReportPeriod period = periodRepository.findById(periodId).orElseThrow(
                () -> new ResourceNotFoundException("Không tìm thấy kỳ báo cáo id: " + periodId));

        List<ProductionResult> all = resultRepository.findAllByPeriod(periodId);

        ProductionReportSummaryResponse.ProductionReportSummaryResponseBuilder b =
                ProductionReportSummaryResponse.builder()
                        .periodId(period.getId())
                        .periodName(period.getDisplayName())
                        .fromDate(period.getFromDate())
                        .toDate(period.getToDate())
                        .dayCount(period.getDayCount())
                        .rowCount(all.size());

        if (all.isEmpty()) {
            // Kỳ chưa tính lần nào: trả tổng bằng 0 kèm rowCount = 0 để giao
            // diện phân biệt được "chưa tính" với "đã tính và ra 0".
            return b.totalM3(BigDecimal.ZERO).totalTon(BigDecimal.ZERO).totalTkm(BigDecimal.ZERO)
                    .surveyM3(BigDecimal.ZERO).surveyTon(BigDecimal.ZERO).surveyTkm(BigDecimal.ZERO)
                    .build();
        }

        // Mỗi chuyến đã tính có đúng 1 dòng kết quả -> phần còn lại của kỳ là chuyến
        // bị bỏ qua vì chưa duyệt (QĐ-25), cần hiện rõ để không ai đọc nhầm là đủ.
        long totalTrips = tripRepository.countByReportDateBetween(period.getFromDate(), period.getToDate());

        ProductionResult first = all.get(0);
        return b.calculatedAt(first.getCalculatedAt())
                .unapprovedTripCount(Math.max(0L, totalTrips - all.size()))
                .totalM3(sum(all, ProductionResult::getTotalM3))
                .totalTon(sum(all, ProductionResult::getTotalTon))
                .totalTkm(sum(all, ProductionResult::getTotalTkm))
                .surveyM3(sum(all, ProductionResult::getSurveyM3))
                .surveyTon(sum(all, ProductionResult::getSurveyTon))
                .surveyTkm(sum(all, ProductionResult::getSurveyTkm))
                .build();
    }

    /** Toàn bộ dòng của kỳ, không phân trang — dùng khi xuất Excel. */
    @Transactional(readOnly = true)
    public List<ProductionReportRowResponse> getAllRows(Long periodId) {
        return toRows(resultRepository.findAllByPeriod(periodId));
    }

    /** Dòng thống kê trong khoảng ngày sản xuất, không theo kỳ — màn xem Báo cáo thống kê. */
    @Transactional(readOnly = true)
    public List<ProductionReportRowResponse> getRowsByDate(java.time.LocalDate from, java.time.LocalDate to) {
        return toRows(resultRepository.findAllByProductionDateBetween(from, to));
    }

    // ── phụ trợ ─────────────────────────────────────────────────────────────

    /**
     * Số "TRƯỚC TRỪ ĐÁ" của dòng (2026-12-22, chủ dự án: "tách thành 2 tab: Sản lượng thống kê (Trước trừ đá), (Sau trừ đá)" — "trước trừ
     * đá là than vẫn gồm đá, chưa có daxit"). Tổng KLVC (tấn) đã trừ Đá thải: AM = (m³ × tỷ trọng − Đá thải − …) × Hệ số than (than_sx)
     * → trước trừ đá = AM + Đá thải × Hệ số than. Tkm: có KL qua cân thì giữ nguyên, không thì = tấn × Cung độ (như AN). Dòng DaXit.NK được
     * đánh dấu để tab Trước trừ đá bỏ đi (đá còn nằm trong than).
     */
    private ProductionReportRowResponse withBeforeRock(ProductionReportRowResponse row, ProductionResult r, Map<String, BigDecimal> coalCoef) {
        TransportReportTrip trip = r.getTransportTrip();
        row.setDaXitRow(trip != null && com.ecotel.thong_ke_cao_son.service.DaXitSplitService.isDaXit(trip));
        BigDecimal waste = r.getWasteRockTon();
        if (waste == null || waste.signum() == 0 || r.getTotalTon() == null) {
            row.setTotalTonBeforeRock(r.getTotalTon());
            setBeforeRockM3(row, r, r.getTotalTon());
            row.setTotalTkmBeforeRock(r.getTotalTkm());
            return row;
        }
        BigDecimal coef = BigDecimal.ONE;
        if ("than_sx".equalsIgnoreCase(r.getAcceptanceProduct()) && coalCoefficientService != null && r.getProductionDate() != null) {
            var area = trip == null ? null : trip.getExcavationArea();
            String type = com.ecotel.thong_ke_cao_son.service.CoalCoefficientService.typeForArea(
                    area == null ? null : ProductionKeys.areaGroup(area.getAreaGroup(), area.getCode()));
            YearMonth ym = YearMonth.from(r.getProductionDate());
            coef = coalCoef.computeIfAbsent(ym + "|" + type, k -> {
                try {
                    return coalCoefficientService.tonMultiplier(ym, type);
                } catch (RuntimeException e) {
                    return BigDecimal.ONE;
                }
            });
        }
        BigDecimal ton = r.getTotalTon().add(waste.multiply(coef)).setScale(6, java.math.RoundingMode.HALF_UP);
        row.setTotalTonBeforeRock(ton);
        setBeforeRockM3(row, r, ton);
        BigDecimal weighed = trip != null ? trip.getWeighedWeightTon() : null;
        if (weighed != null && weighed.signum() != 0) {
            row.setTotalTkmBeforeRock(r.getTotalTkm());
        } else {
            BigDecimal km = trip != null && trip.getTotalRouteDistanceKm() != null ? BigDecimal.valueOf(trip.getTotalRouteDistanceKm()) : BigDecimal.ZERO;
            row.setTotalTkmBeforeRock(ton.multiply(km).setScale(4, java.math.RoundingMode.HALF_UP));
        }
        return row;
    }

    /**
     * M3 than quy đổi / M3 tính vượt của tab "Trước trừ đá" (2026-12-27): Tổng KLVC (tấn) ở tab đó là số chưa trừ đá nên m3 than quy đổi = tấn đó ÷ hệ số đã dùng
     * khi tính; dòng không phải than / chưa có hệ số thì không quy đổi (0) và M3 tính vượt = Tổng m3.
     */
    private static void setBeforeRockM3(ProductionReportRowResponse row, ProductionResult r, BigDecimal tonBefore) {
        BigDecimal f = r.getCoalConvertFactor();
        BigDecimal conv = f == null || f.signum() == 0 || tonBefore == null ? BigDecimal.ZERO
                : tonBefore.divide(f, 6, java.math.RoundingMode.HALF_UP);
        row.setM3CoalConvertedBeforeRock(conv);
        row.setM3ExcessBeforeRock(conv.signum() != 0 ? conv : r.getTotalM3());
    }

    private static BigDecimal times(BigDecimal a, BigDecimal b) {
        return a == null || b == null ? null : a.multiply(b);
    }

    /**
     * Cụm cột nhiên liệu sau cột Trắc địa (2026-12-28, chủ dự án), đúng cột EB, ED, EE, EG, EH, EI của sheet tinh toan; không làm tròn
     * (trừ phép chia tỷ lệ, giữ 12 số lẻ). Tính từ số SAU trừ đá đã lưu nên hai tab cho cùng số nhiên liệu.
     */
    static void fillNormReconciliation(ProductionReportRowResponse row, ProductionResult r) {
        BigDecimal tkm = r.getTotalTkm();
        BigDecimal ratio = tkm == null ? null
                : tkm.signum() == 0 ? BigDecimal.ONE
                : r.getSurveyTkm() == null ? null : r.getSurveyTkm().divide(tkm, 12, java.math.RoundingMode.HALF_UP);
        BigDecimal qd1828 = r.getFuelTotalBeforeAdjustment();
        BigDecimal accepted = times(ratio, r.getFuelCurrentNorm());
        BigDecimal adjusted = times(accepted, r.getHsdmlFactor());
        boolean earth = ProductionKeys.CLASS_EARTH.equals(ProductionKeys.classify(r.getAcceptanceProduct()));
        row.setTkmSurveyRatio(ratio);
        row.setNldmQd1298(times(ratio, qd1828));
        row.setNldmAccepted(accepted);
        row.setNldmAdjusted(adjusted);
        row.setNldmAdjustDelta(adjusted == null ? null : adjusted.subtract(accepted));
        row.setFuelNormReduced(times(times(qd1828, earth ? new BigDecimal("0.98") : BigDecimal.ONE), r.getHsdmlFactor()));
    }

    private ProductionReportRowResponse toRow(ProductionResult r, Map<YearMonth, Map<String, AreaApplicationRowResponse>> areaByMonth,
                                              VehicleRankTimeline ranks) {
        TransportReportTrip trip = r.getTransportTrip();
        TransportReport report = trip != null ? trip.getTransportReport() : null;
        Device vehicle = report != null ? report.getVehicle() : null;
        // Hạng xe của NGÀY chuyến chạy (danh mục Hạng xe theo thời gian), không có khoảng nào thì hạng lưu trên xe
        com.ecotel.thong_ke_cao_son.model.VehicleRank rank = ranks.rankAt(vehicle, r.getProductionDate());
        Device excavator = trip != null ? trip.getExcavator() : null;
        // HSTĐ lấy từ báo cáo Áp Trắc địa của tháng, đúng khoá (Nhóm vỉa + Máy xúc) và đúng khối (Đất CN / Đất SX / Than SX)
        Map<String, AreaApplicationRowResponse> monthAreas = r.getProductionDate() == null ? null
                : areaByMonth.get(YearMonth.from(r.getProductionDate()));
        BigDecimal[] ap = apHs(monthAreas == null ? null : monthAreas.get(r.getSeamGroupExcavatorKey()), r.getAcceptanceProduct());
        // 2026-12-23: TĐ.tanL1, TĐ.tkmL1 và HS.Tdia.Tan / Tkm tính và lưu ở lượt tính sản lượng (ProductionCalculationService) — báo cáo chỉ đọc lại,
        // để TĐ.Tổng KLVC (tấn) = tanL1 × HS.Tdia.Tan và TĐ.Tổng Tkm = tkmL1 × HS.Tdia.Tkm khớp đúng từng dòng.
        BigDecimal tanL1 = r.getTdTonL1();
        BigDecimal tkmL1 = r.getTdTkmL1();
        BigDecimal hsTdiaTan = tanL1 == null ? null : r.getHsTon();
        BigDecimal hsTdiaTkm = tkmL1 == null ? null : r.getHsTkm();

        return ProductionReportRowResponse.builder()
                .tdTanL1(tanL1)
                .tdTkmL1(tkmL1)
                .hsTdiaTan(hsTdiaTan)
                .hsTdiaTkm(hsTdiaTkm)
                .apHsM3(ap[0])
                .apHsTon(ap[1])
                .apHsTkm(ap[2])
                .receivingFloor(trip != null ? trip.getReceivingFloor() : null)
                .unloadingFloor(trip != null ? emptyToNull(trip.getUnloadingFloor()) : null)
                .routeLiftM(trip != null && trip.getTotalRouteLiftM() != null ? BigDecimal.valueOf(trip.getTotalRouteLiftM()) : null)
                .localSlopeDistanceKm(trip != null && trip.getLocalSlopeDistanceKm() != null
                        ? BigDecimal.valueOf(trip.getLocalSlopeDistanceKm()) : null)
                .weighedWeightTon(trip != null ? trip.getWeighedWeightTon() : null)
                .provisionalModel(trip != null ? trip.getProvisionalModel() : null)
                .provisionalDensity(trip != null ? trip.getProvisionalDensity() : null)
                .deductionAmount(trip != null ? trip.getDeductionAmount() : null)
                .ctnbDeviationCoefficient(trip != null ? trip.getCtnbDeviationCoefficient() : null)
                // Cùng hàm engine dùng khi tính than CTNB (0/trống → 1).
                .ctnbFactor(trip != null ? ProductionCalculationService.ctnbFactor(trip) : null)
                // Cùng hàm engine dùng để nội suy ĐMNL — một nguồn công thức duy nhất, không chép lại lần hai.
                .fuelPaymentLift(trip != null ? FuelCalculator.fuelPaymentLift(trip) : null)
                .rainyDay(trip != null && Boolean.TRUE.equals(trip.getRainyDay()))
                .supplementaryVehicle(trip != null && Boolean.TRUE.equals(trip.getSupplementaryVehicle()))
                .loadLevel(loadLevelLabel(trip))
                // SPNT/CN = Sản phẩm nghiệm thu gán cho chủng loại hàng của chuyến (danh mục Chủng loại hàng)
                .cargoSpntCn(trip != null && trip.getCargoType() != null && trip.getCargoType().getAcceptanceProduct() != null
                        ? co(trip.getCargoType().getAcceptanceProduct().getCode(), trip.getCargoType().getAcceptanceProduct().getName()) : null)
                .vehicleNumber(vehicle != null ? emptyToNull(vehicle.getVehicleNumber()) : null)
                .vehicleCarRenovation(vehicle != null ? emptyToNull(vehicle.getCarRenovation()) : null)
                .vehicleTypeName(vehicle != null && vehicle.getVehicleType() != null ? co(vehicle.getVehicleType().getCode(), vehicle.getVehicleType().getName()) : null)
                .vehicleCategoryClassName(categoryClassNameOf(vehicle, rank))
                .vehicleRankName(rank != null ? rank.getCode() : null)
                .vehicleRankGroupName(rank != null && rank.getVehicleRankGroup() != null
                        ? co(rank.getVehicleRankGroup().getCode(), rank.getVehicleRankGroup().getName()) : null)
                .vehicleDepartmentName(vehicle != null && vehicle.getDepartment() != null ? vehicle.getDepartment().getName() : null)
                .vehicleFuelClassName(vehicle != null && vehicle.getFuelClass() != null ? co(vehicle.getFuelClass().getCode(), vehicle.getFuelClass().getName()) : null)
                .vehicleTypeRankGroupKey(emptyToNull(vehicleTypeRankGroupKeyOf(vehicle, rank)))
                .vehicleTypeRankGroupRodaKey(emptyToNull(vehicleTypeRankGroupRodaKeyOf(vehicle, rank, trip)))
                .vehicleFuelNormKey(emptyToNull(vehicleFuelNormKeyOf(vehicle, rank, trip, r.getAcceptanceProduct())))
                .excavatorNumber(excavator != null ? emptyToNull(excavator.getVehicleNumber()) : null)
                .excavatorTypeName(excavator != null && excavator.getCategory() != null ? co(excavator.getCategory().getCode(), excavator.getCategory().getName()) : null)
                .excavatorRankName(excavator != null && excavator.getVehicleRank() != null ? excavator.getVehicleRank().getCode() : null)
                .excavatorBucketName(excavator != null && excavator.getBucket() != null ? co(excavator.getBucket().getCode(), excavator.getBucket().getName()) : null)
                .excavatorDepartmentName(excavator != null && excavator.getDepartment() != null ? excavator.getDepartment().getName() : null)
                .id(r.getId())
                .transportTripId(trip != null ? trip.getId() : null)
                .productionDate(r.getProductionDate())
                // Ca lưu dạng SỐ trong `shifts.name`; báo cáo hiện dạng chữ.
                .shiftName(report != null && report.getShift() != null && report.getShift().getName() != null
                        ? String.valueOf(report.getShift().getName()) : null)
                .vehicleCode(report != null && report.getVehicle() != null ? report.getVehicle().getCode() : null)
                .excavatorCode(trip != null && trip.getExcavator() != null ? trip.getExcavator().getCode() : null)
                .excavationAreaName(nameOfArea(trip))
                .loadingPointName(trip != null && trip.getLoadingPoint() != null ? co(trip.getLoadingPoint().getCode(), trip.getLoadingPoint().getName()) : null)
                .unloadingPointName(trip != null && trip.getUnloadingPoint() != null ? co(trip.getUnloadingPoint().getCode(), trip.getUnloadingPoint().getName()) : null)
                .cargoTypeName(trip != null && trip.getCargoType() != null ? co(trip.getCargoType().getCode(), trip.getCargoType().getName()) : null)
                // Nhóm chủng loại hàng theo CHỦNG LOẠI HÀNG của chuyến (nhóm gán trong danh mục Chủng loại hàng),
                // không theo ô nhóm hàng nhập riêng trên chuyến.
                .cargoGroupName(trip != null && trip.getCargoType() != null && trip.getCargoType().getCargoGroup() != null
                        ? co(trip.getCargoType().getCargoGroup().getCode(), trip.getCargoType().getCargoGroup().getName()) : null)
                .tripCount(trip != null ? trip.getTripCount() : null)
                .routeDistanceKm(trip != null && trip.getTotalRouteDistanceKm() != null
                        ? BigDecimal.valueOf(trip.getTotalRouteDistanceKm()) : null)
                .seamGroupName(seamGroupOf(trip))
                .benchGroup(trip != null && trip.getReceivingFloorGroup() != null
                        ? String.valueOf(trip.getReceivingFloorGroup()) : null)
                // Cùng hàm dựng khoá ở TripBaseCalculator.buildKey — không suy diễn quy tắc thứ hai.
                .mudMark(trip != null && trip.getCargoType() != null
                        ? emptyToNull(SeamGroupExcavatorKeys.mudMark(trip.getCargoType().getCode(), trip.getCargoType().getName())) : null)
                // CLH mẫu 4a / 5a của chủng loại hàng (2026-12-25, chủ dự án: "thêm cột CLH (4a) và CLH (5a) … sau cột Ký hiệu bùn")
                .clhMau4a(trip != null && trip.getCargoType() != null && trip.getCargoType().getClhMau4a() != null
                        ? emptyToNull(trip.getCargoType().getClhMau4a().getName()) : null)
                .clhMau5a(trip != null && trip.getCargoType() != null && trip.getCargoType().getClhMau5a() != null
                        ? emptyToNull(trip.getCargoType().getClhMau5a().getName()) : null)
                // Cột 4a / 5a suy ra theo hàm bảng tính (2026-12-27): "CLH 4a, 5a theo danh mục còn cột 4a, 5a suy ra theo logic như hàm"
                .maVia(clhTinh(trip)[2])
                .clh4a(clhTinh(trip)[1])
                .clh5a(clhTinh(trip)[0])
                .bunCn5a(clhTinh(trip)[3])
                .seamGroupExcavatorKey(r.getSeamGroupExcavatorKey())
                .acceptanceProduct(r.getAcceptanceProduct())
                .totalM3(r.getTotalM3())
                .totalTon(r.getTotalTon())
                .totalTkm(r.getTotalTkm())
                .surveyM3(r.getSurveyM3())
                .surveyTon(r.getSurveyTon())
                .surveyTkm(r.getSurveyTkm())
                .densityUsed(r.getDensityUsed())
                .modelUsed(r.getModelUsed())
                .bulkDensityUsed(r.getBulkDensityUsed())
                .hsM3(r.getHsM3())
                .hsTon(r.getHsTon())
                .hsTkm(r.getHsTkm())
                .densityOriginal(r.getDensityOriginal())
                .densityNoMoisture(r.getDensityNoMoisture())
                .totalM3Original(r.getTotalM3Original())
                .totalTonNoMoisture(r.getTotalTonNoMoisture())
                .totalTkmNoMoisture(r.getTotalTkmNoMoisture())
                .wasteRockTon(r.getWasteRockTon())
                .wasteRockM3(r.getWasteRockM3())
                .totalTonOriginalBeforeWaste(r.getTotalTonOriginalBeforeWaste())
                // Tổng km vận chuyển = Cung độ toàn tuyến × Số chuyến
                .totalKmTransport(trip != null && trip.getTotalRouteDistanceKm() != null && trip.getTripCount() != null
                        ? BigDecimal.valueOf(trip.getTotalRouteDistanceKm()).multiply(BigDecimal.valueOf(trip.getTripCount())) : null)
                .cargoCode(r.getCargoCode())
                .cargoTtlCode(r.getCargoTtlCode())
                .seamKpmb(r.getSeamKpmb())
                .fuelHb(r.getFuelHb())
                .fuelHa(r.getFuelHa())
                .fuelH1(r.getFuelH1())
                .fuelH2(r.getFuelH2())
                .fuelNbH1(r.getFuelNbH1())
                .fuelNbH2(r.getFuelNbH2())
                .fuelNb(r.getFuelNb())
                .fuelNaH1(r.getFuelNaH1())
                .fuelNaH2(r.getFuelNaH2())
                .fuelNa(r.getFuelNa())
                .fuelNt(r.getFuelNt())
                .fuelNormSeasonal(r.getFuelNormSeasonal())
                .fuelNormVehicleClass(r.getFuelNormVehicleClass())
                .fuelNormCarRenovation(r.getFuelNormCarRenovation())
                .fuelCoalCnNkFactor(r.getFuelCoalCnNkFactor())
                .bsnlRoda(r.getBsnlRoda())
                .bsnlRainyDay(r.getBsnlRainyDay())
                .bsnlSupplementary(r.getBsnlSupplementary())
                .bsnlMaintenance(r.getBsnlMaintenance())
                .bsnlOther(r.getBsnlOther())
                .bsnlSpnt(r.getBsnlSpnt())
                .bsnlMud(r.getBsnlMud())
                .bsnlDuot(r.getBsnlDuot())
                .m3CoalConverted(r.getM3CoalConverted())
                .m3Excess(r.getM3Excess())
                .fuelNorm(r.getFuelNorm())
                .fuelBaseConsumption(r.getFuelBaseConsumption())
                .fuelTotalBeforeAdjustment(r.getFuelTotalBeforeAdjustment())
                .fuelAdjustFactor(r.getFuelAdjustFactor())
                .fuelCurrentNorm(r.getFuelCurrentNorm())
                .hsdmlFactor(r.getHsdmlFactor())
                .productivityNorm(r.getProductivityNorm())
                .build();
    }

    /** Chủng loại xe + Nhóm hạng xe của xe (vd HM400-2R_C) — theo hạng lưu trên xe. */
    static String vehicleTypeRankGroupKeyOf(Device vehicle) {
        return vehicleTypeRankGroupKeyOf(vehicle, vehicle != null ? vehicle.getVehicleRank() : null);
    }

    /** Chủng loại xe + Nhóm hạng xe, thêm đuôi "_Roda" khi chuyến chở Roda (mức tải RODA_2_3). */
    static String vehicleTypeRankGroupRodaKeyOf(Device vehicle, com.ecotel.thong_ke_cao_son.model.VehicleRank rank, TransportReportTrip trip) {
        String key = vehicleTypeRankGroupKeyOf(vehicle, rank);
        if (key == null || key.isEmpty()) return key;
        boolean roda = trip != null && trip.getLoadLevel() != null
                && trip.getLoadLevel().getType() == com.ecotel.thong_ke_cao_son.enums.LoadLevelType.RODA_2_3;
        return roda ? key + "_Roda" : key;
    }

    /** Như trên, với hạng xe của ngày chuyến chạy ({@link VehicleRankTimeline}). */
    static String vehicleTypeRankGroupKeyOf(Device vehicle, com.ecotel.thong_ke_cao_son.model.VehicleRank rank) {
        if (vehicle == null || vehicle.getVehicleType() == null) return null;
        String group = rank != null && rank.getVehicleRankGroup() != null ? rank.getVehicleRankGroup().getCode() : null;
        return ProductionKeys.vehicleTypeRankGroupKey(vehicle.getVehicleType().getCode(), group);
    }

    /**
     * Chủng loại xe + ĐMNL: gốc là Chủng loại xe, hậu tố rẽ nhánh theo (Chủng loại xe + Nhóm hạng xe, chủng loại hàng,
     * nơi dỡ tải, SPNT, phân loại) — cùng hàm rẽ nhánh engine nhiên liệu đã dùng và đối soát với Excel
     * ({@link ProductionKeys#fuelNormVehicleKey}). CHỈ để hiển thị; việc tra định mức nhiên liệu không đổi.
     */
    static String vehicleFuelNormKeyOf(Device vehicle, TransportReportTrip trip, String acceptanceProduct) {
        return vehicleFuelNormKeyOf(vehicle, vehicle != null ? vehicle.getVehicleRank() : null, trip, acceptanceProduct);
    }

    static String vehicleFuelNormKeyOf(Device vehicle, com.ecotel.thong_ke_cao_son.model.VehicleRank rank, TransportReportTrip trip, String acceptanceProduct) {
        if (vehicle == null || vehicle.getVehicleType() == null) return null;
        return ProductionKeys.fuelNormVehicleKey(
                vehicle.getVehicleType().getCode(),
                vehicleTypeRankGroupKeyOf(vehicle, rank),
                trip != null && trip.getCargoType() != null ? trip.getCargoType().getName() : null,
                trip != null && trip.getUnloadingPoint() != null ? trip.getUnloadingPoint().getName() : null,
                acceptanceProduct,
                ProductionKeys.classify(acceptanceProduct));
    }

    /**
     * Chủng loại xe + Phân loại = "<Chủng loại xe (NL)>_<Nhóm hạng xe>" (như {@code VehicleCategoryClassService.ensureFor}) theo hạng của
     * NGÀY chuyến; hạng đúng bằng hạng lưu trên xe thì giữ danh mục đã gán cho xe.
     */
    static String categoryClassNameOf(Device vehicle, com.ecotel.thong_ke_cao_son.model.VehicleRank rank) {
        if (vehicle == null) return null;
        boolean sameAsDevice = rank == vehicle.getVehicleRank()
                || (rank != null && vehicle.getVehicleRank() != null && java.util.Objects.equals(rank.getId(), vehicle.getVehicleRank().getId()));
        if (sameAsDevice) {
            return vehicle.getCategoryClass() != null ? co(vehicle.getCategoryClass().getCode(), vehicle.getCategoryClass().getName()) : null;
        }
        if (vehicle.getFuelClass() == null || rank == null || rank.getVehicleRankGroup() == null) return null;
        return emptyToNull(vehicle.getFuelClass().getCode() + "_" + rank.getVehicleRankGroup().getCode());
    }

    /** Nhóm vỉa của điểm nhận tải — hiện TÊN như màn STD (khoá dùng mã), thiếu tên thì lùi về mã. */
    private static String seamGroupOf(TransportReportTrip trip) {
        SeamGroup g = trip != null && trip.getLoadingPoint() != null ? trip.getLoadingPoint().getSeamGroup() : null;
        if (g == null) return null;
        return co(g.getCode(), g.getName()); // 2026-12-22: hiện MÃ
    }

    /** Mức tải hiển thị như Báo chuyến / file Excel: Đủ tải, Roda, 2/3T, hoặc giá trị x/y tự nhập. */
    private static String loadLevelLabel(TransportReportTrip trip) {
        LoadLevel level = trip != null ? trip.getLoadLevel() : null;
        if (level == null || level.getType() == null) return null;
        return switch (level.getType()) {
            case FULL_LOAD -> "Đủ tải";
            case RODA_2_3 -> LoadLevel.label(level.getType(), level.getCustomValue());
            case OTHER -> emptyToNull(level.getCustomValue());
        };
    }

    /**
     * Bảng Thống kê sản lượng hiển thị theo MÃ, không theo tên (2026-12-22, chủ dự án: "tất cả dữ liệu trong các bảng là hiển thị theo mã nhé,
     * không hiển thị theo tên"); danh mục chưa có mã thì lùi về tên.
     */
    static String co(String code, String name) {
        return code != null && !code.isBlank() ? code.strip() : emptyToNull(name);
    }

    /**
     * Cột 4a / 5a của bảng tính (chủ dự án chụp công thức 2026-12-27): suy ra từ đuôi Nơi nhận tải (BV mở rộng) và
     * CLH-Mẫu của chủng loại hàng — xem {@link CargoCoding#seamKind}, {@link CargoCoding#clh4a}, {@link CargoCoding#clh5a}.
     *
     * @return {5a, 4a, Mã vỉa, Bùn CN 5a}
     */
    static String[] clhTinh(TransportReportTrip trip) {
        CargoType ct = trip != null ? trip.getCargoType() : null;
        String mau5 = ct != null && ct.getClhMau5a() != null ? emptyToNull(ct.getClhMau5a().getCode()) : null;
        String mau4 = ct != null && ct.getClhMau4a() != null ? emptyToNull(ct.getClhMau4a().getCode()) : null;
        if (ct == null) return new String[] {null, null, null, null};
        ReceivingPoint rp = trip.getLoadingPoint();
        String g = rp == null ? null : (rp.getName() != null && !rp.getName().isBlank() ? rp.getName() : rp.getCode());
        String bt = ct.getTtlClh() != null ? ct.getTtlClh().getName() : null;
        String kind = CargoCoding.seamKind(g, bt);
        String c4 = CargoCoding.clh4a(kind, mau4);
        String c5 = CargoCoding.clh5a(c4, mau5);
        return new String[] {emptyToNull(c5), emptyToNull(c4), emptyToNull(kind), emptyToNull(CargoCoding.bunCn5a(g, ct.getCode(), c4))};
    }

    private static String emptyToNull(String s) {
        return s == null || s.isBlank() ? null : s;
    }

    private static String nameOfArea(TransportReportTrip trip) {
        ExcavationArea area = trip != null ? trip.getExcavationArea() : null;
        return area != null ? co(area.getCode(), area.getName()) : null;
    }

    private static BigDecimal sum(List<ProductionResult> rows, Function<ProductionResult, BigDecimal> f) {
        return rows.stream().map(f).filter(java.util.Objects::nonNull)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
    }
}
