package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.dto.response.MatrixGridResponse;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.model.Device;
import com.ecotel.thong_ke_cao_son.model.Shift;
import com.ecotel.thong_ke_cao_son.model.TransportReport;
import com.ecotel.thong_ke_cao_son.model.TransportReportTrip;
import com.ecotel.thong_ke_cao_son.service.MatrixCatalogService;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * 2026-12-06 — sản lượng NHANH Vận tải (tab "Sản lượng" của Nhập liệu Vận tải), mẫu PivotTable NSDX của VT.xlsx:
 * mỗi chuyến một dòng; Ca xe = 1 ở dòng đầu của mỗi (ngày, ca, số xe); chuyến thiếu danh mục vẫn có dòng, lý do gom lại.
 */
class QuickProductionServiceTest {

    private final TripBaseCalculator base = mock(TripBaseCalculator.class);
    private final FuelCalculator fuel = mock(FuelCalculator.class);
    private final MatrixCatalogService matrix = mock(MatrixCatalogService.class);
    private final QuickProductionService service = new QuickProductionService(null, base, fuel, matrix, null, null);

    private static TransportReportTrip trip(long id, LocalDate date, int shift, String vehicle, int trips) {
        Shift s = new Shift();
        s.setName(shift);
        Device v = new Device();
        v.setCode(vehicle);
        TransportReport h = new TransportReport();
        h.setReportDate(date);
        h.setShift(s);
        h.setVehicle(v);
        TransportReportTrip t = new TransportReportTrip();
        t.setId(id);
        t.setTransportReport(h);
        t.setTripCount(trips);
        return t;
    }

    @Test
    void oneRowPerTripWithShiftVehicleFlagAndIssues() {
        LocalDate d = LocalDate.of(2026, 11, 7);
        TransportReportTrip a = trip(1, d, 1, "468", 2);
        TransportReportTrip b = trip(2, d, 1, "468", 3);   // cùng xe, cùng ca → Ca xe 0
        TransportReportTrip c = trip(3, d, 2, "468", 1);   // ca khác → Ca xe 1
        TransportReportTrip bad = trip(4, d, 1, "469", 4); // thiếu Mô hình
        when(base.calculate(a)).thenReturn(TripBaseResult.builder().acceptanceProduct("DAT SX")
                .totalM3(new BigDecimal("65")).totalTon(new BigDecimal("77.48")).totalTkm(new BigDecimal("306.046")).build());
        when(base.calculate(b)).thenReturn(TripBaseResult.builder().acceptanceProduct("DAT SX")
                .totalM3(new BigDecimal("97.5")).totalTon(new BigDecimal("116.22")).totalTkm(new BigDecimal("319.6")).build());
        when(base.calculate(c)).thenReturn(TripBaseResult.builder().acceptanceProduct("THAN SX").coal(true)
                .totalM3(new BigDecimal("10")).totalTon(new BigDecimal("15")).totalTkm(new BigDecimal("50")).build());
        when(base.calculate(bad)).thenThrow(new BadRequestException("Chuyến id=4: chưa khai danh mục Mô hình cho \"NKSXLĐ\""));
        when(matrix.getGridAt(anyString(), any())).thenThrow(new RuntimeException("chưa có lưới")); // thiếu lưới → NL trống

        QuickProductionService.Result r = service.compute(List.of(a, b, c, bad));

        assertEquals(4, r.rows().size());
        assertEquals(List.of(1, 0, 1, 1), r.rows().stream().map(QuickProductionService.Row::shiftVehicles).toList());
        assertEquals(new BigDecimal("65"), r.rows().get(0).m3());
        assertEquals("DAT", r.rows().get(0).kind());
        assertEquals("THAN", r.rows().get(2).kind());
        assertEquals("2026-11-07", r.rows().get(0).date());
        assertEquals("1", r.rows().get(0).shift());
        assertNull(r.rows().get(0).fuel());
        // chuyến lỗi: vẫn có Số chuyến, cột tính trống, lý do bỏ tiền tố "Chuyến id=…"
        assertEquals(4, r.rows().get(3).trips());
        assertNull(r.rows().get(3).m3());
        assertEquals(1, r.failedTrips());
        // dòng bị báo mang đúng lý do (để bấm khung vàng lọc ra); dòng tính được thì không
        assertEquals(r.issues().get(0).message(), r.rows().get(3).issue());
        assertNull(r.rows().get(0).issue());
        assertEquals("chưa khai danh mục Mô hình cho \"NKSXLĐ\"", r.issues().get(0).message());
    }

    @Test
    void quickFuelIsOneRowPerReportWithEnteredFuelAndNorm() {
        // 2026-12-27 "Nhiên liệu nhanh": một phiếu 2 chuyến → 1 dòng; số người nhập ghi + NL theo ĐM cộng từ các chuyến (chênh lệch = tiêu thụ − ĐM, chưa có quyết toán)
        LocalDate d = LocalDate.of(2026, 12, 3);
        TransportReportTrip a = trip(1, d, 1, "106", 2);
        TransportReportTrip b = trip(2, d, 1, "106", 3);
        b.setTransportReport(a.getTransportReport());
        a.getTransportReport().setFuelBeginning(300.0);
        a.getTransportReport().setFuelReceived(200.0);
        a.getTransportReport().setFuelEnding(250.0);
        a.getTransportReport().recalculateFuelUsed();
        TransportReportTrip noFuel = trip(3, d, 2, "107", 4);
        when(base.calculate(any())).thenReturn(TripBaseResult.builder().acceptanceProduct("DAT SX").build());
        when(matrix.getGridAt(anyString(), any())).thenReturn(MatrixGridResponse.builder().code("DMNL").build());
        when(fuel.calculate(any(), any(), any(), any())).thenReturn(FuelResult.builder()
                .baseConsumption(new BigDecimal("100")).totalBeforeAdjustment(new BigDecimal("110")).build());

        QuickProductionService.FuelSheet r = service.computeTransportFuel(List.of(a, b, noFuel));

        assertEquals(2, r.rows().size());
        QuickProductionService.FuelRow first = r.rows().get(0);
        assertEquals(5, first.trips());
        assertEquals(0, first.fuelStart().compareTo(new BigDecimal("300")));
        assertEquals(0, first.fuelReceived().compareTo(new BigDecimal("200")));
        assertEquals(0, first.fuelEnd().compareTo(new BigDecimal("250")));
        assertEquals(0, first.fuelUsed().compareTo(new BigDecimal("250")));
        assertEquals(0, first.fuel().compareTo(new BigDecimal("200")));
        assertEquals(0, first.fuelDiff().compareTo(first.fuelUsed().subtract(new BigDecimal("200"))));
        assertNull(first.issue());
        // phiếu chưa khai nhiên liệu vẫn có định mức
        assertEquals(0, r.rows().get(1).fuel().compareTo(new BigDecimal("100")));
        assertNull(r.rows().get(1).fuelUsed());
        assertEquals(QuickProductionService.NO_FUEL_ENTERED, r.rows().get(1).issue());
        assertEquals(1, r.failedTrips());
    }

    @Test
    void shiftVehicleGoesToEarliestEnteredTripNotListOrder() {
        // 2026-12-07 "làm giống excel": số 1 ở chuyến NHẬP ĐẦU TIÊN (id nhỏ nhất) của (ngày, ca, xe), dù danh sách trả về lộn xộn
        LocalDate d = LocalDate.of(2026, 12, 3);
        TransportReportTrip late = trip(30, d, 1, "468", 2);
        TransportReportTrip early = trip(10, d, 1, "468", 3);
        TransportReportTrip mid = trip(20, d, 1, "468", 1);
        TransportReportTrip other = trip(5, d, 1, "469", 1);
        when(base.calculate(any())).thenReturn(TripBaseResult.builder().acceptanceProduct("DAT SX").build());
        when(matrix.getGridAt(anyString(), any())).thenThrow(new RuntimeException("chưa có lưới"));

        QuickProductionService.Result r = service.compute(List.of(late, mid, other, early));

        assertEquals(List.of(0, 0, 1, 1), r.rows().stream().map(QuickProductionService.Row::shiftVehicles).toList());
        assertEquals(10L, r.rows().get(3).tripId());
    }

    @Test
    void fuelStillComputedWhenOnlyAdjustmentGridMissing() {
        // 2026-12-07 lỗi thật: thiếu lưới HS_DIEU_CHINH_NLDM làm cả cột NL tiêu hao theo ĐM trống — chỉ cần DMNL
        LocalDate d = LocalDate.of(2026, 12, 3);
        TransportReportTrip a = trip(1, d, 1, "468", 2);
        TripBaseResult b = TripBaseResult.builder().acceptanceProduct("DAT SX").totalTkm(new BigDecimal("300")).build();
        when(base.calculate(a)).thenReturn(b);
        MatrixGridResponse dmnl = MatrixGridResponse.builder().code("DMNL").build();
        when(matrix.getGridAt(org.mockito.ArgumentMatchers.eq("DMNL"), any())).thenReturn(dmnl);
        when(matrix.getGridAt(org.mockito.ArgumentMatchers.eq("NANG_SUAT_XE"), any())).thenReturn(dmnl);
        when(matrix.getGridAt(org.mockito.ArgumentMatchers.eq("HS_DIEU_CHINH_NLDM"), any())).thenThrow(new RuntimeException("chưa có lưới"));
        when(fuel.calculate(any(), any(), org.mockito.ArgumentMatchers.argThat(g -> g.containsKey("DMNL") && !g.containsKey("HS_DIEU_CHINH_NLDM")), any()))
                .thenReturn(FuelResult.builder().baseConsumption(new BigDecimal("46.5")).build());

        QuickProductionService.Result r = service.compute(List.of(a));

        assertEquals(new BigDecimal("46.5"), r.rows().get(0).fuel());
    }

    @Test
    void dashboardSumsQuickRowsPerDayShiftAndKmIsRouteDistanceTimesTrips() {
        // 2026-12-08: "nối Dashboard với sản lượng trong tab của nhập liệu vận tải" + "Km = Tổng CĐ toàn tuyến"
        LocalDate d = LocalDate.of(2026, 12, 7);
        TransportReportTrip a = trip(1, d, 1, "468", 2);
        TransportReportTrip b = trip(2, d, 1, "468", 3);
        TransportReportTrip c = trip(3, d, 2, "468", 1);
        TransportReportTrip bad = trip(4, d, 1, "468", 4);
        a.setTotalRouteDistanceKm(5.35);
        b.setTotalRouteDistanceKm(3.15);
        c.setTotalRouteDistanceKm(4.3);
        bad.setTotalRouteDistanceKm(2.0);
        when(base.calculate(a)).thenReturn(TripBaseResult.builder().acceptanceProduct("DAT SX")
                .totalM3(new BigDecimal("65")).totalTon(new BigDecimal("77.48")).totalTkm(new BigDecimal("306.046")).build());
        when(base.calculate(b)).thenReturn(TripBaseResult.builder().acceptanceProduct("DAT SX")
                .totalM3(new BigDecimal("97.5")).totalTon(new BigDecimal("116.22")).totalTkm(new BigDecimal("319.6")).build());
        when(base.calculate(c)).thenReturn(TripBaseResult.builder().acceptanceProduct("THAN SX").coal(true)
                .totalM3(new BigDecimal("10")).totalTon(new BigDecimal("15")).totalTkm(new BigDecimal("50")).build());
        when(base.calculate(bad)).thenThrow(new BadRequestException("thiếu Mô hình"));
        when(matrix.getGridAt(anyString(), any())).thenThrow(new RuntimeException("chưa có lưới"));

        List<TransportReportTrip> trips = List.of(a, b, c, bad);
        List<QuickProductionService.DashRow> rows = QuickProductionService.aggregate(trips, service.compute(trips).rows());

        assertEquals(2, rows.size());
        QuickProductionService.DashRow ca1 = rows.get(0);
        assertEquals("1", ca1.shiftName());
        assertEquals(9, ca1.tripCount()); // chuyến lỗi vẫn tính Số chuyến, như bảng Sản lượng nhanh
        assertEquals(new BigDecimal("162.5"), ca1.totalM3());
        assertEquals(new BigDecimal("193.70"), ca1.totalTon());
        assertEquals(new BigDecimal("625.646"), ca1.totalTkm());
        // km = CĐ × Số chuyến: 5,35×2 + 3,15×3 + 2,0×4 = 28,15
        assertEquals(0, new BigDecimal("28.15").compareTo(ca1.totalKmTransport()));
        assertEquals(0, new BigDecimal("4.3").compareTo(rows.get(1).totalKmTransport()));
    }

    @Test
    void dashboardAverageFuelIsFuelReceivedOverOutputNotNorm() {
        // 2026-12-09 (chủ dự án): "Nhiên liệu bình quân = Tổng nhiên liệu lĩnh / sản lượng" — Than từng = 0 vì bản cũ chia NL theo ĐM
        LocalDate d = LocalDate.of(2026, 12, 7);
        TransportReportTrip coal = trip(1, d, 1, "468", 2);
        TransportReportTrip earth = trip(2, d, 1, "468", 6);
        earth.setTransportReport(coal.getTransportReport()); // cùng một phiếu (ngày-ca-xe): NL lĩnh 80 chia theo số chuyến 2:6
        // 2026-12-21 (chủ dự án): tử số là NL SỬ DỤNG = tồn đầu + lĩnh − tồn cuối = 30 + 100 − 50 = 80 (NL lĩnh 100 không dùng thẳng)
        coal.getTransportReport().setFuelBeginning(30.0);
        coal.getTransportReport().setFuelReceived(100.0);
        coal.getTransportReport().setFuelEnding(50.0);
        coal.getTransportReport().setFuelUsed(80.0);
        TransportReportTrip other = trip(3, d, 1, "469", 4); // phiếu khác, chưa nhập NL lĩnh → không vào tử/mẫu số
        TransportReportTrip bad = trip(4, d, 1, "470", 3);   // chuyến lỗi (chưa phân loại) → không nhận phần NL
        bad.getTransportReport().setFuelReceived(50.0);
        when(base.calculate(coal)).thenReturn(TripBaseResult.builder().acceptanceProduct("THAN SX").coal(true)
                .totalM3(new BigDecimal("10")).totalTon(new BigDecimal("20")).totalTkm(new BigDecimal("1")).build());
        when(base.calculate(earth)).thenReturn(TripBaseResult.builder().acceptanceProduct("DAT SX")
                .totalM3(new BigDecimal("30")).totalTon(new BigDecimal("40")).totalTkm(new BigDecimal("1")).build());
        when(base.calculate(other)).thenReturn(TripBaseResult.builder().acceptanceProduct("DAT SX")
                .totalM3(new BigDecimal("99")).totalTon(new BigDecimal("99")).totalTkm(new BigDecimal("1")).build());
        when(base.calculate(bad)).thenThrow(new BadRequestException("thiếu Mô hình"));
        when(matrix.getGridAt(anyString(), any())).thenThrow(new RuntimeException("chưa có lưới")); // không có NL theo ĐM vẫn tính được
        List<TransportReportTrip> trips = List.of(coal, earth, other, bad);
        QuickProductionService.DashRow r = QuickProductionService.aggregate(trips, service.compute(trips).rows()).get(0);
        assertEquals(0, new BigDecimal("20").compareTo(r.vtTonThan()));
        assertEquals(0, new BigDecimal("20").compareTo(r.vtFuelThan())); // 80 × 2/8
        assertEquals(0, new BigDecimal("30").compareTo(r.vtM3Dat()));    // phiếu "other" không có NL lĩnh nên bị loại
        assertEquals(0, new BigDecimal("60").compareTo(r.vtFuelDat()));  // 80 × 6/8
        assertEquals(0, new BigDecimal("2").compareTo(r.vtTkm()));       // Tkm của MỌI chuyến (Than + Đất) thuộc phiếu có NL lĩnh (mẫu số L/1000Tkm); phiếu "other" không có NL lĩnh nên bị loại
    }

    @Test
    void dashboardAveragesAndKhaiThacSplit() {
        // 2026-12-09: Than / Đất theo bảng Khai thác; Km bình quân (mẫu = chuyến có khai CĐ); NL bình quân lít/tấn, lít/m³
        LocalDate d = LocalDate.of(2026, 12, 7);
        TransportReportTrip coal = trip(1, d, 1, "468", 2);
        TransportReportTrip earth = trip(2, d, 1, "468", 3);
        TransportReportTrip noKm = trip(3, d, 1, "468", 5);
        coal.setTotalRouteDistanceKm(4.0);
        earth.setTotalRouteDistanceKm(6.0);
        when(base.calculate(coal)).thenReturn(TripBaseResult.builder().acceptanceProduct("THAN SX").coal(true)
                .totalM3(new BigDecimal("10")).totalTon(new BigDecimal("20")).totalTkm(new BigDecimal("1")).build());
        when(base.calculate(earth)).thenReturn(TripBaseResult.builder().acceptanceProduct("DAT SX")
                .totalM3(new BigDecimal("30")).totalTon(new BigDecimal("40")).totalTkm(new BigDecimal("1")).build());
        when(base.calculate(noKm)).thenReturn(TripBaseResult.builder().acceptanceProduct("DAT SX")
                .totalM3(new BigDecimal("5")).totalTon(new BigDecimal("6")).totalTkm(new BigDecimal("1")).build());
        when(matrix.getGridAt(anyString(), any())).thenThrow(new RuntimeException("chưa có lưới")); // chưa tính được NL
        List<TransportReportTrip> trips = List.of(coal, earth, noKm);
        QuickProductionService.DashRow r = QuickProductionService.aggregate(trips, service.compute(trips).rows()).get(0);
        assertEquals(5, r.kmTripCount()); // 2 + 3 chuyến có khai CĐ; 5 chuyến không khai CĐ không vào mẫu số
        assertEquals("VT", r.source());
        assertEquals(0, BigDecimal.ZERO.compareTo(r.vtFuelThan())); // chưa có NL → không vào tử/mẫu số
        assertEquals(0, BigDecimal.ZERO.compareTo(r.vtTonThan()));

        // bảng Khai thác: chỉ điền hai cột Khai thác, cộng theo khoá chung; chuyến chưa phân loại (kind null) bị bỏ
        var ktRows = List.of(
                ktRow("THAN", null, "12.5"), ktRow("THAN", null, "7.5"), ktRow("DAT", "80", null), ktRow(null, "9", "9"));
        var kt = QuickProductionService.aggregateMining(ktTrips(4), ktRows);
        assertEquals(1, kt.size());
        assertEquals(0, new BigDecimal("20.0").compareTo(kt.get(0).ktThanTon()));
        assertEquals(0, new BigDecimal("80").compareTo(kt.get(0).ktDatM3()));
        // 2026-12-22 "2 bên lấy dữ liệu riêng biệt": dòng ghi nguồn KT, Tổng m3 Khai thác = m³ mọi chuyến đã phân loại (Đất 80; Than không có m³)
        assertEquals("KT", kt.get(0).source());
        assertEquals(0, new BigDecimal("80").compareTo(kt.get(0).ktTotalM3()));
        assertEquals(0, kt.get(0).tripCount()); // không cộng thêm Số chuyến vào dòng Vận tải
        assertEquals(0, BigDecimal.ZERO.compareTo(kt.get(0).ktFuelDat())); // báo cáo chưa có NL tiêu hao → không vào tử/mẫu số
    }

    @Test
    void miningFuelReceivedIsSharedByTripsAndPairedWithDatM3() {
        // 2026-12-10: NL TIÊU HAO của báo cáo máy xúc 90 lít (NL lĩnh 500 không dùng) chia theo số chuyến (Đất 1 + Đất 2 + Than 3 = 6): phần Đất = 90 × 1/6 + 90 × 2/6 = 45 lít
        var report = new com.ecotel.thong_ke_cao_son.model.ExcavationReport();
        report.setFuelReceived(500.0);
        report.setFuelUsed(90.0);
        var trips = ktTrips(3);
        trips.forEach(t -> t.setExcavationReport(report));
        var rows = List.of(ktRowTrips("DAT", "30", null, 1), ktRowTrips("DAT", "60", null, 2), ktRowTrips("THAN", null, "12", 3));
        var kt = QuickProductionService.aggregateMining(trips, rows);
        assertEquals(1, kt.size());
        // 2026-12-22 ("nhiên liệu sử dụng / 1000 m3 (sản lượng m3)"): NL của MỌI chuyến đã phân loại (Đất + Than) = 90 cả báo cáo,
        // mẫu số = sản lượng m³ của các chuyến đó (Than ở đây không có m³) = 30 + 60
        assertEquals(0, new BigDecimal("90").compareTo(kt.get(0).ktFuelDat()));
        assertEquals(0, new BigDecimal("90").compareTo(kt.get(0).ktM3Fuel()));
    }

    @Test
    void deviceFuelPerVehicleAndPerExcavator() {
        // 2026-12-22 (chủ dự án: "di chuột vào ô nhiên liệu bình quân … nổi lên bảng theo từng đầu máy / đầu xe")
        LocalDate d = LocalDate.of(2026, 12, 7);
        TransportReportTrip coal = trip(1, d, 1, "468", 2);
        TransportReportTrip earth = trip(2, d, 1, "468", 6);
        earth.setTransportReport(coal.getTransportReport());
        coal.getTransportReport().setFuelBeginning(30.0);
        coal.getTransportReport().setFuelUsed(80.0);
        TransportReportTrip other = trip(3, d, 1, "469", 4); // xe 469 chưa khai NL → liters null, vẫn có Tkm
        when(base.calculate(coal)).thenReturn(TripBaseResult.builder().acceptanceProduct("THAN SX").coal(true)
                .totalM3(new BigDecimal("10")).totalTon(new BigDecimal("20")).totalTkm(new BigDecimal("3")).build());
        when(base.calculate(earth)).thenReturn(TripBaseResult.builder().acceptanceProduct("DAT SX")
                .totalM3(new BigDecimal("30")).totalTon(new BigDecimal("40")).totalTkm(new BigDecimal("5")).build());
        when(base.calculate(other)).thenReturn(TripBaseResult.builder().acceptanceProduct("DAT SX")
                .totalM3(new BigDecimal("9")).totalTon(new BigDecimal("9")).totalTkm(new BigDecimal("7")).build());
        when(matrix.getGridAt(anyString(), any())).thenThrow(new RuntimeException("chưa có lưới"));
        List<TransportReportTrip> trips = List.of(coal, earth, other);

        var ekg = new com.ecotel.thong_ke_cao_son.model.ExcavatorType();
        ekg.setCode("EKG");
        var report = new com.ecotel.thong_ke_cao_son.model.ExcavationReport();
        report.setExcavatorDevice(new Device());
        report.getExcavatorDevice().setCode("P10.");
        report.getExcavatorDevice().setExcavatorType(ekg);
        report.setFuelReceived(500.0);
        report.setFuelUsed(90.0);
        var kts = ktTrips(2);
        kts.forEach(t -> t.setExcavationReport(report));
        var ktRows = List.of(ktRowTrips("DAT", "30", null, 1), ktRowTrips("THAN", null, "12", 2));

        var dev = QuickProductionService.deviceFuel(trips, service.compute(trips).rows(), kts, ktRows);
        var v468 = dev.stream().filter(x -> "VT".equals(x.group()) && "468".equals(x.code())).findFirst().orElseThrow();
        assertEquals(0, new BigDecimal("80").compareTo(v468.liters()));
        assertEquals(0, new BigDecimal("8").compareTo(v468.base()));
        var v469 = dev.stream().filter(x -> "469".equals(x.code())).findFirst().orElseThrow();
        assertNull(v469.liters());
        assertEquals(0, new BigDecimal("7").compareTo(v469.output()));
        var p10 = dev.stream().filter(x -> "KT".equals(x.group())).findFirst().orElseThrow();
        assertEquals("P10.", p10.code());
        assertEquals("EKG", p10.typeName());
        assertEquals("PXKT2", p10.department());
        assertEquals(0, new BigDecimal("90").compareTo(p10.liters())); // NL sử dụng cả báo cáo (chuyến Đất + Than)
        assertEquals(0, new BigDecimal("30").compareTo(p10.base()));   // sản lượng m³ (Than ở đây không có m³)
    }

    @Test
    void dashboardRowsCarryExcavatorTypeForTheFilter() {
        // 2026-12-22 (chủ dự án: "Cho lọc chủng loại máy xúc bên cạnh"): khoá gom thêm chủng loại máy xúc — hai máy khác chủng loại thành hai dòng
        var pc = new com.ecotel.thong_ke_cao_son.model.ExcavatorType();
        pc.setCode("KomatsuPC2000");
        var ekg = new com.ecotel.thong_ke_cao_son.model.ExcavatorType();
        ekg.setCode("EKG");
        var trips = ktTrips(2);
        var r1 = new com.ecotel.thong_ke_cao_son.model.ExcavationReport();
        r1.setExcavatorDevice(new Device());
        r1.getExcavatorDevice().setExcavatorType(pc);
        var r2 = new com.ecotel.thong_ke_cao_son.model.ExcavationReport();
        r2.setExcavatorDevice(new Device());
        r2.getExcavatorDevice().setExcavatorType(ekg);
        trips.get(0).setExcavationReport(r1);
        trips.get(1).setExcavationReport(r2);
        var kt = QuickProductionService.aggregateMining(trips, List.of(ktRow("DAT", "10", null), ktRow("DAT", "20", null)));
        assertEquals(2, kt.size());
        assertEquals("KomatsuPC2000", kt.get(0).excavatorTypeName());
        assertEquals("EKG", kt.get(1).excavatorTypeName());
        assertEquals(0, new BigDecimal("20").compareTo(kt.get(1).ktDatM3()));
    }

    private static QuickProductionService.Row ktRow(String kind, String m3, String ton) {
        return new QuickProductionService.Row(1L, "2026-12-07", "1", "PXVT1", "PXKT2", "P10.", "CS", kind, null, null, "468", null, null, null,
                null, 1, 0, m3 == null ? null : new BigDecimal(m3), ton == null ? null : new BigDecimal(ton), null, null, null);
    }

    private static QuickProductionService.Row ktRowTrips(String kind, String m3, String ton, int trips) {
        return new QuickProductionService.Row(1L, "2026-12-07", "1", "PXVT1", "PXKT2", "P10.", "CS", kind, null, null, "468", null, null, null,
                null, trips, 0, m3 == null ? null : new BigDecimal(m3), ton == null ? null : new BigDecimal(ton), null, null, null);
    }

    private static List<com.ecotel.thong_ke_cao_son.model.ExcavationReportTrip> ktTrips(int n) {
        List<com.ecotel.thong_ke_cao_son.model.ExcavationReportTrip> l = new java.util.ArrayList<>();
        for (int i = 0; i < n; i++) l.add(new com.ecotel.thong_ke_cao_son.model.ExcavationReportTrip());
        return l;
    }

    @Test
    void reasonStripsTripPrefix() {
        assertEquals("abc", QuickProductionService.reasonOf("Chuyến id=123: abc"));
        assertEquals("xyz", QuickProductionService.reasonOf("xyz"));
        // 2026-12-06: bỏ ngày để mọi ngày cùng lý do gộp một dòng
        assertEquals("Chưa khai báo Tỷ trọng cho chủng loại hàng \"NK1.\"",
                QuickProductionService.reasonOf("Chưa khai báo Tỷ trọng có hiệu lực ngày 2026-12-03 cho chủng loại hàng \"NK1.\""));
    }

    @Test
    void blankDatesFallBackToOneMonthNeverAllHistory() {
        // 2026-12-08 (chủ dự án: "Đổi như bảng lệnh. Đảm bảo luôn nhanh"): trống KHÔNG còn = toàn bộ lịch sử mà = tháng
        LocalDate[] cur = QuickProductionService.range(null, null);
        assertEquals(LocalDate.now().withDayOfMonth(1), cur[0]);
        assertEquals(LocalDate.now().withDayOfMonth(LocalDate.now().lengthOfMonth()), cur[1]);
        LocalDate d = LocalDate.of(2026, 12, 10);
        assertEquals(d, QuickProductionService.range(d, null)[0]);
        assertEquals(LocalDate.of(2026, 12, 31), QuickProductionService.range(d, null)[1]);
        assertEquals(LocalDate.of(2026, 12, 1), QuickProductionService.range(null, d)[0]);
        org.junit.jupiter.api.Assertions.assertThrows(BadRequestException.class,
                () -> QuickProductionService.range(LocalDate.of(2026, 12, 15), d));
        // 2026-12-10: không còn giới hạn số ngày — ô lọc trống ở giao diện (2000..2099) xem được toàn bộ
        assertEquals(LocalDate.of(2099, 12, 31), QuickProductionService.range(LocalDate.of(2000, 1, 1), LocalDate.of(2099, 12, 31))[1]);
    }

    @Test
    void listRangeGuardAllowsAllTimeButStillChecksOrderForListScreens() {
        // Đối chiếu vẫn giới hạn 93 ngày; các màn Nhập liệu / Sản lượng chỉ kiểm thứ tự (2026-12-10)
        org.junit.jupiter.api.Assertions.assertThrows(BadRequestException.class,
                () -> com.ecotel.thong_ke_cao_son.service.DateRangeGuard.requireBounded(LocalDate.of(2000, 1, 1), LocalDate.of(2099, 12, 31)));
        com.ecotel.thong_ke_cao_son.service.DateRangeGuard.requireOrdered(LocalDate.of(2000, 1, 1), LocalDate.of(2099, 12, 31));
        org.junit.jupiter.api.Assertions.assertThrows(BadRequestException.class,
                () -> com.ecotel.thong_ke_cao_son.service.DateRangeGuard.requireOrdered(LocalDate.of(2026, 12, 2), LocalDate.of(2026, 12, 1)));
    }

    @Test
    void sameReasonOnManyDaysIsOneLineWithDateRange() {
        QuickProductionService.Issues issues = new QuickProductionService.Issues();
        issues.add("Chưa khai báo Tỷ trọng có hiệu lực ngày 2026-12-03 cho chủng loại hàng \"NK1.\"", "2026-12-03");
        issues.add("Chưa khai báo Tỷ trọng có hiệu lực ngày 2026-12-01 cho chủng loại hàng \"NK1.\"", "2026-12-01");
        issues.add("Chuyến id=9: chưa khai danh mục Mô hình có hiệu lực ngày 2026-12-02 cho chủng loại hàng \"NK1.\"", "2026-12-02");
        issues.add("Chưa khai báo Tỷ trọng có hiệu lực ngày 2026-12-04 cho chủng loại hàng \"NK1.\"", "2026-12-04");
        List<QuickProductionService.Issue> list = issues.list();
        assertEquals(2, list.size());
        assertEquals(new QuickProductionService.Issue("Chưa khai báo Tỷ trọng cho chủng loại hàng \"NK1.\"", 3, "2026-12-01", "2026-12-04"), list.get(0));
        assertEquals(1, list.get(1).count());
    }
}
