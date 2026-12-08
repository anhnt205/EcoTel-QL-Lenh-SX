package com.ecotel.thong_ke_cao_son.excel;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;

/** 2026-12-08: nhập Excel tra danh mục theo MÃ; tên chỉ khi duy nhất (hai mục trùng tên → không đoán). */
class CatalogLookupTest {

    record Item(String code, String name) {}

    private static final List<Item> ITEMS = List.of(
            new Item("SPNT_UOT.VIA", "Đất đá lẫn than vỉa"),
            new Item("ĐĐLT.VIA", "Đất đá lẫn than vỉa"),
            new Item("DAT", "Đất"));

    private static Optional<Item> find(String v) {
        Map<String, Item> byCode = new java.util.HashMap<>();
        ITEMS.forEach(i -> byCode.put(i.code(), i));
        return CatalogLookup.byCodeThenName(v, c -> Optional.ofNullable(byCode.get(c)),
                n -> ITEMS.stream().filter(i -> i.name().equals(n)).toList());
    }

    @Test
    void maTruocTenSauChiKhiDuyNhat() {
        assertThat(find("ĐĐLT.VIA")).map(Item::code).contains("ĐĐLT.VIA");
        assertThat(find(" DAT ")).map(Item::code).contains("DAT");
        assertThat(find("Đất")).map(Item::code).contains("DAT");
        assertThat(find("Đất đá lẫn than vỉa")).isEmpty();
        assertThat(find("")).isEmpty();
    }
}
