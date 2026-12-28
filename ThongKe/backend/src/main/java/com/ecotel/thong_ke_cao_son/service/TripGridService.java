package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.response.ExcavationReportResponse;
import com.ecotel.thong_ke_cao_son.dto.response.ExcavationReportTripResponse;
import com.ecotel.thong_ke_cao_son.dto.response.TransportReportResponse;
import com.ecotel.thong_ke_cao_son.dto.response.TransportReportTripResponse;
import com.ecotel.thong_ke_cao_son.enums.Role;
import com.ecotel.thong_ke_cao_son.model.User;
import com.ecotel.thong_ke_cao_son.security.SecurityUtils;
import com.ecotel.thong_ke_cao_son.service.grid.GridEngine;
import com.ecotel.thong_ke_cao_son.service.grid.GridEngine.Request;
import com.ecotel.thong_ke_cao_son.service.grid.GridEngine.Row;
import com.ecotel.thong_ke_cao_son.service.grid.TripGridText;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.*;
import java.util.function.Supplier;

/**
 * Bảng Nhập liệu Vận tải / Khai thác PHÂN TRANG TẠI MÁY CHỦ (2026-12-08, chủ dự án: "Đổi như bảng lệnh. Đảm bảo luôn nhanh" →
 * "Làm ngay"; xem docs/PERFORMANCE_CONVENTIONS.md). Dòng của một khoảng ngày (≤ 93 ngày) + bộ lọc trang + phạm vi đơn vị được
 * dựng MỘT lần rồi giữ trong bộ nhớ đệm tới khi dữ liệu đổi (dùng chung bộ đếm thay đổi với Đối chiếu —
 * {@link ReconciliationRowsCache#version()}); mỗi lần chuyển trang / lọc / sắp chỉ lọc trong bộ nhớ và trả đúng một trang.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class TripGridService {

    private static final int MAX_ENTRIES = 12;

    private final TransportReportService transportReportService;
    private final ExcavationReportService excavationReportService;
    private final ReconciliationRowsCache changeTracker;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private TripOwnership tripOwnership;

    /** Dòng đã dựng của một khoảng: bảng chuyến (+ phiếu gốc theo id). */
    record Built(List<Row> trips, Map<Long, Object> reports, Map<Long, Object> tripOf) {
    }

    private record Entry(long version, Built built) {
    }

    private final Map<String, Entry> cache = new LinkedHashMap<>(16, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<String, Entry> eldest) {
            return size() > MAX_ENTRIES;
        }
    };

    // ═════════════════════════════ VẬN TẢI ═════════════════════════════

    /** Dòng chuyến Vận tải của một khoảng ngày (đã dựng + giữ bộ nhớ đệm) — cho Đối chiếu Vận tải ↔ Sàng tuyển (2026-12-19). */
    /**
     * Phạm vi dữ liệu = của màn ĐỐI CHIẾU (2026-12-22): người của Sàng tuyển không có chuyến Vận tải do mình / đơn vị mình nhập, nên theo phạm vi
     * Vận tải họ thấy 0 chuyến và cả bảng thành "Chỉ có Sàng tuyển". Đối chiếu là so hai bên → dùng phạm vi của chức năng Đối chiếu (cấu hình theo chức vụ).
     */
    public List<Row> transportRows(Request r) {
        return transportBuilt(r, DataScope.RECONCILIATION).trips();
    }

    /** Mã chuyến Vận tải theo ĐÚNG thứ tự bảng đang xem (cùng bộ lọc, sắp xếp) — để tải xuống ra file đúng thứ tự hàng (2026-12-09). */
    public List<Long> transportOrderedTripIds(Request r) {
        return tripIds(GridEngine.order(GridEngine.filter(transportBuilt(r).trips(), r.q(), r.filters(), null), r, GridEngine.TRIPS_DEFAULT));
    }

    /** Như {@link #transportOrderedTripIds} cho bảng Khai thác. */
    public List<Long> miningOrderedTripIds(Request r) {
        return tripIds(GridEngine.order(GridEngine.filter(miningBuilt(r).trips(), r.q(), r.filters(), null), r, GridEngine.TRIPS_DEFAULT));
    }

    private static List<Long> tripIds(List<Row> rows) {
        List<Long> ids = new ArrayList<>(rows.size());
        for (Row row : rows) if (row.tripId() != null) ids.add(row.tripId());
        return ids;
    }

    public GridEngine.Page transportTrips(Request r) {
        Built b = transportBuilt(r);
        List<Row> rows = GridEngine.order(GridEngine.filter(b.trips(), r.q(), r.filters(), null), r, GridEngine.TRIPS_DEFAULT);
        return page(rows, r, b);
    }

    public GridEngine.Page transportFuel(Request r) {
        Built b = transportBuilt(r);
        List<Row> fuel = transportFuelRows(b, r.q());
        List<Row> rows = GridEngine.order(GridEngine.filter(fuel, null, r.filters(), null), r, GridEngine.FUEL_DEFAULT);
        return page(rows, r, b);
    }

    public GridEngine.Values transportValues(Request r, boolean fuelTable) {
        Built b = transportBuilt(r);
        if (!fuelTable) return GridEngine.values(b.trips(), r, r.column());
        // bảng nhiên liệu: từ khoá lọc CHUYẾN trước khi gom (như cũ), bộ lọc ⋮ là của bảng nhiên liệu
        Request noQ = new Request(r.fromDate(), r.toDate(), r.shiftIds(), r.deviceIds(), r.receivingLocationIds(), r.excavationFloors(),
                null, r.filters(), r.sortCol(), r.sortDesc(), r.pageFiltered(), r.page(), r.size(), r.column());
        return GridEngine.values(transportFuelRows(b, r.q()), noQ, r.column());
    }

    /**
     * Bảng nhiên liệu = MỘT dòng / (tháng, ngày, ca, số xe) lấy từ chuyến ĐẦU TIÊN theo thứ tự bảng chuyến chưa lọc — giữ đúng cách
     * gom cũ ở TransportEntryPage (fuelRows). Từ khoá tìm kiếm lọc chuyến trước khi gom.
     */
    List<Row> transportFuelRows(Built b, String q) {
        List<Row> trips = new ArrayList<>(GridEngine.filter(b.trips(), q, null, null));
        trips.sort(GridEngine.TRIPS_DEFAULT);
        Map<String, Row> first = new LinkedHashMap<>();
        for (Row t : trips) {
            String key = t.cells().get("month") + "_" + t.cells().get("day") + "_" + t.cells().get("shift") + "_" + t.cells().get("vehicleNo");
            if (first.containsKey(key)) continue;
            TransportReportResponse rep = (TransportReportResponse) b.reports().get(t.reportId());
            // ca đã xoá số nhiên liệu (chỉ còn chuyến) không còn dòng ở Bảng báo nhiên liệu (2026-12-22)
            if (rep.getFuelBeginning() == null && rep.getFuelEnding() == null && rep.getFuelReceived() == null && rep.getFuelUsed() == null) continue;
            TransportReportTripResponse trip = (TransportReportTripResponse) b.tripOf().get(t.tripId());
            Map<String, String> cells = TripGridText.transportFuelCells(rep, trip);
            first.put(key, new Row("fuel_" + t.reportId(), t.reportId(), null, t.dayKey(), TripGridText.shiftKey(cells.get("shift")),
                    t.entryKey(), cells, "", t.creatorId()));
        }
        return new ArrayList<>(first.values());
    }

    private Built transportBuilt(Request r) {
        return transportBuilt(r, DataScope.TRANSPORT);
    }

    /**
     * MỌI chuyến Vận tải của khoảng ngày, không theo Phạm vi dữ liệu (2026-12-23, chủ dự án: "dữ liệu của vận tải phải đổ vào cả 2 tab vì vận tải phải
     * so với 2 bên kia") — CHỈ để Đối chiếu Vận tải ↔ Sàng tuyển ghép theo ngày + ca + xe; nơi gọi tự giới hạn những dòng đưa ra màn hình.
     */
    public List<Row> transportRowsUnscoped(Request r) {
        return transportBuilt(r, DataScope.RECONCILIATION, new DataScope(DataScope.Level.ALL, null, null), "ALL").trips();
    }

    private Built transportBuilt(Request r, String scopeResource) {
        return transportBuilt(r, scopeResource, null, scope(scopeResource));
    }

    private Built transportBuilt(Request r, String scopeResource, DataScope fixedScope, String scopeKey) {
        DateRangeGuard.requireOrdered(r.fromDate(), r.toDate());
        String key = "VT|" + (com.ecotel.thong_ke_cao_son.security.TransportChannel.outsourced() ? "X|" : "") + r.fromDate() + "|" + r.toDate() + "|" + ids(r.shiftIds()) + "|" + ids(r.deviceIds()) + "|" + scopeKey;
        return cached(key, () -> {
            long t0 = System.nanoTime();
            List<Row> rows = new ArrayList<>();
            Map<Long, Object> reports = new HashMap<>();
            Map<Long, Object> tripOf = new HashMap<>();
            for (TransportReportService.GridSource src : transportReportService.gridSource(r.fromDate(), r.toDate(), r.shiftIds(), r.deviceIds(),
                    fixedScope != null ? fixedScope : DataScope.of(scopeResource))) {
                TransportReportResponse rep = src.report();
                reports.put(rep.getId(), rep);
                if (rep.getTrips() == null) continue;
                for (TransportReportTripResponse t : rep.getTrips()) {
                    if (t.getId() == null) continue;
                    tripOf.put(t.getId(), t);
                    Map<String, String> cells = TripGridText.transportTripCells(rep, t);
                    String search = TripGridText.transportSearch(cells, TripGridText.transportFuelCells(rep, t), rep);
                    rows.add(new Row("trip_" + t.getId(), rep.getId(), t.getId(), TripGridText.dayKey(rep.getReportDate()),
                            TripGridText.shiftKey(cells.get("shift")), t.getId(), cells, search, src.creatorByTrip().get(t.getId())));
                }
            }
            log.info("Nhập liệu VT: dựng {} chuyến ({} – {}) trong {} ms", rows.size(), r.fromDate(), r.toDate(), (System.nanoTime() - t0) / 1_000_000);
            return new Built(rows, reports, tripOf);
        });
    }

    // ═════════════════════════════ KHAI THÁC ═════════════════════════════

    public GridEngine.Page miningTrips(Request r) {
        Built b = miningBuilt(r);
        List<Row> rows = GridEngine.order(GridEngine.filter(b.trips(), r.q(), r.filters(), null), r, GridEngine.TRIPS_DEFAULT);
        return page(rows, r, b);
    }

    public GridEngine.Values miningValues(Request r) {
        return GridEngine.values(miningBuilt(r).trips(), r, r.column());
    }

    private Built miningBuilt(Request r) {
        DateRangeGuard.requireOrdered(r.fromDate(), r.toDate());
        String key = "KT|" + r.fromDate() + "|" + r.toDate() + "|" + ids(r.shiftIds()) + "|" + ids(r.deviceIds()) + "|"
                + ids(r.receivingLocationIds()) + "|" + (r.excavationFloors() == null ? "*" : new TreeSet<>(r.excavationFloors())) + "|" + scope(DataScope.EXCAVATION);
        return cached(key, () -> {
            long t0 = System.nanoTime();
            List<Row> rows = new ArrayList<>();
            Map<Long, Object> reports = new HashMap<>();
            for (ExcavationReportService.GridSource src : excavationReportService.gridSource(r.fromDate(), r.toDate(), r.shiftIds(),
                    r.deviceIds(), r.receivingLocationIds(), r.excavationFloors())) {
                ExcavationReportResponse rep = src.report();
                reports.put(rep.getId(), rep);
                if (rep.getTrips() == null) continue;
                for (ExcavationReportTripResponse t : rep.getTrips()) {
                    if (t.getId() == null) continue;
                    Map<String, String> cells = TripGridText.miningTripCells(rep, t);
                    rows.add(new Row("trip_" + t.getId(), rep.getId(), t.getId(), TripGridText.dayKey(rep.getReportDate()),
                            TripGridText.shiftKey(cells.get("shift")), t.getId(), cells, TripGridText.miningSearch(cells, rep),
                            src.creatorByTrip().get(t.getId())));
                }
            }
            log.info("Nhập liệu KT: dựng {} chuyến ({} – {}) trong {} ms", rows.size(), r.fromDate(), r.toDate(), (System.nanoTime() - t0) / 1_000_000);
            return new Built(rows, reports, Map.of());
        });
    }

    // ═════════════════════════════ chung ═════════════════════════════

    private GridEngine.Page page(List<Row> rows, Request r, Built b) {
        User me = tripOwnership != null ? tripOwnership.currentUser() : null;
        List<GridEngine.RowOut> out = new ArrayList<>();
        LinkedHashMap<Long, Object> reps = new LinkedHashMap<>();
        for (Row row : GridEngine.slice(rows, r)) {
            out.add(new GridEngine.RowOut(row.id(), row.reportId(), row.tripId(), canModify(row.creatorId(), me), row.cells()));
            if (row.reportId() != null) reps.putIfAbsent(row.reportId(), b.reports().get(row.reportId()));
        }
        return new GridEngine.Page(out, new ArrayList<>(reps.values()), rows.size(), r.pageOr0(), r.sizeOrDefault());
    }

    /** Như TripOwnership.canModify: chuyến cũ chưa ghi người nhập / ADMIN / chính người nhập. */
    static boolean canModify(Long creatorId, User me) {
        if (creatorId == null) return true;
        if (me == null) return false;
        if (me.getRole() == Role.ADMIN) return true;
        return Objects.equals(me.getId(), creatorId);
    }

    private Built cached(String key, Supplier<Built> build) {
        long v = changeTracker.version();
        synchronized (cache) {
            Entry e = cache.get(key);
            if (e != null && e.version() == v) return e.built();
        }
        Built b = build.get();
        synchronized (cache) {
            if (changeTracker.version() == v) cache.put(key, new Entry(v, b));
        }
        return b;
    }

    /** Khoá cache theo Phạm vi dữ liệu của người xem (2026-12-08): người cùng khoá thấy đúng cùng tập chuyến. */
    private static String scope(String resource) {
        return DataScope.of(resource, SecurityUtils.currentUser()).key();
    }

    private static String ids(List<Long> ids) {
        return ids == null || ids.isEmpty() ? "*" : new TreeSet<>(ids).toString();
    }
}
