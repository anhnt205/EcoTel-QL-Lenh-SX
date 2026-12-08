package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.ReconciliationSearchRequest;
import com.ecotel.thong_ke_cao_son.dto.response.ReconciliationVehicleSummaryResponse;
import com.ecotel.thong_ke_cao_son.enums.ApprovalStatus;
import com.ecotel.thong_ke_cao_son.model.*;
import com.ecotel.thong_ke_cao_son.permission.PermissionDto;
import com.ecotel.thong_ke_cao_son.repository.*;
import com.ecotel.thong_ke_cao_son.security.AppUserDetails;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

/**
 * 2026-12-03 (chủ dự án): Đối chiếu theo ĐƠN VỊ NGƯỜI NHẬP chuyến — "lấy theo đơn vị của người nhập nhé", và
 * "vận tải báo chuyến cho xe 938, 939, 940, thì sẽ nhìn được số chuyến bên khai thác báo cho 3 xe này để đối chiếu".
 */
@ExtendWith(MockitoExtension.class)
class ReconciliationCreatorScopeTest {

    @Mock private TransportReportTripRepository transportReportTripRepository;
    @Mock private ExcavationReportTripRepository excavationReportTripRepository;
    @Mock private ReconciliationDecisionRepository reconciliationDecisionRepository;
    @Mock private ReconciliationDataHistoryRepository reconciliationDataHistoryRepository;
    @Mock private CargoTypeRepository cargoTypeRepository;
    @Mock private UserRepository userRepository;
    @Mock private TransportReportRepository transportReportRepository;
    @Mock private ExcavationReportRepository excavationReportRepository;
    @Mock private ReconciliationEventPublisher reconciliationEventPublisher;

    private static final LocalDate DATE = LocalDate.of(2026, 12, 3);

    @AfterEach
    void clearContext() {
        SecurityContextHolder.clearContext();
    }

    private ReconciliationService newService() {
        return new ReconciliationService(transportReportTripRepository, excavationReportTripRepository,
                reconciliationDecisionRepository, reconciliationDataHistoryRepository, cargoTypeRepository,
                userRepository, transportReportRepository, excavationReportRepository, reconciliationEventPublisher);
    }

    private static void loginAs(Long departmentId) {
        AppUserDetails user = AppUserDetails.builder()
                .permissions(Map.of("reconciliation", PermissionDto.builder().r(true).build()))
                .departmentId(departmentId).fullDataScope(false).build();
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(user, null, user.getAuthorities()));
    }

    private static Department dept(long id) {
        Department d = new Department();
        d.setId(id);
        return d;
    }

    private static Device device(long id, Department d) {
        Device v = new Device();
        v.setId(id);
        v.setCode(String.valueOf(id));
        v.setDepartment(d);
        return v;
    }

    private static User userIn(long id, Department d) {
        User u = new User();
        u.setId(id);
        u.setDepartment(d);
        return u;
    }

    private static Shift shift() {
        Shift s = new Shift();
        s.setId(1L);
        s.setName(1);
        return s;
    }

    private static CargoType cargo() {
        CargoType c = new CargoType();
        c.setId(5L);
        c.setName("Đất");
        return c;
    }

    private static TransportReportTrip transport(long id, Device vehicle, Device excavator, User creator) {
        TransportReport r = new TransportReport();
        r.setReportDate(DATE);
        r.setShift(shift());
        r.setVehicle(vehicle);
        TransportReportTrip t = new TransportReportTrip();
        t.setId(id);
        t.setTransportReport(r);
        t.setExcavator(excavator);
        t.setCargoType(cargo());
        t.setTripCount(3);
        t.setLoadLevel(new LoadLevel());
        t.setStatus(ApprovalStatus.PENDING);
        t.setCreatedBy(creator);
        return t;
    }

    private static ExcavationReportTrip excavation(long id, Device vehicle, Device excavator, User creator) {
        ExcavationReport r = new ExcavationReport();
        r.setReportDate(DATE);
        r.setShift(shift());
        r.setExcavatorDevice(excavator);
        ExcavationReportTrip t = new ExcavationReportTrip();
        t.setId(id);
        t.setExcavationReport(r);
        t.setVehicle(vehicle);
        t.setCargoType(cargo());
        t.setTripCount(3);
        t.setLoadLevel(new LoadLevel());
        t.setStatus(ApprovalStatus.PENDING);
        t.setCreatedBy(creator);
        return t;
    }

    @Test
    void vanTaiThayChuyenKhaiThacCuaXeMinhBaoVaChuyenDonViMinhNhap() {
        Department vt1 = dept(1), vt3 = dept(3), kt = dept(7);
        User nguoiVt1 = userIn(100, vt1);
        User nguoiKt = userIn(200, kt);
        Device xe938 = device(938, vt3);   // xe của đơn vị khác nhưng người đơn vị VT1 nhập → VT1 thấy
        Device xe999 = device(999, vt3);
        Device mx20 = device(20, kt), mx21 = device(21, kt);

        TransportReportTrip vt938 = transport(1, xe938, mx20, nguoiVt1);
        ExcavationReportTrip kt938KhacMayXuc = excavation(11, xe938, mx21, nguoiKt); // không ghép được cặp, vẫn hiện
        ExcavationReportTrip kt999 = excavation(12, xe999, mx21, nguoiKt);          // xe VT1 không báo → ẩn

        when(transportReportTripRepository.findForReconciliation(DATE, DATE, null, null)).thenReturn(List.of(vt938));
        when(excavationReportTripRepository.findForReconciliation(DATE, DATE, null, null))
                .thenReturn(List.of(kt938KhacMayXuc, kt999));

        loginAs(1L);
        ReconciliationSearchRequest req = new ReconciliationSearchRequest();
        req.setFromDate(DATE);
        req.setToDate(DATE);
        List<ReconciliationVehicleSummaryResponse> rows = newService().vehicleSummary(req);

        assertThat(rows).extracting(ReconciliationVehicleSummaryResponse::getVehicleCode).containsOnly("938");
        assertThat(rows).hasSize(2); // dòng Vận tải (MX20) + dòng Khai thác (MX21) của xe 938
    }

    @Test
    void donViKhacKhongThayChuyenDoDonViVt1Nhap() {
        Department vt1 = dept(1), vt3 = dept(3), kt = dept(7);
        Device xe938 = device(938, vt3);
        TransportReportTrip vt938 = transport(1, xe938, device(20, kt), userIn(100, vt1));
        when(transportReportTripRepository.findForReconciliation(DATE, DATE, null, null)).thenReturn(List.of(vt938));
        when(excavationReportTripRepository.findForReconciliation(DATE, DATE, null, null)).thenReturn(List.of());

        loginAs(3L); // đơn vị của XE nhưng không phải đơn vị người nhập
        ReconciliationSearchRequest req = new ReconciliationSearchRequest();
        req.setFromDate(DATE);
        req.setToDate(DATE);
        assertThat(newService().vehicleSummary(req)).isEmpty();
    }

    /** 2026-12-08: tài khoản Nhân viên (nhập tự do = fullDataScope, nhưng ownUnitView) chỉ THẤY chuyến mình/đơn vị mình nhập. */
    @Test
    void nhanVienChiThayChuyenDonViMinhNhapDuNhapTuDo() {
        Department vt1 = dept(1), vt3 = dept(3), kt = dept(7);
        Device xe938 = device(938, vt3), xe940 = device(940, vt3);
        TransportReportTrip cuaVt1 = transport(1, xe938, device(20, kt), userIn(100, vt1));
        TransportReportTrip cuaVt3 = transport(2, xe940, device(20, kt), userIn(300, vt3));
        when(transportReportTripRepository.findForReconciliation(DATE, DATE, null, null)).thenReturn(List.of(cuaVt1, cuaVt3));
        when(excavationReportTripRepository.findForReconciliation(DATE, DATE, null, null)).thenReturn(List.of());
        ReconciliationSearchRequest req = new ReconciliationSearchRequest();
        req.setFromDate(DATE);
        req.setToDate(DATE);

        login(AppUserDetails.builder().departmentId(1L).fullDataScope(true).ownUnitView(true));
        assertThat(newService().vehicleSummary(req)).extracting(ReconciliationVehicleSummaryResponse::getVehicleCode)
                .containsOnly("938");

        login(AppUserDetails.builder().departmentId(1L).fullDataScope(true).ownUnitView(false)); // quản lý/điều độ/admin
        assertThat(newService().vehicleSummary(req)).extracting(ReconciliationVehicleSummaryResponse::getVehicleCode)
                .containsOnly("938", "940");
    }

    /** 2026-12-08: "đối chiếu thì nhìn được dữ liệu nhập theo đầu xe" — Khai thác (phạm vi của tôi) thấy chuyến Vận tải của xe mình báo. */
    @Test
    void khaiThacThayVanTaiCuaDauXeMinhBao() {
        Department vt3 = dept(3), kt = dept(7);
        User toiKt = userIn(200, kt);
        Device xe938 = device(938, vt3), xe940 = device(940, vt3);
        Device mx20 = device(20, kt), mx21 = device(21, kt);
        TransportReportTrip vt938 = transport(1, xe938, mx21, userIn(300, vt3)); // khác máy xúc → không ghép cặp
        TransportReportTrip vt940 = transport(2, xe940, mx20, userIn(300, vt3));
        ExcavationReportTrip kt938 = excavation(11, xe938, mx20, toiKt);
        when(transportReportTripRepository.findForReconciliation(DATE, DATE, null, null)).thenReturn(List.of(vt938, vt940));
        when(excavationReportTripRepository.findForReconciliation(DATE, DATE, null, null)).thenReturn(List.of(kt938));
        ReconciliationSearchRequest req = new ReconciliationSearchRequest();
        req.setFromDate(DATE);
        req.setToDate(DATE);

        login(AppUserDetails.builder().departmentId(7L).fullDataScope(true).localUserId(200L)
                .dataScopes(Map.of("reconciliation", "own")));
        assertThat(newService().vehicleSummary(req)).extracting(ReconciliationVehicleSummaryResponse::getVehicleCode)
                .containsOnly("938"); // KT của mình + VT xe 938 (đầu xe mình báo); xe 940 ẩn
    }

    private static void login(AppUserDetails.AppUserDetailsBuilder b) {
        AppUserDetails user = b.permissions(Map.of("reconciliation", PermissionDto.builder().r(true).build())).build();
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(user, null, user.getAuthorities()));
    }
}
