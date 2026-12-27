package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.dto.response.AreaApplicationRowResponse;
import com.ecotel.thong_ke_cao_son.model.ReportPeriod;
import com.ecotel.thong_ke_cao_son.model.SurveyCoefficient;
import com.ecotel.thong_ke_cao_son.model.SurveyStandard;
import com.ecotel.thong_ke_cao_son.repository.ReportPeriodRepository;
import com.ecotel.thong_ke_cao_son.repository.SurveyCoefficientRepository;
import com.ecotel.thong_ke_cao_son.repository.SurveyStandardRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.*;

/**
 * Danh mục <b>"AP Tdia (m3-tấn-tkm)"</b> (chỉ xem) — xem
 * {@link AreaApplicationRowResponse}.
 *
 * <p>KHÔNG tính lại gì — chỉ đọc {@link SurveyCoefficient} (kind
 * {@code AP_TDIA}) mà màn "Báo cáo thống kê" đã sinh sẵn lúc "Tính lại kỳ",
 * gộp theo tháng và PIVOT ba dòng ({@code Dat_CN}/{@code Dat_SX}/
 * {@code Than_SX}) cùng khoá thành một dòng ba khối cột.
 */
@Service
@RequiredArgsConstructor
public class AreaApplicationReportService {

    private final ReportPeriodRepository periodRepository;
    private final SurveyCoefficientRepository coefficientRepository;
    private final SurveyStandardRepository surveyStandardRepository;

    @Transactional(readOnly = true)
    public List<AreaApplicationRowResponse> getMonth(int year, int month,
                                                      String excavatorCode, String key) {
        // 2026-11-30: sản lượng tự tính theo THÁNG, không gắn kỳ -> đọc hệ số theo tháng (calc_month). Tháng chưa có lượt
        // tính theo tháng thì đọc dữ liệu cũ gắn kỳ (trước 2026-11-30).
        List<SurveyCoefficient> coefficients = coefficientRepository.findByCalcMonthAndKind(
                java.time.LocalDate.of(year, month, 1), SurveyCoefficient.Kind.AP_TDIA);
        if (coefficients.isEmpty()) {
            List<ReportPeriod> periods = periodRepository.findByYearAndMonthOrderByPeriodIndexAsc(year, month);
            if (periods.isEmpty()) {
                return List.of();
            }
            List<Long> periodIds = periods.stream().map(ReportPeriod::getId).toList();
            coefficients = coefficientRepository.findByReportPeriodIdInAndKind(periodIds, SurveyCoefficient.Kind.AP_TDIA);
        }

        // 2026-12-21 (chủ dự án: "bảng Áp TĐ là tổng hợp khoá của 2 bảng STD kia"): các DÒNG của bảng là khoá của hai bảng STD
        // (Đất CN, Đất SX/Than SX) hiệu lực trong tháng; Máy xúc lấy từ STD; Tổng m3/tấn/tkm cộng từ các chuyến đã tính vào khoá đó.
        // Khoá chỉ có chuyến mà chưa khai STD thì không có dòng ở đây (báo thiếu STD ở thông báo tính sản lượng).
        java.time.LocalDate monthStart = java.time.LocalDate.of(year, month, 1);
        java.time.LocalDate monthEnd = monthStart.withDayOfMonth(monthStart.lengthOfMonth());
        List<SurveyStandard> standards = surveyStandardRepository
                .findByEffectiveFromLessThanEqualAndEffectiveToGreaterThanEqual(monthEnd, monthStart);

        Map<String, Bucket> byKey = new LinkedHashMap<>();
        Map<String, String> excavatorByKey = new HashMap<>();
        for (SurveyStandard s : standards) {
            String k = s.getSeamGroupExcavatorKey();
            if (k == null || k.isBlank()) continue;
            Bucket b = byKey.computeIfAbsent(k, x -> new Bucket());
            b.addStandard(s);
            if (s.getExcavator() != null && !s.getExcavator().isBlank()) excavatorByKey.putIfAbsent(k, s.getExcavator());
        }
        // Tổng của từng khoá cộng từ kết quả tính (khoá của chuyến đã quy về khoá STD lúc tính — xem ProductionCalculationService)
        for (SurveyCoefficient c : coefficients) {
            Bucket b = byKey.get(c.getSeamGroupExcavatorKey());
            if (b != null) b.add(c);
        }

        List<AreaApplicationRowResponse> rows = new ArrayList<>();
        for (Map.Entry<String, Bucket> e : byKey.entrySet()) {
            String k = e.getKey();
            String excavator = excavatorByKey.get(k);
            if (key != null && !key.isBlank() && !key.equals(k)) continue;
            if (excavatorCode != null && !excavatorCode.isBlank()
                    && !excavatorCode.equalsIgnoreCase(excavator)) continue;
            rows.add(e.getValue().toResponse(year, month, excavator, k));
        }
        rows.sort(Comparator.comparing(
                r -> Optional.ofNullable(r.getExcavatorCode()).orElse(""),
                Comparator.naturalOrder()));
        return rows;
    }

    /** Cộng dồn ba khối (CN/SX/Than) của một khoá qua các kỳ trong tháng. */
    private static class Bucket {
        BigDecimal cnM3 = BigDecimal.ZERO, cnTon = BigDecimal.ZERO, cnTkm = BigDecimal.ZERO;
        BigDecimal sxM3 = BigDecimal.ZERO, sxTon = BigDecimal.ZERO, sxTkm = BigDecimal.ZERO;
        BigDecimal coalM3 = BigDecimal.ZERO, coalTon = BigDecimal.ZERO, coalTkm = BigDecimal.ZERO;
        // Số Trắc địa là giá trị KHAI BÁO (không cộng dồn) — lấy từ dòng đầu gặp của mỗi khối.
        BigDecimal cnSurveyM3, cnSurveyTon, cnSurveyTkm;
        BigDecimal sxSurveyM3, sxSurveyTon, sxSurveyTkm;
        BigDecimal coalSurveyM3, coalSurveyTon, coalSurveyTkm;

        /** Số trắc địa khai ở STD — để dòng có hiện số trắc địa kể cả khi chưa có chuyến nào. */
        void addStandard(SurveyStandard s) {
            if (s.getCatalogType() == SurveyStandard.CatalogType.DAT_CN) {
                if (cnSurveyM3 == null) {
                    cnSurveyM3 = s.getEarthM3();
                    cnSurveyTon = ProductionCalculationService.earthStdTon(s);
                    cnSurveyTkm = s.getEarthTkm();
                }
            } else {
                if (sxSurveyM3 == null) {
                    sxSurveyM3 = s.getEarthM3();
                    sxSurveyTon = ProductionCalculationService.earthStdTon(s);
                    sxSurveyTkm = s.getEarthTkm();
                }
                if (coalSurveyM3 == null) {
                    coalSurveyM3 = s.getCoalM3();
                    coalSurveyTon = s.getCoalTon();
                    coalSurveyTkm = s.getCoalTkm();
                }
            }
        }

        void add(SurveyCoefficient c) {
            String product = ProductionKeys.canonicalProduct(c.getAcceptanceProduct());
            if ("Dat_CN".equalsIgnoreCase(product)) {
                cnM3 = cnM3.add(nz(c.getTotalM3()));
                cnTon = cnTon.add(nz(c.getTotalTon()));
                cnTkm = cnTkm.add(nz(c.getTotalTkm()));
                if (cnSurveyM3 == null) {
                    cnSurveyM3 = c.getSurveyM3();
                    cnSurveyTon = c.getSurveyTon();
                    cnSurveyTkm = c.getSurveyTkm();
                }
            } else if (ProductionKeys.isCoal(product)) {
                coalM3 = coalM3.add(nz(c.getTotalM3()));
                coalTon = coalTon.add(nz(c.getTotalTon()));
                coalTkm = coalTkm.add(nz(c.getTotalTkm()));
                if (coalSurveyM3 == null) {
                    coalSurveyM3 = c.getSurveyM3();
                    coalSurveyTon = c.getSurveyTon();
                    coalSurveyTkm = c.getSurveyTkm();
                }
            } else {
                sxM3 = sxM3.add(nz(c.getTotalM3()));
                sxTon = sxTon.add(nz(c.getTotalTon()));
                sxTkm = sxTkm.add(nz(c.getTotalTkm()));
                if (sxSurveyM3 == null) {
                    sxSurveyM3 = c.getSurveyM3();
                    sxSurveyTon = c.getSurveyTon();
                    sxSurveyTkm = c.getSurveyTkm();
                }
            }
        }

        AreaApplicationRowResponse toResponse(int year, int month, String excavator, String key) {
            return AreaApplicationRowResponse.builder()
                    .year(year).month(month)
                    .excavatorCode(excavator)
                    .seamGroupExcavatorKey(key)
                    .earthCnTotalM3(cnM3).earthCnTotalTon(cnTon).earthCnTotalTkm(cnTkm)
                    .earthSxTotalM3(sxM3).earthSxTotalTon(sxTon).earthSxTotalTkm(sxTkm)
                    .coalTotalM3(coalM3).coalTotalTon(coalTon).coalTotalTkm(coalTkm)
                    .earthCnSurveyM3(cnSurveyM3).earthCnSurveyTon(cnSurveyTon).earthCnSurveyTkm(cnSurveyTkm)
                    .earthSxSurveyM3(sxSurveyM3).earthSxSurveyTon(sxSurveyTon).earthSxSurveyTkm(sxSurveyTkm)
                    .coalSurveyM3(coalSurveyM3).coalSurveyTon(coalSurveyTon).coalSurveyTkm(coalSurveyTkm)
                    .earthCnHsM3(ratio(cnSurveyM3, cnM3)).earthCnHsTon(ratio(cnSurveyTon, cnTon)).earthCnHsTkm(ratio(cnSurveyTkm, cnTkm))
                    .earthSxHsM3(ratio(sxSurveyM3, sxM3)).earthSxHsTon(ratio(sxSurveyTon, sxTon)).earthSxHsTkm(ratio(sxSurveyTkm, sxTkm))
                    .coalHsM3(ratio(coalSurveyM3, coalM3)).coalHsTon(ratio(coalSurveyTon, coalTon)).coalHsTkm(ratio(coalSurveyTkm, coalTkm))
                    .build();
        }
    }

    private static BigDecimal nz(BigDecimal v) {
        return v == null ? BigDecimal.ZERO : v;
    }

    /**
     * Hệ số = tử ÷ mẫu; mẫu bằng 0 thì bằng 0. Tử TRỐNG (khoá chưa có STD) → hệ số TRỐNG (2026-12-08, QĐ-31: "khi có STD thì update
     * sau") — trước đây ghi 0,000000 làm tưởng hệ số thật bằng 0; khớp ProductionCalculationService (HS null khi thiếu STD).
     */
    static BigDecimal ratio(BigDecimal numerator, BigDecimal denominator) {
        if (numerator == null) return null;
        if (denominator == null || denominator.signum() == 0) {
            return BigDecimal.ZERO;
        }
        return numerator.divide(denominator, 3, java.math.RoundingMode.HALF_UP);
    }
}
