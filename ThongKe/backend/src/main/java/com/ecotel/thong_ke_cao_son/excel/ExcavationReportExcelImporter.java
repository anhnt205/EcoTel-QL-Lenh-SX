package com.ecotel.thong_ke_cao_son.excel;

import com.ecotel.thong_ke_cao_son.dto.request.ExcavationReportRequest;
import com.ecotel.thong_ke_cao_son.dto.request.ExcavationReportTripRequest;
import com.ecotel.thong_ke_cao_son.dto.request.ExcavationReportTripUpdateRequest;
import com.ecotel.thong_ke_cao_son.dto.response.ExcelImportResultResponse;
import com.ecotel.thong_ke_cao_son.excel.ExcelImportSupport.Line;
import com.ecotel.thong_ke_cao_son.model.*;
import com.ecotel.thong_ke_cao_son.repository.*;
import com.ecotel.thong_ke_cao_son.service.ExcavationReportService;
import com.ecotel.thong_ke_cao_son.service.ExcavationTripMetricsService;
import jakarta.validation.Validator;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.BeanUtils;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.web.multipart.MultipartFile;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.*;

import static com.ecotel.thong_ke_cao_son.excel.ExcelImportSupport.*;

/**
 * Nhập Excel Báo chuyến Khai thác. Viết lại 2026-12-09 (chủ dự án: "Sửa luôn", rồi "Cập nhật theo mã chuyến") — như
 * {@link TransportReportExcelImporter}: đọc theo TÊN cột; dòng có Mã chuyến = cập nhật đúng chuyến đó (dòng không đổi thì không
 * đụng tới); dòng không mã = thêm vào phiếu cùng Ngày + Ca + Máy xúc + Thẻ lương + Tầng xúc ({@link ExcavationReportService#createOrAppend}),
 * chỉ thêm chuyến chưa có; mỗi phiếu một giao dịch.
 *
 * <p>Số thẻ lương KHÔNG bắt buộc (form Khai thác không có trường này). Khu vực xúc, Nơi nhận tải, Trừ vơi đọc theo từng chuyến như
 * form; Phân loại suy từ chủng loại hàng; chuyến mới có hệ số trắc địa = 1, chuyến cập nhật giữ nguyên hệ số đang lưu.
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
    private final ExcavationReportTripRepository excavationReportTripRepository;

    public ExcelImportResultResponse importFile(MultipartFile file) {
        return importFile(file, RemovedRows.KEEP);
    }

    public ExcelImportResultResponse importFile(MultipartFile file, RemovedRows removedRows) {
        ExcelImportSupport.Sheet0 sheet = read(file, "Thời gian", "Ca", "Máy xúc", "Số xe", "Số chuyến", "Loại hàng", "Mức tải");
        List<Line> lines = sheet.lines().stream().filter(l -> !l.blank(TRIP_CODE, "Số xe", "Số chuyến", "Loại hàng")).toList();
        List<Line> coded = lines.stream().filter(l -> !l.blank(TRIP_CODE)).toList();
        sheet.assertCodesFromDownload("KT", coded);
        // chuyến có trong file lúc tải xuống mà nay đã bị xoá dòng (2026-12-09)
        Set<Long> removed = removedRows == RemovedRows.KEEP ? Set.of() : sheet.removedCodes("KT");
        if (removedRows == RemovedRows.ASK && !removed.isEmpty()) {
            ExcelImportResultResponse ask = askBeforeDelete(lines.size(), removed);
            if (ask != null) return ask;
        }
        Set<Long> claimed = new HashSet<>(); // chuyến "đã bỏ" nhưng còn một dòng không mã giống hệt → giữ lại
        ExcelImportRun run = new ExcelImportRun(transactionManager, entityManager);

        // 1) dòng có Mã chuyến → cập nhật
        for (List<Line> group : run.byCurrentReport(coded,
                id -> excavationReportTripRepository.findById(id).map(t -> t.getExcavationReport().getId()))) {
            run.report(group, "chưa cập nhật", current -> updateReport(sheet, group, current));
        }

        // 2) dòng không mã → thêm chuyến chưa có
        Set<Long> codes = ExcelImportRun.codesOf(coded);
        Map<String, List<Line>> groups = new LinkedHashMap<>();
        for (Line l : lines) {
            if (!l.blank(TRIP_CODE)) continue;
            groups.computeIfAbsent(String.join("|", l.get("Thời gian"), l.get("Ca"), l.get("Máy xúc"), l.get("Số thẻ lương"),
                    floorKey(l.get("Tầng xúc"))), k -> new ArrayList<>()).add(l);
        }
        for (List<Line> group : groups.values()) {
            run.report(group, "chưa nhập", current -> importReport(sheet, group, current, codes, removed, claimed));
        }
        if (removedRows == RemovedRows.DELETE) {
            run.delete(stillSaved(removed.stream().filter(id -> !claimed.contains(id)).toList()), excavationReportService::deleteTripsFromExcel);
        }
        return run.result(lines.size());
    }

    // ── Xoá chuyến đã bỏ dòng ───────────────────────────────────────────────────────────

    private static final java.time.format.DateTimeFormatter DAY = java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy");

    private List<Long> stillSaved(List<Long> ids) {
        return ids.isEmpty() ? List.of() : excavationReportTripRepository.findAllById(ids).stream().map(ExcavationReportTrip::getId).toList();
    }

    /** @return null = các chuyến bỏ dòng đều không còn trong hệ thống → không phải hỏi gì. */
    private ExcelImportResultResponse askBeforeDelete(int totalRows, Set<Long> removed) {
        List<Long> ids = new ArrayList<>();
        List<String> descriptions = new ArrayList<>();
        new org.springframework.transaction.support.TransactionTemplate(transactionManager).executeWithoutResult(status ->
                excavationReportTripRepository.findAllById(removed).forEach(trip -> {
                    ids.add(trip.getId());
                    if (descriptions.size() < 10) descriptions.add(describe(trip));
                }));
        if (ids.isEmpty()) return null;
        try {
            excavationReportService.assertCanDeleteFromExcel(ids);
        } catch (RuntimeException e) {
            return ExcelImportRun.askFirst(totalRows, ids.size(), List.of(), e.getMessage()); // không lộ chi tiết chuyến
        }
        return ExcelImportRun.askFirst(totalRows, ids.size(), descriptions, null);
    }

    private static String describe(ExcavationReportTrip trip) {
        var report = trip.getExcavationReport();
        return String.format("%s · ca %s · máy %s · xe %s · %s · %d chuyến (mã %d)", report.getReportDate().format(DAY), report.getShift().getName(),
                    report.getExcavatorDevice().getCode(), trip.getVehicle().getCode(), trip.getCargoType().getCode(), trip.getTripCount(), trip.getId());
    }

    /** Chuyến đã lưu chờ "nhận" một dòng không mã giống hệt; chuyến đã bị xoá dòng xếp sau cùng. */
    private static void remember(Map<String, LinkedList<Long>> existing, String signature, Long id, Set<Long> removed) {
        LinkedList<Long> ids = existing.computeIfAbsent(signature, k -> new LinkedList<>());
        if (id != null && removed.contains(id)) ids.addLast(id);
        else ids.addFirst(id);
    }

    // ── Cập nhật theo Mã chuyến ─────────────────────────────────────────────────────────

    /** {@code request} null = chỉ sửa nhiên liệu của phiếu; {@code floor} null = giữ Tầng xúc, "" = bỏ trống. */
    private record Change(int line, Long tripId, ExcavationReportTripUpdateRequest request, String floor, String target,
                          Double fuelBeginning, Double fuelEnding, Double fuelReceived) {
    }

    private int[] updateReport(ExcelImportSupport.Sheet0 sheet, List<Line> group, int[] currentLine) {
        // đọc và so TẤT CẢ dòng trước khi ghi: ghi dòng trước làm đổi phiếu, dòng sau sẽ bị so nhầm
        List<Change> changes = new ArrayList<>();
        Map<String, Double> fuels = new HashMap<>();
        int unchanged = 0;
        for (Line line : group) {
            currentLine[0] = line.number();
            Long id = tripCode(line);
            ExcavationReportTrip trip = found(excavationReportTripRepository.findById(id), "Mã chuyến", String.valueOf(id));
            Change change = changeOf(sheet, line, trip);
            if (change == null) {
                unchanged++;
                continue;
            }
            ExcelImportRun.sameFuel(fuels, change.target(), "Nhiên liệu tồn đầu", change.fuelBeginning());
            ExcelImportRun.sameFuel(fuels, change.target(), "Nhiên liệu tồn cuối", change.fuelEnding());
            ExcelImportRun.sameFuel(fuels, change.target(), "Nhiên liệu lĩnh", change.fuelReceived());
            changes.add(change);
        }
        for (Change c : changes) {
            currentLine[0] = c.line();
            if (c.request() == null) {
                excavationReportService.updateFuelFromExcel(c.tripId(), c.fuelBeginning(), c.fuelEnding(), c.fuelReceived());
            } else {
                excavationReportService.updateTripFromExcel(c.tripId(), c.request(), c.floor());
            }
        }
        return new int[]{0, changes.size(), unchanged};
    }

    private Change changeOf(ExcelImportSupport.Sheet0 sheet, Line line, ExcavationReportTrip trip) {
        ExcavationReport report = trip.getExcavationReport();

        // Ngày / Ca / Máy xúc / Thẻ lương / Tầng xúc: chỉ gửi ô đã đổi (null = giữ phiếu hiện tại)
        LocalDate day = date(line.get("Thời gian"));
        LocalDate newDay = day.equals(report.getReportDate()) ? null : day;
        Long newShift = null;
        if (!line.get("Ca").equals(String.valueOf(report.getShift().getName()))) {
            Long id = found(shiftRepository.findByName(integer("Ca", line.get("Ca"))), "Ca", line.get("Ca")).getId();
            if (!id.equals(report.getShift().getId())) newShift = id;
        }
        Long newExcavator = null;
        if (!line.get("Máy xúc").equals(report.getExcavatorDevice().getCode())) {
            Long id = found(CatalogLookup.byCode(line.get("Máy xúc"), deviceRepository::findByCode, deviceRepository::findAllByCodeIgnoreCase), "Máy xúc", line.get("Máy xúc")).getId();
            if (!id.equals(report.getExcavatorDevice().getId())) newExcavator = id;
        }
        Long newEmployee = null;
        if (sheet.has("Số thẻ lương")) {
            User employee = report.getEmployee();
            String current = employee == null || employee.getSalaryCode() == null ? "" : employee.getSalaryCode().trim();
            String salary = line.get("Số thẻ lương");
            if (!salary.equals(current)) {
                if (salary.isEmpty()) throw new IllegalArgumentException("Không bỏ trống được Số thẻ lương đã ghi — sửa trên phần mềm");
                Long id = found(userRepository.findBySalaryCode(salary), "Số thẻ lương", salary).getId();
                if (employee == null || !id.equals(employee.getId())) newEmployee = id;
            }
        }
        String newFloor = sheet.has("Tầng xúc") && !floorKey(line.get("Tầng xúc")).equals(floorKey(report.getExcavationFloor()))
                ? line.get("Tầng xúc") : null;
        boolean moved = newDay != null || newShift != null || newExcavator != null || newEmployee != null || newFloor != null;

        ExcavationReportTripRequest before = requestOf(trip);
        ExcavationReportTripUpdateRequest after = new ExcavationReportTripUpdateRequest();
        BeanUtils.copyProperties(before, after); // ô không có trong file giữ nguyên số đang lưu
        apply(sheet, line, trip, after);
        boolean edited = !fullSignature(before).equals(fullSignature(after));

        Double beginning = editedFuel(sheet, line, "Nhiên liệu tồn đầu", report.getFuelBeginning());
        Double ending = editedFuel(sheet, line, "Nhiên liệu tồn cuối", report.getFuelEnding());
        Double received = editedFuel(sheet, line, "Nhiên liệu lĩnh", report.getFuelReceived());
        if (!moved && !edited && beginning == null && ending == null && received == null) return null;

        String target = newDay + "|" + newShift + "|" + newExcavator + "|" + newEmployee + "|" + newFloor;
        if (!moved && !edited) return new Change(line.number(), trip.getId(), null, null, target, beginning, ending, received);
        if (!Objects.equals(before.getTripCount(), after.getTripCount()) && (after.getTripCount() == null || after.getTripCount() < 1)) {
            throw new IllegalArgumentException("Số chuyến phải từ 1 trở lên");
        }
        requireFloorAndPoint(newFloor != null ? newFloor : report.getExcavationFloor(), after.getReceivingPointId());
        after.setReportDate(newDay);
        after.setShiftId(newShift);
        after.setExcavatorDeviceId(newExcavator);
        after.setEmployeeId(newEmployee);
        after.setFuelBeginning(beginning);
        after.setFuelEnding(ending);
        after.setFuelReceived(received);
        validate(validator, after);
        return new Change(line.number(), trip.getId(), after, newFloor, target, beginning, ending, received);
    }

    private void apply(ExcelImportSupport.Sheet0 sheet, Line line, ExcavationReportTrip trip, ExcavationReportTripRequest t) {
        t.setVehicleId(keep(sheet, line, "Số xe", trip.getVehicle().getCode(), t.getVehicleId(),
                v -> found(CatalogLookup.byCode(v, deviceRepository::findByCode, deviceRepository::findAllByCodeIgnoreCase), "Số xe", v).getId()));
        t.setTripCount(keep(sheet, line, "Số chuyến", t.getTripCount() == null ? "" : String.valueOf(t.getTripCount()),
                t.getTripCount(), v -> integer("Số chuyến", v)));
        String cargoLabel = TransportReportExcelExporter.codeOr(trip.getCargoType().getCode(), trip.getCargoType().getName());
        if (!line.get("Loại hàng").equals(cargoLabel.trim())) {
            CargoType cargo = cargoOf(line.get("Loại hàng"));
            if (!cargo.getId().equals(t.getCargoTypeId())) {
                t.setCargoTypeId(cargo.getId());
                t.setClassificationId(classificationOf(cargo));
            }
        }
        if (!line.get("Mức tải").equals(ExcavationReportExcelExporter.loadLevelDisplay(trip.getLoadLevel().getType(),
                trip.getLoadLevel().getCustomValue()))) {
            LoadLevel load = loadLevel(line.get("Mức tải"));
            t.setLoadLevelType(load.getType());
            t.setLoadLevelCustomValue(load.getCustomValue());
        }
        ExcavationArea area = trip.getExcavationArea();
        t.setExcavationAreaId(keep(sheet, line, "Khu vực xúc",
                area == null ? "" : TransportReportExcelExporter.codeOr(area.getCode(), area.getName()),
                t.getExcavationAreaId(), this::areaId));
        ReceivingPoint point = trip.getReceivingPoint();
        t.setReceivingPointId(keep(sheet, line, "Nơi nhận tải",
                point == null ? "" : TransportReportExcelExporter.codeOr(point.getCode(), point.getName()),
                t.getReceivingPointId(), this::receivingPointId));
        t.setDeductionAmount(keepDecimal(sheet, line, "Trừ vơi", t.getDeductionAmount()));
    }

    /** Đủ mọi trường cấp chuyến đang lưu (kể cả trường file không có: Nơi chuyển đến, hệ số trắc địa) — để sửa không làm mất. */
    private static ExcavationReportTripRequest requestOf(ExcavationReportTrip t) {
        ExcavationReportTripRequest r = new ExcavationReportTripRequest();
        r.setVehicleId(t.getVehicle().getId());
        r.setTripCount(t.getTripCount());
        r.setCargoTypeId(t.getCargoType().getId());
        r.setLoadLevelType(t.getLoadLevel().getType());
        r.setLoadLevelCustomValue(t.getLoadLevel().getCustomValue());
        r.setClassificationId(t.getClassification() == null ? null : t.getClassification().getId());
        r.setExcavationAreaId(t.getExcavationArea() == null ? null : t.getExcavationArea().getId());
        r.setReceivingPointId(t.getReceivingPoint() == null ? null : t.getReceivingPoint().getId());
        r.setUnloadingPointId(t.getUnloadingPoint() == null ? null : t.getUnloadingPoint().getId());
        r.setSurveyFactor(t.getSurveyFactor());
        r.setSurveyFactorSoil(t.getSurveyFactorSoil());
        r.setSurveyFactorMud(t.getSurveyFactorMud());
        r.setDeductionAmount(t.getDeductionAmount());
        return r;
    }

    // ── Thêm chuyến mới ────────────────────────────────────────────────────────────────

    /** @return {thêm mới, cập nhật = 0, đã có nên bỏ qua} */
    private int[] importReport(ExcelImportSupport.Sheet0 sheet, List<Line> group, int[] currentLine, Set<Long> codes,
                               Set<Long> removed, Set<Long> claimed) {
        Line first = group.get(0);
        LocalDate reportDate = date(first.get("Thời gian"));
        Shift shift = found(shiftRepository.findByName(integer("Ca", first.get("Ca"))), "Ca", first.get("Ca"));
        Device excavator = found(CatalogLookup.byCode(first.get("Máy xúc"), deviceRepository::findByCode, deviceRepository::findAllByCodeIgnoreCase), "Máy xúc", first.get("Máy xúc"));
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
        Map<String, LinkedList<Long>> existing = new HashMap<>();
        candidates.stream().filter(r -> floorKey(r.getExcavationFloor()).equals(floor)).flatMap(r -> r.getTrips().stream())
                .filter(t -> !codes.contains(t.getId()))
                .forEach(t -> remember(existing, signature(t, byArea, byPoint), t.getId(), removed));

        List<ExcavationReportTripRequest> fresh = new ArrayList<>();
        int skipped = 0;
        for (Line line : group) {
            currentLine[0] = line.number();
            ExcavationReportTripRequest trip = tripOf(line);
            String sig = signature(trip, byArea, byPoint);
            LinkedList<Long> same = existing.get(sig);
            if (same != null && !same.isEmpty()) {
                claimed.add(same.poll());
                skipped++;
            } else {
                requireFloorAndPoint(line.get("Tầng xúc"), trip.getReceivingPointId());
                fresh.add(trip);
            }
        }
        if (fresh.isEmpty()) return new int[]{0, 0, skipped};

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
        return new int[]{fresh.size(), 0, skipped};
    }

    /** Chuyến thêm mới / được sửa phải có đủ hai trường này, như form Nhập liệu Khai thác (2026-12-09). */
    private static void requireFloorAndPoint(String floor, Long receivingPointId) {
        if (floor == null || floor.isBlank()) throw new IllegalArgumentException("Thiếu Tầng xúc");
        if (receivingPointId == null) throw new IllegalArgumentException("Thiếu Nơi nhận tải");
    }

    private Double fuel(List<Line> group, String header) {
        return group.stream().map(l -> l.get(header)).filter(v -> !v.isEmpty()).findFirst()
                .map(v -> number(header, v)).orElse(null);
    }

    private ExcavationReportTripRequest tripOf(Line line) {
        ExcavationReportTripRequest t = new ExcavationReportTripRequest();
        t.setVehicleId(found(CatalogLookup.byCode(line.get("Số xe"), deviceRepository::findByCode, deviceRepository::findAllByCodeIgnoreCase), "Số xe", line.get("Số xe")).getId());
        Integer trips = integer("Số chuyến", line.get("Số chuyến"));
        if (trips == null || trips < 1) throw new IllegalArgumentException("Số chuyến phải từ 1 trở lên");
        t.setTripCount(trips);
        CargoType cargo = cargoOf(line.get("Loại hàng"));
        t.setCargoTypeId(cargo.getId());
        LoadLevel load = loadLevel(line.get("Mức tải"));
        t.setLoadLevelType(load.getType());
        t.setLoadLevelCustomValue(load.getCustomValue());
        if (!line.get("Khu vực xúc").isEmpty()) t.setExcavationAreaId(areaId(line.get("Khu vực xúc")));
        if (!line.get("Nơi nhận tải").isEmpty()) t.setReceivingPointId(receivingPointId(line.get("Nơi nhận tải")));
        t.setClassificationId(classificationOf(cargo));
        t.setSurveyFactor(BigDecimal.ONE);
        t.setSurveyFactorSoil(BigDecimal.ONE);
        t.setSurveyFactorMud(BigDecimal.ONE);
        t.setDeductionAmount(decimal("Trừ vơi", line.get("Trừ vơi")));
        return t;
    }

    private CargoType cargoOf(String v) {
        return found(CatalogLookup.byCodeThenName(v, cargoTypeRepository::findByCode, cargoTypeRepository::findAllByCodeIgnoreCase, cargoTypeRepository::findAllByName),
                "Loại hàng", v);
    }

    /** Phân loại THAN / DAT theo chủng loại hàng — đúng quy tắc form (nhóm chủng loại hàng, chưa gán thì Sản phẩm nghiệm thu). */
    private Long classificationOf(CargoType cargo) {
        String kind = ExcavationTripMetricsService.kindOfCargo(cargo);
        return kind == null ? null : classificationRepository.findByCode(kind).map(c -> c.getId()).orElse(null);
    }

    private Long areaId(String v) {
        if (v == null || v.isBlank()) v = com.ecotel.thong_ke_cao_son.service.production.ProductionKeys.AREA_CS; // để trống → Cao Sơn (2026-12-18)
        return found(CatalogLookup.byCodeThenName(v, excavationAreaRepository::findByCode, excavationAreaRepository::findAllByCodeIgnoreCase, excavationAreaRepository::findAllByName),
                "Khu vực xúc", v).getId();
    }

    private Long receivingPointId(String v) {
        return found(CatalogLookup.byCodeThenName(v, receivingPointRepository::findByCode, receivingPointRepository::findAllByCodeIgnoreCase, receivingPointRepository::findAllByName),
                "Nơi nhận tải", v).getId();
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

    /** Mọi ô sửa được — để biết một dòng có mã đã bị sửa hay chưa. */
    private static String fullSignature(ExcavationReportTripRequest t) {
        return signature(t, true, true) + "|"
                + (t.getDeductionAmount() == null ? "" : t.getDeductionAmount().stripTrailingZeros().toPlainString());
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
