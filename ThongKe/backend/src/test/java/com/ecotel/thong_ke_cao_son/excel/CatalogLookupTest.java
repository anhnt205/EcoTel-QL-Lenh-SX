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

    @Test
    void khongPhanBietHoaThuongKhiDuyNhat() {
        List<Item> devices = List.of(new Item("S4822", "Scan"), new Item("V04", "Volvo"), new Item("ab", "x"), new Item("AB", "y"));
        Map<String, Item> exact = new java.util.HashMap<>();
        devices.forEach(i -> exact.put(i.code(), i));
        java.util.function.Function<String, Optional<Item>> byCode = c -> Optional.ofNullable(exact.get(c));
        java.util.function.Function<String, List<Item>> loose = c -> devices.stream().filter(i -> i.code().equalsIgnoreCase(c)).toList();
        assertThat(CatalogLookup.byCode("s4822", byCode, loose)).map(Item::code).contains("S4822");
        assertThat(CatalogLookup.byCode(" v04 ", byCode, loose)).map(Item::code).contains("V04");
        assertThat(CatalogLookup.byCode("AB", byCode, loose)).map(Item::code).contains("AB"); // đúng từng chữ thắng
        assertThat(CatalogLookup.byCode("Ab", byCode, loose)).isEmpty(); // hai mục chỉ khác hoa/thường: không đoán
        assertThat(CatalogLookup.byCode("zzz", byCode, loose)).isEmpty();
    }
}
