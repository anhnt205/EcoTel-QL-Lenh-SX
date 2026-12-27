package com.ecotel.thong_ke_cao_son.controller;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertTrue;

/** Mỗi tab lọc nhanh (QuickProductionView, khoá "quick-<side>-pivot|trips") phải được khai, nếu không thứ tự cột không lưu được. */
class UserUiLayoutKeysTest {

    @Test
    void everyQuickViewSideHasItsLayoutKeys() {
        for (String side : new String[] {"transport", "mining", "sangTuyen", "transportFuel", "miningFuel"}) {
            for (String table : new String[] {"pivot", "trips"}) {
                String key = "quick-" + side + "-" + table;
                assertTrue(UserUiLayoutController.KEYS.containsKey(key), key);
            }
        }
    }
}
