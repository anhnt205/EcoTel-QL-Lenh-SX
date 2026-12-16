package com.ecotel.thong_ke_cao_son.service.production;

import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** Khoá cách dựng SQL của báo cáo quyết toán nhiên liệu (không cần CSDL). */
class FuelSettlementSqlTest {

    private static final LocalDate FROM = LocalDate.of(2026, 11, 1);
    private static final LocalDate TO = LocalDate.of(2026, 11, 30);

    @Test
    void noFilterKeepsOnlyMonthRange() {
        var q = FuelSettlementSql.aggregate(FROM, TO, null, null, null);
        assertThat(q.sql()).contains("pr.production_date BETWEEN :fromDate AND :toDate");
        assertThat(q.sql()).doesNotContain(":deptCodes").doesNotContain(":vehicleKeys");
        assertThat(q.params().getValue("fromDate")).isEqualTo(FROM);
        assertThat(q.params().getValue("toDate")).isEqualTo(TO);
    }

    @Test
    void earthAndCoalFiltersUseSameClassificationRuleAsProductionKeys() {
        // quy tắc ProductionKeys.classify: chữ đầu Sản phẩm nghiệm thu S / D = Đất, còn lại (kể cả trống) = Than
        var earth = FuelSettlementSql.aggregate(FROM, TO, null, null, FuelSettlementSql.EARTH);
        var coal = FuelSettlementSql.aggregate(FROM, TO, null, null, FuelSettlementSql.COAL);
        assertThat(earth.sql()).contains(" AND " + FuelSettlementSql.IS_EARTH);
        assertThat(coal.sql()).contains(" AND NOT " + FuelSettlementSql.IS_EARTH);
        assertThat(FuelSettlementSql.IS_EARTH).contains("IN ('S', 'D')");
    }

    @Test
    void departmentAndVehicleFiltersAreBoundParameters() {
        var q = FuelSettlementSql.aggregate(FROM, TO, List.of("VT1", "x'; DROP TABLE a;--"), List.of("CAT773E_C"), null);
        assertThat(q.sql()).contains(":deptCodes").contains(":vehicleKeys").doesNotContain("DROP TABLE");
        assertThat(q.params().getValue("deptCodes")).isEqualTo(List.of("VT1", "x'; DROP TABLE a;--"));
        assertThat(q.params().getValue("vehicleKeys")).isEqualTo(List.of("CAT773E_C"));
    }

    @Test
    void shiftVehiclesCountsDistinctDayShiftVehicle() {
        var q = FuelSettlementSql.aggregate(FROM, TO, null, null, null);
        assertThat(q.sql()).contains("COUNT(DISTINCT (pr.production_date, r.shift_id, r.vehicle_id))");
    }

    @Test
    void usesLatestResultPerTripAndSkipsDraftsLikeOtherReports() {
        // cùng tiêu chí Thống kê sản lượng / bảng tính: mỗi chuyến chỉ lấy kết quả tính MỚI NHẤT, bỏ chuyến nháp — không cộng trùng
        var q = FuelSettlementSql.aggregate(FROM, TO, null, null, null);
        assertThat(q.sql()).contains("SELECT DISTINCT ON (transport_trip_id) * FROM production_results")
                .contains("ORDER BY transport_trip_id, calculated_at DESC NULLS LAST, id DESC")
                .contains("t.status <> 'DRAFT'");
    }

    @Test
    void tripFiltersAreBoundParametersOnTheRightColumns() {
        var tf = new FuelSettlementSql.TripFilter(List.of(1L), List.of(2L, 3L), List.of(4L), List.of(5L));
        var q = FuelSettlementSql.aggregate(FROM, TO, null, null, null, tf);
        assertThat(q.sql()).contains("t.excavation_area_id IN (:areaIds)").contains("t.cargo_type_id IN (:cargoIds)")
                .contains("t.loading_point_id IN (:loadingIds)").contains("t.unloading_point_id IN (:unloadingIds)");
        assertThat(q.params().getValue("cargoIds")).isEqualTo(List.of(2L, 3L));
        var none = FuelSettlementSql.aggregate(FROM, TO, null, null, null, FuelSettlementSql.TripFilter.NONE);
        assertThat(none.sql()).doesNotContain(":areaIds").doesNotContain(":cargoIds").doesNotContain(":loadingIds").doesNotContain(":unloadingIds");
    }

    @Test
    void optionsIgnoreFilters() {
        var q = FuelSettlementSql.options(FROM, TO);
        assertThat(q.sql()).doesNotContain(":deptCodes").doesNotContain(":vehicleKeys").doesNotContain("NOT UPPER");
    }
}
