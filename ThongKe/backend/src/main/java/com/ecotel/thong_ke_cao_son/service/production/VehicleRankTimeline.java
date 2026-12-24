package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.model.Device;
import com.ecotel.thong_ke_cao_son.model.VehicleRank;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Hạng xe THEO NGÀY (danh mục Hạng xe theo thời gian, 2026-12-24): nạp một lần cho cả lượt tính / lượt xem, tra trong bộ nhớ.
 * Ngày không thuộc khoảng nào của xe → Hạng xe đang lưu trên xe (như trước khi có danh mục này).
 */
public final class VehicleRankTimeline {

    public record Span(LocalDate from, LocalDate to, VehicleRank rank) {}

    private static final VehicleRankTimeline EMPTY = new VehicleRankTimeline(Map.of());

    private final Map<Long, List<Span>> byDevice;

    public VehicleRankTimeline(Map<Long, List<Span>> byDevice) {
        this.byDevice = byDevice;
    }

    public static VehicleRankTimeline empty() {
        return EMPTY;
    }

    public static VehicleRankTimeline of(List<Map.Entry<Long, Span>> spans) {
        Map<Long, List<Span>> m = new HashMap<>();
        for (Map.Entry<Long, Span> e : spans) m.computeIfAbsent(e.getKey(), k -> new ArrayList<>()).add(e.getValue());
        return new VehicleRankTimeline(m);
    }

    /** Hạng của xe vào ngày {@code day}; không có khoảng nào chứa ngày đó (hoặc ngày trống) → hạng lưu trên xe. */
    public VehicleRank rankAt(Device vehicle, LocalDate day) {
        if (vehicle == null) return null;
        if (day != null && vehicle.getId() != null) {
            List<Span> spans = byDevice.get(vehicle.getId());
            if (spans != null) {
                for (Span s : spans) {
                    if (!day.isBefore(s.from()) && !day.isAfter(s.to())) return s.rank();
                }
            }
        }
        return vehicle.getVehicleRank();
    }
}
