package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.dto.response.MatrixGridResponse;
import com.ecotel.thong_ke_cao_son.enums.LoadLevelType;
import com.ecotel.thong_ke_cao_son.model.*;
import com.ecotel.thong_ke_cao_son.enums.FuelBsnlType;
import com.ecotel.thong_ke_cao_son.service.FuelNormFactorService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

/**
 * Nhánh NHIÊN LIỆU và NĂNG SUẤT — các cột {@code AZ}…{@code BR} của bảng tính.
 *
 * <p>Chuỗi 11 bước, đọc từ docx dòng 326–440 và đối chiếu công thức thật:
 *
 * <pre>
 * AZ  nội suy ĐMNL trên lưới DMNL           (FuelNormInterpolator)
 * BA  × hệ số mùa            tháng 6–9 → 1,03; còn lại 1
 * BC  × hệ số hạng xe        A 0,97 · B 1 · C1 1,04 · khác 1,06
 * BD  × hệ số cải tạo toa    CaiToa → 1,03
 * BE  HS Than (CN-NK)        xét theo thứ tự, thoả điều kiện nào thì dừng
 * BF  = BD × BE
 * BG  Nhiên liệu theo ĐM (lít) = Tổng Tkm × BF / 1000
 * BH…BO  tám khoản bù, mỗi khoản là một tỷ lệ của BG
 * BP  = BG + tám khoản bù
 * BQ  = BP × HS điều chỉnh NLĐM
 * BR  Định mức năng suất xe tải
 * </pre>
 *
 * <p><b>Không chặn phép tính sản lượng.</b> Thiếu lưới DMNL hay HS điều chỉnh
 * thì nhánh này bỏ trống và ghi cảnh báo — sản lượng (m3/tấn/tkm) vẫn tính
 * được mà không cần nhiên liệu, nên ném lỗi ở đây sẽ làm hỏng luôn phần vốn
 * chạy đúng.
 */
@Component
@RequiredArgsConstructor
public class FuelCalculator {

    private static final String MATRIX_DMNL = "DMNL";
    private static final String MATRIX_NANG_SUAT = "NANG_SUAT_XE";
    private static final String MATRIX_HS_DIEU_CHINH = "HS_DIEU_CHINH_NLDM";
    private static final String MATRIX_HSDML = "HSDML";

    private static final BigDecimal THOUSAND = new BigDecimal("1000");
    private static final BigDecimal MAX_DISTANCE_FOR_PRODUCTIVITY = new BigDecimal("8");

    private final FuelNormFactorService factorService;

    /**
     * Nạp bộ hệ số ĐMNL / BSNL từ các danh mục (theo mùa, theo hạng xe, theo cải tạo ben, HS Than CN-NK, hệ số BSNL)
     * MỘT lần cho cả kỳ; truyền vào {@link #calculate} cho từng chuyến.
     */
    public FuelNormFactorSet loadFactors() {
        return factorService.snapshot();
    }

    /**
     * @param grids   ba lưới đã nạp sẵn (DMNL, NANG_SUAT_XE, HS_DIEU_CHINH_NLDM);
     *                nạp một lần cho cả kỳ thay vì mỗi chuyến một lần
     * @param factors bộ hệ số từ {@link #loadFactors}; {@code null} = danh mục trống (hệ số ĐMNL 1, BSNL 0)
     */
    public FuelResult calculate(TransportReportTrip trip, TripBaseResult base,
                                java.util.Map<String, MatrixGridResponse> grids, FuelNormFactorSet factors) {
        if (factors == null) factors = FuelNormFactorSet.empty();
        List<String> warnings = new ArrayList<>();
        FuelResult.FuelResultBuilder out = FuelResult.builder();

        Device vehicle = trip.getTransportReport() != null
                ? trip.getTransportReport().getVehicle() : null;
        if (vehicle == null || vehicle.getFuelClass() == null) {
            warnings.add("Chuyến id=" + trip.getId()
                    + ": chưa khai Chủng loại xe + DMNL nên bỏ qua nhánh nhiên liệu.");
            return out.warnings(warnings).build();
        }

        // Hạng xe của NGÀY chuyến (danh mục Hạng xe theo thời gian, 2026-12-24) — khoá ĐMNL, hệ số theo hạng, dòng HS điều chỉnh NLĐM
        com.ecotel.thong_ke_cao_son.model.VehicleRank rankAtDay = factors.ranks().rankAt(vehicle, base.getProductionDate());
        String areaGroup = TripBaseCalculator.areaGroupOf(trip);
        String classification = ProductionKeys.classify(base.getAcceptanceProduct());

        // Khoá cột ĐMNL (cột DE) dựng theo QUY TẮC trên "Chủng loại xe (NL)",
        // KHÔNG gắn hậu tố khu vực — QĐ-11. Điều kiện rẽ nhánh là DC, ghép từ
        // "Chủng loại xe" + chữ đầu Hạng xe, tức hai danh mục KHÁC.
        String fuelClassKey = ProductionKeys.fuelNormVehicleKey(
                vehicle.getFuelClass().getCode(),
                ProductionKeys.vehicleTypeRankKey(vehicleTypeCode(vehicle), vehicleRankCode(vehicle, rankAtDay)),
                // Cột K của bảng tính là TÊN chủng loại hàng ("SPNT.via", "B.Loang…"), còn
                // `CargoType.code` là mã danh mục (CLH-014) — truyền mã làm ba nhánh so tên
                // (bùn HM400, đất cạp, SPNT vỉa → .BK) không bao giờ khớp. Đối soát tháng
                // 9/2026 với Excel: truyền TÊN khớp 3.024/3.024 nhóm (xe, hàng, nơi dỡ).
                trip.getCargoType() != null ? trip.getCargoType().getName() : null,
                trip.getUnloadingPoint() != null ? trip.getUnloadingPoint().getName() : null,
                base.getAcceptanceProduct(),
                classification);

        BigDecimal routeDistance = decimal(trip.getTotalRouteDistanceKm());
        BigDecimal liftHeight = fuelPaymentLift(trip);

        // ── AZ: nội suy ĐMNL ────────────────────────────────────────────────
        MatrixGridResponse dmnl = grids.get(MATRIX_DMNL);
        Optional<FuelNormInterpolator.Result> interpolated = dmnl == null
                ? Optional.empty()
                : FuelNormInterpolator.interpolate(dmnl, fuelClassKey, routeDistance, liftHeight);
        if (interpolated.isEmpty()) {
            warnings.add("Chuyến id=" + trip.getId() + ": lưới Định mức nhiên liệu chưa có dữ liệu cho cột \""
                    + fuelClassKey + "\" nên bỏ qua nhánh nhiên liệu.");
            return out.warnings(warnings).build();
        }
        FuelNormInterpolator.Result interp = interpolated.get();
        BigDecimal az = interp.value();
        out.normInterpolated(az)
           .interpDistanceLow(interp.distanceLow()).interpDistanceHigh(interp.distanceHigh())
           .interpSlopeLow(interp.slopeLow()).interpSlopeHigh(interp.slopeHigh())
           .interpNbH1(interp.nbH1()).interpNbH2(interp.nbH2()).interpNb(interp.nb())
           .interpNaH1(interp.naH1()).interpNaH2(interp.naH2()).interpNa(interp.na());

        // ── BA…BF: bốn hệ số nhân liên tiếp — lấy từ các DANH MỤC hệ số (chưa khai = 1) ──────────────
        YearMonth month = YearMonth.from(base.getProductionDate());
        FuelNormFactorSet.Context ctx = new FuelNormFactorSet.Context(
                vehicleModel(vehicle), vehicleTypeCode(vehicle), trim(vehicle.getCode()),
                trip.getCargoType() != null ? trim(trip.getCargoType().getName()) : "",
                areaGroup, routeDistance, month,
                isRoda(trip), Boolean.TRUE.equals(trip.getRainyDay()), Boolean.TRUE.equals(trip.getSupplementaryVehicle()),
                base.getAcceptanceProduct());

        BigDecimal ba = az.multiply(factors.seasonFactor(month));
        BigDecimal bc = ba.multiply(factors.rankFactor(
                rankAtDay != null ? rankAtDay.getId() : null, month));
        // Cải tạo ben: chỉ xe được đánh dấu Cải tạo toa mới nhân hệ số của danh mục
        BigDecimal bd = bc.multiply("CaiToa".equalsIgnoreCase(trim(vehicle.getCarRenovation()))
                ? factors.renovationFactor(month) : BigDecimal.ONE);
        // HS Than (CN-NK): điều kiện đầu tiên là SPNT/CN (cột của danh mục) — chuyến khác SPNT/CN đã khai thì không dòng nào thoả = 1
        BigDecimal be = factors.coalFactor(ctx);
        BigDecimal bf = bd.multiply(be);

        out.normSeasonal(scale(ba)).normVehicleClass(scale(bc))
           .normCarRenovation(scale(bd)).coalCnNkFactor(be).normFinal(scale(bf));

        // ── BG: nhiên liệu theo định mức ────────────────────────────────────
        BigDecimal bg = base.getTotalTkm().multiply(bf)
                .divide(THOUSAND, 6, RoundingMode.HALF_UP);
        out.baseConsumption(bg);

        // ── BH…BO: tám khoản bù ─────────────────────────────────────────────
        // Mỗi khoản = tỷ lệ của danh mục Hệ số BSNL × Nhiên liệu tiêu hao theo ĐM (BG); chưa khai điều kiện nào = 0.
        BigDecimal bh = bsnl(bg, factors.bsnl(FuelBsnlType.RODA, ctx));
        BigDecimal bi = bsnl(bg, factors.bsnl(FuelBsnlType.RAINY_DAY, ctx));
        BigDecimal bj = bsnl(bg, factors.bsnl(FuelBsnlType.SUPPLEMENTARY, ctx));
        BigDecimal bk = bsnl(bg, factors.bsnl(FuelBsnlType.MAINTENANCE, ctx));
        BigDecimal bl = bsnl(bg, factors.bsnl(FuelBsnlType.OTHER, ctx));
        BigDecimal bm = bsnl(bg, factors.bsnl(FuelBsnlType.SPNT, ctx));
        BigDecimal bn = bsnl(bg, factors.bsnl(FuelBsnlType.MUD, ctx));
        // BO — "BSNL_Spnt__CN (xe)": bảng tính có TIÊU ĐỀ nhưng KHÔNG có công
        // thức, ô để trống. Chưa có quy tắc nên để 0 và không đoán.
        BigDecimal bo = BigDecimal.ZERO;

        // BSNL D.uot (2026-12-27, chủ dự án: "BSNL_duot = ĐMNL_xe (QĐ 1828)-SoTke × 0,1", ĐMNL xe cộng cả BSNL D.uot): tỷ lệ của danh mục Hệ số BSNL
        // (tab D.uot, chủng loại hàng D.uot) × ĐMNL xe TRƯỚC khi cộng chính khoản này (NL theo ĐM + các BSNL khác) — nếu nhân với tổng đã gồm D.uot thì vòng lặp.
        BigDecimal withoutDuot = bg.add(bh).add(bi).add(bj).add(bk).add(bl).add(bm).add(bn).add(bo);
        BigDecimal bd2 = bsnl(withoutDuot, factors.bsnl(FuelBsnlType.DUOT, ctx));

        out.bsnlRoda(bh).bsnlRainyDay(bi).bsnlSupplementary(bj).bsnlMaintenance(bk)
           .bsnlOther(bl).bsnlSpnt(bm).bsnlMud(bn).bsnlDuot(bd2).bsnlSpntCn(bo);

        BigDecimal bp = withoutDuot.add(bd2);
        out.totalBeforeAdjustment(scale(bp));

        // ── BQ: × HS điều chỉnh NLĐM ────────────────────────────────────────
        BigDecimal ec = adjustmentFactor(grids.get(MATRIX_HS_DIEU_CHINH), vehicle, rankAtDay,
                classification, areaGroup, base, trip, warnings);
        out.adjustmentFactor(ec);
        // HSDML: lưới theo năm "HSDML" — cùng khoá dòng với HS điều chỉnh NLĐM, cột theo nhóm khu vực; chưa khai thì để trống
        MatrixGridResponse hsdml = grids.get(MATRIX_HSDML);
        if (hsdml != null) {
            out.hsdmlFactor(cell(hsdml, ProductionKeys.fuelAdjustRowKey(
                            vehicle.getFuelClass() != null ? vehicle.getFuelClass().getCode() : null,
                            vehicleRankCode(vehicle, rankAtDay), classification),
                    "HS." + ProductionKeys.areaGroup(areaGroup, null)));
        }
        if (ec != null) {
            out.currentNorm(scale(bp.multiply(ec)));
        }

        // ── BR: định mức năng suất ──────────────────────────────────────────
        out.productivityNorm(productivityNorm(grids.get(MATRIX_NANG_SUAT), trip,
                vehicle, classification, areaGroup, routeDistance, warnings));

        return out.warnings(warnings).build();
    }

    // ── các hệ số: nay lấy từ DANH MỤC (FuelNormFactorSet), không còn hằng số trong code ────────────

    /** Một khoản BSNL = tỷ lệ của danh mục × Nhiên liệu tiêu hao theo ĐM (BG), làm tròn thêm nếu dòng danh mục yêu cầu. */
    private static BigDecimal bsnl(BigDecimal bg, FuelNormFactorSet.BsnlRate rate) {
        BigDecimal value = pct(bg, rate.rate());
        return rate.roundDigits() == null
                ? value
                : value.setScale(rate.roundDigits(), RoundingMode.HALF_UP).setScale(6, RoundingMode.HALF_UP);
    }

    /**
     * EC5 — HSNL điều chỉnh (năm), đúng bảng tính: {@code BQ5 = BP5 × EC5} với {@code FY5 = GA5*GC5*…*GW5}.
     *
     * <p>Khoá DÒNG {@code EA5 = <Chủng loại xe (NL)>_<chữ đầu Hạng xe>_<Phân loại>}. Hệ số = TÍCH 12 cột tháng
     * {@code T<tháng>.<nhóm khu vực>} của nhóm khu vực chuyến đó, KHÔNG làm tròn (chủ dự án 2026-12-28) — không còn
     * lấy riêng tháng của ngày sản xuất. Ô tháng trống coi như × 1 (giống màn nhập); cả 12 tháng trống → chưa tính được.
     */
    private BigDecimal adjustmentFactor(MatrixGridResponse grid, Device vehicle, com.ecotel.thong_ke_cao_son.model.VehicleRank rankAtDay,
                                        String classification, String areaGroup,
                                        TripBaseResult base,
                                        TransportReportTrip trip, List<String> warnings) {
        if (grid == null) return null;
        String rowKey = ProductionKeys.fuelAdjustRowKey(
                vehicle.getFuelClass() != null ? vehicle.getFuelClass().getCode() : null,
                vehicleRankCode(vehicle, rankAtDay), classification);
        BigDecimal product = null;
        for (int month = 1; month <= 12; month++) {
            BigDecimal value = cell(grid, rowKey,
                    ProductionKeys.fuelAdjustColumnKey(java.time.LocalDate.of(2000, month, 1), areaGroup));
            if (value != null) product = product == null ? value : product.multiply(value);
        }
        if (product == null) {
            warnings.add("Chuyến id=" + trip.getId() + ": lưới HS điều chỉnh NLĐM chưa có dòng [" + rowKey
                    + "] cho nhóm khu vực " + ProductionKeys.areaGroup(areaGroup, null) + " nên chưa tính được NLĐM hiện hành.");
            return null;
        }
        return product.stripTrailingZeros();
    }

    /**
     * BR5 — Định mức năng suất xe tải (chuyến/ca).
     *
     * <p>Cung độ &gt; 8 thì lấy 8; ngược lại làm tròn 1 chữ số thập phân
     * (docx dòng 437–440). Dòng là cung độ, cột là chủng loại xe + phân loại.
     */
    private BigDecimal productivityNorm(MatrixGridResponse grid, TransportReportTrip trip,
                                        Device vehicle, String classification, String areaGroup,
                                        BigDecimal routeDistance, List<String> warnings) {
        if (grid == null) return null;
        if (trip.getTripCount() == null || trip.getTripCount() == 0 || routeDistance.signum() == 0) {
            return BigDecimal.ZERO;
        }
        BigDecimal lookupDistance = routeDistance.compareTo(MAX_DISTANCE_FOR_PRODUCTIVITY) > 0
                ? MAX_DISTANCE_FOR_PRODUCTIVITY
                : routeDistance.setScale(1, RoundingMode.HALF_UP);

        String rowKey = grid.getRows().stream()
                .filter(r -> r.getNumericValue() != null
                        && r.getNumericValue().compareTo(lookupDistance) == 0)
                .map(MatrixGridResponse.AxisEntry::getKey)
                .findFirst().orElse(null);
        // Cột lưới Năng suất xe dựng trên "Chủng loại xe" (cột DA cắt hậu tố),
        // KHÔNG phải "Chủng loại xe (NL)" và cũng không phải chủng loại hàng.
        String colKey = ProductionKeys.vehicleOutputColumnKey(
                vehicleTypeCode(vehicle), classification);

        if (rowKey == null) {
            warnings.add("Chuyến id=" + trip.getId() + ": lưới Năng suất xe chưa có dòng cung độ "
                    + lookupDistance + ".");
            return null;
        }
        // Người dùng có thể khai năng suất RIÊNG theo nhóm khu vực (cột "<xe>.<DAT|Than>.<CS|KC>");
        // ưu tiên cột riêng, không có thì lùi về cột chung không hậu tố (dữ liệu cũ vẫn chạy).
        BigDecimal value = colKey.isEmpty() || areaGroup == null
                ? null : cell(grid, rowKey, colKey + "." + areaGroup);
        if (value == null) value = cell(grid, rowKey, colKey);
        if (value == null) {
            warnings.add("Chuyến id=" + trip.getId() + ": lưới Năng suất xe chưa có ô ["
                    + rowKey + " × " + colKey + "].");
        }
        return value;
    }

    // ── phụ trợ ─────────────────────────────────────────────────────────────

    /**
     * DQ5 — <b>Chủng loại xe (NL)</b>, khoá ngoại tới danh mục cùng tên.
     *
     * <p>Trước 07/09/2026 hàm này đọc {@code Device.category.name} (danh mục
     * Loại thiết bị) — SAI: đó là loại thiết bị, không phải chủng loại xe.
     * Lùi về tên loại thiết bị khi xe chưa khai, để dữ liệu cũ không đứt.
     */
    private static String vehicleModel(Device vehicle) {
        if (vehicle.getFuelClass() != null) {
            return trim(vehicle.getFuelClass().getCode());
        }
        return vehicle.getCategory() != null ? trim(vehicle.getCategory().getName()) : "";
    }

    /**
     * DA5 (phần trước hậu tố) — <b>Chủng loại xe</b>, gốc khoá cột lưới Mô
     * hình và Năng suất xe. KHÁC {@link #vehicleModel} (QĐ-11).
     */
    private static String vehicleTypeCode(Device vehicle) {
        return vehicle.getVehicleType() != null ? trim(vehicle.getVehicleType().getCode()) : "";
    }

    /**
     * DB5 — Hạng xe.
     *
     * <p>Ưu tiên khoá ngoại tới danh mục Hạng xe (QĐ-13); chỉ lùi về chuỗi tự
     * do {@code vehicle_class} cho những thiết bị chưa kịp khai lại theo danh
     * mục. Không lùi ngược lại: khai theo danh mục là nguồn đúng.
     */
    private static String vehicleRankCode(Device vehicle, com.ecotel.thong_ke_cao_son.model.VehicleRank rankAtDay) {
        if (rankAtDay != null) {
            return trim(rankAtDay.getCode());
        }
        @SuppressWarnings("deprecation")
        String legacy = vehicle.getVehicleClass();
        return trim(legacy);
    }

    private static boolean isRoda(TransportReportTrip trip) {
        LoadLevel level = trip.getLoadLevel();
        return level != null && level.getType() == LoadLevelType.RODA_2_3;
    }

    private static BigDecimal cell(MatrixGridResponse grid, String rowKey, String colKey) {
        var row = grid.getCells().get(rowKey);
        return row == null ? null : row.get(colKey);
    }

    private static BigDecimal pct(BigDecimal base, BigDecimal rate) {
        return base.multiply(rate).setScale(6, RoundingMode.HALF_UP);
    }

    private static BigDecimal scale(BigDecimal v) {
        return v == null ? null : v.setScale(6, RoundingMode.HALF_UP);
    }

    private static BigDecimal decimal(Double v) {
        return v == null ? BigDecimal.ZERO : BigDecimal.valueOf(v);
    }

    /**
     * Cột P của bảng tính — "Chênh cao thanh toán nhiên liệu", đầu vào nội suy ĐMNL (thay cho nâng
     * tải toàn tuyến thô; đối soát tháng 9/2026: công thức này tái tạo đúng cột P Excel trên
     * 24.368/24.368 dòng và nội suy theo P khớp ĐMNL của Excel 24.368/24.368):
     *
     * <pre>
     * P = IF(L=0, 0,
     *       IF(O&lt;M, M,
     *          ROUND(IF(N&lt;&gt;0, MAX(M,0) + (O - MAX(M,0)) * N / L, MAX(M,0)), 0)))
     * </pre>
     *
     * với L = cung độ toàn tuyến (km), M = nâng tải toàn tuyến (m), N = cung độ dốc cục bộ (km),
     * O = dốc cục bộ (m). Trường chưa khai coi là 0.
     */
    static BigDecimal fuelPaymentLift(TransportReportTrip trip) {
        BigDecimal l = decimal(trip.getTotalRouteDistanceKm());
        BigDecimal m = decimal(trip.getTotalRouteLiftM());
        BigDecimal n = decimal(trip.getLocalSlopeDistanceKm());
        BigDecimal o = decimal(trip.getLocalSlopeM());
        if (l.signum() == 0) return BigDecimal.ZERO;
        if (o.compareTo(m) < 0) return m;
        BigDecimal base = m.max(BigDecimal.ZERO);
        BigDecimal raw = n.signum() != 0
                ? base.add(o.subtract(base).multiply(n).divide(l, 12, RoundingMode.HALF_UP))
                : base;
        return raw.setScale(0, RoundingMode.HALF_UP);
    }

    private static String trim(String v) {
        return v == null ? "" : v.trim();
    }

    private static boolean startsWith(String value, String prefix) {
        return value != null && value.toUpperCase().startsWith(prefix.toUpperCase());
    }

    private static boolean equalsAny(String value, String... candidates) {
        for (String c : candidates) {
            if (c.equalsIgnoreCase(value)) return true;
        }
        return false;
    }
}
