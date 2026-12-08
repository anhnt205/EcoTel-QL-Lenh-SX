package com.ecotel.thong_ke_cao_son.excel;

import com.ecotel.thong_ke_cao_son.dto.request.ExcavationReportRequest;
import com.ecotel.thong_ke_cao_son.dto.request.ExcavationReportTripRequest;
import com.ecotel.thong_ke_cao_son.dto.response.ExcelImportResultResponse;
import com.ecotel.thong_ke_cao_son.excel.ExcelImportSupport.Line;
import com.ecotel.thong_ke_cao_son.model.*;
import com.ecotel.thong_ke_cao_son.repository.*;
import com.ecotel.thong_ke_cao_son.service.ExcavationReportService;
import com.ecotel.thong_ke_cao_son.service.ExcavationTripMetricsService;
import jakarta.validation.Validator;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.multipart.MultipartFile;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.*;

import static com.ecotel.thong_ke_cao_son.excel.ExcelImportSupport.*;

/**
 * Nhập Excel Báo chuyến Khai thác. Viết lại 2026-12-09 (chủ dự án: "Sửa luôn") — như {@link TransportReportExcelImporter}:
 * đọc theo TÊN cột, lưu qua đúng đường của form ({@link ExcavationReportService#createOrAppend}: thêm vào phiếu cùng Ngày + Ca +
 * Máy xúc + Thẻ lương + Tầng xúc nếu đã có), chỉ thêm chuyến chưa có, mỗi phiếu một giao dịch.
 *
 * <p>Số thẻ lương KHÔNG bắt buộc (form Khai thác không có trường này — bản cũ bắt buộc nên mọi phiếu đều lỗi). Khu vực xúc,
 * Nơi nhận tải, Trừ vơi đọc theo từng chuyến như form; Phân loại suy từ chủng loại hàng như form; hệ số trắc địa = 1.
 */
@Component
@RequiredArgsConstructor
public class ExcavationReportExcelImporter {

    private final ExcavationReportRepository excavationReportRepository;
    private final ShiftRepository shiftRepository;
    private final DeviceRepository deviceRepository;
    private final UserRepository userRepository;
    private final CargoTypeRepository cargoTypeRepository;
    private final ExcavationAreaRepository excavationAreaRepository;
    private final ReceivingPointRepository receivingPointRepository;
    private final ClassificationRepository classificationRepository;
    private final ExcavationReportService excavationReportService;
    private final Validator validator;
    private final PlatformTransactionManager transactionManager;
    private final jakarta.persistence.EntityManager entityManager;

    public ExcelImportResultResponse importFile(MultipartFile file) {
        ExcelImportSupport.Sheet0 sheet = read(file, "Thời gian", "Ca", "Máy xúc", "Số xe", "Số chuyến", "Loại hàng", "Mức tải");
        List<Line> lines = sheet.lines().stream().filter(l -> !l.blank("Số xe", "Số chuyến", "Loại hàng")).toList();
        Map<String, List<Line>> groups = new LinkedHashMap<>();
        for (Line l : lines) {
            groups.computeIfAbsent(String.join("|", l.get("Thời gian"), l.get("Ca"), l.get("Máy xúc"), l.get("Số thẻ lương"),
                    floorKey(l.get("Tầng xúc"))), k -> new ArrayList<>()).add(l);
        }

        TransactionTemplate tx = new TransactionTemplate(transactionManager);
        List<String> errors = new ArrayList<>();
        int reports = 0, added = 0, skipped = 0, errorRows = 0;
        for (List<Line> group : groups.values()) {
            int[] current = {group.get(0).number()};
            try {
                int[] counts = tx.execute(status -> importReport(sheet, group, current));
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
    private int[] importReport(ExcelImportSupport.Sheet0 sheet, List<Line> group, int[] currentLine) {
        Line first = group.get(0);
        LocalDate reportDate = date(first.get("Thời gian"));
        Shift shift = found(shiftRepository.findByName(integer("Ca", first.get("Ca"))), "Ca", first.get("Ca"));
        Device excavator = found(deviceRepository.findByCode(first.get("Máy xúc")), "Máy xúc", first.get("Máy xúc"));
        String salary = first.get("Số thẻ lương");
        User employee = salary.isEmpty() ? null : found(userRepository.findBySalaryCode(salary), "Số thẻ lương", salary);
        String floor = floorKey(first.get("Tầng xúc"));

        List<ExcavationReport> candidates = employee != null
                ? excavationReportRepository.findByReportDateAndShiftIdAndExcavatorDeviceIdAndEmployeeId(
                        reportDate, shift.getId(), excavator.getId(), employee.getId()).map(List::of).orElse(List.of())
                : excavationReportRepository.findByReportDateAndShiftIdAndExcavatorDeviceIdAndEmployeeIsNull(
                        reportDate, shift.getId(), excavator.getId());
        // file cũ không có 2 cột này thì không đem ra so (tránh coi chuyến đã có là chuyến mới)
        boolean byArea = sheet.has("Khu vực xúc");
        boolean byPoint = sheet.has("Nơi nhận tải");
        Map<String, Integer> existing = new HashMap<>();
        candidates.stream().filter(r -> floorKey(r.getExcavationFloor()).equals(floor)).flatMap(r -> r.getTrips().stream())
                .forEach(t -> existing.merge(signature(t, byArea, byPoint), 1, Integer::sum));

        List<ExcavationReportTripRequest> fresh = new ArrayList<>();
        int skipped = 0;
        for (Line line : group) {
            currentLine[0] = line.number();
            ExcavationReportTripRequest trip = tripOf(line);
            String sig = signature(trip, byArea, byPoint);
            if (existing.getOrDefault(sig, 0) > 0) {
                existing.merge(sig, -1, Integer::sum);
                skipped++;
            } else {
                fresh.add(trip);
            }
        }
        if (fresh.isEmpty()) return new int[]{0, skipped};

        ExcavationReportRequest request = new ExcavationReportRequest();
        request.setReportDate(reportDate);
        request.setShiftId(shift.getId());
        request.setExcavatorDeviceId(excavator.getId());
        request.setEmployeeId(employee == null ? null : employee.getId());
        request.setExcavationFloor(first.get("Tầng xúc").isEmpty() ? null : first.get("Tầng xúc"));
        request.setFuelBeginning(fuel(group, "Nhiên liệu tồn đầu"));
        request.setFuelEnding(fuel(group, "Nhiên liệu tồn cuối"));
        request.setFuelReceived(fuel(group, "Nhiên liệu lĩnh"));
        request.setTrips(fresh);
        currentLine[0] = first.number();
        validate(validator, request);
        excavationReportService.createOrAppend(request);
        return new int[]{fresh.size(), skipped};
    }

    private Double fuel(List<Line> group, String header) {
        return group.stream().map(l -> l.get(header)).filter(v -> !v.isEmpty()).findFirst()
                .map(v -> number(header, v)).orElse(null);
    }

    private ExcavationReportTripRequest tripOf(Line line) {
        ExcavationReportTripRequest t = new ExcavationReportTripRequest();
        t.setVehicleId(found(deviceRepository.findByCode(line.get("Số xe")), "Số xe", line.get("Số xe")).getId());
        Integer trips = integer("Số chuyến", line.get("Số chuyến"));
        if (trips == null || trips < 1) throw new IllegalArgumentException("Số chuyến phải từ 1 trở lên");
        t.setTripCount(trips);
        CargoType cargo = found(CatalogLookup.byCodeThenName(line.get("Loại hàng"), cargoTypeRepository::findByCode,
                cargoTypeRepository::findAllByName), "Loại hàng", line.get("Loại hàng"));
        t.setCargoTypeId(cargo.getId());
        LoadLevel load = loadLevel(line.get("Mức tải"));
        t.setLoadLevelType(load.getType());
        t.setLoadLevelCustomValue(load.getCustomValue());
        String area = line.get("Khu vực xúc");
        if (!area.isEmpty()) {
            t.setExcavationAreaId(found(CatalogLookup.byCodeThenName(area, excavationAreaRepository::findByCode,
                    excavationAreaRepository::findAllByName), "Khu vực xúc", area).getId());
        }
        String point = line.get("Nơi nhận tải");
        if (!point.isEmpty()) {
            t.setReceivingPointId(found(CatalogLookup.byCodeThenName(point, receivingPointRepository::findByCode,
                    receivingPointRepository::findAllByName), "Nơi nhận tải", point).getId());
        }
        // Phân loại THAN / DAT theo chủng loại hàng — đúng quy tắc form (nhóm chủng loại hàng, chưa gán thì Sản phẩm nghiệm thu)
        String kind = ExcavationTripMetricsService.kindOfCargo(cargo);
        if (kind != null) classificationRepository.findByCode(kind).ifPresent(c -> t.setClassificationId(c.getId()));
        t.setSurveyFactor(BigDecimal.ONE);
        t.setSurveyFactorSoil(BigDecimal.ONE);
        t.setSurveyFactorMud(BigDecimal.ONE);
        t.setDeductionAmount(decimal("Trừ vơi", line.get("Trừ vơi")));
        return t;
    }

    /** Tầng xúc so theo SỐ ("-130" = "-130.0" = "Tầng -130") — như ExcavationReportService.floorKey. */
    static String floorKey(String v) {
        if (v == null) return "";
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("[-+]?\\d+(?:[.,]\\d+)?").matcher(v.trim());
        if (!m.find()) return v.trim().toLowerCase();
        return new BigDecimal(m.group().replace(",", ".")).stripTrailingZeros().toPlainString();
    }

    private static String signature(Long vehicle, Integer trips, Long cargo, Object loadType, String loadValue, Long area,
                                    Long point, boolean byArea, boolean byPoint) {
        return vehicle + "|" + trips + "|" + cargo + "|" + loadType + "|" + (loadValue == null ? "" : loadValue.trim())
                + "|" + (byArea ? area : "") + "|" + (byPoint ? point : "");
    }

    private static String signature(ExcavationReportTripRequest t, boolean byArea, boolean byPoint) {
        return signature(t.getVehicleId(), t.getTripCount(), t.getCargoTypeId(), t.getLoadLevelType(),
                LoadLevel.customValueFor(t.getLoadLevelType(), t.getLoadLevelCustomValue()),
                t.getExcavationAreaId(), t.getReceivingPointId(), byArea, byPoint);
    }

    private static String signature(ExcavationReportTrip t, boolean byArea, boolean byPoint) {
        LoadLevel load = t.getLoadLevel();
        return signature(t.getVehicle() == null ? null : t.getVehicle().getId(), t.getTripCount(),
                t.getCargoType() == null ? null : t.getCargoType().getId(),
                load == null ? null : load.getType(), load == null ? null : load.getCustomValue(),
                t.getExcavationArea() == null ? null : t.getExcavationArea().getId(),
                t.getReceivingPoint() == null ? null : t.getReceivingPoint().getId(), byArea, byPoint);
    }
}
