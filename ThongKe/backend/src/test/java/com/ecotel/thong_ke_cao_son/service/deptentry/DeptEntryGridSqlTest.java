package com.ecotel.thong_ke_cao_son.service.deptentry;

import com.ecotel.thong_ke_cao_son.enums.DeptEntryKind;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.service.grid.GridEngine.Request;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Dựng SQL: chặn khoảng ngày rộng, chống chèn SQL qua tên cột, thứ tự mặc định / đang lọc, escape tìm kiếm. */
class DeptEntryGridSqlTest {

    private static final LocalDate FROM = LocalDate.of(2026, 12, 1);
    private static final LocalDate TO = LocalDate.of(2026, 12, 31);

    private static Request req(String q, Map<String, List<String>> filters, String sortCol, Boolean desc, Boolean pageFiltered, int page, int size) {
        return new Request(FROM, TO, null, null, null, null, q, filters, sortCol, desc, pageFiltered, page, size, null);
    }

    private static Request plain() {
        return req(null, null, null, null, null, 0, 15);
    }

    @Test
    void rangeIsBoundedAndRequired() {
        Request wide = new Request(LocalDate.of(2026, 1, 1), LocalDate.of(2026, 12, 31), null, null, null, null, null, null, null, null, null, 0, 15, null);
        // 2026-12-10 (chủ dự án: "để ô lọc thời gian mặc định mà hiển thị hết ra"): khoảng rộng KHÔNG còn bị chặn; vẫn bắt buộc có ngày và đúng thứ tự
        assertThat(DeptEntryGridSql.count(DeptEntryKind.KHOAN, wide).sql()).contains("e.kind = :kind");
        Request reversed = new Request(LocalDate.of(2026, 12, 2), LocalDate.of(2026, 12, 1), null, null, null, null, null, null, null, null, null, 0, 15, null);
        assertThatThrownBy(() -> DeptEntryGridSql.count(DeptEntryKind.KHOAN, reversed)).isInstanceOf(BadRequestException.class);
        Request noDates = new Request(null, null, null, null, null, null, null, null, null, null, null, 0, 15, null);
        assertThatThrownBy(() -> DeptEntryGridSql.page(DeptEntryKind.KHOAN, noDates)).isInstanceOf(BadRequestException.class);
        Request exactly93 = new Request(LocalDate.of(2026, 1, 1), LocalDate.of(2026, 1, 1).plusDays(92), null, null, null, null, null, null, null, null, null, 0, 15, null);
        assertThat(DeptEntryGridSql.count(DeptEntryKind.KHOAN, exactly93).sql()).contains("e.kind = :kind");
    }

    @Test
    void alwaysScopedByKindAndDateRange() {
        var q = DeptEntryGridSql.page(DeptEntryKind.CO_KHI, plain());
        assertThat(q.sql()).contains("e.kind = :kind AND e.report_date BETWEEN :fromDate AND :toDate");
        assertThat(q.params().getValue("kind")).isEqualTo("CO_KHI");
        assertThat(q.params().getValue("limit")).isEqualTo(15);
        assertThat(q.params().getValue("offset")).isEqualTo(0L);
        var p3 = DeptEntryGridSql.page(DeptEntryKind.KHOAN, req(null, null, null, null, null, 3, 50));
        assertThat(p3.params().getValue("offset")).isEqualTo(150L);
    }

    @Test
    void defaultOrderNewestFirst_filteredOrderOldestFirst() {
        assertThat(DeptEntryGridSql.page(DeptEntryKind.CO_KHI, plain()).sql()).contains("ORDER BY e.report_date DESC, e.id DESC");
        assertThat(DeptEntryGridSql.page(DeptEntryKind.CO_KHI, req(null, null, null, null, true, 0, 15)).sql())
                .contains("ORDER BY e.report_date ASC, s.name ASC NULLS LAST, e.id ASC");
        assertThat(DeptEntryGridSql.page(DeptEntryKind.CO_KHI, req("abc", null, null, null, null, 0, 15)).sql())
                .contains("ORDER BY e.report_date ASC");
        assertThat(DeptEntryGridSql.page(DeptEntryKind.CO_KHI, req(null, Map.of("a", List.of("x")), null, null, null, 0, 15)).sql())
                .contains("ORDER BY e.report_date ASC");
    }

    @Test
    void sortByColumnThenDefaultOrderAsTieBreak() {
        assertThat(DeptEntryGridSql.page(DeptEntryKind.CO_KHI, req(null, null, "day", true, null, 0, 15)).sql())
                .contains("ORDER BY EXTRACT(DAY FROM e.report_date) DESC, e.report_date DESC, e.id DESC");
        assertThat(DeptEntryGridSql.page(DeptEntryKind.CO_KHI, req(null, null, "shift", false, null, 0, 15)).sql())
                .contains("ORDER BY s.name ASC NULLS LAST, e.report_date DESC");
        var byKey = DeptEntryGridSql.page(DeptEntryKind.CO_KHI, req(null, null, "so_gio", false, null, 0, 15));
        assertThat(byKey.sql()).contains("IS NULL) ASC").contains("~ '^-?[0-9]{1,15}");
        assertThat(byKey.params().getValue("sk0")).isEqualTo("so_gio");
    }

    @Test
    void drillingSheetKeepsMachineOrderInsideShift() {
        assertThat(DeptEntryGridSql.page(DeptEntryKind.KHOAN, plain()).sql())
                .contains("ORDER BY e.report_date DESC, s.name ASC NULLS LAST, (CASE WHEN e.data ->> 'sheetOrder'")
                .contains("END) ASC NULLS LAST, e.id ASC");
        assertThat(DeptEntryGridSql.page(DeptEntryKind.KHOAN, req("abc", null, null, null, null, 0, 15)).sql())
                .contains("ORDER BY e.report_date ASC, s.name ASC NULLS LAST, (CASE WHEN e.data ->> 'sheetOrder'");
    }

    @Test
    void columnNamesNeverEnterSqlText() {
        String evil = "x') OR 1=1; DROP TABLE dept_entries;--";
        for (String bad : new String[]{evil, "a b", "a-b", "tên", "a".repeat(41)}) {
            assertThatThrownBy(() -> DeptEntryGridSql.page(DeptEntryKind.KHOAN, req(null, null, bad, null, null, 0, 15)))
                    .as("sortCol '%s'", bad).isInstanceOf(BadRequestException.class);
            assertThatThrownBy(() -> DeptEntryGridSql.page(DeptEntryKind.KHOAN, req(null, Map.of(bad, List.of("1")), null, null, null, 0, 15)))
                    .as("filter '%s'", bad).isInstanceOf(BadRequestException.class);
            assertThatThrownBy(() -> DeptEntryGridSql.values(DeptEntryKind.KHOAN, plain(), bad)).as("values '%s'", bad).isInstanceOf(BadRequestException.class);
        }
        // khoá hợp lệ: chỉ nằm trong tham số, không nằm trong câu SQL
        var q = DeptEntryGridSql.page(DeptEntryKind.KHOAN, req(null, Map.of("ten_may_xuc", List.of("V1")), "so_gio", null, null, 0, 15));
        assertThat(q.sql()).doesNotContain("ten_may_xuc").doesNotContain("so_gio");
        assertThat(q.params().getValue("fk0")).isEqualTo("ten_may_xuc");
        // giá trị lọc cũng chỉ là tham số
        var v = DeptEntryGridSql.page(DeptEntryKind.KHOAN, req(null, Map.of("a", List.of("'; DROP TABLE x;--")), null, null, null, 0, 15));
        assertThat(v.sql()).doesNotContain("DROP");
    }

    @Test
    void systemColumnFiltersUseColumnExpressionsNotJson() {
        Map<String, List<String>> f = new LinkedHashMap<>();
        f.put("year", List.of("2026"));
        f.put("shift", List.of("1", "2"));
        f.put("note", List.of(""));
        var q = DeptEntryGridSql.count(DeptEntryKind.SANG_TUYEN, req(null, f, null, null, null, 0, 15));
        assertThat(q.sql()).contains("EXTRACT(YEAR FROM e.report_date)").contains("COALESCE(CAST(s.name AS text), '') IN (:fv1)")
                .contains("COALESCE(e.note, '') IN (:fv2)");
        assertThat(q.params().hasValue("fk0")).isFalse();
    }

    @Test
    void emptyFilterListMatchesNothingAndNullListIsIgnored() {
        Map<String, List<String>> f = new LinkedHashMap<>();
        f.put("a", List.of());
        f.put("b", null);
        assertThat(DeptEntryGridSql.count(DeptEntryKind.KHOAN, req(null, f, null, null, null, 0, 15)).sql()).contains("AND 1 = 0");
    }

    @Test
    void dateColumnListsFullDaysWithoutDataKey() {
        // 2026-12-16 (Khoan "Sản lượng ngày": "hiện theo danh sách Năm/Tháng/Ngày") — ngày yyyy-MM-dd tính từ report_date, không đọc data
        var q = DeptEntryGridSql.values(DeptEntryKind.KHOAN, plain(), "date");
        assertThat(q.sql()).contains("TO_CHAR(e.report_date, 'YYYY-MM-DD') AS v");
        assertThat(q.params().hasValue("vk")).isFalse();
    }

    @Test
    void dateEnteredByPairsDayWithCreator() {
        // 2026-12-24 (chủ dự án: "hiển thị người nhập cho tôi") — danh sách ngày Khoan có cột Người nhập: mỗi cặp ngày | người nhập một giá trị
        var q = DeptEntryGridSql.values(DeptEntryKind.KHOAN, plain(), "dateEnteredBy");
        assertThat(q.sql()).contains("TO_CHAR(e.report_date, 'YYYY-MM-DD') || '|' || COALESCE(e.created_by_name, '') AS v");
        assertThat(q.params().hasValue("vk")).isFalse();
    }

    @Test
    void valuesQueryIgnoresOwnColumnFilterButKeepsOthers() {
        Map<String, List<String>> f = new LinkedHashMap<>();
        f.put("a", List.of("1"));
        f.put("b", List.of("2"));
        var q = DeptEntryGridSql.values(DeptEntryKind.KHOAN, req(null, f, null, null, null, 0, 15), "a");
        assertThat(q.params().getValue("fk0")).isEqualTo("b");
        assertThat(q.params().getValue("vk")).isEqualTo("a");
        assertThat(q.sql()).contains("GROUP BY v ORDER BY v LIMIT " + (DeptEntryGridSql.MAX_VALUES + 1));
        assertThatThrownBy(() -> DeptEntryGridSql.values(DeptEntryKind.KHOAN, plain(), " ")).isInstanceOf(BadRequestException.class);
    }

    @Test
    void searchEscapesLikeWildcards() {
        assertThat(DeptEntryGridSql.likePattern("50%_a\\b")).isEqualTo("%50\\%\\_a\\\\b%");
        var q = DeptEntryGridSql.count(DeptEntryKind.KHOAN, req("50%", null, null, null, null, 0, 15));
        assertThat(q.params().getValue("q")).isEqualTo("%50\\%%");
        assertThat(q.sql()).contains("ILIKE :q ESCAPE").contains("jsonb_each(e.data)");
        assertThat(DeptEntryGridSql.count(DeptEntryKind.KHOAN, req("   ", null, null, null, null, 0, 15)).sql()).doesNotContain("ILIKE");
    }

    @Test
    void shiftIdsFilter() {
        Request r = new Request(FROM, TO, List.of(1L, 2L), null, null, null, null, null, null, null, null, 0, 15, null);
        var q = DeptEntryGridSql.count(DeptEntryKind.KHOAN, r);
        assertThat(q.sql()).contains("e.shift_id IN (:shiftIds)");
    }

    @Test
    void hugePageIndexAndOversizedFiltersRejected() {
        assertThatThrownBy(() -> DeptEntryGridSql.page(DeptEntryKind.KHOAN, req(null, null, null, null, null, 1_000_000, 500))).isInstanceOf(BadRequestException.class);
        Map<String, List<String>> many = new LinkedHashMap<>();
        for (int i = 0; i < 61; i++) many.put("c" + i, List.of("1"));
        assertThatThrownBy(() -> DeptEntryGridSql.count(DeptEntryKind.KHOAN, req(null, many, null, null, null, 0, 15))).isInstanceOf(BadRequestException.class);
    }
}
