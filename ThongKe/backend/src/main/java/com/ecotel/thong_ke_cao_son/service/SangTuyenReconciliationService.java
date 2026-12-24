package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.enums.DeptEntryKind;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.repository.DeptEntryGridRepository;
import com.ecotel.thong_ke_cao_son.service.deptentry.DeptEntryText;
import com.ecotel.thong_ke_cao_son.service.grid.GridEngine;
import com.ecotel.thong_ke_cao_son.service.grid.GridEngine.Request;
import com.ecotel.thong_ke_cao_son.service.grid.GridEngine.Row;
import com.ecotel.thong_ke_cao_son.service.grid.TripGridText;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.text.Normalizer;
import java.util.*;

/**
 * ĐỐI CHIẾU Vận tải ↔ Sàng tuyển tiêu thụ (2026-12-19, chủ dự án: "đối chiếu Vận tải với cả Sàng tuyển tiêu thụ theo Chủng loại hàng,
 * Số chuyến, Nơi nhận tải, Nơi dỡ tải" + "cả máy xúc" + "Người nhập"; "Bỏ Roda"; "Ghép theo ngày + ca + số xe, chỉ xem lệch, không duyệt").
 *
 * <p>Chỉ ĐỌC — không có trạng thái duyệt. Mỗi dòng Sàng tuyển (cả hai loại nhập) ghép với các chuyến Vận tải cùng NGÀY + CA + SỐ XE:
 * <ol>
 *   <li>mỗi BẢN GHI một dòng, KHÔNG cộng dồn (2026-12-24, chủ dự án: "ai cho m gộp thế này, điều chỉnh logic đối chiếu giống vận tải khai thác") —
 *       thay cách cũ (2026-12-19) cộng gộp Số chuyến theo Chủng loại hàng + Nơi nhận + Nơi dỡ;</li>
 *   <li>ghép như Vận tải ↔ Khai thác: theo CÙNG MÁY XÚC, trong đó cặp khớp đủ các ô và duy nhất cả hai chiều trước, rồi cùng Chủng loại hàng, rồi
 *       theo thứ tự; bản ghi chưa ghi Máy xúc ghép với phần còn lại của xe ({@link #pair}). Máy xúc không phải ô so lệch;</li>
 *   <li>không ghép được = "Chỉ có Vận tải" / "Chỉ có Sàng tuyển".</li>
 * </ol>
 * Phía Vận tải CHỈ lấy chuyến có Nơi dỡ tải trùng một Nơi nhập của Sàng tuyển trong khoảng (hoặc cùng xe-ca-ngày-chủng loại với một dòng
 * Sàng tuyển) — xe Vận tải còn chở đất đá đi bãi khác, không thuộc phạm vi Sàng tuyển. "Người nhập" chỉ HIỂN THỊ, không tính lệch
 * (hai bên là hai đơn vị khác nhau). Dữ liệu đọc thẳng từ nguồn → Vận tải sửa ở đâu (Nhập liệu, Đối chiếu Khai thác) màn này cũng thấy ngay.
 */
@Service
@RequiredArgsConstructor
public class SangTuyenReconciliationService {

    static final int MAX_ST_ROWS = 60_000;
    static final String MATCH = "Khớp", DIFF = "Lệch", ONLY_VT = "Chỉ có Vận tải", ONLY_ST = "Chỉ có Sàng tuyển";

    private final TripGridService tripGridService;
    private final DeptEntryGridRepository deptRepository;
    /** Luật "ai nhập mới được sửa, admin sửa chung" (2026-12-19) — cột vtOwn; tiêm qua trường để test dựng service không đổi. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private TripOwnership tripOwnership;
    /** Danh mục Xe / Máy — tra ĐVQL xe, ĐVQL máy theo Số xe / Máy xúc (2026-12-22); thiếu thì chỉ dùng số liệu chuyến Vận tải. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.ecotel.thong_ke_cao_son.repository.DeviceRepository deviceRepository;

    /** Một phía đã cộng gộp theo khoá ghép. */
    static final class Side {
        String cargo = "", from = "", to = "", entryType = "";
        int trips;
        int records;
        Long tripId;
        Long reportId;
        final Set<String> by = new LinkedHashSet<>();
        /** Máy xúc — chỉ để HIỂN THỊ ở cột Thông tin chung, KHÔNG dùng để ghép / so sánh (chủ dự án 2026-12-19). */
        final Set<String> exc = new LinkedHashSet<>();

        String key() {
            return norm(cargo) + "|" + norm(code(from)) + "|" + norm(code(to));
        }
    }

    /** Một nhóm ngày + ca + xe. */
    private static final class Group {
        int dayKey;
        String year = "", month = "", day = "", shift = "", vehicle = "";
        // mỗi BẢN GHI một phần tử — không cộng dồn (2026-12-24, chủ dự án: "ai cho m gộp thế này, điều chỉnh logic đối chiếu giống vận tải khai thác")
        final List<Side> vt = new ArrayList<>();
        final List<Side> st = new ArrayList<>();
    }

    public record Page(List<GridEngine.RowOut> rows, List<Object> reports, long total, int page, int size, Map<String, Long> counts) {
    }

    @Transactional(readOnly = true)
    public Page grid(Request r) {
        List<Row> all = build(r);
        List<Row> inScope = GridEngine.filter(all, r.q(), r.filters(), null);
        // thẻ đếm theo dữ liệu đang hiển thị, TRỪ bộ lọc cột trạng thái (để thẻ còn chia được các nhóm)
        List<Row> forCounts = GridEngine.filter(all, r.q(), r.filters(), "status");
        Map<String, Long> counts = new LinkedHashMap<>();
        counts.put("all", (long) forCounts.size());
        for (String s : List.of(MATCH, DIFF, ONLY_VT, ONLY_ST)) counts.put(s, 0L);
        long tripsVt = 0, tripsSt = 0;
        for (Row row : forCounts) {
            counts.merge(row.cells().get("status"), 1L, Long::sum);
            tripsVt += intOf(row.cells().getOrDefault("vtTrips", ""));
            tripsSt += intOf(row.cells().getOrDefault("stTrips", ""));
        }
        counts.put("tripsVt", tripsVt); // 2 ô số nhanh: tổng Số chuyến báo của từng bên (theo dữ liệu đang lọc)
        counts.put("tripsSt", tripsSt);
        List<Row> ordered = GridEngine.order(inScope, r, GridEngine.TRIPS_DEFAULT);
        List<GridEngine.RowOut> out = new ArrayList<>();
        for (Row row : GridEngine.slice(ordered, r)) out.add(new GridEngine.RowOut(row.id(), row.reportId(), row.tripId(), false, row.cells()));
        return new Page(out, List.of(), ordered.size(), r.pageOr0(), r.sizeOrDefault(), counts);
    }

    @Transactional(readOnly = true)
    public GridEngine.Values values(Request r) {
        return GridEngine.values(build(r), r, r.column());
    }

    /** Mọi dòng đối chiếu của khoảng ngày (chưa lọc/sắp). */
    List<Row> build(Request r) {
        DateRangeGuard.requireOrdered(r.fromDate(), r.toDate());
        Request range = new Request(r.fromDate(), r.toDate(), null, null, null, null, null, null, null, null, null, null, null, null);
        List<Row> vtRows = tripGridService.transportRows(range);
        List<DeptEntryGridRepository.CompareRaw> stRaws = deptRepository.compareRows(DeptEntryKind.SANG_TUYEN, r.fromDate(), r.toDate(), MAX_ST_ROWS + 1);
        if (stRaws.size() > MAX_ST_ROWS) {
            throw new BadRequestException("Có hơn " + MAX_ST_ROWS + " dòng Sàng tuyển trong khoảng ngày này — thu hẹp Từ ngày / Đến ngày.");
        }
        Map<String, Group> groups = new HashMap<>();
        Set<String> stDest = new HashSet<>();

        for (DeptEntryGridRepository.CompareRaw raw : stRaws) {
            Map<String, Object> d = DeptEntryText.parseData(raw.dataJson());
            String veh = text(d, "vehicleNo");
            if (veh.isEmpty() || raw.reportDate() == null) continue;
            String shift = raw.shiftName() == null ? "" : String.valueOf(raw.shiftName());
            Group g = group(groups, TripGridText.dayKey(raw.reportDate()), String.valueOf(raw.reportDate().getYear()),
                    String.valueOf(raw.reportDate().getMonthValue()), String.valueOf(raw.reportDate().getDayOfMonth()), shift, veh);
            Side s = new Side();
            s.cargo = text(d, "cargoType");
            s.from = text(d, "fromPoint");
            s.to = text(d, "toPoint");
            s.entryType = text(d, "entryType");
            if (!text(d, "excavator").isEmpty()) s.exc.add(text(d, "excavator"));
            s.trips = intOf(text(d, "tripCount"));
            if (!s.to.isEmpty()) stDest.add(norm(code(s.to)));
            add(g.st, s, raw.createdByName(), raw.id(), null);
        }

        // 2026-12-23 (chủ dự án: "dữ liệu của vận tải phải đổ vào cả 2 tab vì vận tải phải so với 2 bên kia"): người ở đơn vị Sàng tuyển có phạm vi Đối chiếu
        // "đơn vị / của tôi" không thấy chuyến Vận tải do đơn vị khác nhập → cả bảng thành "Chỉ có Sàng tuyển" dù Vận tải đã báo. Giống Đối chiếu Vận tải ↔ Khai thác
        // ("nhìn được dữ liệu theo đầu xe"): chuyến Vận tải cùng ngày + ca + xe với một dòng Sàng tuyển luôn hiện để so; chuyến Vận tải khác vẫn theo phạm vi.
        Set<Long> vtInScope = new HashSet<>();
        for (Row v : vtRows) if (v.tripId() != null) vtInScope.add(v.tripId());
        Set<String> stGroupKeys = new HashSet<>(groups.keySet());
        List<Row> vtIn = new ArrayList<>(vtRows);
        for (Row v : tripGridService.transportRowsUnscoped(range)) {
            if (v.tripId() == null || vtInScope.contains(v.tripId())) continue;
            Map<String, String> c = v.cells();
            String key = v.dayKey() + "|" + TripGridText.shiftKey(c.getOrDefault("shift", "")) + "|" + norm(c.getOrDefault("vehicleNo", "").trim());
            if (stGroupKeys.contains(key)) vtIn.add(v);
        }
        // ĐVQL xe / ĐVQL máy (2026-12-22, chủ dự án: "chỗ thông tin chung cho ĐVQL xe, ĐVQL máy hiển thị lên"): lấy từ chuyến Vận tải trong khoảng ngày,
        // tra theo Số xe / Máy xúc — dòng chỉ có Sàng tuyển (không có Vận tải đi kèm) vẫn hiện nếu xe / máy đó có chuyến Vận tải ngày khác
        Map<String, String> vehicleUnit = new HashMap<>();
        Map<String, String> excavatorUnit = new HashMap<>();
        for (Row v : vtIn) {
            Map<String, String> c = v.cells();
            String vu = c.getOrDefault("operatorUnit", "").trim();
            if (!vu.isEmpty()) vehicleUnit.putIfAbsent(norm(c.getOrDefault("vehicleNo", "")), vu);
            String eu = c.getOrDefault("equipmentUnitCode", "").trim();
            String ex = c.getOrDefault("excavatorEquipment", "").trim();
            if (!eu.isEmpty() && !ex.isEmpty()) excavatorUnit.putIfAbsent(norm(code(ex)), eu);
        }
        for (Row v : vtIn) {
            Map<String, String> c = v.cells();
            String veh = c.getOrDefault("vehicleNo", "").trim();
            if (veh.isEmpty()) continue;
            Group g = group(groups, v.dayKey(), c.getOrDefault("year", ""), c.getOrDefault("month", ""), c.getOrDefault("day", ""),
                    c.getOrDefault("shift", ""), veh);
            Side s = new Side();
            s.cargo = c.getOrDefault("cargoType", "").trim();
            s.from = c.getOrDefault("pickupLocation", "").trim();
            s.to = c.getOrDefault("unloadLocationName", "").trim();
            s.trips = intOf(c.getOrDefault("tripCount", "1"));
            String ex = c.getOrDefault("excavatorEquipment", "").trim();
            if (!ex.isEmpty()) s.exc.add(ex);
            add(g.vt, s, c.get("enteredBy"), v.tripId(), v.reportId());
        }

        applyCatalogUnits(groups.values(), vehicleUnit, excavatorUnit);
        List<Group> ordered = new ArrayList<>(groups.values());
        ordered.sort(Comparator.<Group>comparingInt(g -> g.dayKey).reversed()
                .thenComparingInt(g -> TripGridText.shiftKey(g.shift)).thenComparing(g -> norm(g.vehicle)));

        List<Row> rows = new ArrayList<>();
        com.ecotel.thong_ke_cao_son.model.User me = tripOwnership == null ? null : tripOwnership.currentUser();
        boolean meAdmin = tripOwnership == null || (me != null && me.getRole() == com.ecotel.thong_ke_cao_son.enums.Role.ADMIN);
        String meLabel = me == null ? null : TripOwnership.label(me);
        long seq = 0;
        for (Group g : ordered) {
            // phạm vi Vận tải: chỉ chuyến đổ vào nơi nhập của Sàng tuyển, hoặc cùng chủng loại với một dòng Sàng tuyển của xe-ca-ngày này
            Set<String> stCargo = new HashSet<>();
            for (Side s : g.st) stCargo.add(norm(s.cargo));
            List<Side> vt = new ArrayList<>();
            for (Side s : g.vt) if (stDest.contains(norm(code(s.to))) || stCargo.contains(norm(s.cargo))) vt.add(s);
            List<Side> st = new ArrayList<>(g.st);
            if (vt.isEmpty() && st.isEmpty()) continue;

            List<Side[]> pairs = pair(vt, st);

            for (Side[] p : pairs) rows.add(row(g, p[0], p[1], ++seq, meLabel, meAdmin, vehicleUnit, excavatorUnit));
        }
        return rows;
    }

    /**
     * ĐVQL xe / ĐVQL máy theo DANH MỤC thiết bị: đơn vị quản lý của chính xe (theo Số xe) và máy (theo Máy xúc) — đúng nguồn như màn Đối chiếu
     * Vận tải ↔ Khai thác; ghi đè giá trị suy từ chuyến Vận tải (chỉ là bản chụp lúc nhập). Xe / máy không tra được thì giữ giá trị từ chuyến.
     */
    private void applyCatalogUnits(Collection<Group> groups, Map<String, String> vehicleUnit, Map<String, String> excavatorUnit) {
        if (deviceRepository == null) return;
        Set<String> codes = new HashSet<>();
        for (Group g : groups) {
            codes.add(code(g.vehicle).trim().toLowerCase(Locale.ROOT));
            for (Side s : g.vt) for (String e : s.exc) codes.add(code(e).trim().toLowerCase(Locale.ROOT));
            for (Side s : g.st) for (String e : s.exc) codes.add(code(e).trim().toLowerCase(Locale.ROOT));
        }
        codes.remove("");
        if (codes.isEmpty()) return;
        Map<String, String> unitOf = new HashMap<>();
        try {
            for (var d : deviceRepository.findWithDepartmentByLowerCodeIn(codes)) {
                if (d.getCode() != null && d.getDepartment() != null && d.getDepartment().getCode() != null && !d.getDepartment().getCode().isBlank()) {
                    unitOf.put(norm(d.getCode()), d.getDepartment().getCode().trim());
                }
            }
        } catch (RuntimeException e) {
            return; // không tra được danh mục → giữ số liệu từ chuyến Vận tải
        }
        for (Group g : groups) {
            String u = unitOf.get(norm(code(g.vehicle)));
            if (u != null) vehicleUnit.put(norm(g.vehicle), u);
            for (Side s : g.vt) for (String e : s.exc) { String x = unitOf.get(norm(code(e))); if (x != null) excavatorUnit.put(norm(code(e)), x); }
            for (Side s : g.st) for (String e : s.exc) { String x = unitOf.get(norm(code(e))); if (x != null) excavatorUnit.put(norm(code(e)), x); }
        }
    }

    private static Row row(Group g, Side v, Side s, long seq, String meLabel, boolean meAdmin,
                           Map<String, String> vehicleUnit, Map<String, String> excavatorUnit) {
        Map<String, String> c = new LinkedHashMap<>();
        c.put("year", g.year);
        c.put("month", g.month);
        c.put("day", g.day);
        c.put("shift", g.shift);
        c.put("vehicleNo", g.vehicle);
        c.put("vehicleUnit", vehicleUnit.getOrDefault(norm(g.vehicle), ""));
        Set<String> excavators = new LinkedHashSet<>();
        if (v != null) excavators.addAll(v.exc);
        if (s != null) excavators.addAll(s.exc);
        c.put("excavator", String.join(", ", excavators));
        Set<String> excUnits = new LinkedHashSet<>();
        for (String ex : excavators) {
            String u = excavatorUnit.get(norm(code(ex)));
            if (u != null) excUnits.add(u);
        }
        c.put("excavatorUnit", String.join(", ", excUnits));
        c.put("vtCargo", v == null ? "" : v.cargo);
        c.put("vtTrips", v == null ? "" : String.valueOf(v.trips));
        c.put("vtFrom", v == null ? "" : v.from);
        c.put("vtTo", v == null ? "" : v.to);
        c.put("vtBy", v == null ? "" : String.join(", ", v.by));
        c.put("stCargo", s == null ? "" : s.cargo);
        c.put("stTrips", s == null ? "" : String.valueOf(s.trips));
        c.put("stFrom", s == null ? "" : s.from);
        c.put("stTo", s == null ? "" : s.to);
        c.put("stBy", s == null ? "" : String.join(", ", s.by));
        Set<String> diff = v == null || s == null ? Set.of() : diffOf(v, s);
        String status = v == null ? ONLY_ST : s == null ? ONLY_VT : diff.isEmpty() ? MATCH : DIFF;
        c.put("status", status);
        c.put("diff", String.join(",", diff));
        String search = String.join(" ", c.values()).toLowerCase(Locale.ROOT);
        // id chuyến gốc để SỬA TẠI CHỖ (không đưa vào chuỗi tìm kiếm) — chỉ khi dòng gồm đúng MỘT bản ghi Vận tải
        c.put("vtTripId", v != null && v.records == 1 && v.tripId != null ? String.valueOf(v.tripId) : "");
        // người nhập bên Vận tải = người đang đăng nhập (hoặc ADMIN, hoặc chuyến cũ chưa ghi người nhập) → được sửa
        boolean own = v == null || meAdmin || v.by.isEmpty() || (meLabel != null && v.by.size() == 1 && v.by.contains(meLabel));
        c.put("vtOwn", own ? "1" : "0");
        Long tripId = v == null ? null : v.tripId;
        Long reportId = v == null ? null : v.reportId;
        return new Row("cmp_" + seq, reportId, tripId, g.dayKey, TripGridText.shiftKey(g.shift), seq, c, search, null);
    }

    private static Group group(Map<String, Group> groups, int dayKey, String y, String m, String d, String shift, String vehicle) {
        String key = dayKey + "|" + TripGridText.shiftKey(shift) + "|" + norm(vehicle);
        return groups.computeIfAbsent(key, k -> {
            Group g = new Group();
            g.dayKey = dayKey;
            g.year = y;
            g.month = m;
            g.day = d;
            g.shift = shift;
            g.vehicle = vehicle;
            return g;
        });
    }

    private static void add(List<Side> bucket, Side s, String by, Long tripId, Long reportId) {
        s.records = 1;
        if (by != null && !by.isBlank()) s.by.add(by.trim());
        s.tripId = tripId;
        s.reportId = reportId;
        bucket.add(s);
    }

    /** Các ô lệch của một cặp: Chủng loại hàng, Số chuyến, Nơi nhận tải (trừ loại "Nhập Than SX & SPNT" không có ô này), Nơi dỡ tải. */
    static Set<String> diffOf(Side v, Side s) {
        Set<String> diff = new LinkedHashSet<>();
        if (!same(v.cargo, s.cargo)) diff.add("Cargo");
        if (v.trips != s.trips) diff.add("Trips");
        // loại "Nhập Than SX & SPNT" không có Nơi nhận tải → không so cột này
        boolean noFrom = s.from.isEmpty() && s.entryType.toLowerCase(Locale.ROOT).contains("than sx");
        if (!noFrom && !same(v.from, s.from)) diff.add("From");
        if (!same(v.to, s.to)) diff.add("To");
        return diff;
    }

    /** Máy xúc của bản ghi (mã, chuẩn hoá); "" = chưa ghi. */
    private static String excOf(Side s) {
        return s.exc.isEmpty() ? "" : norm(code(s.exc.iterator().next()));
    }

    /**
     * Ghép cặp trong một nhóm Ngày + Ca + Số xe GIỐNG Đối chiếu Vận tải ↔ Khai thác (2026-12-24, chủ dự án: "ai cho m gộp thế này, điều chỉnh
     * logic đối chiếu giống vận tải khai thác"): mỗi bản ghi một dòng, KHÔNG cộng dồn Số chuyến; ghép theo CÙNG MÁY XÚC (khoá Vận tải ↔ Khai thác là
     * Ngày/Ca/Số xe/Máy xúc). Trong cùng máy xúc: trước hết cặp khớp đủ các ô và DUY NHẤT cả hai chiều, rồi cùng Chủng loại hàng, rồi theo thứ tự.
     * Bản ghi một bên chưa ghi Máy xúc ghép với phần còn lại của xe theo cùng thứ tự ưu tiên. Không ghép được = dòng một phía.
     */
    static List<Side[]> pair(List<Side> vt, List<Side> st) {
        List<Side[]> out = new ArrayList<>();
        List<Side> vl = new ArrayList<>(vt);
        List<Side> sl = new ArrayList<>(st);
        java.util.function.BiPredicate<Side, Side> sameExc = (v, s) -> !excOf(v).isEmpty() && excOf(v).equals(excOf(s));
        java.util.function.BiPredicate<Side, Side> blankExc = (v, s) -> excOf(v).isEmpty() || excOf(s).isEmpty();
        for (java.util.function.BiPredicate<Side, Side> allowed : List.of(sameExc, blankExc)) {
            mutualUnique(vl, sl, out, (v, s) -> allowed.test(v, s) && diffOf(v, s).isEmpty());
            inOrder(vl, sl, out, (v, s) -> allowed.test(v, s) && same(v.cargo, s.cargo));
            inOrder(vl, sl, out, allowed);
        }
        for (Side v : vl) out.add(new Side[]{v, null});
        for (Side s : sl) out.add(new Side[]{null, s});
        return out;
    }

    /** Ghép mọi cặp (v, s) mà s là ứng viên DUY NHẤT của v và v là ứng viên DUY NHẤT của s; lặp tới khi hết (như {@code ReconciliationService.pairGroup}). */
    private static void mutualUnique(List<Side> vl, List<Side> sl, List<Side[]> out, java.util.function.BiPredicate<Side, Side> ok) {
        boolean found;
        do {
            found = false;
            for (Side v : vl) {
                List<Side> cand = sl.stream().filter(s -> ok.test(v, s)).toList();
                if (cand.size() != 1) continue;
                Side s = cand.get(0);
                if (vl.stream().filter(x -> ok.test(x, s)).count() != 1) continue;
                out.add(new Side[]{v, s});
                vl.remove(v);
                sl.remove(s);
                found = true;
                break;
            }
        } while (found);
    }

    /** Ghép theo thứ tự nhập: mỗi bản ghi Vận tải lấy bản ghi Sàng tuyển ĐẦU TIÊN còn lại thoả điều kiện. */
    private static void inOrder(List<Side> vl, List<Side> sl, List<Side[]> out, java.util.function.BiPredicate<Side, Side> ok) {
        for (java.util.Iterator<Side> it = vl.iterator(); it.hasNext(); ) {
            Side v = it.next();
            Side s = sl.stream().filter(x -> ok.test(v, x)).findFirst().orElse(null);
            if (s == null) continue;
            out.add(new Side[]{v, s});
            it.remove();
            sl.remove(s);
        }
    }

    private static boolean same(String a, String b) {
        return norm(a).equals(norm(b)) || norm(code(a)).equals(norm(code(b)));
    }

    /** "MÃ - Tên" → MÃ (danh mục chọn có thể lưu cả nhãn). */
    static String code(String s) {
        if (s == null) return "";
        int i = s.indexOf(" - ");
        return i > 0 ? s.substring(0, i) : s;
    }

    private static String text(Map<String, Object> d, String key) {
        Object v = d == null ? null : d.get(key);
        return v == null ? "" : String.valueOf(v).trim();
    }

    private static int intOf(String s) {
        if (s == null || s.isBlank()) return 1;
        try {
            return (int) Math.round(Double.parseDouble(s.replace(',', '.')));
        } catch (NumberFormatException e) {
            return 1;
        }
    }

    static String norm(String s) {
        if (s == null) return "";
        return Normalizer.normalize(s.trim(), Normalizer.Form.NFC).toLowerCase(Locale.ROOT).replaceAll("\\s+", " ");
    }
}
