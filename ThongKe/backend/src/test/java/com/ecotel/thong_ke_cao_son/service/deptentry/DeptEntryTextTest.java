package com.ecotel.thong_ke_cao_son.service.deptentry;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** Ánh xạ dòng → chữ hiển thị các cột (cells) của bảng Nhập liệu phân xưởng. */
class DeptEntryTextTest {

    @Test
    void cellsHaveSystemColumnsThenDataKeys() {
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("ten_may", "Máy 01");
        data.put("so_gio", new BigDecimal("7.50"));
        data.put("dat", true);
        data.put("hong", false);
        data.put("trong", null);
        Map<String, String> c = DeptEntryText.cells(LocalDate.of(2026, 12, 9), 2, "ghi chú", data);
        assertThat(List.copyOf(c.keySet())).containsExactly("year", "month", "day", "shift", "note", "ten_may", "so_gio", "dat", "hong", "trong");
        assertThat(c).containsEntry("year", "2026").containsEntry("month", "12").containsEntry("day", "9")
                .containsEntry("shift", "2").containsEntry("note", "ghi chú")
                .containsEntry("ten_may", "Máy 01").containsEntry("so_gio", "7.5")
                .containsEntry("dat", "Có").containsEntry("hong", "").containsEntry("trong", "");
    }

    @Test
    void missingShiftAndNoteGiveEmptyText() {
        Map<String, String> c = DeptEntryText.cells(LocalDate.of(2026, 1, 31), null, null, null);
        assertThat(c).containsEntry("shift", "").containsEntry("note", "").containsEntry("day", "31").containsEntry("month", "1");
    }

    @Test
    void numbersAreCompactAndNeverScientific() {
        assertThat(DeptEntryText.cell(new BigDecimal("1000"))).isEqualTo("1000");
        assertThat(DeptEntryText.cell(new BigDecimal("1E+3"))).isEqualTo("1000");
        assertThat(DeptEntryText.cell(new BigDecimal("0.0"))).isEqualTo("0");
        assertThat(DeptEntryText.cell(new BigDecimal("-2.50"))).isEqualTo("-2.5");
        assertThat(DeptEntryText.cell(12.0)).isEqualTo("12");
        assertThat(DeptEntryText.cell(3)).isEqualTo("3");
    }

    @Test
    void parseDataReadsJsonbTextWithCompactNumbers() {
        Map<String, Object> d = DeptEntryText.parseData("{\"a\": \"x\", \"b\": 12.50, \"c\": 3, \"d\": true, \"e\": null, \"f\": 1e3}");
        assertThat(d.get("a")).isEqualTo("x");
        assertThat(d.get("b")).isEqualTo(new BigDecimal("12.5"));
        assertThat(DeptEntryText.cell(d.get("c"))).isEqualTo("3");
        assertThat(d.get("d")).isEqualTo(true);
        assertThat(d).containsKey("e");
        assertThat(DeptEntryText.cell(d.get("f"))).isEqualTo("1000");
        assertThat(DeptEntryText.parseData(null)).isEmpty();
        assertThat(DeptEntryText.parseData("{}")).isEmpty();
        assertThat(DeptEntryText.parseData("not json")).isEmpty();
    }
}
