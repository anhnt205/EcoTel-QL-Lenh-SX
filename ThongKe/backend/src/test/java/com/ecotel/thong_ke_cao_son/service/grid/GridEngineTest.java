package com.ecotel.thong_ke_cao_son.service.grid;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** Phân trang / lọc / sắp tại máy chủ cho bảng Nhập liệu (2026-12-08, "Đổi như bảng lệnh … Làm ngay"). */
class GridEngineTest {

    private static GridEngine.Row row(String id, int day, int shift, long entry, String vehicle, String tripCount) {
        Map<String, String> cells = Map.of("vehicleNo", vehicle, "tripCount", tripCount, "day", String.valueOf(day % 100));
        return new GridEngine.Row(id, 1L, entry, day, shift, entry, cells, (vehicle + " | " + tripCount).toLowerCase(), null);
    }

    private static GridEngine.Request req(String q, Map<String, List<String>> filters, String sortCol, Boolean desc, int page, int size) {
        return new GridEngine.Request(LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 31), null, null, null, null,
                q, filters, sortCol, desc, null, page, size, null);
    }

    private final List<GridEngine.Row> rows = List.of(
            row("a", 20261201, 1, 10, "912", "11"),
            row("b", 20261203, 2, 11, "913", "2"),
            row("c", 20261203, 1, 12, "912", "10"),
            row("d", 20261202, 3, 13, "914", "1"));

    @Test
    void numberTextLikeVietnameseLocale() {
        assertThat(TripGridText.num(1234.5)).isEqualTo("1.234,5");
        assertThat(TripGridText.num(0.1 + 0.2)).isEqualTo("0,3");
        assertThat(TripGridText.num(new BigDecimal("1.23456789"), 6)).isEqualTo("1,234568");
        assertThat(TripGridText.num(new BigDecimal("2.0000"), 4)).isEqualTo("2");
        assertThat(TripGridText.num(1234567)).isEqualTo("1.234.567");
        assertThat(TripGridText.num(null)).isEmpty();
        assertThat(TripGridText.num(0.0005)).isEqualTo("0,001"); // làm tròn nửa lên như Intl
    }

    @Test
    void defaultOrderNewestDayFirstThenEntryOrder_filteredOrderOldestFirst() {
        var r = req(null, null, null, null, 0, 15);
        assertThat(GridEngine.order(rows, r, GridEngine.TRIPS_DEFAULT)).extracting(GridEngine.Row::id).containsExactly("b", "c", "d", "a");
        var filtered = req("91", null, null, null, 0, 15);
        assertThat(GridEngine.order(rows, filtered, GridEngine.TRIPS_DEFAULT)).extracting(GridEngine.Row::id).containsExactly("a", "d", "c", "b");
    }

    @Test
    void columnFilterKeywordAndPaging() {
        var r = req("912", Map.of("tripCount", List.of("10")), null, null, 0, 15);
        assertThat(GridEngine.filter(rows, r.q(), r.filters(), null)).extracting(GridEngine.Row::id).containsExactly("c");
        var p = req(null, null, null, null, 1, 3);
        assertThat(GridEngine.slice(GridEngine.order(rows, p, GridEngine.TRIPS_DEFAULT), p)).extracting(GridEngine.Row::id).containsExactly("a");
    }

    @Test
    void sortByColumnComparesNumbersAsNumbers() {
        var r = req(null, null, "tripCount", false, 0, 15);
        assertThat(GridEngine.order(rows, r, GridEngine.TRIPS_DEFAULT)).extracting(g -> g.cells().get("tripCount"))
                .containsExactly("1", "2", "10", "11");
        assertThat(GridEngine.naturalCompare("1.234,5", "999")).isPositive();
        assertThat(GridEngine.naturalCompare("Ca 2", "Ca 10")).isNegative();
    }

    @Test
    void columnValuesIgnoreOwnFilterButRespectOthers() {
        var r = req(null, Map.of("vehicleNo", List.of("912"), "tripCount", List.of("11")), null, null, 0, 15);
        assertThat(GridEngine.values(rows, r, "tripCount").values()).containsExactly("10", "11");
        assertThat(GridEngine.values(rows, r, "vehicleNo").values()).containsExactly("912");
    }

    @Test
    void shiftKeyAndEnteredBy() {
        assertThat(TripGridText.shiftKey("Ca 2")).isEqualTo(2);
        assertThat(TripGridText.shiftKey("")).isEqualTo(99);
        assertThat(TripGridText.enteredBy("1234", "Nguyễn A")).isEqualTo("1234 - Nguyễn A");
        assertThat(TripGridText.enteredBy(null, " B ")).isEqualTo("B");
    }
}
