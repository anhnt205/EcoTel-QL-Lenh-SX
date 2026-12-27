package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.enums.FuelBsnlType;
import com.ecotel.thong_ke_cao_son.enums.FuelNormFactorKind;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Bộ hệ số ĐMNL / BSNL đã nạp MỘT LẦN cho cả kỳ tính (danh mục: theo mùa, theo hạng xe, theo cải tạo ben, HS Than
 * CN-NK, hệ số BSNL). Bất biến và không chạm CSDL — gọi cho từng chuyến không phát sinh truy vấn nào.
 *
 * <p>Chưa khai trong danh mục thì: hệ số ĐMNL (mùa, hạng xe, cải tạo ben, HS Than) = 1 (giữ nguyên định mức);
 * BSNL = 0 (không bù) — chủ dự án chốt 2026-11-16.
 */
public final class FuelNormFactorSet {

    /** Một dòng danh mục đã tách khỏi thực thể (không còn tham chiếu lười). */
    public record Rule(Long id, FuelNormFactorKind kind, FuelBsnlType bsnlType, LocalDate from, LocalDate to,
                       Long vehicleRankId, String vehicleType, String vehicleCode, String cargo, String areaGroup,
                       BigDecimal maxDistanceKm, int priority, Integer roundDigits, BigDecimal factor,
                       /** SPNT/CN của dòng (mã, vd Than_CN); trống = dòng HS Than hiểu là Than_CN, nhóm khác không xét. */
                       String acceptanceProduct,
                       /** Dấu so sánh cung độ: "<", "<=", ">", ">="; trống = "<". */
                       String distanceOperator,
                       /** Nhóm theo mùa: các tháng trong năm (1..12) áp hệ số; null/rỗng = dòng cũ, xét theo khoảng thời gian. */
                       java.util.Set<Integer> months) {
        /** Dòng chưa khai các tháng của mùa (test và dữ liệu cũ). */
        public Rule(Long id, FuelNormFactorKind kind, FuelBsnlType bsnlType, LocalDate from, LocalDate to,
                    Long vehicleRankId, String vehicleType, String vehicleCode, String cargo, String areaGroup,
                    BigDecimal maxDistanceKm, int priority, Integer roundDigits, BigDecimal factor, String acceptanceProduct,
                    String distanceOperator) {
            this(id, kind, bsnlType, from, to, vehicleRankId, vehicleType, vehicleCode, cargo, areaGroup,
                    maxDistanceKm, priority, roundDigits, factor, acceptanceProduct, distanceOperator, null);
        }

        /** Dòng chưa khai dấu cung độ (test và dữ liệu cũ: chỉ có "nhỏ hơn"). */
        public Rule(Long id, FuelNormFactorKind kind, FuelBsnlType bsnlType, LocalDate from, LocalDate to,
                    Long vehicleRankId, String vehicleType, String vehicleCode, String cargo, String areaGroup,
                    BigDecimal maxDistanceKm, int priority, Integer roundDigits, BigDecimal factor, String acceptanceProduct) {
            this(id, kind, bsnlType, from, to, vehicleRankId, vehicleType, vehicleCode, cargo, areaGroup,
                    maxDistanceKm, priority, roundDigits, factor, acceptanceProduct, null);
        }

        /** Dòng chưa khai SPNT/CN (dùng trong test và dữ liệu cũ). */
        public Rule(Long id, FuelNormFactorKind kind, FuelBsnlType bsnlType, LocalDate from, LocalDate to,
                    Long vehicleRankId, String vehicleType, String vehicleCode, String cargo, String areaGroup,
                    BigDecimal maxDistanceKm, int priority, Integer roundDigits, BigDecimal factor) {
            this(id, kind, bsnlType, from, to, vehicleRankId, vehicleType, vehicleCode, cargo, areaGroup,
                    maxDistanceKm, priority, roundDigits, factor, null, null);
        }
    }

    /** Thông tin chuyến dùng để xét điều kiện của HS Than (CN-NK) và BSNL. */
    public record Context(String fuelClassCode, String vehicleTypeCode, String vehicleCode, String cargoName,
                          String areaGroup, BigDecimal distanceKm, YearMonth month,
                          boolean roda, boolean rainyDay, boolean supplementary,
                          /** Sản phẩm nghiệm thu (SPNT/CN) của chuyến — để xét điều kiện đầu tiên của HS Than. */
                          String acceptanceProduct) {}

    /** Kết quả tra một loại BSNL: tỷ lệ và số chữ số làm tròn (null = không làm tròn thêm). */
    public record BsnlRate(BigDecimal rate, Integer roundDigits) {
        public static final BsnlRate NONE = new BsnlRate(BigDecimal.ZERO, null);
    }

    private static final FuelNormFactorSet EMPTY = new FuelNormFactorSet(List.of());

    private final List<Rule> rules;
    /** Hạng xe theo ngày (danh mục Hạng xe theo thời gian, 2026-12-24) — nạp cùng lúc với hệ số, một lần cho cả lượt tính. */
    private final VehicleRankTimeline ranks;

    /** Một dòng HSDML: khoá {@code <Chủng loại xe (NL)>_<hạng>_<DAT|Than>}, hệ số KC / CS. */
    public record Hsdml(String key, LocalDate from, LocalDate to, BigDecimal kc, BigDecimal cs) {}

    private List<Hsdml> hsdml = List.of();

    public FuelNormFactorSet(List<Rule> rules) {
        this(rules, VehicleRankTimeline.empty());
    }

    /** Bản sao kèm danh mục HSDML. */
    public FuelNormFactorSet withHsdml(List<Hsdml> rows) {
        FuelNormFactorSet copy = new FuelNormFactorSet(rules, ranks);
        copy.hsdml = List.copyOf(rows);
        return copy;
    }

    /** HSDML của khoá trong tháng, theo nhóm khu vực (CS hoặc KC); chưa khai → null (cột nhiên liệu dùng HSDML để trống). */
    public BigDecimal hsdml(String key, String areaGroup, YearMonth month) {
        return hsdml.stream()
                .filter(h -> h.key().equalsIgnoreCase(key))
                .filter(h -> !month.isBefore(YearMonth.from(h.from())) && !month.isAfter(YearMonth.from(h.to())))
                .max(Comparator.comparing(Hsdml::from))
                .map(h -> "CS".equals(areaGroup) ? h.cs() : h.kc())
                .orElse(null);
    }

    public FuelNormFactorSet(List<Rule> rules, VehicleRankTimeline ranks) {
        this.rules = List.copyOf(rules);
        this.ranks = ranks == null ? VehicleRankTimeline.empty() : ranks;
    }

    /** Hạng xe của xe vào ngày chuyến chạy; không có khoảng nào chứa ngày đó → hạng lưu trên xe. */
    public VehicleRankTimeline ranks() {
        return ranks;
    }

    /** Danh mục trống: hệ số ĐMNL bằng 1, BSNL bằng 0. */
    public static FuelNormFactorSet empty() {
        return EMPTY;
    }

    /** Các nhóm CHƯA có dòng nào — để báo lại cho người tính kỳ biết hệ số đang là mặc định (1 / 0). */
    public Set<FuelNormFactorKind> missingKinds() {
        Set<FuelNormFactorKind> missing = EnumSet.allOf(FuelNormFactorKind.class);
        rules.forEach(r -> missing.remove(r.kind()));
        if (!hsdml.isEmpty()) missing.remove(FuelNormFactorKind.HSDML);
        return missing;
    }

    /** Hệ số theo mùa của tháng {@code month}. */
    public BigDecimal seasonFactor(YearMonth month) {
        // Theo THÁNG TRONG NĂM (2026-12-26): dòng khai các tháng thì áp cho tháng đó của mọi năm; dòng cũ chưa khai tháng thì xét khoảng thời gian
        return rules.stream()
                .filter(r -> r.kind() == FuelNormFactorKind.SEASON)
                .filter(r -> r.months() == null || r.months().isEmpty() ? covers(r, month) : r.months().contains(month.getMonthValue()))
                .max(Comparator.comparing(Rule::from))
                .map(Rule::factor)
                .orElse(BigDecimal.ONE);
    }

    /** Hệ số theo hạng xe; xe chưa khai hạng thì 1. */
    public BigDecimal rankFactor(Long vehicleRankId, YearMonth month) {
        if (vehicleRankId == null) return BigDecimal.ONE;
        return coveringFactor(FuelNormFactorKind.VEHICLE_RANK, month, vehicleRankId);
    }

    /** Hệ số cải tạo ben của tháng {@code month} (chỉ nhân khi xe được đánh dấu Cải tạo toa). */
    public BigDecimal renovationFactor(YearMonth month) {
        return coveringFactor(FuelNormFactorKind.CAR_RENOVATION, month, null);
    }

    /**
     * HS Than (CN-NK): xét các dòng theo THỨ TỰ ƯU TIÊN tăng dần (cùng thứ tự thì theo id), dòng nào thoả TẤT CẢ điều
     * kiện đã khai thì dùng hệ số của dòng đó và không xét tiếp; không dòng nào thoả → 1.
     */
    public BigDecimal coalFactor(Context ctx) {
        return orderedRules(FuelNormFactorKind.COAL_CN_NK, null).stream()
                .filter(r -> matches(r, ctx))
                .map(Rule::factor)
                .findFirst()
                .orElse(BigDecimal.ONE);
    }

    /**
     * Tỷ lệ BSNL của loại {@code type}: Roda / Ngày mưa / Bổ túc chỉ xét khi chuyến có cờ tương ứng (không có cờ → 0);
     * các dòng của loại đó xét theo thứ tự ưu tiên, dòng thoả đầu tiên thắng; không dòng nào thoả → 0.
     */
    public BsnlRate bsnl(FuelBsnlType type, Context ctx) {
        if (type == FuelBsnlType.RODA && !ctx.roda()) return BsnlRate.NONE;
        if (type == FuelBsnlType.RAINY_DAY && !ctx.rainyDay()) return BsnlRate.NONE;
        if (type == FuelBsnlType.SUPPLEMENTARY && !ctx.supplementary()) return BsnlRate.NONE;
        return orderedRules(FuelNormFactorKind.BSNL, type).stream()
                .filter(r -> matches(r, ctx))
                .map(r -> new BsnlRate(r.factor(), r.roundDigits()))
                .findFirst()
                .orElse(BsnlRate.NONE);
    }

    /**
     * Hệ số THAN QUY ĐỔI (2026-12-27): các dòng xét theo thứ tự ưu tiên, dòng thoả đầu tiên (thời gian + chủng loại hàng nếu có khai) thắng.
     * Không dòng nào thoả → {@code null} = không quy đổi.
     */
    public BigDecimal coalConvertFactor(String cargoName, YearMonth month) {
        Context ctx = new Context(null, null, null, cargoName == null ? "" : cargoName, null, null, month, false, false, false, null);
        return orderedRules(FuelNormFactorKind.COAL_CONVERT, null).stream()
                .filter(r -> matches(r, ctx))
                .map(Rule::factor)
                .findFirst()
                .orElse(null);
    }

    // ── phụ trợ ─────────────────────────────────────────────────────────────

    private List<Rule> orderedRules(FuelNormFactorKind kind, FuelBsnlType bsnlType) {
        return rules.stream()
                .filter(r -> r.kind() == kind)
                .filter(r -> bsnlType == null || r.bsnlType() == bsnlType)
                .sorted(Comparator.comparingInt(Rule::priority)
                        .thenComparing(Rule::id, Comparator.nullsLast(Comparator.naturalOrder())))
                .toList();
    }

    private BigDecimal coveringFactor(FuelNormFactorKind kind, YearMonth month, Long rankId) {
        return rules.stream()
                .filter(r -> r.kind() == kind)
                .filter(r -> rankId == null || rankId.equals(r.vehicleRankId()))
                .filter(r -> covers(r, month))
                .max(Comparator.comparing(Rule::from))
                .map(Rule::factor)
                .orElse(BigDecimal.ONE);
    }

    private static boolean covers(Rule r, YearMonth month) {
        LocalDate start = month.atDay(1);
        return !start.isBefore(r.from()) && !start.isAfter(r.to());
    }

    /**
     * SPNT/CN — điều kiện ĐẦU TIÊN của HS Than (2026-12-25): chuyến có SPNT/CN khác thì dòng không áp (hệ số = 1).
     * Dòng HS Than chưa chọn SPNT/CN = Than_CN (đúng hành vi trước khi có cột này); nhóm khác không xét.
     */
    private static boolean matchesProduct(Rule r, Context ctx) {
        String wanted = r.acceptanceProduct() == null || r.acceptanceProduct().isBlank()
                ? (r.kind() == FuelNormFactorKind.COAL_CN_NK ? "Than_CN" : null) : r.acceptanceProduct();
        if (wanted == null) return true;
        return ProductionKeys.canonicalProduct(wanted).equals(ProductionKeys.canonicalProduct(ctx.acceptanceProduct()));
    }

    /** Dòng thoả khi trong khoảng thời gian VÀ mọi điều kiện đã khai (để trống = bỏ qua). */
    private static boolean matches(Rule r, Context ctx) {
        return covers(r, ctx.month())
                && matchesProduct(r, ctx)
                && matchesVehicleType(r, ctx)
                && matchesList(r.vehicleCode(), ctx.vehicleCode())
                && matchesList(r.cargo(), ctx.cargoName())
                && (r.areaGroup() == null || r.areaGroup().isBlank() || r.areaGroup().equalsIgnoreCase(ctx.areaGroup()))
                && matchesDistance(r, ctx);
    }

    /**
     * Cột "Chủng loại xe". HS Than (CN-NK) chỉ so với Chủng loại xe (danh mục /vehicle-types) của xe, KHÔNG so với Chủng loại xe (NL)
     * (2026-12-25, chủ dự án: "nó là Chủng loại xe chứ không phải Chủng loại xe NL"); các nhóm khác giữ cách cũ (khớp NL hoặc Chủng loại xe).
     */
    private static boolean matchesVehicleType(Rule r, Context ctx) {
        return r.kind() == FuelNormFactorKind.COAL_CN_NK
                ? matchesList(r.vehicleType(), ctx.vehicleTypeCode())
                : matchesList(r.vehicleType(), ctx.fuelClassCode(), ctx.vehicleTypeCode());
    }

    /** Cung độ toàn tuyến so với số km của dòng theo dấu đã chọn; chưa khai km = không xét; chuyến không có cung độ thì dòng có khai km không thoả. */
    private static boolean matchesDistance(Rule r, Context ctx) {
        if (r.maxDistanceKm() == null) return true;
        if (ctx.distanceKm() == null) return false;
        int c = ctx.distanceKm().compareTo(r.maxDistanceKm());
        String op = r.distanceOperator() == null || r.distanceOperator().isBlank() ? "<" : r.distanceOperator().trim();
        return switch (op) {
            case "<=" -> c <= 0;
            case ">" -> c > 0;
            case ">=" -> c >= 0;
            default -> c < 0;
        };
    }

    /**
     * Điều kiện dạng danh sách: để trống = không xét; nhiều giá trị cách nhau bằng dấu phẩy/chấm phẩy, thoả khi MỘT
     * giá trị khớp MỘT trong các mã của chuyến. Giá trị kết thúc bằng {@code *} = "bắt đầu bằng"; còn lại bằng nhau,
     * không phân biệt hoa thường.
     */
    static boolean matchesList(String patterns, String... codes) {
        if (patterns == null || patterns.isBlank()) return true;
        List<String> wanted = new ArrayList<>(Arrays.asList(patterns.toLowerCase(Locale.ROOT).split("[,;]")));
        for (String w : wanted) {
            String p = w.trim();
            if (p.isEmpty()) continue;
            for (String code : codes) {
                if (code == null || code.isBlank()) continue;
                String c = code.trim().toLowerCase(Locale.ROOT);
                if (p.endsWith("*") ? c.startsWith(p.substring(0, p.length() - 1)) : c.equals(p)) return true;
            }
        }
        return false;
    }
}
