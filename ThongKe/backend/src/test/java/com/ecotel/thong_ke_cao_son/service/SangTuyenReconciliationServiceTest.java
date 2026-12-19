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

    @Test
    void matchedWhenAllFieldsEqual_tripsAreSummedPerKey() {
        // 2 dòng Vận tải cùng khoá (4 + 6 chuyến) ↔ 1 dòng Sàng tuyển 10 chuyến
        List<Row> rows = run(
                List.of(vt(1, "507", "ĐĐLT.VIA", 4, "BN1", "Bãi +10", "P9"), vt(2, "507", "ĐĐLT.VIA", 6, "BN1", "Bãi +10", "P9")),
                List.of(st(10, "507", "ĐĐLT.VIA", 10, "BN1", "Bãi +10", "P9", "Nhập chuyển tải")));
        assertEquals(1, rows.size());
        assertEquals("Khớp", rows.get(0).cells().get("status"));
        assertEquals("10", rows.get(0).cells().get("vtTrips"));
        assertEquals("", rows.get(0).cells().get("diff"));
    }

    @Test
    void tripsDifferenceIsFlagged_andNumbersAreNormalised() {
        List<Row> rows = run(List.of(vt(1, "512", "ĐĐLT.VIA", 3, "", "Bãi +10", "")), List.of(st(10, "512", "ĐĐLT.VIA", 2, "", "Bãi +10", "", "Nhập Than SX & SPNT")));
        assertEquals("Lệch", rows.get(0).cells().get("status"));
        assertEquals("Trips", rows.get(0).cells().get("diff"));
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
}
