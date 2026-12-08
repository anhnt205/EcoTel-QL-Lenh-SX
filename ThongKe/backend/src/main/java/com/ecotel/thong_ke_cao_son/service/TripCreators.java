package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.model.User;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.function.Supplier;

/**
 * "Người nhập" khi sửa cả phiếu (2026-12-09). Sửa phiếu = thay toàn bộ chuyến và form không gửi mã chuyến, nên trước đây mọi
 * chuyến bị gán cho người nhập ĐẦU TIÊN — quản trị sửa phiếu có chuyến của nhiều người thì người khác mất quyền sửa chuyến mình.
 * Phiếu chỉ có một người nhập: giữ như cũ. Nhiều người: ghép chuyến mới với chuyến cũ theo nội dung, rồi theo vị trí; chuyến
 * thêm mới hẳn thuộc người đang sửa.
 */
final class TripCreators {

    private TripCreators() {
    }

    /** Một chuyến (cũ hoặc mới): các danh mục nhận dạng + số chuyến. */
    record Key(List<Object> identity, Integer count) {
    }

    static List<User> keep(List<Key> oldKeys, List<User> oldCreators, List<Key> newKeys, Supplier<User> me) {
        List<User> out = new ArrayList<>(newKeys.size());
        long distinct = oldCreators.stream().map(u -> u == null ? null : u.getId()).distinct().count();
        if (distinct <= 1) {
            User only = oldCreators.isEmpty() ? null : oldCreators.get(0);
            newKeys.forEach(k -> out.add(only));
            return out;
        }
        int[] from = new int[newKeys.size()];
        java.util.Arrays.fill(from, -1);
        boolean[] used = new boolean[oldKeys.size()];
        // 1) trùng hẳn nội dung, 2) trùng danh mục nhưng đổi số chuyến
        for (boolean withCount : new boolean[]{true, false}) {
            for (int n = 0; n < newKeys.size(); n++) {
                for (int o = 0; from[n] < 0 && o < oldKeys.size(); o++) {
                    if (!used[o] && oldKeys.get(o).identity().equals(newKeys.get(n).identity())
                            && (!withCount || Objects.equals(oldKeys.get(o).count(), newKeys.get(n).count()))) {
                        from[n] = o;
                        used[o] = true;
                    }
                }
            }
        }
        // 3) cùng vị trí trên phiếu (đổi cả danh mục)
        for (int n = 0; n < newKeys.size(); n++) {
            if (from[n] < 0 && n < oldKeys.size() && !used[n]) {
                from[n] = n;
                used[n] = true;
            }
        }
        User current = null;
        for (int n = 0; n < newKeys.size(); n++) {
            if (from[n] >= 0) {
                out.add(oldCreators.get(from[n]));
            } else {
                if (current == null) current = me.get();
                out.add(current);
            }
        }
        return out;
    }
}
