package com.ecotel.thong_ke_cao_son.service.deptentry;

import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.math.BigInteger;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Kiểm tra đầu vào Nhập liệu phân xưởng: chặn payload khổng lồ, khoá lạ, kiểu giá trị lạ (2026-12-09). */
class DeptEntryValidatorTest {

    private static Map<String, Object> map(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) m.put((String) kv[i], kv[i + 1]);
        return m;
    }

    @Test
    void acceptsStringNumberBooleanNullAndKeepsKeyOrder() {
        Map<String, Object> out = DeptEntryValidator.cleanData(map("ten_may", "Máy 01", "so_gio", 7.5, "dat", true, "ghi_chu_2", null, "n", 3));
        assertThat(out).containsOnlyKeys("ten_may", "so_gio", "dat", "ghi_chu_2", "n");
        assertThat(List.copyOf(out.keySet())).containsExactly("ten_may", "so_gio", "dat", "ghi_chu_2", "n");
        assertThat(out.get("so_gio")).isEqualTo(new BigDecimal("7.5"));
        assertThat(out.get("n")).isEqualTo(new BigDecimal("3"));
    }

    @Test
    void nullDataBecomesEmptyMap() {
        assertThat(DeptEntryValidator.cleanData(null)).isEmpty();
    }

    @Test
    void rejectsMoreThan60Keys() {
        Map<String, Object> big = new HashMap<>();
        for (int i = 0; i < 61; i++) big.put("k" + i, "x");
        assertThatThrownBy(() -> DeptEntryValidator.cleanData(big)).isInstanceOf(BadRequestException.class).hasMessageContaining("60");
        Map<String, Object> ok = new HashMap<>();
        for (int i = 0; i < 60; i++) ok.put("k" + i, "x");
        assertThat(DeptEntryValidator.cleanData(ok)).hasSize(60);
    }

    @Test
    void rejectsBadKeys() {
        for (String bad : new String[]{"", "a b", "a-b", "a.b", "tên", "x'; drop table dept_entries;--", "a".repeat(41), "a$b", "a\"b"}) {
            assertThatThrownBy(() -> DeptEntryValidator.cleanData(map(bad, "x")))
                    .as("khoá '%s'", bad).isInstanceOf(BadRequestException.class);
        }
        assertThat(DeptEntryValidator.cleanData(map("a".repeat(40), "x"))).hasSize(1);
        assertThat(DeptEntryValidator.cleanData(map("A_1", "x"))).hasSize(1);
    }

    @Test
    void rejectsSystemColumnNamesAsDataKeys() {
        for (String k : List.of("year", "month", "day", "shift", "note")) {
            assertThatThrownBy(() -> DeptEntryValidator.cleanData(map(k, "x"))).isInstanceOf(BadRequestException.class);
        }
    }

    @Test
    void rejectsNestedValuesAndLongStrings() {
        assertThatThrownBy(() -> DeptEntryValidator.cleanData(map("a", Map.of("x", 1)))).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> DeptEntryValidator.cleanData(map("a", List.of(1, 2)))).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> DeptEntryValidator.cleanData(map("a", "x".repeat(501)))).isInstanceOf(BadRequestException.class);
        assertThat(DeptEntryValidator.cleanData(map("a", "x".repeat(500)))).hasSize(1);
        assertThatThrownBy(() -> DeptEntryValidator.cleanData(map("a", "bad\u0000char"))).isInstanceOf(BadRequestException.class);
    }

    @Test
    void numbersAreCompactBoundedAndFinite() {
        assertThat(DeptEntryValidator.cleanData(map("a", new BigDecimal("12.500")))).containsEntry("a", new BigDecimal("12.5"));
        assertThat(DeptEntryValidator.cleanData(map("a", new BigDecimal("1E+3"))).get("a")).isEqualTo(new BigDecimal("1000"));
        assertThat(((BigDecimal) DeptEntryValidator.cleanData(map("a", 0.1 + 0.2)).get("a")).scale()).isLessThanOrEqualTo(12);
        assertThat(DeptEntryValidator.cleanData(map("a", 0.0)).get("a")).isEqualTo(BigDecimal.ZERO);
        assertThatThrownBy(() -> DeptEntryValidator.cleanData(map("a", Double.NaN))).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> DeptEntryValidator.cleanData(map("a", Double.POSITIVE_INFINITY))).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> DeptEntryValidator.cleanData(map("a", new BigInteger("1" + "0".repeat(30))))).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> DeptEntryValidator.cleanData(map("a", new BigDecimal("1e999999999")))).isInstanceOf(BadRequestException.class);
    }

    @Test
    void dateIsRequiredAndSane() {
        assertThatThrownBy(() -> DeptEntryValidator.requireDate(null)).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> DeptEntryValidator.requireDate(LocalDate.of(1999, 12, 31))).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> DeptEntryValidator.requireDate(LocalDate.of(2101, 1, 1))).isInstanceOf(BadRequestException.class);
        DeptEntryValidator.requireDate(LocalDate.of(2026, 12, 9));
    }

    @Test
    void noteBlankBecomesNullAndLongNoteRejected() {
        assertThat(DeptEntryValidator.cleanNote("  ")).isNull();
        assertThat(DeptEntryValidator.cleanNote(null)).isNull();
        assertThat(DeptEntryValidator.cleanNote("ok")).isEqualTo("ok");
        assertThatThrownBy(() -> DeptEntryValidator.cleanNote("x".repeat(2001))).isInstanceOf(BadRequestException.class);
    }
}
