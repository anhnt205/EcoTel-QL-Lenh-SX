package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.model.*;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Bảng điều hành (2026-12-19): gom chuyến Nhập liệu Vận tải theo máy xúc → xe, tách Đất / Than, máy chưa có chuyến vẫn hiện,
 * lọc ca, chuyến không ghi máy xúc báo riêng.
 */
class DispatchBoardServiceTest {

    private static final LocalDate DAY = LocalDate.of(2026, 12, 18);

    private static Department dept(String code, String name) {
        Department d = new Department();
        d.setCode(code);
        d.setName(name);
        return d;
    }

    private static Device excavator(long id, String code, String type, Department d) {
        Device e = new Device();
        e.setId(id);
        e.setCode(code);
        ExcavatorType t = new ExcavatorType();
        t.setCode(type);
        t.setName(type);
        e.setExcavatorType(t);
        e.setDepartment(d);
        return e;
    }

    private static Device truck(long id, String code, String number, String type, Department d) {
        Device v = new Device();
        v.setId(id);
        v.setCode(code);
        v.setVehicleNumber(number);
        VehicleType t = new VehicleType();
        t.setCode(type);
        t.setName(type);
        v.setVehicleType(t);
        v.setDepartment(d);
        return v;
    }

    private final List<TransportReportTrip> trips = new ArrayList<>();
    private final List<QuickProductionService.Row> rows = new ArrayList<>();

    private void trip(Device vehicle, Device exc, int shift, String kind, int n, String m3, String ton, String area, String dump) {
        TransportReport h = new TransportReport();
        h.setReportDate(DAY);
        h.setVehicle(vehicle);
        TransportReportTrip t = new TransportReportTrip();
        t.setId((long) trips.size() + 1);
        t.setTransportReport(h);
        t.setExcavator(exc);
        t.setTripCount(n);
        trips.add(t);
        rows.add(new QuickProductionService.Row(t.getId(), DAY.toString(), String.valueOf(shift), null, null,
                exc != null ? exc.getCode() : null, area, kind, dump, null, vehicle.getCode(), null, null, null, null,
                n, 0, m3 != null ? new BigDecimal(m3) : null, ton != null ? new BigDecimal(ton) : null,
                ton != null ? new BigDecimal(ton).multiply(BigDecimal.TEN) : null, null,
                m3 == null && ton == null ? "thiếu Tỷ trọng" : null));
    }

    @Test
    void groupsTripsByExcavatorThenVehicleWithLandCoalSplitAndIdleRoster() {
        Department kt1 = dept("CTKT1", "Công trường Khai thác 1");
        Department pxvt = dept("PXVT1", "Phân xưởng Vận tải 1");
        Device p30 = excavator(1, "P30", "PC1250", kt1);
        Device p27 = excavator(2, "P27", "KMS", kt1);
        Device p9 = excavator(3, "P9", "KMS", kt1); // trong danh mục, hôm nay không có chuyến
        Device a = truck(10, "X-A", "C51", "HD785-7", pxvt);
        Device b = truck(11, "X-B", "", "CAT777E", pxvt);

        trip(a, p30, 1, "DAT", 3, "300", "540", "KV1", "Bãi thải Đông");
        trip(a, p30, 2, "THAN", 2, "100", "150", "KV1", "Kho than");
        trip(b, p30, 1, "DAT", 1, "90", "160", "KV2", "Bãi thải Đông");
        trip(b, p27, 1, "DAT", 4, "380", "700", "KV3", "Bãi thải Tây");
        trip(b, null, 1, "DAT", 5, "450", "800", "KV3", "Bãi thải Tây"); // chưa ghi máy xúc
        trip(a, p27, 1, null, 1, null, null, "KV3", "Bãi thải Tây"); // chưa tính được

        DispatchBoardService.Board board = DispatchBoardService.build(DAY, null, trips, rows, List.of(p30, p27, p9, a, b));

        assertThat(board.excavators()).extracting(DispatchBoardService.Excavator::code).containsExactly("P30", "P27", "P9");
        DispatchBoardService.Excavator top = board.excavators().get(0);
        assertThat(top.vehicleCount()).isEqualTo(2);
        assertThat(top.running()).isTrue();
        assertThat(top.trips()).isEqualTo(6);
        assertThat(top.cubicMeter()).isEqualTo(490.0);
        assertThat(top.land()).isEqualTo(new DispatchBoardService.Output(4, 390.0, 700.0));
        assertThat(top.coal()).isEqualTo(new DispatchBoardService.Output(2, 100.0, 150.0));
        assertThat(top.fromLocations()).containsExactly("KV1", "KV2");
        assertThat(top.locations()).containsExactly("Bãi thải Đông", "Kho than");
        assertThat(top.model()).isEqualTo("PC1250");
        assertThat(top.department()).isEqualTo(new DispatchBoardService.Dept("CTKT1", "Công trường Khai thác 1"));
        // xe: nhiều chuyến trước; số hiển thị = Số xe, trống thì mã
        assertThat(top.vehicles()).extracting(DispatchBoardService.Vehicle::code).containsExactly("C51", "X-B");
        assertThat(top.vehicles().get(0).model()).isEqualTo("HD785-7");
        assertThat(top.vehicles().get(0).land().cubicMeter()).isEqualTo(300.0);

        DispatchBoardService.Excavator idle = board.excavators().get(2);
        assertThat(idle.running()).isFalse();
        assertThat(idle.vehicles()).isEmpty();
        assertThat(board.noExcavatorTrips()).isEqualTo(5);
        assertThat(board.failedTrips()).isEqualTo(1);
    }

    @Test
    void shiftFilterKeepsOnlyThatShift() {
        Department kt1 = dept("CTKT1", "Công trường Khai thác 1");
        Device p30 = excavator(1, "P30", "PC1250", kt1);
        Device a = truck(10, "X-A", "C51", "HD785-7", null);
        trip(a, p30, 1, "DAT", 3, "300", "540", "KV1", "Bãi thải Đông");
        trip(a, p30, 2, "THAN", 2, "100", "150", "KV1", "Kho than");

        DispatchBoardService.Board board = DispatchBoardService.build(DAY, "2", trips, rows, List.of(p30, a));

        DispatchBoardService.Excavator e = board.excavators().get(0);
        assertThat(e.trips()).isEqualTo(2);
        assertThat(e.land().trips()).isZero();
        assertThat(e.coal().ton()).isEqualTo(150.0);
        assertThat(e.locations()).containsExactly("Kho than");
        assertThat(board.shift()).isEqualTo("2");
    }

    /** Phân xưởng vận tải: một dòng / đầu xe (gồm cả chuyến chưa ghi máy xúc), cộng Đất / Than; lọc nhiều ca. */
    @Test
    void carriersGroupByVehicleAndFilterMultipleShifts() {
        Department pxvt = dept("PXVT1", "Phân xưởng Vận tải 1");
        Device p30 = excavator(1, "P30", "PC1250", null);
        Device a = truck(10, "X-A", "C51", "HD785-7", pxvt);
        Device b = truck(11, "X-B", "", "CAT777E", pxvt);
        trip(a, p30, 1, "DAT", 3, "300", "540", "KV1", "Bãi thải Đông");
        trip(a, p30, 2, "THAN", 2, "100", "150", "KV1", "Kho than");
        trip(a, null, 3, "DAT", 7, "700", "900", "KV1", "Bãi thải Đông"); // ca 3, chưa ghi máy xúc
        trip(b, p30, 1, "DAT", 1, "90", "160", "KV2", "Bãi thải Đông");

        var all = DispatchBoardService.buildCarriers(trips, rows, java.util.Set.of(), List.of(a, b, p30));
        assertThat(all).extracting(DispatchBoardService.Carrier::code).containsExactly("C51", "X-B");
        assertThat(all.get(0).trips()).isEqualTo(12);
        assertThat(all.get(0).land().cubicMeter()).isEqualTo(1000.0);
        assertThat(all.get(0).coal().ton()).isEqualTo(150.0);
        assertThat(all.get(0).toPoints()).containsExactly("Bãi thải Đông", "Kho than");
        assertThat(all.get(0).tkm()).isEqualTo(15900.0); // Σ Tkm các chuyến của xe (540+150+900 tấn × 10)

        var ca12 = DispatchBoardService.buildCarriers(trips, rows, java.util.Set.of("1", "2"), List.of(a, b, p30));
        assertThat(ca12.get(0).trips()).isEqualTo(5);
        assertThat(DispatchBoardService.buildFor(DAY, java.util.Set.of("1", "2"), "1,2", trips, rows, List.of(a, b, p30)).shift()).isEqualTo("1,2");
    }

    /** Lỗi thật 2026-12-19: danh mục gắn Loại máy xúc cho cả máy gạt → bảng đếm 88 "máy xúc" thay vì 76. */
    @Test
    void idleRosterSkipsDozersButKeepsExcavators() {
        Department ckcd = dept("CKCĐ", "Công trường Cơ khí Cầu đường");
        MachineType xuc = new MachineType();
        xuc.setName("Máy xúc");
        MachineType gat = new MachineType();
        gat.setName("Máy gạt");
        Device c3 = excavator(1, "C3", "CAT", ckcd);
        c3.setMachineType(xuc);
        Device d8 = excavator(2, "D8R.11", "CAT D8R", ckcd);
        d8.setMachineType(gat);
        Device v1 = excavator(3, "V1", "Volvo", ckcd); // chưa khai Loại máy → vẫn coi là máy xúc
        DispatchBoardService.Board board = DispatchBoardService.build(DAY, null, List.of(), List.of(), List.of(c3, d8, v1));
        assertThat(board.excavators()).extracting(DispatchBoardService.Excavator::code).containsExactly("C3", "V1");
    }

    @Test
    void naturalCodeOrderForIdleMachines() {
        Department kt1 = dept("CTKT1", "Công trường Khai thác 1");
        List<Device> roster = List.of(excavator(1, "P30", "X", kt1), excavator(2, "P9", "X", kt1), excavator(3, "P11", "X", kt1));
        DispatchBoardService.Board board = DispatchBoardService.build(DAY, null, List.of(), List.of(), roster);
        assertThat(board.excavators()).extracting(DispatchBoardService.Excavator::code).containsExactly("P9", "P11", "P30");
    }
}
