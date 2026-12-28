package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.ExcavationReportRequest;
import com.ecotel.thong_ke_cao_son.dto.request.ExcavationReportTripRequest;
import com.ecotel.thong_ke_cao_son.dto.request.ReconciliationSupplementRequest;
import com.ecotel.thong_ke_cao_son.dto.request.TransportReportRequest;
import com.ecotel.thong_ke_cao_son.dto.request.TransportReportTripRequest;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.exception.ForbiddenException;
import com.ecotel.thong_ke_cao_son.exception.ResourceNotFoundException;
import com.ecotel.thong_ke_cao_son.model.*;
import com.ecotel.thong_ke_cao_son.repository.ExcavationReportTripRepository;
import com.ecotel.thong_ke_cao_son.repository.TransportReportRepository;
import com.ecotel.thong_ke_cao_son.repository.TransportReportTripRepository;
import com.ecotel.thong_ke_cao_son.security.AppUserDetails;
import com.ecotel.thong_ke_cao_son.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.function.Function;

/**
 * BỔ SUNG CHUYẾN TỪ ĐỐI CHIẾU (2026-12-04, chủ dự án: "bạn nên cho thêm phương án để 1 trong 2 bên bổ sung chuyến ấy, bổ
 * sung thẳng vào bảng này rồi ăn ngược ra bảng báo chuyến"). Dòng chỉ có một bên → bên còn lại bấm "Bổ sung", sửa nếu cần,
 * lưu → máy chủ tạo chuyến THẬT ở Nhập liệu bên đó (đi qua đúng service tạo phiếu: khoá sổ, phạm vi đơn vị, người nhập), lấy
 * thông tin chung theo chuyến nguồn: Ngày, Ca, Số xe, Máy xúc, Khu vực xúc, Nơi dỡ tải + 5 ô đối chiếu.
 * Quyền: bổ sung Vận tải cần quyền THÊM ở Nhập liệu Vận tải, bổ sung Khai thác cần quyền THÊM ở Nhập liệu Khai thác.
 */
@Service
@RequiredArgsConstructor
public class ReconciliationSupplementService {

    private final TransportReportTripRepository transportReportTripRepository;
    private final ExcavationReportTripRepository excavationReportTripRepository;
    private final TransportReportRepository transportReportRepository;
    private final TransportReportService transportReportService;
    private final ExcavationReportService excavationReportService;

    @Transactional
    public void supplement(ReconciliationSupplementRequest req) {
        boolean fromVt = req.getSourceTransportTripId() != null;
        if (fromVt == (req.getSourceExcavationTripId() != null)) {
            throw new BadRequestException("Chọn đúng một chuyến nguồn (Vận tải hoặc Khai thác)");
        }
        if (fromVt) toExcavation(req);
        else toTransport(req);
    }

    /** Có chuyến Vận tải, thiếu Khai thác → tạo chuyến Khai thác. */
    private void toExcavation(ReconciliationSupplementRequest req) {
        assertCreate("excavation-reports", "Khai thác");
        TransportReportTrip t = transportReportTripRepository.findById(req.getSourceTransportTripId())
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy chuyến Vận tải: " + req.getSourceTransportTripId()));
        if (t.getTransportReport().isOutsourced()) throw new BadRequestException("Chuyến thuê ngoài không đưa vào Đối chiếu");
        TransportReport r = t.getTransportReport();
        if (t.getExcavator() == null) throw new BadRequestException("Chuyến Vận tải chưa có Máy xúc — không bổ sung được bên Khai thác");

        ExcavationReportTripRequest trip = new ExcavationReportTripRequest();
        trip.setVehicleId(r.getVehicle().getId());
        trip.setTripCount(or(req.getTripCount(), t.getTripCount()));
        trip.setCargoTypeId(or(req.getCargoTypeId(), id(t.getCargoType(), CargoType::getId)));
        applyLoad(req, t.getLoadLevel(), trip::setLoadLevelType, trip::setLoadLevelCustomValue);
        trip.setExcavationAreaId(or(req.getExcavationAreaId(), id(t.getExcavationArea(), ExcavationArea::getId)));
        trip.setReceivingPointId(or(req.getReceivingPointId(), id(t.getLoadingPoint(), ReceivingPoint::getId)));
        trip.setUnloadingPointId(or(req.getUnloadingPointId(), id(t.getUnloadingPoint(), UnloadingPoint::getId)));

        ExcavationReportRequest q = new ExcavationReportRequest();
        q.setReportDate(r.getReportDate());
        q.setShiftId(r.getShift().getId());
        q.setExcavatorDeviceId(t.getExcavator().getId());
        q.setExcavationFloor(blank(req.getReceivingFloor()) ? (t.getReceivingFloor() == null ? null : String.valueOf(t.getReceivingFloor()))
                : req.getReceivingFloor().trim());
        q.setTrips(List.of(trip));
        excavationReportService.createOrAppend(q);
    }

    /** Có chuyến Khai thác, thiếu Vận tải → tạo chuyến Vận tải (gộp vào phiếu Vận tải của xe trong ca nếu đã có). */
    private void toTransport(ReconciliationSupplementRequest req) {
        assertCreate("transport-reports", "Vận tải");
        ExcavationReportTrip e = excavationReportTripRepository.findById(req.getSourceExcavationTripId())
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy chuyến Khai thác: " + req.getSourceExcavationTripId()));
        ExcavationReport r = e.getExcavationReport();
        Long vehicleId = e.getVehicle().getId();

        Long employeeId = req.getEmployeeId();
        if (employeeId == null) {
            employeeId = transportReportRepository
                    .findByReportDateAndShiftIdAndVehicleId(r.getReportDate(), r.getShift().getId(), vehicleId).stream()
                    .map(TransportReport::getEmployee).filter(java.util.Objects::nonNull).map(User::getId)
                    .findFirst().orElse(null);
        }
        if (employeeId == null) {
            throw new BadRequestException("Xe " + e.getVehicle().getCode()
                    + " chưa có phiếu Vận tải trong ca này — chọn Thẻ lương lái xe để bổ sung");
        }

        TransportReportTripRequest trip = new TransportReportTripRequest();
        trip.setExcavatorDeviceId(r.getExcavatorDevice().getId());
        trip.setExcavationAreaId(require(or(req.getExcavationAreaId(), id(e.getExcavationArea(), ExcavationArea::getId)), "Khu vực xúc"));
        trip.setLoadingPointId(require(or(req.getReceivingPointId(), id(e.getReceivingPoint(), ReceivingPoint::getId)), "Nơi nhận tải"));
        trip.setUnloadingPointId(require(or(req.getUnloadingPointId(), id(e.getUnloadingPoint(), UnloadingPoint::getId)), "Nơi dỡ tải"));
        trip.setReceivingFloor(parseFloor(blank(req.getReceivingFloor()) ? r.getExcavationFloor() : req.getReceivingFloor()));
        trip.setUnloadingFloor(blank(req.getUnloadingFloor()) ? null : req.getUnloadingFloor().trim());
        trip.setCargoTypeId(require(or(req.getCargoTypeId(), id(e.getCargoType(), CargoType::getId)), "Loại hàng"));
        trip.setTripCount(require(or(req.getTripCount(), e.getTripCount()), "Số chuyến"));
        applyLoad(req, e.getLoadLevel(), trip::setLoadLevelType, trip::setLoadLevelCustomValue);

        TransportReportRequest q = new TransportReportRequest();
        q.setReportDate(r.getReportDate());
        q.setShiftId(r.getShift().getId());
        q.setVehicleId(vehicleId);
        q.setEmployeeId(employeeId);
        q.setTrips(List.of(trip));
        transportReportService.create(q);
    }

    private static void applyLoad(ReconciliationSupplementRequest req, LoadLevel src,
                                  java.util.function.Consumer<com.ecotel.thong_ke_cao_son.enums.LoadLevelType> setType,
                                  java.util.function.Consumer<String> setCustom) {
        if (req.getLoadLevelType() != null) {
            setType.accept(req.getLoadLevelType());
            setCustom.accept(req.getLoadLevelCustomValue());
        } else {
            setType.accept(src != null && src.getType() != null ? src.getType() : com.ecotel.thong_ke_cao_son.enums.LoadLevelType.FULL_LOAD);
            setCustom.accept(src != null ? src.getCustomValue() : null);
        }
    }

    private static void assertCreate(String resource, String label) {
        AppUserDetails user = SecurityUtils.currentUser();
        if (user != null && !user.hasPermission(resource, "c")) {
            throw new ForbiddenException("Bạn không có quyền thêm chuyến " + label + " (cần quyền Thêm ở Nhập liệu " + label + ").");
        }
    }

    /** "+40" → 40; không phải số → null. */
    static Integer parseFloor(String v) {
        if (v == null) return null;
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("[-+]?\\d+").matcher(v.trim());
        return m.find() ? Integer.valueOf(m.group().replace("+", "")) : null;
    }

    private static boolean blank(String s) { return s == null || s.isBlank(); }
    private static <T> T or(T a, T b) { return a != null ? a : b; }
    private static <E> Long id(E e, Function<E, Long> f) { return e == null ? null : f.apply(e); }
    private static <T> T require(T v, String label) {
        if (v == null) throw new BadRequestException("Thiếu " + label + " — chọn " + label + " để bổ sung");
        return v;
    }
}
