package com.ecotel.thong_ke_cao_son.excel;

import com.ecotel.thong_ke_cao_son.dto.request.TransportReportRequest;
import com.ecotel.thong_ke_cao_son.dto.request.TransportReportTripRequest;
import com.ecotel.thong_ke_cao_son.dto.response.ExcelImportResultResponse;
import com.ecotel.thong_ke_cao_son.excel.ExcelImportSupport.Line;
import com.ecotel.thong_ke_cao_son.model.*;
import com.ecotel.thong_ke_cao_son.repository.*;
import com.ecotel.thong_ke_cao_son.service.TransportReportService;
import jakarta.validation.Validator;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.multipart.MultipartFile;

import java.time.LocalDate;
import java.util.*;

import static com.ecotel.thong_ke_cao_son.excel.ExcelImportSupport.*;

/**
 * Nhập Excel Báo chuyến Vận tải. Viết lại 2026-12-09 (chủ dự án: "Sửa luôn"):
 * <ul>
 *   <li>đọc cột theo TÊN ở dòng tiêu đề — file tải xuống nhập lại được;</li>
 *   <li>lưu qua ĐÚNG đường của form ({@link TransportReportService#create}): chuyến vào Đối chiếu ngay (trước lưu "Nháp" mà không
 *       còn nút Báo chuyến để gửi), ghi người nhập, theo khoá sổ và quyền đơn vị, cùng ràng buộc như form;</li>
 *   <li>CHỈ THÊM chuyến chưa có: dòng trùng một chuyến đã lưu thì bỏ qua (mỗi chuyến đã lưu chỉ "nhận" một dòng, nên hai dòng giống
 *       nhau trong file vẫn là hai chuyến); không sửa, không xoá dữ liệu đã có;</li>
 *   <li>mỗi phiếu một giao dịch: phiếu lỗi thì không lưu dở dang, phiếu khác vẫn vào.</li>
 * </ul>
 */
@Component
@RequiredArgsConstructor
public class TransportReportExcelImporter {

    private final TransportReportRepository transportReportRepository;
    private final ShiftRepository shiftRepository;
    private final DeviceRepository deviceRepository;
    private final UserRepository userRepository;
    private final ExcavationAreaRepository excavationAreaRepository;
    private final ReceivingPointRepository receivingPointRepository;
    private final UnloadingPointRepository unloadingPointRepository;
    private final CargoTypeRepository cargoTypeRepository;
    private final TransportReportService transportReportService;
    private final Validator validator;
    private final PlatformTransactionManager transactionManager;
    private final jakarta.persistence.EntityManager entityManager;

    public ExcelImportResultResponse importFile(MultipartFile file) {
        ExcelImportSupport.Sheet0 sheet = read(file, "Thời gian", "Ca", "Số thẻ lương", "Số xe", "Khu vực xúc", "Máy xúc",
                "Nơi nhận tải", "Nơi dỡ tải", "Loại hàng", "Số chuyến", "Mức tải");
        // dòng phiếu không có chuyến (file tải xuống vẫn ghi) thì bỏ qua
        List<Line> lines = sheet.lines().stream()
                .filter(l -> !l.blank("Khu vực xúc", "Máy xúc", "Nơi nhận tải", "Nơi dỡ tải", "Loại hàng", "Số chuyến"))
                .toList();
        Map<String, List<Line>> groups = new LinkedHashMap<>();
        for (Line l : lines) {
            groups.computeIfAbsent(String.join("|", l.get("Thời gian"), l.get("Ca"), l.get("Số xe"), l.get("Số thẻ lương")),
                    k -> new ArrayList<>()).add(l);
        }

        TransactionTemplate tx = new TransactionTemplate(transactionManager);
        List<String> errors = new ArrayList<>();
        int reports = 0, added = 0, skipped = 0, errorRows = 0;
        for (List<Line> group : groups.values()) {
            int[] current = {group.get(0).number()};
            try {
                int[] counts = tx.execute(status -> importReport(group, current));
                added += counts[0];
                skipped += counts[1];
                reports++;
            } catch (RuntimeException e) {
                errorRows += group.size();
                errors.add("Dòng " + current[0] + ": " + e.getMessage()
                        + (group.size() > 1 ? " (cả phiếu " + group.size() + " dòng chưa nhập)" : ""));
            } finally {
                // máy chủ giữ bộ nhớ phiên suốt yêu cầu (open-in-view): dọn sau MỖI phiếu để phiếu lỗi (đã huỷ giao dịch) không bị
                // ghi lẫn ở lần lưu sau, và file lớn không chậm dần
                entityManager.clear();
            }
        }
        return ExcelImportResultResponse.builder()
                .totalRows(lines.size())
                .successReportCount(reports)
                .addedTripCount(added)
                .skippedTripCount(skipped)
                .errorRowCount(errorRows)
                .errors(errors)
                .build();
    }

    /** @return {số chuyến thêm mới, số chuyến đã có nên bỏ qua} */
    private int[] importReport(List<Line> group, int[] currentLine) {
        Line first = group.get(0);
        LocalDate reportDate = date(first.get("Thời gian"));
        Shift shift = found(shiftRepository.findByName(integer("Ca", first.get("Ca"))), "Ca", first.get("Ca"));
        User employee = found(userRepository.findBySalaryCode(first.get("Số thẻ lương")), "Số thẻ lương", first.get("Số thẻ lương"));
        Device vehicle = found(deviceRepository.findByCode(first.get("Số xe")), "Số xe", first.get("Số xe"));

        Map<String, Integer> existing = new HashMap<>();
        transportReportRepository
                .findByReportDateAndShiftIdAndVehicleIdAndEmployeeId(reportDate, shift.getId(), vehicle.getId(), employee.getId())
                .ifPresent(r -> r.getTrips().forEach(t -> existing.merge(signature(t), 1, Integer::sum)));

        List<TransportReportTripRequest> fresh = new ArrayList<>();
        int skipped = 0;
        for (Line line : group) {
            currentLine[0] = line.number();
            TransportReportTripRequest trip = tripOf(line);
            String sig = signature(trip);
            if (existing.getOrDefault(sig, 0) > 0) {
                existing.merge(sig, -1, Integer::sum);
                skipped++;
            } else {
                fresh.add(trip);
            }
        }
        if (fresh.isEmpty()) return new int[]{0, skipped};

        TransportReportRequest request = new TransportReportRequest();
        request.setReportDate(reportDate);
        request.setShiftId(shift.getId());
        request.setVehicleId(vehicle.getId());
        request.setEmployeeId(employee.getId());
        request.setFuelBeginning(fuel(group, "Nhiên liệu tồn đầu"));
        request.setFuelEnding(fuel(group, "Nhiên liệu tồn cuối"));
        request.setFuelReceived(fuel(group, "Nhiên liệu lĩnh"));
        request.setTrips(fresh);
        currentLine[0] = first.number();
        validate(validator, request);
        transportReportService.create(request);
        return new int[]{fresh.size(), skipped};
    }

    private Double fuel(List<Line> group, String header) {
        return group.stream().map(l -> l.get(header)).filter(v -> !v.isEmpty()).findFirst()
                .map(v -> number(header, v)).orElse(null);
    }

    private TransportReportTripRequest tripOf(Line line) {
        TransportReportTripRequest t = new TransportReportTripRequest();
        t.setRainyDay("x".equalsIgnoreCase(line.get("Ngày mưa")));
        t.setSupplementaryVehicle("x".equalsIgnoreCase(line.get("Xe bổ túc")));
        t.setExcavationAreaId(found(CatalogLookup.byCodeThenName(line.get("Khu vực xúc"), excavationAreaRepository::findByCode,
                excavationAreaRepository::findAllByName), "Khu vực xúc", line.get("Khu vực xúc")).getId());
        t.setExcavatorDeviceId(found(deviceRepository.findByCode(line.get("Máy xúc")), "Máy xúc", line.get("Máy xúc")).getId());
        t.setLoadingPointId(found(CatalogLookup.byCodeThenName(line.get("Nơi nhận tải"), receivingPointRepository::findByCode,
                receivingPointRepository::findAllByName), "Nơi nhận tải", line.get("Nơi nhận tải")).getId());
        t.setUnloadingPointId(found(CatalogLookup.byCodeThenName(line.get("Nơi dỡ tải"), unloadingPointRepository::findByCode,
                unloadingPointRepository::findAllByName), "Nơi dỡ tải", line.get("Nơi dỡ tải")).getId());
        t.setCargoTypeId(found(CatalogLookup.byCodeThenName(line.get("Loại hàng"), cargoTypeRepository::findByCode,
                cargoTypeRepository::findAllByName), "Loại hàng", line.get("Loại hàng")).getId());
        t.setReceivingFloor(integer("Tầng nhận tải", line.get("Tầng nhận tải")));
        t.setUnloadingFloor(line.get("Tầng dỡ tải").isEmpty() ? null : line.get("Tầng dỡ tải"));
        t.setTotalRouteDistanceKm(number("Cung độ toàn tuyến", line.get("Cung độ toàn tuyến (km)")));
        t.setTotalRouteLiftM(number("Nâng tải toàn tuyến", line.get("Nâng tải toàn tuyến (m)")));
        t.setLocalSlopeDistanceKm(number("Cung độ dốc cục bộ", line.get("Cung độ dốc cục bộ (km)")));
        t.setLocalSlopeM(number("Dốc cục bộ", line.get("Dốc cục bộ (m)")));
        t.setTripCount(integer("Số chuyến", line.get("Số chuyến")));
        LoadLevel load = loadLevel(line.get("Mức tải"));
        t.setLoadLevelType(load.getType());
        t.setLoadLevelCustomValue(load.getCustomValue());
        Integer vehicleShift = integer("Ca xe", line.get("Ca xe"));
        if (vehicleShift != null && (vehicleShift < 1 || vehicleShift > 3)) {
            throw new IllegalArgumentException("Ca xe chỉ nhận 1, 2 hoặc 3: '" + line.get("Ca xe") + "'");
        }
        t.setVehicleShift(vehicleShift == null ? null : vehicleShift.shortValue());
        t.setAverageLift(decimal("Nâng tải bình quân", line.get("Nâng tải bình quân")));
        t.setWeighedWeightTon(decimal("KL qua cân", line.get("KL qua cân (tấn)")));
        t.setProvisionalModel(decimal("Mô hình (tạm tính)", line.get("Mô hình (tạm tính)")));
        t.setProvisionalDensity(decimal("Tỷ trọng (tạm tính)", line.get("Tỷ trọng (tạm tính)")));
        t.setDeductionAmount(decimal("Trừ vơi", line.get("Trừ vơi")));
        return t;
    }

    // "chuyến giống nhau": các trường nghiệp vụ chính (như trước) — chuẩn hoá trống/null, tick trống = không
    private static String signature(boolean rainy, boolean extra, Long area, Long excavator, Long loading, Long unloading,
                                    Integer receivingFloor, String unloadingFloor, Long cargo, Integer trips,
                                    Object loadType, String loadValue) {
        return rainy + "|" + extra + "|" + area + "|" + excavator + "|" + loading + "|" + unloading + "|" + receivingFloor + "|"
                + (unloadingFloor == null ? "" : unloadingFloor.trim()) + "|" + cargo + "|" + trips + "|" + loadType + "|"
                + (loadValue == null ? "" : loadValue.trim());
    }

    private static String signature(TransportReportTripRequest t) {
        return signature(Boolean.TRUE.equals(t.getRainyDay()), Boolean.TRUE.equals(t.getSupplementaryVehicle()), t.getExcavationAreaId(),
                t.getExcavatorDeviceId(), t.getLoadingPointId(), t.getUnloadingPointId(), t.getReceivingFloor(), t.getUnloadingFloor(),
                t.getCargoTypeId(), t.getTripCount(), t.getLoadLevelType(),
                LoadLevel.customValueFor(t.getLoadLevelType(), t.getLoadLevelCustomValue()));
    }

    private static String signature(TransportReportTrip t) {
        LoadLevel load = t.getLoadLevel();
        return signature(Boolean.TRUE.equals(t.getRainyDay()), Boolean.TRUE.equals(t.getSupplementaryVehicle()),
                t.getExcavationArea() == null ? null : t.getExcavationArea().getId(),
                t.getExcavator() == null ? null : t.getExcavator().getId(),
                t.getLoadingPoint() == null ? null : t.getLoadingPoint().getId(),
                t.getUnloadingPoint() == null ? null : t.getUnloadingPoint().getId(),
                t.getReceivingFloor(), t.getUnloadingFloor(),
                t.getCargoType() == null ? null : t.getCargoType().getId(), t.getTripCount(),
                load == null ? null : load.getType(), load == null ? null : load.getCustomValue());
    }
}
