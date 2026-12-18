package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.response.ExcavationTripMetrics;
import com.ecotel.thong_ke_cao_son.enums.LoadLevelType;
import com.ecotel.thong_ke_cao_son.model.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.function.Supplier;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Tính các cột TỰ TÍNH của form Nhập liệu Khai thác (chủ dự án 2026-11-30) theo công thức sheet THAN / ĐẤT của file
 * Book3.xlsx chủ dự án gửi, thay các bảng tra trong sheet bằng danh mục của phần mềm (chủ dự án chốt):
 * <ul>
 *   <li>Mô hình (tạm tính): danh mục <b>Mô hình</b> theo Chủng loại hàng + Khu vực xúc + Chủng loại xe của Số xe, có hiệu
 *       lực ngày nhập — THAN làm tròn 1 chữ số rồi × hệ số Roda; ĐẤT × hệ số Roda rồi làm tròn 2 chữ số (như Excel).</li>
 *   <li>Tỷ trọng (tạm tính): danh mục <b>Tỷ trọng</b> (tỷ trọng quy ẩm) theo Chủng loại hàng + Khu vực xúc.</li>
 *   <li>Xít (m3) = Xít (tấn) ÷ <b>Hệ số đá thải</b> của Khu vực xúc trong tháng (Excel: ô S4 = 2,617).</li>
 *   <li>Xít (tấn ST1/ST2) = Than xít ST1/ST2 × <b>Hệ số xít</b> của Nơi chuyển đến trong tháng (Excel: U1, V1).</li>
 *   <li>Bùn nguyên khối / Bùn khối rời = 0 (2026-12-07 bỏ danh mục Hệ số tách bùn theo xe).</li>
 *   <li>Định mức ca: danh mục <b>Định mức ca theo máy xúc</b>.</li>
 * </ul>
 * Kết quả không lưu CSDL (đổi danh mục là số tự đổi theo). Thiếu danh mục → ô trống + lời nhắc trong {@code warnings}.
 */
@Service
@RequiredArgsConstructor
public class ExcavationTripMetricsService {

    static final BigDecimal TWO_THIRDS = new BigDecimal(2).divide(new BigDecimal(3), 10, RoundingMode.HALF_UP);
    private static final int SCALE = 3;
    private static final Pattern NUMBER = Pattern.compile("[-+]?\\d+(?:[.,]\\d+)?");

    private final ModelPeriodService modelPeriodService;
    private final DensityParameterService densityService;
    private final WasteRockCoefficientService wasteRockService;
    private final XitCoefficientService xitService;
    private final ShiftNormService shiftNormService;
    private final DdltCoefficientService ddltService;

    /** Dữ liệu một dòng (chuyến) cần cho việc tính. */
    public record Input(LocalDate date, String classificationCode, Device vehicle, Long excavatorId, CargoType cargoType,
                       Long areaId, Long unloadingPointId, Integer tripCount, LoadLevelType loadType, String loadCustom,
                       String floor, BigDecimal surveyFactor, ReceivingPoint receivingPoint,
                       BigDecimal surveyFactorSoil, BigDecimal surveyFactorMud, BigDecimal deduction) {
        /** Không có Trừ vơi (2026-12-05: trường mới — giữ chữ ký cũ cho các chỗ gọi khác). */
        public Input(LocalDate date, String classificationCode, Device vehicle, Long excavatorId, CargoType cargoType,
                     Long areaId, Long unloadingPointId, Integer tripCount, LoadLevelType loadType, String loadCustom,
                     String floor, BigDecimal surveyFactor, ReceivingPoint receivingPoint,
                     BigDecimal surveyFactorSoil, BigDecimal surveyFactorMud) {
            this(date, classificationCode, vehicle, excavatorId, cargoType, areaId, unloadingPointId, tripCount, loadType, loadCustom,
                    floor, surveyFactor, receivingPoint, surveyFactorSoil, surveyFactorMud, null);
        }
    }

    /** Bộ nhớ tạm cho một lượt tính nhiều dòng (tránh tra lặp danh mục). */
    public static final class Cache {
        private final Map<String, Object> map = new HashMap<>();

        @SuppressWarnings("unchecked")
        <T> T get(String key, Supplier<T> load) {
            if (map.containsKey(key)) return (T) map.get(key);
            T v = load.get();
            map.put(key, v);
            return v;
        }
    }

    /**
     * Chạy {@code work} trong MỘT giao dịch đọc chung (2026-12-10, chủ dự án: "dashboard load rất chậm" — đo 4,6 giây cho 4.119
     * chuyến Khai thác): mỗi lần {@link #compute} riêng lẻ tự mở/đóng một giao dịch (vài vòng đi về CSDL mỗi chuyến); gọi cả
     * lượt tính trong đây thì các lần gọi con chỉ tham gia giao dịch đang có — không tốn thêm.
     */
    @Transactional(readOnly = true)
    public <R> R inReadTransaction(Supplier<R> work) {
        return work.get();
    }

    @Transactional(readOnly = true)
    public ExcavationTripMetrics compute(ExcavationReportTrip t) {
        return compute(t, new Cache());
    }

    @Transactional(readOnly = true)
    public ExcavationTripMetrics compute(ExcavationReportTrip t, Cache cache) {
        ExcavationReport r = t.getExcavationReport();
        return compute(new Input(
                r != null ? r.getReportDate() : null,
                t.getClassification() != null ? t.getClassification().getCode() : null,
                t.getVehicle(),
                r != null && r.getExcavatorDevice() != null ? r.getExcavatorDevice().getId() : null,
                t.getCargoType(),
                t.getExcavationArea() != null ? t.getExcavationArea().getId() : null,
                t.getUnloadingPoint() != null ? t.getUnloadingPoint().getId() : null,
                t.getTripCount(),
                t.getLoadLevel() != null ? t.getLoadLevel().getType() : null,
                t.getLoadLevel() != null ? t.getLoadLevel().getCustomValue() : null,
                r != null ? r.getExcavationFloor() : null,
                t.getSurveyFactor(), t.getReceivingPoint(), t.getSurveyFactorSoil(), t.getSurveyFactorMud(), t.getDeductionAmount()), cache);
    }

    @Transactional(readOnly = true)
    public ExcavationTripMetrics compute(Input in, Cache cache) {
        ExcavationTripMetrics m = new ExcavationTripMetrics();
        // 2026-12-01 (chủ dự án: "than/đất là để hiện form thôi, bạn cho trỏ hết vào danh mục chủng loại hàng"): cột tự tính
        // theo PHÂN LOẠI đã chọn trên form (THAN → cột than, còn lại → cột đất); chuyến cũ chưa có Phân loại mới suy từ chủng loại hàng.
        String kind = kindOf(in.classificationCode());
        if (kind == null) kind = kindOfCargo(in.cargoType());
        m.setKind(kind);

        Device v = in.vehicle();
        if (v != null) {
            // 2026-11-30 (chủ dự án: "ở bảng thì hiện mã"): MÃ đơn vị / chủng loại xe / nhóm vỉa (Excel cũng ghi mã, vd VT9, HD465)
            m.setVehicleUnit(v.getDepartment() != null ? v.getDepartment().getCode() : null);
            m.setVehicleType(v.getVehicleType() != null ? v.getVehicleType().getCode() : null);
        }
        m.setFloorGroup(floorGroup(in.floor()));
        // Gộp vỉa (Book3 ĐẤT cột I = VLOOKUP(Vỉa xúc, bảng vỉa → gộp vỉa)) = Nhóm vỉa của Nơi nhận tải
        if (in.receivingPoint() != null && in.receivingPoint().getSeamGroup() != null) {
            m.setSeamGroup(in.receivingPoint().getSeamGroup().getCode());
        }
        if (in.date() == null) return m;
        YearMonth month = YearMonth.from(in.date());

        BigDecimal roda = rodaFactor(in.loadType(), in.loadCustom(), m);
        BigDecimal trips = in.tripCount() != null ? BigDecimal.valueOf(in.tripCount()) : null;
        BigDecimal rawModel = rawModel(in, cache, m);
        if (rawModel != null) {
            m.setModel("DAT".equals(kind)
                    ? rawModel.multiply(roda).setScale(2, RoundingMode.HALF_UP)
                    : rawModel.setScale(1, RoundingMode.HALF_UP).multiply(roda).setScale(4, RoundingMode.HALF_UP));
        }

        // 2026-12-05 (chủ dự án: "Trừ vơi (đất-m3, than-tấn), m3 = mô hình * số chuyến - trừ vơi, tấn = mô hình*tỷ trọng* số chuyến - trừ vơi"):
        //   Đất → Tổng m3 = Mô hình (đã nhân Roda) × Số chuyến − Trừ vơi (computeEarth); Tổng tấn để trống.
        //   Than → Tổng tấn = Mô hình × Số chuyến × Tỷ trọng − Trừ vơi (= Than xít, computeCoal); Tổng m3 để trống.
        if ("THAN".equals(kind)) {
            densityOf(in, cache, m, true);
            computeCoal(in, month, trips, m, cache);
            m.setTotalTon(m.getCoalXit());
        } else {
            // 2026-12-05 (chủ dự án: "Hiện thêm cột Mô hình/Tỷ trọng lấy được từ danh mục … để sau này người dùng đối chiếu";
            // rồi "cột tỷ trọng đang trống, bạn lấy tỷ trọng ở trong danh mục tỷ trọng nhé"): ngoài Than, Tỷ trọng chỉ để XEM
            // (không dùng tính) — tra danh mục theo Chủng loại hàng cho MỌI dòng (cả dòng chưa rõ Than/Đất), thiếu thì để trống
            densityOf(in, cache, m, false);
            if ("DAT".equals(kind)) computeEarth(in, month, trips, roda, m, cache);
        }
        // 2026-12-18 (chủ dự án: "tính cả tổng tấn/m3 nhé, công thức đã có" — công thức Vận tải): cột còn TRỐNG được bù —
        //   Than: Tổng m3 = Mô hình × Số chuyến; Đất: Tổng tấn = Tổng m3 × Tỷ trọng (cần có Tỷ trọng trong danh mục).
        if (m.getTotalM3() == null && "THAN".equals(kind) && m.getModel() != null && trips != null) {
            m.setTotalM3(m.getModel().setScale(3, RoundingMode.HALF_UP).multiply(trips).setScale(3, RoundingMode.HALF_UP));
        }
        if (m.getTotalTon() == null && m.getTotalM3() != null && m.getDensity() != null) {
            m.setTotalTon(m.getTotalM3().multiply(m.getDensity()).setScale(6, RoundingMode.HALF_UP));
        }
        return m;
    }

    // ── THAN ────────────────────────────────────────────────────────────────

    /** Tỷ trọng của chuyến (đặt vào m.density; `warn` = thiếu thì cảnh báo — Than cần để tính Than xít / Tổng tấn). */
    private BigDecimal densityOf(Input in, Cache cache, ExcavationTripMetrics m, boolean warn) {
        BigDecimal density = in.cargoType() == null ? null : cache.get("d|" + in.cargoType().getId() + "|" + in.areaId() + "|" + in.date(),
                () -> densityService.findEffective(in.cargoType().getId(), in.areaId(), in.date())
                        // 2026-12-01 (chủ dự án: "mô hình và tỷ trọng lấy từ danh mục"): tỷ trọng quy ẩm, trống thì không quy ẩm
                        .map(p -> p.getDensityWet() != null ? p.getDensityWet() : p.getDensityDry()).orElse(null));
        m.setDensity(density);
        if (warn && density == null && in.cargoType() != null) {
            m.getWarnings().add("Chưa khai Tỷ trọng cho chủng loại hàng \"" + in.cargoType().getName() + "\"" + areaNote(in));
        }
        return density;
    }

    private void computeCoal(Input in, YearMonth month, BigDecimal trips, ExcavationTripMetrics m, Cache cache) {
        BigDecimal density = m.getDensity();
        if (trips == null || m.getModel() == null || density == null) return;

        // Excel: P = N × D × F × H — H (Hệ số tải) đã nằm trong D (Mô hình × 2/3 khi Roda) nên KHÔNG nhân lần nữa.
        BigDecimal coalXit = trips.multiply(m.getModel()).multiply(density);
        // Trừ vơi (tấn, 2026-12-05) trừ thẳng vào Than xít → ST1/ST2, Xít, Than, Than TĐ tính trên khối lượng đã trừ
        if (in.deduction() != null) coalXit = coalXit.subtract(in.deduction());
        BigDecimal st1 = BigDecimal.ZERO;
        BigDecimal st2 = BigDecimal.ZERO;
        BigDecimal xitSt1 = BigDecimal.ZERO;
        BigDecimal xitSt2 = BigDecimal.ZERO;
        Optional<XitCoefficient> xit = in.unloadingPointId() == null ? Optional.empty()
                : cache.get("x|" + in.unloadingPointId() + "|" + month, () -> xitService.find(in.unloadingPointId(), month));
        if (xit.isPresent()) {
            BigDecimal ratio = XitCoefficientService.ratioOf(xit.get());
            if ("ST1".equals(xit.get().getSlot())) {
                st1 = coalXit;
                xitSt1 = st1.multiply(ratio);
            } else {
                st2 = coalXit;
                xitSt2 = st2.multiply(ratio);
            }
        }
        BigDecimal xitTon = xitSt1.add(xitSt2);
        BigDecimal coal = coalXit.subtract(xitSt1).subtract(xitSt2);
        BigDecimal factor = in.surveyFactor() != null ? in.surveyFactor() : BigDecimal.ONE;

        m.setCoalXit(r(coalXit));
        m.setCoalXitSt1(r(st1));
        m.setCoalXitSt2(r(st2));
        m.setXitTonSt1(r(xitSt1));
        m.setXitTonSt2(r(xitSt2));
        m.setXitTon(r(xitTon));
        m.setCoal(r(coal));
        m.setCoalSurvey(r(coal.multiply(factor)));

        if (xitTon.signum() == 0) {
            m.setXitM3(BigDecimal.ZERO.setScale(SCALE));
        } else {
            Optional<BigDecimal> waste = in.areaId() == null ? Optional.empty()
                    : cache.get("w|" + in.areaId() + "|" + month, () -> wasteRockService.coefficientFor(in.areaId(), month));
            if (waste.isPresent() && waste.get().signum() > 0) {
                m.setXitM3(xitTon.divide(waste.get(), SCALE, RoundingMode.HALF_UP));
            } else {
                m.getWarnings().add("Chưa khai Hệ số đá thải tháng " + month + areaNote(in) + " — chưa tính được Xít (m3)");
            }
        }
    }

    // ── ĐẤT ─────────────────────────────────────────────────────────────────

    private void computeEarth(Input in, YearMonth month, BigDecimal trips, BigDecimal roda, ExcavationTripMetrics m, Cache cache) {
        if (in.excavatorId() != null) {
            Optional<BigDecimal> norm = cache.get("n|" + in.excavatorId() + "|" + month, () -> shiftNormService.normFor(in.excavatorId(), month));
            m.setShiftNorm(norm.orElse(null));
            if (norm.isEmpty()) m.getWarnings().add("Chưa khai Định mức ca của máy xúc tháng " + month);
        }
        if (trips == null) return;

        // 2026-12-07 (chủ dự án: "bỏ danh mục hệ số tách bùn theo xe đi", chọn "Bỏ hẳn, Bùn = 0"): không còn tách bùn theo xe
        // ⇒ Bùn nguyên khối / Bùn khối rời = 0, Đất = toàn bộ m3. Bảng mud_split_coefficients giữ nguyên dữ liệu, không dùng.
        BigDecimal mudBlock = BigDecimal.ZERO;
        BigDecimal mudLoose = BigDecimal.ZERO;
        m.setMudBlockM3(r(mudBlock));
        m.setMudLooseM3(r(mudLoose));
        // Trắc địa (Book3 ĐẤT cột W, X, Y, V): hệ số trống = 1
        BigDecimal fSoil = in.surveyFactorSoil() != null ? in.surveyFactorSoil() : BigDecimal.ONE;
        BigDecimal fMud = in.surveyFactorMud() != null ? in.surveyFactorMud() : BigDecimal.ONE;
        BigDecimal mudBlockTd = mudBlock.multiply(fMud);
        m.setMudBlockSurveyM3(r(mudBlockTd));
        m.setMudLooseSurveyM3(r(mudLoose.multiply(fMud)));
        if (m.getModel() != null) {
            // 2026-12-05 (chủ dự án: "Trừ vơi (đất-m3, than-tấn), m3 = mô hình * số chuyến - trừ vơi"): Đất trừ vơi theo m3
            BigDecimal gross = m.getModel().multiply(trips);
            final BigDecimal total = in.deduction() != null ? gross.subtract(in.deduction()) : gross;
            BigDecimal soil = total.subtract(mudBlock);
            BigDecimal soilTd = soil.multiply(fSoil);
            BigDecimal totalTd = soilTd.add(mudBlockTd);
            m.setTotalM3(r(total));
            m.setSoilBlockM3(r(soil));
            m.setSoilBlockSurveyM3(r(soilTd));
            m.setTotalSurveyM3(r(totalTd));
            // Tấn DDLT / TD.Tấn ĐLT (Book3 ĐẤT cột T, U — hằng 2,282 / 2,284 cho KC.SPNT, SPNT): theo danh mục Hệ số tấn DDLT
            Optional<DdltCoefficient> ddlt = in.cargoType() == null ? Optional.empty()
                    : cache.get("t|" + in.cargoType().getId() + "|" + month, () -> ddltService.find(in.cargoType().getId(), month));
            m.setDdltTon(r(ddlt.map(c -> total.multiply(c.getTonFactor())).orElse(BigDecimal.ZERO)));
            m.setDdltSurveyTon(r(ddlt.map(c -> totalTd.multiply(c.getSurveyTonFactor())).orElse(BigDecimal.ZERO)));
        }
    }

    // ── chung ───────────────────────────────────────────────────────────────

    private BigDecimal rawModel(Input in, Cache cache, ExcavationTripMetrics m) {
        if (in.cargoType() == null || in.vehicle() == null) return null;
        // 2026-12-10: Mô hình khai THEO CHỦNG LOẠI XE; tra chủng loại xe của Số xe trên phiếu — ModelPeriodService.valueFor
        VehicleType vt = in.vehicle().getVehicleType();
        String typeCode = vt != null && vt.getCode() != null ? vt.getCode().trim() : null;
        Optional<ModelPeriod> period = cache.get("m|" + in.cargoType().getId() + "|" + in.areaId() + "|" + in.date(),
                () -> modelPeriodService.findEffective(in.cargoType().getId(), in.areaId(), in.date()));
        BigDecimal value = period.flatMap(p -> ModelPeriodService.valueFor(p, typeCode)).orElse(null);
        if (value == null) {
            m.getWarnings().add("Chưa khai Mô hình cho \"" + in.cargoType().getName() + "\"" + areaNote(in)
                    + (typeCode != null ? ", chủng loại xe \"" + typeCode + "\"" : ", số xe \"" + in.vehicle().getCode() + "\" chưa khai Chủng loại xe")
                    + " ngày " + in.date());
        }
        return value;
    }

    /** THAN/DAT theo chữ đầu Sản phẩm nghiệm thu (S, D = Đất; còn lại = Than); null nếu chưa khai. */
    public static String kindOfCargo(CargoType c) {
        if (c == null) return null;
        // 2026-11-30 (chủ dự án: "phân loại chỉ có Than/Đất ... chủng loại hàng có phân loại"): ưu tiên Phân loại của Nhóm
        // chủng loại hàng (danh mục Nhóm CLH có trường Phân loại); chỉ khi nhóm chưa gán mới xét Sản phẩm nghiệm thu.
        if (c.getCargoGroup() != null && c.getCargoGroup().getClassification() != null) {
            // chỉ nhận phân loại THAN / DAT; phân loại khác (BK, BUN…) không nói được than hay đất → xét Sản phẩm nghiệm thu
            String code = c.getCargoGroup().getClassification().getCode();
            String k = code == null ? null : switch (code.trim().toUpperCase(java.util.Locale.ROOT)) { case "THAN" -> "THAN"; case "DAT" -> "DAT"; default -> null; };
            if (k != null) return k;
        }
        if (c.getAcceptanceProduct() == null || c.getAcceptanceProduct().getName() == null
                || c.getAcceptanceProduct().getName().isBlank()) return null;
        return com.ecotel.thong_ke_cao_son.service.production.ProductionKeys.isCoal(c.getAcceptanceProduct().getName()) ? "THAN" : "DAT";
    }

    /** "THAN" cho phân loại mã THAN; mọi phân loại khác dùng form ĐẤT; null = chưa chọn. */
    static String kindOf(String classificationCode) {
        if (classificationCode == null || classificationCode.isBlank()) return null;
        return "THAN".equalsIgnoreCase(classificationCode.trim()) ? "THAN" : "DAT";
    }

    /** Excel: {@code IF(K<0, -1+TRUNC((K+1)/15), TRUNC(K/15)) * 15} với K = Tầng xúc. */
    static Integer floorGroup(String floor) {
        if (floor == null) return null;
        Matcher mt = NUMBER.matcher(floor);
        if (!mt.find()) return null;
        double k = Double.parseDouble(mt.group().replace(',', '.'));
        long g = k < 0 ? -1 + (long) ((k + 1) / 15) : (long) (k / 15);
        return (int) (g * 15);
    }

    static BigDecimal rodaFactor(LoadLevelType type, String custom, ExcavationTripMetrics m) {
        if (type == null || type == LoadLevelType.FULL_LOAD) return BigDecimal.ONE;
        if (type == LoadLevelType.RODA_2_3) return TWO_THIRDS;
        try {
            String[] p = custom.split("/", 2);
            BigDecimal den = new BigDecimal(p[1].trim());
            if (den.signum() != 0) return new BigDecimal(p[0].trim()).divide(den, 10, RoundingMode.HALF_UP);
        } catch (RuntimeException ignored) {
            // rơi xuống cảnh báo
        }
        if (m != null) m.getWarnings().add("Roda \"Khác\" không đọc được \"" + custom + "\" — tạm tính đủ tải");
        return BigDecimal.ONE;
    }

    private static String areaNote(Input in) {
        return in.areaId() == null ? " (chưa chọn Khu vực xúc)" : "";
    }

    private static BigDecimal r(BigDecimal x) {
        return x == null ? null : x.setScale(SCALE, RoundingMode.HALF_UP);
    }
}
