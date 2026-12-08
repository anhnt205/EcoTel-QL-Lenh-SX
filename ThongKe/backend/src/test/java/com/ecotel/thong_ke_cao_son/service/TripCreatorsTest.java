package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.model.User;
import org.junit.jupiter.api.Test;

import java.util.Arrays;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** 2026-12-09: sửa cả phiếu không được gán hết chuyến cho người nhập đầu tiên. */
class TripCreatorsTest {

    private static User user(long id) {
        User u = new User();
        u.setId(id);
        return u;
    }

    private static TripCreators.Key key(long cargo, int count) {
        return new TripCreators.Key(Arrays.asList(1L, 2L, null, cargo), count);
    }

    private static List<Long> ids(List<User> users) {
        return users.stream().map(u -> u == null ? null : u.getId()).toList();
    }

    @Test
    void mixedCreatorsFollowTheirOwnTripEvenWhenReorderedOrEdited() {
        List<User> old = List.of(user(10), user(20));
        List<TripCreators.Key> before = List.of(key(100, 4), key(200, 5));

        // đảo thứ tự + sửa số chuyến + thêm một chuyến mới
        List<User> out = TripCreators.keep(before, old, List.of(key(200, 7), key(100, 4), key(300, 1)), () -> user(99));

        assertEquals(List.of(20L, 10L, 99L), ids(out));
    }

    @Test
    void singleCreatorKeptForEveryTripAsBefore() {
        User only = user(10);
        List<User> out = TripCreators.keep(List.of(key(100, 4)), List.of(only), List.of(key(100, 4), key(300, 1)),
                () -> user(99));
        assertEquals(List.of(10L, 10L), ids(out));

        // chuyến cũ chưa ghi người nhập vẫn để trống
        List<User> none = TripCreators.keep(List.of(key(100, 4)), Arrays.asList((User) null), List.of(key(100, 4)),
                () -> user(99));
        assertEquals(Arrays.asList((Long) null), ids(none));
    }
}
