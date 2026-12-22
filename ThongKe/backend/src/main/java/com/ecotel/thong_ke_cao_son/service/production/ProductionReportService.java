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
    /** Hệ số Than (KCS ÷ TKE trừ đá) của tháng — để dựng số "Trước trừ đá"; null trong test đơn vị thì coi = 1. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.ecotel.thong_ke_cao_son.service.CoalCoefficientService coalCoefficientService;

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
        // Σ TĐ.tanL1 / TĐ.tkmL1 theo (khoá, SPNT) của từng THÁNG có mặt trong trang — mẫu số HS.Tdia.Tan / Tkm
        Map<YearMonth, Map<String, BigDecimal[]>> l1ByMonth = new HashMap<>();
        for (YearMonth ym : areaByMonth.keySet()) {
            Map<String, BigDecimal[]> m = new HashMap<>();
            for (Object[] row : resultRepository.sumTdL1ByKey(ym.atDay(1), ym.atEndOfMonth())) {
                m.put(l1Key(String.valueOf(row[0]), String.valueOf(row[1])),
                        new BigDecimal[]{toBig(row[2]), toBig(row[3])});
            }
            l1ByMonth.put(ym, m);
        }
        Map<String, BigDecimal> coalCoef = new HashMap<>();
        return results.stream().map(r -> withBeforeRock(toRow(r, areaByMonth, l1ByMonth), r, coalCoef)).toList();
    }

    private static String l1Key(String key, String product) {
        return key + "|" + ProductionKeys.canonicalProduct(product);
    }

    private static BigDecimal toBig(Object o) {
        return o == null ? null : new BigDecimal(o.toString());
    }

    /** Số trắc địa (STD) của khối sản phẩm: [tấn, tkm]. */
    private static BigDecimal[] apSurveyTonTkm(AreaApplicationRowResponse a, String product) {
        if (a == null) return new BigDecimal[]{null, null};
        if ("Dat_CN".equals(ProductionKeys.canonicalProduct(product))) return new BigDecimal[]{a.getEarthCnSurveyTon(), a.getEarthCnSurveyTkm()};
        if (ProductionKeys.isCoal(product)) return new BigDecimal[]{a.getCoalSurveyTon(), a.getCoalSurveyTkm()};
        return new BigDecimal[]{a.getEarthSxSurveyTon(), a.getEarthSxSurveyTkm()};
    }

    /** Chủng loại hàng có 3 chữ cái đầu là TCN (mã hoặc tên). */
    static boolean isTcnCargo(CargoType c) {
        if (c == null) return false;
        return startsTcn(c.getCode()) || startsTcn(c.getName());
    }

    private static boolean startsTcn(String v) {
        return v != null && v.strip().length() >= 3 && v.strip().substring(0, 3).equalsIgnoreCase("TCN");
    }

    private static BigDecimal ratioOrNull(BigDecimal num, BigDecimal den) {
        return num == null || den == null || den.signum() == 0 ? null : num.divide(den, 10, java.math.RoundingMode.HALF_UP);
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
        BigDecimal weighed = trip != null ? trip.getWeighedWeightTon() : null;
        if (weighed != null && weighed.signum() != 0) {
            row.setTotalTkmBeforeRock(r.getTotalTkm());
        } else {
            BigDecimal km = trip != null && trip.getTotalRouteDistanceKm() != null ? BigDecimal.valueOf(trip.getTotalRouteDistanceKm()) : BigDecimal.ZERO;
            row.setTotalTkmBeforeRock(ton.multiply(km).setScale(4, java.math.RoundingMode.HALF_UP));
        }
        return row;
    }

    private ProductionReportRowResponse toRow(ProductionResult r, Map<YearMonth, Map<String, AreaApplicationRowResponse>> areaByMonth,
                                              Map<YearMonth, Map<String, BigDecimal[]>> l1ByMonth) {
        TransportReportTrip trip = r.getTransportTrip();
        TransportReport report = trip != null ? trip.getTransportReport() : null;
        Device vehicle = report != null ? report.getVehicle() : null;
        Device excavator = trip != null ? trip.getExcavator() : null;
        // HSTĐ lấy từ báo cáo Áp Trắc địa của tháng, đúng khoá (Nhóm vỉa + Máy xúc) và đúng khối (Đất CN / Đất SX / Than SX)
        Map<String, AreaApplicationRowResponse> monthAreas = r.getProductionDate() == null ? null
                : areaByMonth.get(YearMonth.from(r.getProductionDate()));
        BigDecimal[] ap = apHs(monthAreas == null ? null : monthAreas.get(r.getSeamGroupExcavatorKey()), r.getAcceptanceProduct());
        // TĐ.tanL1 = TĐ.Tổng m3 × Thể trọng TĐ; TĐ.tkmL1 = TĐ.tanL1 × Cung độ toàn tuyến
        BigDecimal tanL1 = r.getSurveyM3() == null || r.getBulkDensityUsed() == null ? null : r.getSurveyM3().multiply(r.getBulkDensityUsed());
        BigDecimal routeKm = trip != null && trip.getTotalRouteDistanceKm() != null ? BigDecimal.valueOf(trip.getTotalRouteDistanceKm()) : null;
        BigDecimal tkmL1 = tanL1 == null || routeKm == null ? null : tanL1.multiply(routeKm);
        BigDecimal hsTdiaTan;
        BigDecimal hsTdiaTkm;
        if (isTcnCargo(trip != null ? trip.getCargoType() : null)) {
            hsTdiaTan = BigDecimal.ONE;
            hsTdiaTkm = BigDecimal.ONE;
        } else {
            BigDecimal[] std = apSurveyTonTkm(monthAreas == null ? null : monthAreas.get(r.getSeamGroupExcavatorKey()), r.getAcceptanceProduct());
            Map<String, BigDecimal[]> l1 = r.getProductionDate() == null ? null : l1ByMonth.get(YearMonth.from(r.getProductionDate()));
            BigDecimal[] sums = l1 == null ? null : l1.get(l1Key(r.getSeamGroupExcavatorKey(), r.getAcceptanceProduct()));
            hsTdiaTan = sums == null ? null : ratioOrNull(std[0], sums[0]);
            hsTdiaTkm = sums == null ? null : ratioOrNull(std[1], sums[1]);
        }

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
                .vehicleCategoryClassName(vehicle != null && vehicle.getCategoryClass() != null ? co(vehicle.getCategoryClass().getCode(), vehicle.getCategoryClass().getName()) : null)
                .vehicleRankName(vehicle != null && vehicle.getVehicleRank() != null ? vehicle.getVehicleRank().getCode() : null)
                .vehicleRankGroupName(vehicle != null && vehicle.getVehicleRank() != null && vehicle.getVehicleRank().getVehicleRankGroup() != null
                        ? co(vehicle.getVehicleRank().getVehicleRankGroup().getCode(), vehicle.getVehicleRank().getVehicleRankGroup().getName()) : null)
                .vehicleDepartmentName(vehicle != null && vehicle.getDepartment() != null ? vehicle.getDepartment().getName() : null)
                .vehicleFuelClassName(vehicle != null && vehicle.getFuelClass() != null ? co(vehicle.getFuelClass().getCode(), vehicle.getFuelClass().getName()) : null)
                .vehicleTypeRankGroupKey(emptyToNull(vehicleTypeRankGroupKeyOf(vehicle)))
                .vehicleFuelNormKey(emptyToNull(vehicleFuelNormKeyOf(vehicle, trip, r.getAcceptanceProduct())))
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
                .fuelNorm(r.getFuelNorm())
                .fuelBaseConsumption(r.getFuelBaseConsumption())
                .fuelTotalBeforeAdjustment(r.getFuelTotalBeforeAdjustment())
                .fuelCurrentNorm(r.getFuelCurrentNorm())
                .productivityNorm(r.getProductivityNorm())
                .build();
    }

    /** Chủng loại xe + Nhóm hạng xe của xe (vd HM400-2R_C). */
    static String vehicleTypeRankGroupKeyOf(Device vehicle) {
        if (vehicle == null || vehicle.getVehicleType() == null) return null;
        String group = vehicle.getVehicleRank() != null && vehicle.getVehicleRank().getVehicleRankGroup() != null
                ? vehicle.getVehicleRank().getVehicleRankGroup().getCode() : null;
        return ProductionKeys.vehicleTypeRankGroupKey(vehicle.getVehicleType().getCode(), group);
    }

    /**
     * Chủng loại xe + ĐMNL: gốc là Chủng loại xe, hậu tố rẽ nhánh theo (Chủng loại xe + Nhóm hạng xe, chủng loại hàng,
     * nơi dỡ tải, SPNT, phân loại) — cùng hàm rẽ nhánh engine nhiên liệu đã dùng và đối soát với Excel
     * ({@link ProductionKeys#fuelNormVehicleKey}). CHỈ để hiển thị; việc tra định mức nhiên liệu không đổi.
     */
    static String vehicleFuelNormKeyOf(Device vehicle, TransportReportTrip trip, String acceptanceProduct) {
        if (vehicle == null || vehicle.getVehicleType() == null) return null;
        return ProductionKeys.fuelNormVehicleKey(
                vehicle.getVehicleType().getCode(),
                vehicleTypeRankGroupKeyOf(vehicle),
                trip != null && trip.getCargoType() != null ? trip.getCargoType().getName() : null,
                trip != null && trip.getUnloadingPoint() != null ? trip.getUnloadingPoint().getName() : null,
                acceptanceProduct,
                ProductionKeys.classify(acceptanceProduct));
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
