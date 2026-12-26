package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.enums.DeptEntryKind;
import com.ecotel.thong_ke_cao_son.repository.DeptEntryGridRepository;
import com.ecotel.thong_ke_cao_son.service.grid.GridEngine.Request;
import com.ecotel.thong_ke_cao_son.service.grid.GridEngine.Row;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Đối chiếu Vận tải ↔ Sàng tuyển (2026-12-19): ghép theo ngày + ca + xe, so máy xúc / chủng loại / số chuyến / nơi nhận / nơi đổ. */
class SangTuyenReconciliationServiceTest {

    private static final LocalDate D = LocalDate.of(2026, 12, 17);

    private static Row vt(long id, String veh, String cargo, int trips, String from, String to, String exc) {
        Map<String, String> c = new LinkedHashMap<>();
        c.put("year", "2026");
        c.put("month", "12");
        c.put("day", "17");
        c.put("shift", "3");
        c.put("vehicleNo", veh);
        c.put("cargoType", cargo);
        c.put("tripCount", String.valueOf(trips));
        c.put("pickupLocation", from);
        c.put("unloadLocationName", to);
        c.put("excavatorEquipment", exc);
        c.put("enteredBy", "VT01 - An");
        return new Row("trip_" + id, 1L, id, 20261217, 3, id, c, "", null);
    }

    private static DeptEntryGridRepository.CompareRaw st(long id, String veh, String cargo, int trips, String from, String to, String exc, String type) {
        String json = "{\"vehicleNo\":\"" + veh + "\",\"cargoType\":\"" + cargo + "\",\"tripCount\":\"" + trips + "\",\"fromPoint\":\"" + from
                + "\",\"toPoint\":\"" + to + "\",\"excavator\":\"" + exc + "\",\"entryType\":\"" + type + "\"}";
        return new DeptEntryGridRepository.CompareRaw(id, D, 3, json, "ST02 - Bình");
    }

    private List<Row> run(List<Row> vt, List<DeptEntryGridRepository.CompareRaw> st) {
        TripGridService grid = Mockito.mock(TripGridService.class);
        DeptEntryGridRepository repo = Mockito.mock(DeptEntryGridRepository.class);
        Mockito.when(grid.transportRows(Mockito.any())).thenReturn(vt);
        Mockito.when(repo.compareRows(Mockito.eq(DeptEntryKind.SANG_TUYEN), Mockito.any(), Mockito.any(), Mockito.anyInt())).thenReturn(st);
        Request r = new Request(D, D, null, null, null, null, null, null, null, null, null, null, null, null);
        return new SangTuyenReconciliationService(grid, repo).build(r);
    }

    private List<Row> runAs(com.ecotel.thong_ke_cao_son.model.User me, List<Row> vt, List<DeptEntryGridRepository.CompareRaw> st) throws Exception {
        TripGridService grid = Mockito.mock(TripGridService.class);
        DeptEntryGridRepository repo = Mockito.mock(DeptEntryGridRepository.class);
        Mockito.when(grid.transportRows(Mockito.any())).thenReturn(vt);
        Mockito.when(repo.compareRows(Mockito.eq(DeptEntryKind.SANG_TUYEN), Mockito.any(), Mockito.any(), Mockito.anyInt())).thenReturn(st);
        TripOwnership owner = Mockito.mock(TripOwnership.class);
        Mockito.when(owner.currentUser()).thenReturn(me);
        SangTuyenReconciliationService svc = new SangTuyenReconciliationService(grid, repo);
        java.lang.reflect.Field f = SangTuyenReconciliationService.class.getDeclaredField("tripOwnership");
        f.setAccessible(true);
        f.set(svc, owner);
        return svc.build(new Request(D, D, null, null, null, null, null, null, null, null, null, null, null, null));
    }

    private static com.ecotel.thong_ke_cao_son.model.User user(String code, String name, com.ecotel.thong_ke_cao_son.enums.Role role) {
        com.ecotel.thong_ke_cao_son.model.User u = new com.ecotel.thong_ke_cao_son.model.User();
        u.setSalaryCode(code);
        u.setFullName(name);
        u.setRole(role);
        return u;
    }

    @Test
    void onlyEnteringUserOrAdminOwnsVtRow() throws Exception {
        List<Row> vtRows = List.of(vt(1, "507", "ĐĐLT.VIA", 4, "BN1", "Bãi +10", "P9")); // người nhập "VT01 - An"
        List<DeptEntryGridRepository.CompareRaw> stRows = List.of(st(10, "507", "ĐĐLT.VIA", 4, "BN1", "Bãi +10", "P9", "Nhập chuyển tải"));
        assertEquals("1", runAs(user("VT01", "An", com.ecotel.thong_ke_cao_son.enums.Role.EMPLOYEE), vtRows, stRows).get(0).cells().get("vtOwn"));
        assertEquals("0", runAs(user("VT09", "Bình", com.ecotel.thong_ke_cao_son.enums.Role.EMPLOYEE), vtRows, stRows).get(0).cells().get("vtOwn"));
        assertEquals("1", runAs(user("AD01", "Quản trị", com.ecotel.thong_ke_cao_son.enums.Role.ADMIN), vtRows, stRows).get(0).cells().get("vtOwn"));
    }

    /** 2026-12-22: Thông tin chung có ĐVQL xe / ĐVQL máy (lấy từ chuyến Vận tải; dòng chỉ có Sàng tuyển tra theo xe / máy). */
    @Test
    void commonInfoCarriesManagingUnitsOfVehicleAndExcavator() {
        Row v = vt(1, "507", "ĐĐLT.VIA", 4, "BN1", "Bãi +10", "P9");
        v.cells().put("operatorUnit", "PXVT1");
        v.cells().put("equipmentUnitCode", "PXKT2");
        Row other = vt(2, "507", "ĐĐLT.VIA", 2, "BN1", "Bãi +10", "P9");
        other.cells().put("day", "16"); // cùng xe + máy nhưng ngày khác — Sàng tuyển ngày 17 vẫn tra được
        List<Row> rows = run(List.of(v, other), List.of(st(10, "507", "ĐĐLT.VIA", 4, "BN1", "Bãi +10", "P9", "Nhập chuyển tải"),
                st(11, "888", "Cám", 1, "BN1", "Bãi +10", "P9", "Nhập chuyển tải")));
        Map<String, String> matched = rows.stream().filter(r -> "507".equals(r.cells().get("vehicleNo"))).findFirst().orElseThrow().cells();
        assertEquals("PXVT1", matched.get("vehicleUnit"));
        assertEquals("PXKT2", matched.get("excavatorUnit"));
        Map<String, String> stOnly = rows.stream().filter(r -> "888".equals(r.cells().get("vehicleNo"))).findFirst().orElseThrow().cells();
        assertEquals("", stOnly.get("vehicleUnit")); // xe 888 chưa có chuyến Vận tải nào để tra
        assertEquals("PXKT2", stOnly.get("excavatorUnit")); // máy P9 tra được từ chuyến Vận tải của xe 507
    }

    /** ĐVQL theo DANH MỤC thiết bị (theo Số xe / Máy xúc) thắng giá trị chụp trong chuyến Vận tải; xe không có trong danh mục giữ giá trị từ chuyến. */
    @Test
    void catalogUnitsOverrideTripSnapshot() throws Exception {
        Row v = vt(1, "507", "ĐĐLT.VIA", 4, "BN1", "Bãi +10", "P9");
        v.cells().put("operatorUnit", "CU");
        v.cells().put("equipmentUnitCode", "CU-MAY");
        Row v2 = vt(2, "512", "ĐĐLT.VIA", 1, "BN1", "Bãi +10", "P9");
        v2.cells().put("operatorUnit", "PX-TRONG-CHUYEN");
        TripGridService grid = Mockito.mock(TripGridService.class);
        DeptEntryGridRepository repo = Mockito.mock(DeptEntryGridRepository.class);
        com.ecotel.thong_ke_cao_son.repository.DeviceRepository devices = Mockito.mock(com.ecotel.thong_ke_cao_son.repository.DeviceRepository.class);
        Mockito.when(grid.transportRows(Mockito.any())).thenReturn(List.of(v, v2));
        Mockito.when(repo.compareRows(Mockito.eq(DeptEntryKind.SANG_TUYEN), Mockito.any(), Mockito.any(), Mockito.anyInt())).thenReturn(List.of(
                st(10, "507", "ĐĐLT.VIA", 4, "BN1", "Bãi +10", "P9", "Nhập chuyển tải")));
        Mockito.when(devices.findWithDepartmentByLowerCodeIn(Mockito.anyCollection())).thenReturn(List.of(
                device("507", "PXVT-MOI"), device("P9", "PXKT-MOI")));
        SangTuyenReconciliationService svc = new SangTuyenReconciliationService(grid, repo);
        java.lang.reflect.Field f = SangTuyenReconciliationService.class.getDeclaredField("deviceRepository");
        f.setAccessible(true);
        f.set(svc, devices);
        List<Row> rows = svc.build(new Request(D, D, null, null, null, null, null, null, null, null, null, null, null, null));
        Map<String, String> c507 = rows.stream().filter(r -> "507".equals(r.cells().get("vehicleNo"))).findFirst().orElseThrow().cells();
        assertEquals("PXVT-MOI", c507.get("vehicleUnit"));
        assertEquals("PXKT-MOI", c507.get("excavatorUnit"));
    }

    private static com.ecotel.thong_ke_cao_son.model.Device device(String code, String deptCode) {
        com.ecotel.thong_ke_cao_son.model.Device d = new com.ecotel.thong_ke_cao_son.model.Device();
        d.setCode(code);
        com.ecotel.thong_ke_cao_son.model.Department dep = new com.ecotel.thong_ke_cao_son.model.Department();
        dep.setCode(deptCode);
        d.setDepartment(dep);
        return d;
    }

    /** 2026-12-24 (chủ dự án: "ai cho m gộp thế này, điều chỉnh logic đối chiếu giống vận tải khai thác"): KHÔNG cộng dồn — mỗi bản ghi một dòng. */
    @Test
    void recordsAreNotSummed_eachRecordIsOneRow() {
        // 2 dòng Vận tải (4 + 6 chuyến) ↔ 1 dòng Sàng tuyển 10 chuyến, cùng nội dung: KHỚP TỔNG ("bạn check tổng khớp là được, đừng có tự cộng
        // dồn") — vẫn 2 dòng (bản ghi thứ i cạnh bản ghi thứ i), cả hai Khớp
        List<Row> rows = run(
                List.of(vt(1, "507", "ĐĐLT.VIA", 4, "BN1", "Bãi +10", "P9"), vt(2, "507", "ĐĐLT.VIA", 6, "BN1", "Bãi +10", "P9")),
                List.of(st(10, "507", "ĐĐLT.VIA", 10, "BN1", "Bãi +10", "P9", "Nhập chuyển tải")));
        assertEquals(2, rows.size());
        assertEquals("4", rows.get(0).cells().get("vtTrips"));
        assertEquals("10", rows.get(0).cells().get("stTrips"));
        assertEquals("6", rows.get(1).cells().get("vtTrips"));
        assertEquals("", rows.get(1).cells().get("stTrips"));
        for (Row r : rows) {
            assertEquals("Khớp", r.cells().get("status"));
            assertEquals("", r.cells().get("diff"));
        }
    }

    /** 2026-12-26 (chủ dự án: "tổng chuyến khớp rồi sao bôi vàng ... thì bạn bôi nơi dỡ tải thôi"): Vận tải 15 ↔ Sàng tuyển 13 + 2, khác Nơi dỡ tải → chỉ tô Nơi dỡ tải. */
    @Test
    void totalsEqual_differentUnloadPoint_flagsOnlyUnloadPoint() {
        List<Row> rows = run(
                List.of(vt(1, "507", "XitLoại", 15, "Bãi 33 (2B)", "Khe Chàm.", "P9")),
                List.of(st(10, "507", "XitLoại", 13, "Bãi 33 (2B)", "Bãi +135 KC2", "P9", "Nhập chuyển tải"),
                        st(11, "507", "XitLoại", 2, "Bãi 33 (2B)", "Bãi +135 KC2", "P9", "Nhập chuyển tải")));
        assertEquals(2, rows.size());
        for (Row r : rows) {
            assertEquals("To", r.cells().get("diff"), "chỉ tô Nơi dỡ tải, không tô Số chuyến: " + r.cells());
            assertEquals("Lệch", r.cells().get("status"));
        }
    }

    @Test
    void totalsDifferent_sameContent_rowsShowTheirOwnDifference() {
        // 4 + 6 = 10 ≠ 9 → không khớp tổng: ghép từng bản ghi, dòng nào lệch hiện lệch
        List<Row> rows = run(
                List.of(vt(1, "507", "ĐĐLT.VIA", 4, "BN1", "Bãi +10", "P9"), vt(2, "507", "ĐĐLT.VIA", 6, "BN1", "Bãi +10", "P9")),
                List.of(st(10, "507", "ĐĐLT.VIA", 9, "BN1", "Bãi +10", "P9", "Nhập chuyển tải")));
        assertEquals(2, rows.size());
        assertEquals("Lệch", rows.get(0).cells().get("status"));
        assertEquals("Chỉ có Vận tải", rows.get(1).cells().get("status"));
    }

    /**
     * Ca thật xe 503 ngày 06/12/2026 ca 1: Sàng tuyển báo NKSXLĐ 3 chuyến (máy P11) + 2 chuyến (máy HT4), Vận tải báo 3 chuyến P11 từ 11.TTCS + 2 chuyến HT4
     * từ 13-1.NCS. Cách cũ cộng Sàng tuyển thành 5 chuyến rồi so với MỘT dòng Vận tải; nay ghép theo máy xúc như Vận tải ↔ Khai thác → cả hai cặp Khớp.
     */
    @Test
    void pairsBySameExcavatorLikeTransportMining() {
        List<Row> rows = run(
                List.of(vt(1, "503", "NKSXLĐ", 3, "11.TTCS", "Sang2(Than).CS", "P11."), vt(2, "503", "ĐĐLT.VIA", 1, "11.TTCS", "Kho +10(SPNT).CS", "P11."),
                        vt(3, "503", "NKSXLĐ", 2, "13-1.NCS", "Sang2(Than).CS", "HT4.")),
                List.of(st(10, "503", "NKSXLĐ", 3, "", "Sang2(Than).CS", "P11.", "Nhập Than SX & SPNT"),
                        st(11, "503", "NKSXLĐ", 2, "", "Sang2(Than).CS", "HT4.", "Nhập Than SX & SPNT"),
                        st(12, "503", "ĐĐLT.VIA", 1, "", "Kho +10(SPNT).CS", "P11.", "Nhập Than SX & SPNT")));
        assertEquals(3, rows.size());
        for (Row r : rows) {
            assertEquals("Khớp", r.cells().get("status"), r.cells().toString());
            assertEquals(r.cells().get("vtTrips"), r.cells().get("stTrips"));
        }
    }

    @Test
    void excavatorDecidesPairingBeforeOrder() {
        // cùng chủng loại, khác số chuyến: ghép theo máy xúc (P11 ↔ P11, HT4 ↔ HT4), không theo thứ tự nhập
        List<Row> rows = run(
                List.of(vt(1, "503", "NKSXLĐ", 2, "", "Sang2", "HT4."), vt(2, "503", "NKSXLĐ", 3, "", "Sang2", "P11.")),
                List.of(st(10, "503", "NKSXLĐ", 4, "", "Sang2", "P11.", "Nhập Than SX & SPNT"), st(11, "503", "NKSXLĐ", 1, "", "Sang2", "HT4.", "Nhập Than SX & SPNT")));
        assertEquals(2, rows.size());
        for (Row r : rows) {
            assertEquals("Lệch", r.cells().get("status"));
            assertEquals(1, r.cells().get("excavator").split(",").length, "mỗi dòng đúng một máy xúc: " + r.cells().get("excavator"));
        }
    }

    /** Như Vận tải ↔ Khai thác: khác máy xúc thì KHÔNG ghép (mỗi bên một dòng một phía); dòng xếp theo máy xúc để các dòng cùng máy liền nhau. */
    @Test
    void differentExcavatorsNeverPair_rowsOrderedByExcavator() {
        List<Row> rows = run(
                List.of(vt(1, "503", "NKSXLĐ", 3, "", "Sang2", "P11."), vt(2, "503", "NKSXLĐ", 2, "", "Sang2", "HT4.")),
                List.of(st(10, "503", "NKSXLĐ", 5, "", "Sang2", "P11.", "Nhập Than SX & SPNT"), st(11, "503", "NKSXLĐ", 4, "", "Sang2", "U5.", "Nhập Than SX & SPNT")));
        List<String> exc = new ArrayList<>();
        List<String> status = new ArrayList<>();
        for (Row r : rows) { exc.add(r.cells().get("excavator")); status.add(r.cells().get("status")); }
        assertEquals(List.of("HT4.", "P11.", "U5."), exc);
        assertEquals(List.of("Chỉ có Vận tải", "Lệch", "Chỉ có Sàng tuyển"), status);
    }

    /** Ca thật xe 94 ngày 19/12/2026 ca 1 (chủ dự án: "m còn so lệch đây này"): bị ghép chéo 2 → Bãi 47, 1 → Sang2. Phải ghép thẳng, cả hai Khớp. */

    /** 2026-12-26 (chủ dự án: "đối chiếu chủng loại hàng giống nhau trước, rồi tới số chuyến hoặc nơi nhận/tầng nhận để xếp đúng hàng"): không còn ghép theo thứ tự nhập. */
    @Test
    void leftoversPairByCargoThenTrips_notByEntryOrder() {
        List<Row> rows = run(
                List.of(vt(1, "507", "ĐĐLT.VIA", 4, "BN1", "Bãi +10", "P9"), vt(2, "507", "ĐĐLT.VIA", 1, "BN1", "Bãi +10", "P9"),
                        vt(3, "507", "NKSXLĐ", 8, "BN1", "Bãi +10", "P9")),
                List.of(st(10, "507", "NKSXLĐ", 7, "BN2", "Bãi +10", "P9", "Nhập chuyển tải"),
                        st(11, "507", "ĐĐLT.VIA", 1, "BN2", "Bãi +10", "P9", "Nhập chuyển tải"),
                        st(12, "507", "ĐĐLT.VIA", 4, "BN2", "Bãi +10", "P9", "Nhập chuyển tải")));
        assertEquals(3, rows.size());
        for (Row r : rows) {
            assertEquals(r.cells().get("vtCargo"), r.cells().get("stCargo"), "cùng Chủng loại hàng nằm cùng hàng: " + r.cells());
            if ("ĐĐLT.VIA".equals(r.cells().get("vtCargo"))) assertEquals(r.cells().get("vtTrips"), r.cells().get("stTrips"), "rồi tới Số chuyến: " + r.cells());
        }
    }

    /** Nơi nhận tải THIẾU (trống) → tô vàng đúng ô trống (khóa Miss_vtFrom / Miss_stFrom), không đổi trạng thái. */
    @Test
    void missingReceivingPointIsFlagged() {
        List<Row> rows = run(
                List.of(vt(1, "507", "ĐĐLT.VIA", 4, "", "Bãi +10", "P9")),
                List.of(st(10, "507", "ĐĐLT.VIA", 4, "", "Bãi +10", "P9", "Nhập chuyển tải")));
        assertEquals(1, rows.size());
        assertTrue(java.util.Arrays.asList(rows.get(0).cells().get("diff").split(",")).containsAll(List.of("Miss_vtFrom", "Miss_stFrom")), rows.get(0).cells().get("diff"));
        assertEquals("Khớp", rows.get(0).cells().get("status"));
    }
    @Test
    void realCaseVehicle94_pairsStraight() {
        List<Row> rows = run(
                List.of(vt(1, "94", "Nomin.", 2, "11.ĐCS", "Khe Chàm.", "P26."), vt(2, "94", "Nomin.", 4, "11.ĐCS", "Băng tải.", "P26."),
                        vt(3, "94", "NKSXLĐ", 2, "11.ĐCS", "Sang2(Than).CS", "P26."), vt(4, "94", "NKSXLĐ", 1, "11.ĐCS", "Bãi 47 Sàng 3 - KS3 (Than).CS", "P26."),
                        vt(5, "94", "DaXit.NK", 0, "11.ĐCS", "Sang2(Than).CS", "P26."), vt(6, "94", "DaXit.NK", 0, "11.ĐCS", "Bãi 47 Sàng 3 - KS3 (Than).CS", "P26.")),
                List.of(st(10, "94", "NKSXLĐ", 1, "", "Bãi 47 Sàng 3 - KS3 (Than).CS", "P26.", "Nhập Than SX & SPNT"),
                        st(11, "94", "NKSXLĐ", 2, "", "Sang2(Than).CS", "P26.", "Nhập Than SX & SPNT")));
        for (Row r : rows) {
            if (r.cells().get("stTrips").isEmpty()) continue;
            assertEquals("Khớp", r.cells().get("status"), r.cells().toString());
            assertEquals(r.cells().get("vtTo"), r.cells().get("stTo"));
        }
    }

    @Test
    void tripsDifferenceIsFlagged_andNumbersAreNormalised() {
        List<Row> rows = run(List.of(vt(1, "512", "ĐĐLT.VIA", 3, "", "Bãi +10", "")), List.of(st(10, "512", "ĐĐLT.VIA", 2, "", "Bãi +10", "", "Nhập Than SX & SPNT")));
        assertEquals("Lệch", rows.get(0).cells().get("status"));
        // Nơi nhận tải Vận tải để trống → thêm khóa tô vàng Miss_vtFrom (2026-12-26); ô lệch thật vẫn chỉ là Số chuyến
        assertEquals("Trips,Miss_vtFrom", rows.get(0).cells().get("diff"));
    }

    @Test
    void sameVehicleOtherDestinationOutOfScope_butTypoInPlaceShowsAsDifference() {
        // Nomin. đi bãi khác (không có ở Sàng tuyển) → ngoài phạm vi; ĐĐLT.VIA đổ nhầm nơi → lệch Nơi dỡ tải
        List<Row> rows = run(
                List.of(vt(1, "507", "Nomin.", 6, "", "Bãi thải", ""), vt(2, "507", "ĐĐLT.VIA", 1, "", "Bãi +20", "")),
                List.of(st(10, "507", "ĐĐLT.VIA", 1, "", "Bãi +10", "", "Nhập Than SX & SPNT")));
        assertEquals(1, rows.size());
        assertEquals("Lệch", rows.get(0).cells().get("status"));
        assertTrue(rows.get(0).cells().get("diff").contains("To"));
    }

    @Test
    void oneSidedRows() {
        List<Row> rows = run(
                List.of(vt(1, "600", "NKSXLĐ", 5, "", "Máng Sàng 2B", "")),
                List.of(st(10, "700", "NKSXLĐ", 5, "", "Máng Sàng 2B", "", "Nhập Than SX & SPNT")));
        List<String> statuses = new ArrayList<>();
        for (Row r : rows) statuses.add(r.cells().get("status"));
        assertTrue(statuses.contains("Chỉ có Vận tải"));
        assertTrue(statuses.contains("Chỉ có Sàng tuyển"));
        assertEquals(2, rows.size());
    }

    /**
     * 2026-12-23 (chủ dự án: "dữ liệu của vận tải phải đổ vào cả 2 tab"): chuyến Vận tải NGOÀI phạm vi người xem (do đơn vị khác nhập) vẫn hiện để so khi cùng ngày + ca + xe
     * với một dòng Sàng tuyển; chuyến ngoài phạm vi của xe KHÔNG có dòng Sàng tuyển thì không lộ ra.
     */
    @Test
    void outOfScopeTransportTripsShowWhenSameVehicleHasSangTuyenRow() {
        TripGridService grid = Mockito.mock(TripGridService.class);
        DeptEntryGridRepository repo = Mockito.mock(DeptEntryGridRepository.class);
        Mockito.when(grid.transportRows(Mockito.any())).thenReturn(List.of()); // người xem không có chuyến Vận tải nào trong phạm vi
        Mockito.when(grid.transportRowsUnscoped(Mockito.any())).thenReturn(List.of(
                vt(1, "100", "ĐĐLT.VIA", 1, "BN1", "Kho +10", "P23"),
                vt(2, "999", "Nomin.", 5, "BN1", "Kho +10", "P23")));
        Mockito.when(repo.compareRows(Mockito.eq(DeptEntryKind.SANG_TUYEN), Mockito.any(), Mockito.any(), Mockito.anyInt())).thenReturn(List.of(
                st(10, "100", "ĐĐLT.VIA", 1, "BN1", "Kho +10", "P23", "Nhập chuyển tải")));
        List<Row> rows = new SangTuyenReconciliationService(grid, repo).build(new Request(D, D, null, null, null, null, null, null, null, null, null, null, null, null));
        assertEquals(1, rows.size());
        assertEquals("Khớp", rows.get(0).cells().get("status"));
        assertEquals("1", rows.get(0).cells().get("vtTrips"));
    }
}
