package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.enums.FuelNormFactorKind;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** Bộ hệ số ĐMNL/BSNL: khoảng thời gian, khớp điều kiện dạng danh sách, mặc định khi chưa khai. */
class FuelNormFactorSetTest {

    private static FuelNormFactorSet.Rule season(String from, String to, String factor) {
        return new FuelNormFactorSet.Rule(null, FuelNormFactorKind.SEASON, null, LocalDate.parse(from), LocalDate.parse(to),
                null, null, null, null, null, null, 0, null, new BigDecimal(factor));
    }

    @Test
    @DisplayName("hệ số theo mùa theo THÁNG TRONG NĂM: áp cho tháng đó của mọi năm, không gắn năm")
    void seasonByMonthOfYear() {
        FuelNormFactorSet.Rule rainy = new FuelNormFactorSet.Rule(null, FuelNormFactorKind.SEASON, null,
                LocalDate.of(2000, 1, 1), LocalDate.of(2099, 12, 1), null, null, null, null, null, null, 0, null,
                new BigDecimal("1.03"), null, null, java.util.Set.of(6, 7, 8, 9));
        FuelNormFactorSet set = new FuelNormFactorSet(List.of(rainy));

        assertThat(set.seasonFactor(YearMonth.of(2026, 7))).isEqualByComparingTo("1.03");
        assertThat(set.seasonFactor(YearMonth.of(2031, 9))).isEqualByComparingTo("1.03");
        assertThat(set.seasonFactor(YearMonth.of(2027, 5))).isEqualByComparingTo("1");
        assertThat(set.seasonFactor(YearMonth.of(2026, 12))).isEqualByComparingTo("1");
    }

    @Test
    @DisplayName("hệ số theo mùa: chỉ các tháng nằm trong khoảng (bao gồm hai đầu); tháng ngoài khoảng = 1")
    void seasonByMonthRange() {
        FuelNormFactorSet set = new FuelNormFactorSet(List.of(season("2026-06-01", "2026-09-01", "1.03")));

        assertThat(set.seasonFactor(YearMonth.of(2026, 5))).isEqualByComparingTo("1");
        assertThat(set.seasonFactor(YearMonth.of(2026, 6))).isEqualByComparingTo("1.03");
        assertThat(set.seasonFactor(YearMonth.of(2026, 9))).isEqualByComparingTo("1.03");
        assertThat(set.seasonFactor(YearMonth.of(2026, 10))).isEqualByComparingTo("1");
        assertThat(set.seasonFactor(YearMonth.of(2027, 7))).isEqualByComparingTo("1");
    }

    @Test
    @DisplayName("danh mục trống: ĐMNL = 1 và mọi nhóm đều bị báo là chưa khai")
    void emptySet() {
        FuelNormFactorSet set = FuelNormFactorSet.empty();

        assertThat(set.seasonFactor(YearMonth.of(2026, 9))).isEqualByComparingTo("1");
        assertThat(set.rankFactor(1L, YearMonth.of(2026, 9))).isEqualByComparingTo("1");
        assertThat(set.missingKinds()).containsExactlyInAnyOrder(FuelNormFactorKind.values());
    }

    private static FuelNormFactorSet.Rule coal(String product, String vehicle, String factor) {
        return new FuelNormFactorSet.Rule(null, FuelNormFactorKind.COAL_CN_NK, null, LocalDate.parse("2026-01-01"), LocalDate.parse("2026-12-01"),
                null, vehicle, null, null, null, null, 1, null, new BigDecimal(factor), product);
    }

    private static FuelNormFactorSet.Context ctx(String vehicle, String product) {
        return new FuelNormFactorSet.Context(vehicle, vehicle, "906", "x", "KC", new BigDecimal("3"), YearMonth.of(2026, 11),
                false, false, false, product);
    }

    @Test
    @DisplayName("HS Than: SPNT/CN là điều kiện đầu tiên — chuyến khác SPNT/CN thì dòng không áp; dòng chưa chọn SPNT/CN = Than_CN")
    void coalFactorChecksAcceptanceProductFirst() {
        FuelNormFactorSet set = new FuelNormFactorSet(List.of(
                coal("Than_CN", "VolvoA40F", "1.02"),
                coal(null, "CAT777", "1.10"),
                coal("Dat_SX", "HD465*", "0.8")));

        assertThat(set.coalFactor(ctx("VolvoA40F", "Than CN"))).isEqualByComparingTo("1.02");   // tên có dấu cách vẫn nhận ra Than_CN
        assertThat(set.coalFactor(ctx("VolvoA40F", "Dat_SX"))).isEqualByComparingTo("1");       // xe khớp nhưng SPNT/CN khác
        assertThat(set.coalFactor(ctx("CAT777", "Than_CN"))).isEqualByComparingTo("1.10");      // dòng cũ chưa chọn = Than_CN
        assertThat(set.coalFactor(ctx("CAT777", "Dat_SX"))).isEqualByComparingTo("1");
        assertThat(set.coalFactor(ctx("HD465-7R", "Dat_SX"))).isEqualByComparingTo("0.8");      // chọn SPNT/CN khác thì áp cho SPNT/CN đó
        assertThat(set.coalFactor(ctx("HD465-7R", "Than_CN"))).isEqualByComparingTo("1");
        assertThat(set.coalFactor(ctx("VolvoA40F", null))).isEqualByComparingTo("1");
    }

    @Test
    @DisplayName("HS Than: Chủng loại xe chỉ so với Chủng loại xe (danh mục), không so với Chủng loại xe (NL)")
    void coalFactorMatchesVehicleTypeOnly() {
        FuelNormFactorSet set = new FuelNormFactorSet(List.of(coal("Than_CN", "HD465-7R", "1.05")));
        FuelNormFactorSet.Context fuelOnly = new FuelNormFactorSet.Context("HD465-7R", "OTHER", "906", "x", "KC", new BigDecimal("3"), YearMonth.of(2026, 11), false, false, false, "Than_CN");
        FuelNormFactorSet.Context typeOnly = new FuelNormFactorSet.Context("OTHER", "HD465-7R", "906", "x", "KC", new BigDecimal("3"), YearMonth.of(2026, 11), false, false, false, "Than_CN");

        assertThat(set.coalFactor(fuelOnly)).isEqualByComparingTo("1");
        assertThat(set.coalFactor(typeOnly)).isEqualByComparingTo("1.05");
    }

    @Test
    @DisplayName("HS Than: phải thoả TẤT CẢ điều kiện đã khai (SPNT/CN, chủng loại xe, khu vực, hàng, cung độ) mới nhân; thiếu một → không nhân; dòng thoả đầu tiên theo thứ tự xét thắng")
    void coalFactorNeedsEveryCondition() {
        FuelNormFactorSet.Rule strict = new FuelNormFactorSet.Rule(null, FuelNormFactorKind.COAL_CN_NK, null, LocalDate.parse("2026-01-01"), LocalDate.parse("2026-12-01"),
                null, "HD465, HD465-7R", null, "Đất đá lẫn than CBDD", "CS", null, 2, null, new BigDecimal("0.9"), "Than_CN");
        FuelNormFactorSet.Rule dist = coalDist("HD465-7R", "1.5", "<", "1.15");
        FuelNormFactorSet set = new FuelNormFactorSet(List.of(dist, strict));
        YearMonth m = YearMonth.of(2026, 11);
        java.util.function.BiFunction<String, String, FuelNormFactorSet.Context> trip = (area, cargo) ->
                new FuelNormFactorSet.Context("HD465-7R", "HD465-7R", "906", cargo, area, new BigDecimal("1.3"), m, false, false, false, "Than_CN");

        // đủ điều kiện cả hai dòng → dòng thứ tự xét nhỏ hơn (strict, 2) thắng trước dòng cung độ (3)
        assertThat(set.coalFactor(trip.apply("CS", "Đất đá lẫn than CBDD"))).isEqualByComparingTo("0.9");
        // sai khu vực hoặc sai hàng → dòng strict không áp, rơi xuống dòng cung độ
        assertThat(set.coalFactor(trip.apply("KC", "Đất đá lẫn than CBDD"))).isEqualByComparingTo("1.15");
        assertThat(set.coalFactor(trip.apply("CS", "Than cục"))).isEqualByComparingTo("1.15");
        // sai sản phẩm nghiệm thu → không dòng nào áp
        FuelNormFactorSet.Context dat = new FuelNormFactorSet.Context("HD465-7R", "HD465-7R", "906", "Đất đá lẫn than CBDD", "CS", new BigDecimal("1.3"), m, false, false, false, "Dat_SX");
        assertThat(set.coalFactor(dat)).isEqualByComparingTo("1");
        // cung độ không nhỏ hơn 1,5 và không thoả dòng strict → 1
        FuelNormFactorSet.Context far = new FuelNormFactorSet.Context("HD465-7R", "HD465-7R", "906", "Than cục", "KC", new BigDecimal("2"), m, false, false, false, "Than_CN");
        assertThat(set.coalFactor(far)).isEqualByComparingTo("1");
    }

    private static FuelNormFactorSet.Rule coalDist(String vehicle, String km, String op, String factor) {
        return new FuelNormFactorSet.Rule(null, FuelNormFactorKind.COAL_CN_NK, null, LocalDate.parse("2026-01-01"), LocalDate.parse("2026-12-01"),
                null, vehicle, null, null, null, new BigDecimal(km), 3, null, new BigDecimal(factor), "Than_CN", op);
    }

    @Test
    @DisplayName("HS Than: cung độ chọn dấu < <= > >= (trống = <); không dòng nào thoả → 1")
    void coalFactorDistanceOperator() {
        FuelNormFactorSet set = new FuelNormFactorSet(List.of(
                coalDist("HD465*", "3", "<", "1.1"),
                coalDist("CAT777", "3", "<=", "1.2"),
                coalDist("D1", "3", ">", "1.3"),
                coalDist("D2", "3", ">=", "1.4"),
                coalDist("D3", "3", null, "1.5")));

        // ctx() có cung độ = 3
        assertThat(set.coalFactor(ctx("HD465-7R", "Than_CN"))).isEqualByComparingTo("1");   // 3 < 3 sai → 1
        assertThat(set.coalFactor(ctx("CAT777", "Than_CN"))).isEqualByComparingTo("1.2");   // 3 <= 3
        assertThat(set.coalFactor(ctx("D1", "Than_CN"))).isEqualByComparingTo("1");         // 3 > 3 sai
        assertThat(set.coalFactor(ctx("D2", "Than_CN"))).isEqualByComparingTo("1.4");       // 3 >= 3
        assertThat(set.coalFactor(ctx("D3", "Than_CN"))).isEqualByComparingTo("1");         // trống = "<"
        assertThat(set.coalFactor(ctx("KHAC", "Than_CN"))).isEqualByComparingTo("1");       // không thuộc trường hợp nào → 1
    }

    @Test
    @DisplayName("điều kiện dạng danh sách: để trống = không xét; nhiều giá trị cách nhau bằng , hoặc ; ; dấu * = bắt đầu bằng; không phân biệt hoa thường")
    void listMatching() {
        assertThat(FuelNormFactorSet.matchesList(null, "CAT777")).isTrue();
        assertThat(FuelNormFactorSet.matchesList("  ", "CAT777")).isTrue();
        assertThat(FuelNormFactorSet.matchesList("cat777, HD785-7", "CAT777")).isTrue();
        assertThat(FuelNormFactorSet.matchesList("cat777; HD785-7", "hd785-7")).isTrue();
        assertThat(FuelNormFactorSet.matchesList("HD465*", "HD465-7R")).isTrue();
        assertThat(FuelNormFactorSet.matchesList("HD465-7R", "HD465-7")).isFalse();
        assertThat(FuelNormFactorSet.matchesList("965*", "96501")).isTrue();
        assertThat(FuelNormFactorSet.matchesList("965*", "906")).isFalse();
        // khớp một trong nhiều mã của chuyến (Chủng loại xe NL hoặc Chủng loại xe)
        assertThat(FuelNormFactorSet.matchesList("VOLVOA40-F", "VolvoA40F", "VOLVOA40-F")).isTrue();
        // chuyến thiếu mã mà dòng có điều kiện → không khớp
        assertThat(FuelNormFactorSet.matchesList("CAT777", (String) null)).isFalse();
    }
}
