package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.dto.response.MatrixGridResponse;
import com.ecotel.thong_ke_cao_son.enums.ApprovalStatus;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.exception.ForbiddenException;
import com.ecotel.thong_ke_cao_son.model.Department;
import com.ecotel.thong_ke_cao_son.model.Device;
import com.ecotel.thong_ke_cao_son.model.TransportReport;
import com.ecotel.thong_ke_cao_son.model.TransportReportTrip;
import com.ecotel.thong_ke_cao_son.repository.TransportReportTripRepository;
import com.ecotel.thong_ke_cao_son.security.AppUserDetails;
import com.ecotel.thong_ke_cao_son.security.SecurityUtils;
import com.ecotel.thong_ke_cao_son.service.MatrixCatalogService;
import com.ecotel.thong_ke_cao_son.service.TripOwnership;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.temporal.ChronoUnit;
import java.util.*;

/**
 * SẢN LƯỢNG NHANH — Vận tải (2026-12-06, chủ dự án: "sau khi khai thác hoặc vận tải nhập xong thì 2 bên sẽ nhìn được
 * sản lượng nhanh (theo số liệu họ nhập)… mà chưa cần duyệt", "trước hết với vận tải nhé"; mẫu = PivotTable sheet NSDX
 * của VT.xlsx, nguồn sheet "tinh toan").
 *
 * <p>MỖI CHUYẾN Vận tải đã nhập (mọi trạng thái trừ nháp — KHÔNG cần duyệt Đối chiếu) → một dòng: các trường để lọc/gom
 * như PivotTable + Số chuyến, Ca xe, Tổng m3, Tổng KLVC (tấn), Tổng Tkm, NL tiêu hao theo ĐM (lít). Số liệu tính bằng
 * ĐÚNG phần tính theo chuyến của sản lượng chính thức: {@link TripBaseCalculator} (lượt 1) + {@link FuelCalculator} —
 * KHÔNG qua bước STD / hệ số trắc địa (đó là phần chốt tháng). Không lưu gì.
 *
 * <p>Ca xe (cột W "Ca xe" của sheet tinh toan): 1 ở dòng ĐẦU TIÊN của mỗi (ngày, ca, số xe), còn lại 0 — đúng cách
 * bảng tính đánh dấu (đã đối chiếu 2.038/2.042 nhóm trong VT.xlsx).
 *
 * <p>Chuyến thiếu danh mục (Mô hình, Tỷ trọng…) vẫn có dòng (Số chuyến, Ca xe) nhưng các cột tính để trống, lý do gom
 * vào {@code issues}. Phạm vi: như màn Nhập liệu — người xem theo đơn vị chỉ thấy chuyến của đơn vị mình.
 */
@Service
@RequiredArgsConstructor
public class QuickProductionService {

    /** Khoảng ngày tối đa một lần xem (bảo vệ máy chủ). */
    static final int MAX_DAYS = 62;

    private final TransportReportTripRepository tripRepository;
    private final TripBaseCalculator baseCalculator;
    private final FuelCalculator fuelCalculator;
    private final MatrixCatalogService matrixService;

    public record Row(
            Long tripId, String date, String shift, String pxvt, String deviceManager, String excavator, String area, String kind,
            String unloadingPoint, String vehicleTypeRank, String vehicleCode, String unloadingFloor, String receivingFloor,
            String cargoType, Integer trips, Integer shiftVehicles, BigDecimal m3, BigDecimal ton, BigDecimal tkm,
            BigDecimal fuel) {}

    public record Issue(String message, int count) {}

    public record Result(List<Row> rows, List<Issue> issues, int failedTrips) {}

    @Transactional(readOnly = true)
    public Result transport(LocalDate from, LocalDate to) {
        if (from == null || to == null || from.isAfter(to)) {
            throw new BadRequestException("Khoảng ngày không hợp lệ");
        }
        if (ChronoUnit.DAYS.between(from, to) + 1 > MAX_DAYS) {
            throw new BadRequestException("Chỉ xem tối đa " + MAX_DAYS + " ngày một lần — thu hẹp Từ ngày / Đến ngày.");
        }
        Long scopeDept = scopeDepartmentId();
        List<TransportReportTrip> trips = tripRepository.findByReportDateBetween(from, to).stream()
                .filter(t -> t.getStatus() != ApprovalStatus.DRAFT)
                .filter(t -> scopeDept == null || scopeDept.equals(TripOwnership.scopeDepartmentId(t.getCreatedBy(),
                        t.getTransportReport().getVehicle() != null ? t.getTransportReport().getVehicle().getDepartment() : null)))
                .toList();
        return TripBaseCalculator.withMemo(() -> compute(trips));
    }

    Result compute(List<TransportReportTrip> trips) {
        Map<YearMonth, Map<String, MatrixGridResponse>> gridsByMonth = new HashMap<>();
        FuelNormFactorSet factors = fuelCalculator.loadFactors();
        Set<String> seenVehicleShift = new HashSet<>();
        Map<String, Integer> issues = new LinkedHashMap<>();
        int failed = 0;
        List<Row> rows = new ArrayList<>(trips.size());
        for (TransportReportTrip t : trips) {
            TransportReport h = t.getTransportReport();
            Device v = h.getVehicle();
            String date = h.getReportDate() != null ? h.getReportDate().toString() : null;
            String shift = h.getShift() != null ? String.valueOf(h.getShift().getName()) : null;
            String vehicleCode = v != null ? v.getCode() : null;
            int shiftVehicle = seenVehicleShift.add(date + "|" + shift + "|" + vehicleCode) ? 1 : 0;

            BigDecimal m3 = null, ton = null, tkm = null, fuel = null;
            String kind = null;
            try {
                TripBaseResult base = baseCalculator.calculate(t);
                m3 = base.getTotalM3();
                ton = base.getTotalTon();
                tkm = base.getTotalTkm();
                kind = base.isCoal() ? "THAN" : ProductionKeys.isEarth(base.getAcceptanceProduct()) ? "DAT" : null;
                if (h.getReportDate() != null) {
                    Map<String, MatrixGridResponse> grids = gridsByMonth.computeIfAbsent(YearMonth.from(h.getReportDate()),
                            ym -> loadFuelGrids(h.getReportDate()));
                    if (!grids.isEmpty()) {
                        FuelResult f = fuelCalculator.calculate(t, base, grids, factors);
                        fuel = f.getBaseConsumption();
                    }
                }
            } catch (BadRequestException e) {
                failed++;
                issues.merge(reasonOf(e.getMessage()), 1, Integer::sum);
            }
            rows.add(new Row(t.getId(), date, shift, code(v != null ? v.getDepartment() : null),
                    code(t.getExcavator() != null ? t.getExcavator().getDepartment() : null),
                    t.getExcavator() != null ? t.getExcavator().getCode() : null,
                    t.getExcavationArea() != null ? t.getExcavationArea().getCode() : null,
                    kind,
                    t.getUnloadingPoint() != null ? firstNonBlank(t.getUnloadingPoint().getCode(), t.getUnloadingPoint().getName()) : null,
                    vehicleTypeRank(v), vehicleCode, t.getUnloadingFloor(),
                    t.getReceivingFloor() != null ? String.valueOf(t.getReceivingFloor()) : null,
                    t.getCargoType() != null ? firstNonBlank(t.getCargoType().getCode(), t.getCargoType().getName()) : null,
                    t.getTripCount(), shiftVehicle, m3, ton, tkm, fuel));
        }
        List<Issue> list = issues.entrySet().stream()
                .sorted(Map.Entry.<String, Integer>comparingByValue().reversed())
                .map(e -> new Issue(e.getKey(), e.getValue())).toList();
        return new Result(rows, list, failed);
    }

    private Map<String, MatrixGridResponse> loadFuelGrids(LocalDate date) {
        Map<String, MatrixGridResponse> grids = new LinkedHashMap<>();
        for (String code : List.of("DMNL", "NANG_SUAT_XE", "HS_DIEU_CHINH_NLDM")) {
            try {
                grids.put(code, matrixService.getGridAt(code, date));
            } catch (RuntimeException e) {
                return Map.of(); // thiếu lưới → cột nhiên liệu để trống (như sản lượng chính thức)
            }
        }
        return grids;
    }

    /** Bỏ tiền tố "Chuyến id=N: " để gom các chuyến cùng lý do. */
    static String reasonOf(String message) {
        if (message == null) return "Lỗi không rõ";
        return message.replaceFirst("^Chuyến id=\\d+:\\s*", "");
    }

    private static String code(Department d) {
        return d == null ? null : firstNonBlank(d.getCode(), d.getName());
    }

    /** Chủng loại xe + Hạng xe (vd HD785_B) — như cột "Chung Loai xe + Hang xe" của bảng tính. */
    private static String vehicleTypeRank(Device v) {
        if (v == null || v.getVehicleType() == null) return null;
        String type = v.getVehicleType().getCode();
        String rank = v.getVehicleRank() != null ? v.getVehicleRank().getCode() : null;
        return rank == null || rank.isBlank() ? type : type + "_" + rank.trim();
    }

    private static String firstNonBlank(String a, String b) {
        return a != null && !a.isBlank() ? a.trim() : b;
    }

    private static Long scopeDepartmentId() {
        AppUserDetails user = SecurityUtils.currentUser();
        if (user == null) throw new ForbiddenException("Không xác định được tài khoản đăng nhập");
        if (user.hasFullDataScope()) return null;
        if (user.getDepartmentId() == null) {
            throw new ForbiddenException("Tài khoản chưa gán đơn vị — không có quyền xem dữ liệu Vận tải");
        }
        return user.getDepartmentId();
    }
}
