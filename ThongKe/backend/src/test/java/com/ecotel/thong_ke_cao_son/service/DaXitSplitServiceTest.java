package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.model.CargoGroup;
import com.ecotel.thong_ke_cao_son.model.CargoType;
import com.ecotel.thong_ke_cao_son.model.Device;
import com.ecotel.thong_ke_cao_son.model.ExcavationArea;
import com.ecotel.thong_ke_cao_son.model.TransportReport;
import com.ecotel.thong_ke_cao_son.model.TransportReportTrip;
import com.ecotel.thong_ke_cao_son.model.UnloadingPoint;
import com.ecotel.thong_ke_cao_son.repository.CargoTypeRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** Tách đá lẫn than nguyên khai: NKSXLĐ tự sinh dòng DaXit.NK (số chuyến 0, chưa có Trừ vơi) — xem {@link DaXitSplitService}. */
class DaXitSplitServiceTest {

    private DaXitSplitService svc;
    private CargoType coal, daxit, other;
    private ExcavationArea cs, kc;
    private Device hx;
    private UnloadingPoint dump;

    @BeforeEach
    void setUp() {
        CargoTypeRepository repo = mock(CargoTypeRepository.class);
        CargoGroup g = new CargoGroup();
        coal = cargo(1L, "NKSXLĐ", g);
        daxit = cargo(2L, "DaXit.NK", g);
        other = cargo(3L, "NKSXLĐ_CN", g);
        when(repo.findByCode("DaXit.NK")).thenReturn(Optional.of(daxit));
        svc = new DaXitSplitService(repo);
        cs = area(1L, "CS");
        kc = area(2L, "KC");
        hx = new Device();
        hx.setId(7L);
        dump = new UnloadingPoint();
        dump.setId(9L);
    }

    private static CargoType cargo(long id, String code, CargoGroup g) {
        CargoType c = new CargoType();
        c.setId(id);
        c.setCode(code);
        c.setCargoGroup(g);
        return c;
    }

    private static ExcavationArea area(long id, String code) {
        ExcavationArea a = new ExcavationArea();
        a.setId(id);
        a.setCode(code);
        return a;
    }

    private TransportReportTrip trip(TransportReport r, CargoType c, ExcavationArea a, int count, double distance) {
        TransportReportTrip t = new TransportReportTrip();
        t.setTransportReport(r);
        t.setCargoType(c);
        t.setExcavationArea(a);
        t.setExcavator(hx);
        t.setUnloadingPoint(dump);
        t.setTripCount(count);
        t.setTotalRouteDistanceKm(distance);
        t.setProvisionalModel(new BigDecimal("32")); // không được chép sang dòng đá
        return t;
    }

    private long countOf(TransportReport r, CargoType c) {
        return r.getTrips().stream().filter(t -> t.getCargoType() == c).count();
    }

    @Test
    void nksxldMoiSinhDongDaXitCungThongTinSoChuyenBang0() {
        TransportReport r = new TransportReport();
        TransportReportTrip src = trip(r, coal, cs, 15, 3.95);
        r.getTrips().add(src);

        int created = svc.sync(r, Set.of());

        assertEquals(1, created);
        TransportReportTrip twin = r.getTrips().stream().filter(t -> t.getCargoType() == daxit).findFirst().orElseThrow();
        assertEquals(0, twin.getTripCount());
        assertEquals(3.95, twin.getTotalRouteDistanceKm());
        assertEquals(hx, twin.getExcavator());
        assertEquals(dump, twin.getUnloadingPoint());
        assertEquals(cs, twin.getExcavationArea());
        assertNull(twin.getDeductionAmount());   // user nhập Trừ vơi sau
        assertNull(twin.getProvisionalModel());  // không chép số tạm tính của chuyến than
    }

    @Test
    void chiSinhOKhuVucCsVaKhongSinhChoChungLoaiKhac() {
        TransportReport r = new TransportReport();
        r.getTrips().add(trip(r, coal, kc, 5, 2.0));  // KC: chưa làm (làm CS trước)
        r.getTrips().add(trip(r, other, cs, 5, 2.0)); // NKSXLĐ_CN: xử lý sau
        assertEquals(0, svc.sync(r, Set.of()));
        assertEquals(0, countOf(r, daxit));
    }

    @Test
    void moiDongNksxldMotDongDaRieng() {
        // 2026-12-26 (chủ dự án): có bao nhiêu dòng NKSXLĐ thì tách đúng số dòng DaXit.NK — hai dòng chỉ khác Số chuyến vẫn mỗi dòng một dòng đá
        TransportReport r = new TransportReport();
        r.getTrips().add(trip(r, coal, cs, 15, 3.95));
        r.getTrips().add(trip(r, coal, cs, 7, 3.95));
        assertEquals(2, svc.sync(r, Set.of()));
        assertEquals(2, countOf(r, daxit));
        List<Integer> seqs = r.getTrips().stream().filter(t -> t.getCargoType() == daxit).map(TransportReportTrip::getRockSeq).sorted().toList();
        assertEquals(List.of(1, 2), seqs); // khác rockSeq nên không phạm khoá chống trùng
        assertEquals(0, svc.sync(r, svc.coalSignatures(r))); // đồng bộ lại không sinh thêm
        assertEquals(2, countOf(r, daxit));
    }

    @Test
    void dongDaCuMotDongThiSinhBuDongConThieuVaDanhSoLai() {
        TransportReport r = new TransportReport();
        r.setReportDate(java.time.LocalDate.of(2026, 11, 20));
        r.getTrips().add(trip(r, coal, cs, 6, 3.95));
        r.getTrips().add(trip(r, coal, cs, 2, 3.95));
        TransportReportTrip legacy = trip(r, daxit, cs, 0, 3.95); // dòng đá gộp cũ (rockSeq 0)
        r.getTrips().add(legacy);
        assertEquals(1, svc.ensureTwins(r));
        assertEquals(2, countOf(r, daxit));
        assertEquals(1, legacy.getRockSeq());
    }

    @Test
    void xoaMotTrongHaiDongNksxldGoDongDaThuaChuaNhapTruVoi() {
        TransportReport r = new TransportReport();
        TransportReportTrip a = trip(r, coal, cs, 15, 3.95);
        TransportReportTrip b = trip(r, coal, cs, 7, 3.95);
        r.getTrips().add(a);
        r.getTrips().add(b);
        svc.sync(r, Set.of());
        Set<List<Object>> old = svc.coalSignatures(r);
        r.getTrips().remove(b);
        svc.sync(r, old);
        assertEquals(1, countOf(r, daxit)); // còn 1 dòng NKSXLĐ → còn 1 dòng đá
    }

    @Test
    void ghepCapDongDaThuKVoiDongNksxldThuK() {
        assertEquals(List.of(0), DaXitSplitService.coalIndexesOfTwin(0, 2, 2));
        assertEquals(List.of(1), DaXitSplitService.coalIndexesOfTwin(1, 2, 2));
        // thiếu dòng đá: dòng đá cuối nhận nốt các dòng NKSXLĐ còn lại
        assertEquals(List.of(0, 1, 2), DaXitSplitService.coalIndexesOfTwin(0, 3, 1));
        // thừa dòng đá: dòng đá thừa không phụ trách dòng NKSXLĐ nào
        assertEquals(List.of(), DaXitSplitService.coalIndexesOfTwin(1, 1, 2));
        assertEquals(0, DaXitSplitService.twinIndexOfCoal(0, 2));
        assertEquals(1, DaXitSplitService.twinIndexOfCoal(5, 2));
        assertEquals(-1, DaXitSplitService.twinIndexOfCoal(0, 0));
    }

    @Test
    void daCoDongDaCungChuKyThiKhongSinhThem() {
        TransportReport r = new TransportReport();
        r.getTrips().add(trip(r, coal, cs, 15, 3.95));
        r.getTrips().add(trip(r, daxit, cs, 0, 3.95)); // user đã nhập tay dòng đá (dữ liệu cũ)
        assertEquals(0, svc.sync(r, Set.of()));
        assertEquals(1, countOf(r, daxit));
    }

    @Test
    void ngayMuaKhongNamTrongChuKy_dongDaMuaVanGhepVoiChuyenThanKhongMua() {
        // 2026-12-26: chỉ tick Ngày mưa cho dòng DaXit.NK, chuyến than giữ nguyên → không được sinh thêm dòng đá trùng
        TransportReport r = new TransportReport();
        TransportReportTrip src = trip(r, coal, cs, 15, 3.95);
        TransportReportTrip twin = trip(r, daxit, cs, 0, 3.95);
        twin.setRainyDay(true);
        r.getTrips().add(src);
        r.getTrips().add(twin);
        assertEquals(DaXitSplitService.signatureOf(src), DaXitSplitService.signatureOf(twin));
        assertEquals(0, svc.sync(r, Set.of()));
        assertEquals(1, countOf(r, daxit));
    }

    @Test
    void chuyenCuLuuLaiKhongBiSinhBu() {
        TransportReport r = new TransportReport();
        r.getTrips().add(trip(r, coal, cs, 15, 3.95));
        Set<List<Object>> old = svc.coalSignatures(r); // chữ ký đã có TRƯỚC lần lưu này
        assertEquals(0, svc.sync(r, old));
        assertEquals(0, countOf(r, daxit));
    }

    @Test
    void tuNetFromChuyenCuThieuDongDaCungDuocSinh() {
        // 2026-12-22, chủ dự án: "pm phải sinh tự động chứ" — chuyến T12 nhập trước khi có tính năng vẫn được sinh dòng đá
        TransportReport r = new TransportReport();
        r.setReportDate(java.time.LocalDate.of(2026, 12, 5));
        r.getTrips().add(trip(r, coal, cs, 15, 3.95));
        assertEquals(1, svc.sync(r, svc.coalSignatures(r)));
        assertEquals(0, svc.ensureTwins(r)); // đã có thì không sinh thêm
        assertEquals(1, countOf(r, daxit));
    }

    @Test
    void thang11CungTuSinh() { // 2026-12-24: "bây giờ tôi muốn chạy tự động hết" — T11 xoá dòng nhập tay, PM tự sinh
        TransportReport r = new TransportReport();
        r.setReportDate(java.time.LocalDate.of(2026, 11, 20));
        r.getTrips().add(trip(r, coal, cs, 15, 3.95));
        assertEquals(1, svc.ensureTwins(r));
        assertEquals(1, countOf(r, daxit));
    }

    @Test
    void truocNetFromKhongSinhBu() {
        TransportReport r = new TransportReport();
        r.setReportDate(java.time.LocalDate.of(2026, 10, 20)); // trước NET_FROM (01/11)
        r.getTrips().add(trip(r, coal, cs, 15, 3.95));
        assertEquals(0, svc.ensureTwins(r));
        assertEquals(0, svc.sync(r, svc.coalSignatures(r)));
        assertEquals(0, countOf(r, daxit));
    }


    /** 2026-12-27: Ca xe tự tính (dòng đầu của xe trong ca = 1, các dòng sau trống) — không được ảnh hưởng việc ghép dòng đá với chuyến NKSXLĐ. */
    @Test
    void caXeKhongNamTrongChuKyGhepDongDa() {
        TransportReport r = new TransportReport();
        TransportReportTrip a = trip(r, coal, cs, 15, 3.95);
        a.setVehicleShift((short) 1); // chuyến đầu của xe trong ca
        r.getTrips().add(a);
        svc.sync(r, Set.of());
        assertEquals(1, countOf(r, daxit));
        // dòng đá có Ca xe để trống, chuyến than có Ca xe = 1 → vẫn ghép cặp, chạy lại không sinh thêm
        assertEquals(0, svc.ensureTwins(r));
        assertEquals(1, countOf(r, daxit));
        // đổi Ca xe của chuyến than (xe khác lên làm dòng đầu) cũng không làm lệch cặp
        a.setVehicleShift(null);
        assertEquals(0, svc.sync(r, svc.coalSignatures(r)));
        assertEquals(1, countOf(r, daxit));
    }
    @Test
    void xoaNksxldThiGoDongDaChuaNhapTruVoiNhungGiuDongDaNhap() {
        TransportReport r = new TransportReport();
        TransportReportTrip a = trip(r, coal, cs, 15, 3.95);
        TransportReportTrip b = trip(r, coal, cs, 7, 2.85);
        r.getTrips().add(a);
        r.getTrips().add(b);
        svc.sync(r, Set.of());
        assertEquals(2, countOf(r, daxit));

        // user nhập Trừ vơi cho dòng đá của b
        r.getTrips().stream().filter(t -> t.getCargoType() == daxit && t.getTotalRouteDistanceKm() == 2.85)
                .forEach(t -> t.setDeductionAmount(new BigDecimal("-4.45")));

        Set<List<Object>> old = svc.coalSignatures(r);
        r.getTrips().remove(a);
        r.getTrips().remove(b);
        svc.sync(r, old);

        // dòng đá của a (chưa nhập) bị gỡ; dòng đá của b (đã nhập Trừ vơi) được giữ
        assertEquals(1, countOf(r, daxit));
        assertTrue(r.getTrips().stream().allMatch(t -> t.getDeductionAmount() != null));
    }

    @Test
    void thangCoHeSoTruDaThiTruVoiDoPhanMemTuDienNenVanGoDongDa() {
        // 2026-12-23: tháng có Hệ số trừ đá → Trừ vơi dòng DaXit.NK do phần mềm tự điền từ chuyến NKSXLĐ; xoá chuyến NKSXLĐ thì dòng đá cũng đi
        com.ecotel.thong_ke_cao_son.service.RockDeductionCoefficientService rock =
                mock(com.ecotel.thong_ke_cao_son.service.RockDeductionCoefficientService.class);
        when(rock.rowFor(java.time.YearMonth.of(2026, 12)))
                .thenReturn(Optional.of(new com.ecotel.thong_ke_cao_son.model.RockDeductionCoefficient()));
        svc.setRockDeductionService(rock);
        TransportReport r = new TransportReport();
        r.setReportDate(java.time.LocalDate.of(2026, 12, 10));
        TransportReportTrip a = trip(r, coal, cs, 15, 3.95);
        r.getTrips().add(a);
        svc.sync(r, Set.of());
        r.getTrips().stream().filter(t -> t.getCargoType() == daxit).forEach(t -> t.setDeductionAmount(new BigDecimal("22.927")));

        Set<List<Object>> old = svc.coalSignatures(r);
        r.getTrips().remove(a);
        svc.sync(r, old);

        assertEquals(0, countOf(r, daxit));
    }
}
