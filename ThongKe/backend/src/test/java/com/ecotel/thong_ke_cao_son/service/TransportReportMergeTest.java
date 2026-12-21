package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.TransportReportRequest;
import com.ecotel.thong_ke_cao_son.dto.request.TransportReportTripRequest;
import com.ecotel.thong_ke_cao_son.enums.LoadLevelType;
import com.ecotel.thong_ke_cao_son.mapper.TransportReportMapper;
import com.ecotel.thong_ke_cao_son.model.*;
import com.ecotel.thong_ke_cao_son.permission.PermissionDto;
import com.ecotel.thong_ke_cao_son.repository.*;
import com.ecotel.thong_ke_cao_son.security.AppUserDetails;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * 2026-12-04 — lỗi thật "Tạo mới thất bại: Data integrity violation" (nhập 215 dòng Vận tải): đã có phiếu cùng
 * (Ngày, Ca, Số xe, Thẻ lương) → phải THÊM CHUYẾN vào phiếu đó, không tạo phiếu mới vi phạm uk_transport_report_key.
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class TransportReportMergeTest {

    @Mock TransportReportRepository transportReportRepository;
    @Mock TransportReportTripRepository transportReportTripRepository;
    @Mock ReconciliationDecisionRepository reconciliationDecisionRepository;
    @Mock ShiftRepository shiftRepository;
    @Mock DeviceRepository deviceRepository;
    @Mock UserRepository userRepository;
    @Mock LocationRepository locationRepository;
    @Mock ExcavationAreaRepository excavationAreaRepository;
    @Mock ReceivingPointRepository receivingPointRepository;
    @Mock UnloadingPointRepository unloadingPointRepository;
    @Mock CargoTypeRepository cargoTypeRepository;
    @Mock ReceivingFloorGroupCalculator floorGroupCalculator;
    @Mock TransportReportMapper transportReportMapper;
    @Mock ReconciliationEventPublisher reconciliationEventPublisher;
    @Mock ReconciliationService reconciliationService;

    private static final LocalDate DAY = LocalDate.of(2026, 11, 1);
    private TransportReportService service;

    @BeforeEach
    void setUp() {
        service = new TransportReportService(transportReportRepository, transportReportTripRepository,
                reconciliationDecisionRepository, shiftRepository, deviceRepository, userRepository,
                locationRepository, excavationAreaRepository, receivingPointRepository, unloadingPointRepository,
                cargoTypeRepository, floorGroupCalculator, transportReportMapper, reconciliationEventPublisher,
                reconciliationService, new DaXitSplitService(cargoTypeRepository));
        AppUserDetails user = AppUserDetails.builder()
                .permissions(Map.of("transport-reports", PermissionDto.builder().r(true).c(true).u(true).build()))
                .fullDataScope(true)
                .build();
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(user, null, user.getAuthorities()));
        when(transportReportMapper.toTripEntity(any())).thenAnswer(i -> new TransportReportTrip());
        when(excavationAreaRepository.findById(anyLong())).thenReturn(Optional.of(new ExcavationArea()));
        when(deviceRepository.findById(anyLong())).thenReturn(Optional.of(new Device()));
        when(receivingPointRepository.findById(anyLong())).thenReturn(Optional.of(new ReceivingPoint()));
        when(unloadingPointRepository.findById(anyLong())).thenReturn(Optional.of(new UnloadingPoint()));
        when(cargoTypeRepository.findById(anyLong())).thenReturn(Optional.of(new CargoType()));
        when(transportReportRepository.save(any())).thenAnswer(i -> i.getArgument(0));
    }

    @AfterEach
    void clear() {
        SecurityContextHolder.clearContext();
    }

    private static TransportReportRequest request() {
        TransportReportTripRequest t = new TransportReportTripRequest();
        t.setExcavationAreaId(1L);
        t.setExcavatorDeviceId(2L);
        t.setLoadingPointId(3L);
        t.setUnloadingPointId(4L);
        t.setCargoTypeId(5L);
        t.setTripCount(3);
        t.setLoadLevelType(LoadLevelType.FULL_LOAD);
        TransportReportRequest r = new TransportReportRequest();
        r.setReportDate(DAY);
        r.setShiftId(1L);
        r.setVehicleId(14111L);
        r.setEmployeeId(199L);
        r.setFuelReceived(500.0);
        r.setTrips(List.of(t));
        return r;
    }

    @Test
    void phieuCungKhoaDaCo_thiThemChuyenVaoPhieuDo_khongTaoPhieuMoi() {
        Device vehicle = new Device();
        ExcavationArea area = new ExcavationArea();
        TransportReport existing = new TransportReport();
        existing.setId(9L);
        existing.setReportDate(DAY);
        existing.setVehicle(vehicle);
        existing.setFuelBeginning(394.0);
        existing.setFuelEnding(532.0);
        existing.setFuelReceived(100.0);
        existing.setTrips(new ArrayList<>(List.of(new TransportReportTrip())));
        when(transportReportRepository.findByReportDateAndShiftIdAndVehicleIdAndEmployeeId(DAY, 1L, 14111L, 199L))
                .thenReturn(Optional.of(existing));
        void_(area);

        service.create(request());

        assertThat(existing.getTrips()).hasSize(2); // chuyến cũ + chuyến mới
        assertThat(existing.getFuelReceived()).isEqualTo(500.0); // ô có nhập thì ghi đè
        assertThat(existing.getFuelBeginning()).isEqualTo(394.0); // ô không nhập thì giữ nguyên
        verify(transportReportRepository).save(existing);
        verify(transportReportMapper, never()).toEntity(any());
    }

    /** 2026-12-20 (chủ dự án: "tắt nhập bắt buộc số thẻ lương"): không có thẻ lương → gộp vào phiếu CHƯA gán thẻ lương của (ngày, ca, xe). */
    @Test
    void khongCoTheLuong_thiGopVaoPhieuChuaGanTheLuong() {
        TransportReport existing = new TransportReport();
        existing.setId(10L);
        existing.setReportDate(DAY);
        existing.setVehicle(new Device());
        existing.setTrips(new ArrayList<>(List.of(new TransportReportTrip())));
        when(transportReportRepository.findByReportDateAndShiftIdAndVehicleIdAndEmployeeIsNull(DAY, 1L, 14111L))
                .thenReturn(Optional.of(existing));
        TransportReportRequest req = request();
        req.setEmployeeId(null);
        req.getTrips().get(0).setTripCount(null); // số chuyến trống cũng không bắt buộc → 0

        service.create(req);

        assertThat(existing.getTrips()).hasSize(2);
        assertThat(existing.getTrips().get(1).getTripCount()).isZero();
        verify(transportReportMapper, never()).toEntity(any());
        verify(userRepository, never()).findById(anyLong());
    }

    @Test
    void khongCoTheLuong_vaChuaCoPhieu_thiTaoPhieuKhongGanNhanVien() {
        TransportReport fresh = new TransportReport();
        fresh.setTrips(new ArrayList<>());
        when(transportReportRepository.findByReportDateAndShiftIdAndVehicleIdAndEmployeeIsNull(DAY, 1L, 14111L))
                .thenReturn(Optional.empty());
        when(transportReportMapper.toEntity(any())).thenReturn(fresh);
        when(shiftRepository.findById(anyLong())).thenReturn(Optional.of(new Shift()));
        TransportReportRequest req = request();
        req.setEmployeeId(null);

        service.create(req);

        assertThat(fresh.getEmployee()).isNull();
        verify(userRepository, never()).findById(anyLong());
    }

    private static void void_(Object o) {
        // giữ biến cho dễ đọc kịch bản
    }
}
