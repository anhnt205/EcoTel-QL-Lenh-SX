package com.ecotel.thong_ke_cao_son.excel;

import com.ecotel.thong_ke_cao_son.dto.request.TransportReportRequest;
import com.ecotel.thong_ke_cao_son.dto.request.TransportReportTripRequest;
import com.ecotel.thong_ke_cao_son.dto.request.TransportReportTripUpdateRequest;
import com.ecotel.thong_ke_cao_son.dto.response.ExcelImportResultResponse;
import com.ecotel.thong_ke_cao_son.excel.ExcelImportSupport.Line;
import com.ecotel.thong_ke_cao_son.model.*;
import com.ecotel.thong_ke_cao_son.repository.*;
import com.ecotel.thong_ke_cao_son.service.TransportReportService;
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
 * Nhập Excel Báo chuyến Vận tải. Viết lại 2026-12-09 (chủ dự án: "Sửa luôn", rồi "Cập nhật theo mã chuyến"):
 * <ul>
 *   <li>đọc cột theo TÊN ở dòng tiêu đề — file tải xuống nhập lại được;</li>
 *   <li>lưu qua ĐÚNG đường của form ({@link TransportReportService}): chuyến vào Đối chiếu ngay, ghi người nhập, theo khoá sổ và
 *       quyền đơn vị, cùng ràng buộc như form;</li>
 *   <li>dòng CÓ Mã chuyến = CẬP NHẬT đúng chuyến đó; dòng không đổi gì thì không đụng tới (không mở lại Đối chiếu); cần thêm
 *       quyền "sửa";</li>
 *   <li>dòng KHÔNG mã = thêm mới; trùng một chuyến đã lưu thì bỏ qua (mỗi chuyến đã lưu chỉ "nhận" một dòng, nên hai dòng giống
 *       nhau trong file vẫn là hai chuyến); chuyến bị XOÁ DÒNG khỏi file tải xuống chỉ bị xoá khi người dùng đồng ý ({@link RemovedRows});</li>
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
    private final TransportReportTripRepository transportReportTripRepository;

    public ExcelImportResultResponse importFile(MultipartFile file) {
        return importFile(file, RemovedRows.KEEP);
    }

    public ExcelImportResultResponse importFile(MultipartFile file, RemovedRows removedRows) {
        ExcelImportSupport.Sheet0 sheet = read(file, "Thời gian", "Ca", "Số thẻ lương", "Số xe", "Khu vực xúc", "Máy xúc",
                "Nơi nhận tải", "Nơi dỡ tải", "Loại hàng", "Số chuyến", "Mức tải");
        // dòng phiếu không có chuyến (file tải xuống vẫn ghi) thì bỏ qua
        List<Line> lines = sheet.lines().stream()
                .filter(l -> !l.blank(TRIP_CODE, "Khu vực xúc", "Máy xúc", "Nơi nhận tải", "Nơi dỡ tải", "Loại hàng", "Số chuyến"))
                .map(TransportReportExcelImporter::rodaInLiftColumn)
                .toList();
        List<Line> coded = lines.stream().filter(l -> !l.blank(TRIP_CODE)).toList();
        sheet.assertCodesFromDownload("VT", coded);
        // chuyến có trong file lúc tải xuống mà nay đã bị xoá dòng (2026-12-09)
        Set<Long> removed = removedRows == RemovedRows.KEEP ? Set.of() : sheet.removedCodes("VT");
        if (removedRows == RemovedRows.ASK && !removed.isEmpty()) {
            ExcelImportResultResponse ask = askBeforeDelete(lines.size(), removed);
            if (ask != null) return ask;
        }
        Set<Long> claimed = new HashSet<>(); // chuyến "đã bỏ" nhưng còn một dòng không mã giống hệt → giữ lại
        ExcelImportRun run = new ExcelImportRun(transactionManager, entityManager);

        // 1) dòng có Mã chuyến → cập nhật
        for (List<Line> group : run.byCurrentReport(coded,
                id -> transportReportTripRepository.findById(id).map(t -> t.getTransportReport().getId()))) {
            run.report(group, "chưa cập nhật", current -> updateReport(sheet, group, current));
        }

        // 2) dòng không mã → thêm chuyến chưa có
        Set<Long> codes = ExcelImportRun.codesOf(coded);
        Map<String, List<Line>> groups = new LinkedHashMap<>();
        for (Line l : lines) {
            if (!l.blank(TRIP_CODE)) continue;
            groups.computeIfAbsent(String.join("|", l.get("Thời gian"), l.get("Ca"), l.get("Số xe"), l.get("Số thẻ lương")),
                    k -> new ArrayList<>()).add(l);
        }
        for (List<Line> group : groups.values()) {
            run.report(group, "chưa nhập", current -> importReport(group, current, codes, removed, claimed));
        }
        if (removedRows == RemovedRows.DELETE) {
            run.delete(stillSaved(removed.stream().filter(id -> !claimed.contains(id)).toList()), transportReportService::deleteTripsFromExcel);
        }
        return run.result(lines.size());
    }

    // ── Xoá chuyến đã bỏ dòng ───────────────────────────────────────────────────────────

    private static final java.time.format.DateTimeFormatter DAY = java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy");

    private List<Long> stillSaved(List<Long> ids) {
        return ids.isEmpty() ? List.of() : transportReportTripRepository.findAllById(ids).stream().map(TransportReportTrip::getId).toList();
    }

    /** @return null = các chuyến bỏ dòng đều không còn trong hệ thống → không phải hỏi gì. */
    private ExcelImportResultResponse askBeforeDelete(int totalRows, Set<Long> removed) {
        List<Long> ids = new ArrayList<>();
        List<String> descriptions = new ArrayList<>();
        new org.springframework.transaction.support.TransactionTemplate(transactionManager).executeWithoutResult(status ->
                transportReportTripRepository.findAllById(removed).forEach(trip -> {
                    ids.add(trip.getId());
                    if (descriptions.size() < 10) descriptions.add(describe(trip));
                }));
        if (ids.isEmpty()) return null;
        try {
            transportReportService.assertCanDeleteFromExcel(ids);
        } catch (RuntimeException e) {
            return ExcelImportRun.askFirst(totalRows, ids.size(), List.of(), e.getMessage()); // không lộ chi tiết chuyến
        }
        return ExcelImportRun.askFirst(totalRows, ids.size(), descriptions, null);
    }

    private static String describe(TransportReportTrip trip) {
        var report = trip.getTransportReport();
        return String.format("%s · ca %s · xe %s · %s · %d chuyến (mã %d)", report.getReportDate().format(DAY), report.getShift().getName(),
                    report.getVehicle().getCode(), trip.getCargoType().getCode(), trip.getTripCount(), trip.getId());
    }

    /** Chuyến đã lưu chờ "nhận" một dòng không mã giống hệt; chuyến đã bị xoá dòng xếp sau cùng. */
    private static void remember(Map<String, LinkedList<Long>> existing, String signature, Long id, Set<Long> removed) {
        LinkedList<Long> ids = existing.computeIfAbsent(signature, k -> new LinkedList<>());
        if (id != null && removed.contains(id)) ids.addLast(id);
        else ids.addFirst(id);
    }

    // ── Cập nhật theo Mã chuyến ─────────────────────────────────────────────────────────

    /** {@code request} null = chỉ sửa nhiên liệu của phiếu (không đụng chuyến, không mở lại Đối chiếu). */
    private record Change(int line, Long tripId, TransportReportTripUpdateRequest request, String target,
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
            TransportReportTrip trip = found(transportReportTripRepository.findById(id), "Mã chuyến", String.valueOf(id));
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
                transportReportService.updateFuelFromExcel(c.tripId(), c.fuelBeginning(), c.fuelEnding(), c.fuelReceived());
            } else {
                transportReportService.updateTripFromExcel(c.tripId(), c.request());
            }
        }
        return new int[]{0, changes.size(), unchanged};
    }

    private Change changeOf(ExcelImportSupport.Sheet0 sheet, Line line, TransportReportTrip trip) {
        TransportReport report = trip.getTransportReport();

        // Ngày / Ca / Số xe / Số thẻ lương: chỉ gửi ô đã đổi (null = giữ phiếu hiện tại)
        LocalDate day = date(line.get("Thời gian"));
        LocalDate newDay = day.equals(report.getReportDate()) ? null : day;
        Long newShift = null;
        if (!line.get("Ca").equals(String.valueOf(report.getShift().getName()))) {
            Long id = found(shiftRepository.findByName(integer("Ca", line.get("Ca"))), "Ca", line.get("Ca")).getId();
            if (!id.equals(report.getShift().getId())) newShift = id;
        }
        Long newVehicle = null;
        if (!line.get("Số xe").equals(report.getVehicle().getCode())) {
            Long id = found(CatalogLookup.byCode(line.get("Số xe"), deviceRepository::findByCode, deviceRepository::findAllByCodeIgnoreCase), "Số xe", line.get("Số xe")).getId();
            if (!id.equals(report.getVehicle().getId())) newVehicle = id;
        }
        Long newEmployee = null;
        String salary = line.get("Số thẻ lương");
        String currentSalary = report.getEmployee() == null ? "" : String.valueOf(report.getEmployee().getSalaryCode()).trim();
        if (!salary.isEmpty() && !salary.equals(currentSalary)) {
            Long id = found(userRepository.findBySalaryCode(salary), "Số thẻ lương", salary).getId();
            if (report.getEmployee() == null || !id.equals(report.getEmployee().getId())) newEmployee = id;
        }
        boolean moved = newDay != null || newShift != null || newVehicle != null || newEmployee != null;

        TransportReportTripRequest before = requestOf(trip);
        TransportReportTripUpdateRequest after = new TransportReportTripUpdateRequest();
        BeanUtils.copyProperties(before, after); // ô không có trong file giữ nguyên số đang lưu
        apply(sheet, line, trip, after);
        boolean edited = !fullSignature(before).equals(fullSignature(after));

        Double beginning = editedFuel(sheet, line, "Nhiên liệu tồn đầu", report.getFuelBeginning());
        Double ending = editedFuel(sheet, line, "Nhiên liệu tồn cuối", report.getFuelEnding());
        Double received = editedFuel(sheet, line, "Nhiên liệu lĩnh", report.getFuelReceived());
        if (!moved && !edited && beginning == null && ending == null && received == null) return null;

        String target = newDay + "|" + newShift + "|" + newVehicle + "|" + newEmployee;
        if (!moved && !edited) return new Change(line.number(), trip.getId(), null, target, beginning, ending, received);
        after.setReportDate(newDay);
        after.setShiftId(newShift);
        after.setVehicleId(newVehicle);
        after.setEmployeeId(newEmployee);
        after.setFuelBeginning(beginning);
        after.setFuelEnding(ending);
        after.setFuelReceived(received);
        validate(validator, after);
        return new Change(line.number(), trip.getId(), after, target, beginning, ending, received);
    }

    private void apply(ExcelImportSupport.Sheet0 sheet, Line line, TransportReportTrip trip, TransportReportTripRequest t) {
        if (sheet.has("Ngày mưa")) t.setRainyDay("x".equalsIgnoreCase(line.get("Ngày mưa")));
        if (sheet.has("Xe bổ túc")) t.setSupplementaryVehicle("x".equalsIgnoreCase(line.get("Xe bổ túc")));
        t.setExcavationAreaId(keep(sheet, line, "Khu vực xúc",
                TransportReportExcelExporter.codeOr(trip.getExcavationArea().getCode(), trip.getExcavationArea().getName()),
                t.getExcavationAreaId(), this::areaId));
        t.setExcavatorDeviceId(keep(sheet, line, "Máy xúc", trip.getExcavator() == null ? null : trip.getExcavator().getCode(), t.getExcavatorDeviceId(),
                v -> found(CatalogLookup.byCode(v, deviceRepository::findByCode, deviceRepository::findAllByCodeIgnoreCase), "Máy xúc", v).getId()));
        t.setLoadingPointId(keep(sheet, line, "Nơi nhận tải",
                trip.getLoadingPoint() == null ? "" : TransportReportExcelExporter.codeOr(trip.getLoadingPoint().getCode(), trip.getLoadingPoint().getName()),
                t.getLoadingPointId(), this::loadingPointId));
        t.setUnloadingPointId(keep(sheet, line, "Nơi dỡ tải",
                TransportReportExcelExporter.codeOr(trip.getUnloadingPoint().getCode(), trip.getUnloadingPoint().getName()),
                t.getUnloadingPointId(), this::unloadingPointId));
        t.setCargoTypeId(keep(sheet, line, "Loại hàng",
                TransportReportExcelExporter.codeOr(trip.getCargoType().getCode(), trip.getCargoType().getName()),
                t.getCargoTypeId(), this::cargoId));
        t.setReceivingFloor(keep(sheet, line, "Tầng nhận tải",
                t.getReceivingFloor() == null ? "" : String.valueOf(t.getReceivingFloor()), t.getReceivingFloor(),
                v -> integer("Tầng nhận tải", v)));
        t.setUnloadingFloor(keep(sheet, line, "Tầng dỡ tải", t.getUnloadingFloor(), t.getUnloadingFloor(), v -> v));
        t.setTotalRouteDistanceKm(keepNumber(sheet, line, "Cung độ toàn tuyến (km)", t.getTotalRouteDistanceKm()));
        t.setTotalRouteLiftM(keepNumber(sheet, line, "Nâng tải toàn tuyến (m)", t.getTotalRouteLiftM()));
        t.setLocalSlopeDistanceKm(keepNumber(sheet, line, "Cung độ dốc cục bộ (km)", t.getLocalSlopeDistanceKm()));
        t.setLocalSlopeM(keepNumber(sheet, line, "Dốc cục bộ (m)", t.getLocalSlopeM()));
        t.setTripCount(keep(sheet, line, "Số chuyến", t.getTripCount() == null ? "" : String.valueOf(t.getTripCount()),
                t.getTripCount(), v -> integer("Số chuyến", v)));
        if (!line.get("Mức tải").equals(TransportReportExcelExporter.loadLevelLabel(trip.getLoadLevel()))) {
            LoadLevel load = loadLevel(line.get("Mức tải"));
            t.setLoadLevelType(load.getType());
            t.setLoadLevelCustomValue(load.getCustomValue());
        }
        t.setVehicleShift(keep(sheet, line, "Ca xe", t.getVehicleShift() == null ? "" : String.valueOf(t.getVehicleShift()),
                t.getVehicleShift(), TransportReportExcelImporter::vehicleShift));
        t.setAverageLift(keepDecimal(sheet, line, "Nâng tải bình quân", t.getAverageLift()));
        t.setWeighedWeightTon(keepDecimal(sheet, line, "KL qua cân (tấn)", t.getWeighedWeightTon()));
        t.setProvisionalModel(keepDecimal(sheet, line, "Mô hình (tạm tính)", t.getProvisionalModel()));
        t.setProvisionalDensity(keepDecimal(sheet, line, "Tỷ trọng (tạm tính)", t.getProvisionalDensity()));
        t.setDeductionAmount(keepDecimal(sheet, line, "Trừ vơi", t.getDeductionAmount()));
    }

    /** Đủ mọi trường cấp chuyến đang lưu (kể cả trường file không có) — để sửa không làm mất dữ liệu. */
    private static TransportReportTripRequest requestOf(TransportReportTrip t) {
        TransportReportTripRequest r = new TransportReportTripRequest();
        r.setRainyDay(Boolean.TRUE.equals(t.getRainyDay()));
        r.setSupplementaryVehicle(Boolean.TRUE.equals(t.getSupplementaryVehicle()));
        r.setVehicleShift(t.getVehicleShift());
        r.setExcavationAreaId(t.getExcavationArea().getId());
        r.setExcavatorDeviceId(t.getExcavator() == null ? null : t.getExcavator().getId());
        r.setLoadingPointId(t.getLoadingPoint() == null ? null : t.getLoadingPoint().getId());
        r.setUnloadingPointId(t.getUnloadingPoint().getId());
        r.setReceivingFloor(t.getReceivingFloor());
        r.setUnloadingFloor(t.getUnloadingFloor());
        r.setTotalRouteDistanceKm(t.getTotalRouteDistanceKm());
        r.setTotalRouteLiftM(t.getTotalRouteLiftM());
        r.setLocalSlopeDistanceKm(t.getLocalSlopeDistanceKm());
        r.setLocalSlopeM(t.getLocalSlopeM());
        r.setCargoTypeId(t.getCargoType().getId());
        r.setTripCount(t.getTripCount());
        r.setAverageLift(t.getAverageLift());
        r.setWeighedWeightTon(t.getWeighedWeightTon());
        r.setProvisionalModel(t.getProvisionalModel());
        r.setProvisionalDensity(t.getProvisionalDensity());
        r.setCtnbDeviationCoefficient(t.getCtnbDeviationCoefficient());
        r.setDeductionAmount(t.getDeductionAmount());
        r.setWasteRockTon(t.getWasteRockTon());
        r.setLoadLevelType(t.getLoadLevel().getType());
        r.setLoadLevelCustomValue(t.getLoadLevel().getCustomValue());
        return r;
    }

    // ── Thêm chuyến mới ────────────────────────────────────────────────────────────────

    /** @return {thêm mới, cập nhật = 0, đã có nên bỏ qua} */
    private int[] importReport(List<Line> group, int[] currentLine, Set<Long> codes, Set<Long> removed, Set<Long> claimed) {
        Line first = group.get(0);
        LocalDate reportDate = date(first.get("Thời gian"));
        Shift shift = found(shiftRepository.findByName(integer("Ca", first.get("Ca"))), "Ca", first.get("Ca"));
        // 2026-12-20: Số thẻ lương không bắt buộc — ô trống = phiếu chưa gán thẻ lương
        User employee = first.get("Số thẻ lương").isEmpty() ? null
                : found(userRepository.findBySalaryCode(first.get("Số thẻ lương")), "Số thẻ lương", first.get("Số thẻ lương"));
        Device vehicle = found(CatalogLookup.byCode(first.get("Số xe"), deviceRepository::findByCode, deviceRepository::findAllByCodeIgnoreCase), "Số xe", first.get("Số xe"));

        Optional<TransportReport> current = employee == null
                ? transportReportRepository.findByReportDateAndShiftIdAndVehicleIdAndEmployeeIsNull(reportDate, shift.getId(), vehicle.getId())
                : transportReportRepository.findByReportDateAndShiftIdAndVehicleIdAndEmployeeId(reportDate, shift.getId(), vehicle.getId(), employee.getId());
        Map<String, LinkedList<Long>> existing = new HashMap<>();
        current.ifPresent(r -> r.getTrips().stream().filter(t -> !codes.contains(t.getId()))
                        .forEach(t -> remember(existing, signature(t), t.getId(), removed)));

        List<TransportReportTripRequest> fresh = new ArrayList<>();
        int skipped = 0;
        for (Line line : group) {
            currentLine[0] = line.number();
            TransportReportTripRequest trip = tripOf(line);
            String sig = signature(trip);
            LinkedList<Long> same = existing.get(sig);
            if (same != null && !same.isEmpty()) {
                claimed.add(same.poll());
                skipped++;
            } else {
                fresh.add(trip);
            }
        }
        if (fresh.isEmpty()) return new int[]{0, 0, skipped};

        TransportReportRequest request = new TransportReportRequest();
        request.setReportDate(reportDate);
        request.setShiftId(shift.getId());
        request.setVehicleId(vehicle.getId());
        request.setEmployeeId(employee == null ? null : employee.getId());
        request.setFuelBeginning(fuel(group, "Nhiên liệu tồn đầu"));
        request.setFuelEnding(fuel(group, "Nhiên liệu tồn cuối"));
        request.setFuelReceived(fuel(group, "Nhiên liệu lĩnh"));
        request.setTrips(fresh);
        currentLine[0] = first.number();
        validate(validator, request);
        transportReportService.create(request);
        return new int[]{fresh.size(), 0, skipped};
    }

    private Double fuel(List<Line> group, String header) {
        return group.stream().map(l -> l.get(header)).filter(v -> !v.isEmpty()).findFirst()
                .map(v -> number(header, v)).orElse(null);
    }

    private TransportReportTripRequest tripOf(Line line) {
        TransportReportTripRequest t = new TransportReportTripRequest();
        t.setRainyDay("x".equalsIgnoreCase(line.get("Ngày mưa")));
        t.setSupplementaryVehicle("x".equalsIgnoreCase(line.get("Xe bổ túc")));
        t.setExcavationAreaId(areaId(line.get("Khu vực xúc")));
        t.setExcavatorDeviceId(line.get("Máy xúc").isEmpty() ? null : found(CatalogLookup.byCode(line.get("Máy xúc"), deviceRepository::findByCode, deviceRepository::findAllByCodeIgnoreCase), "Máy xúc", line.get("Máy xúc")).getId());
        t.setLoadingPointId(line.get("Nơi nhận tải").isEmpty() ? null : loadingPointId(line.get("Nơi nhận tải"))); // không bắt buộc (2026-12-18)
        t.setUnloadingPointId(unloadingPointId(line.get("Nơi dỡ tải")));
        t.setCargoTypeId(cargoId(line.get("Loại hàng")));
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
        t.setVehicleShift(vehicleShift(line.get("Ca xe")));
        t.setAverageLift(decimal("Nâng tải bình quân", line.get("Nâng tải bình quân")));
        t.setWeighedWeightTon(decimal("KL qua cân", line.get("KL qua cân (tấn)")));
        t.setProvisionalModel(decimal("Mô hình (tạm tính)", line.get("Mô hình (tạm tính)")));
        t.setProvisionalDensity(decimal("Tỷ trọng (tạm tính)", line.get("Tỷ trọng (tạm tính)")));
        t.setDeductionAmount(decimal("Trừ vơi", line.get("Trừ vơi")));
        return t;
    }

    private Long areaId(String v) {
        if (v == null || v.isBlank()) v = com.ecotel.thong_ke_cao_son.service.production.ProductionKeys.AREA_CS; // để trống → Cao Sơn (2026-12-18)
        return found(CatalogLookup.byCodeThenName(v, excavationAreaRepository::findByCode, excavationAreaRepository::findAllByCodeIgnoreCase, excavationAreaRepository::findAllByName),
                "Khu vực xúc", v).getId();
    }

    private Long loadingPointId(String v) {
        return found(CatalogLookup.byCodeThenName(v, receivingPointRepository::findByCode, receivingPointRepository::findAllByCodeIgnoreCase, receivingPointRepository::findAllByName),
                "Nơi nhận tải", v).getId();
    }

    private Long unloadingPointId(String v) {
        return found(CatalogLookup.byCodeThenName(v, unloadingPointRepository::findByCode, unloadingPointRepository::findAllByCodeIgnoreCase, unloadingPointRepository::findAllByName),
                "Nơi dỡ tải", v).getId();
    }

    private Long cargoId(String v) {
        return found(CatalogLookup.byCodeThenName(v, cargoTypeRepository::findByCode, cargoTypeRepository::findAllByCodeIgnoreCase, cargoTypeRepository::findAllByName),
                "Loại hàng", v).getId();
    }

    /**
     * 2026-12-20 (chủ dự án: "roda là cột roda chứ nâng tải bình quân nào?"): file có chữ «Roda» gõ nhầm vào cột «Nâng tải bình quân»
     * (cột số) → hiểu là Mức tải = Roda(2/3T) và để trống nâng tải bình quân. Chữ «Roda» ở đây thắng ô Mức tải cùng dòng (vd «Đủ tải»).
     */
    static Line rodaInLiftColumn(Line l) {
        // 2026-12-21: file mới cũng có chữ «Roda» ở cột «KL qua cân (tấn)» (cột số) — xử lý y hệt: bỏ khỏi cột số, Mức tải = Roda
        for (String column : new String[]{"Nâng tải bình quân", "KL qua cân (tấn)"}) {
            String v = l.get(column).strip();
            if (!v.isEmpty() && v.regionMatches(true, 0, "Roda", 0, 4)) l = l.with(column, "").with("Mức tải", "Roda(2/3T)");
        }
        return l;
    }

    private static Short vehicleShift(String v) {
        Integer n = integer("Ca xe", v);
        if (n != null && (n < 1 || n > 3)) throw new IllegalArgumentException("Ca xe chỉ nhận 1, 2 hoặc 3: '" + v + "'");
        return n == null ? null : n.shortValue();
    }

    // "chuyến giống nhau": các trường nghiệp vụ chính (như trước) — chuẩn hoá trống/null, tick trống = không
    private static String signature(boolean rainy, boolean extra, Long area, Long excavator, Long loading, Long unloading,
                                    Integer receivingFloor, String unloadingFloor, Long cargo, Integer trips,
                                    Object loadType, String loadValue) {
        return rainy + "|" + extra + "|" + area + "|" + excavator + "|" + loading + "|" + unloading + "|" + receivingFloor + "|"
                + (unloadingFloor == null ? "" : unloadingFloor.trim()) + "|" + cargo + "|" + (trips == null ? 0 : trips) + "|" + loadType + "|"
                + (loadValue == null ? "" : loadValue.trim());
    }

    static String signature(TransportReportTripRequest t) {
        return signature(Boolean.TRUE.equals(t.getRainyDay()), Boolean.TRUE.equals(t.getSupplementaryVehicle()), t.getExcavationAreaId(),
                t.getExcavatorDeviceId(), t.getLoadingPointId(), t.getUnloadingPointId(), t.getReceivingFloor(), t.getUnloadingFloor(),
                t.getCargoTypeId(), t.getTripCount(), t.getLoadLevelType(),
                LoadLevel.customValueFor(t.getLoadLevelType(), t.getLoadLevelCustomValue()));
    }

    /** Mọi ô sửa được — để biết một dòng có mã đã bị sửa hay chưa. */
    private static String fullSignature(TransportReportTripRequest t) {
        return signature(t) + "|" + t.getVehicleShift() + "|" + t.getTotalRouteDistanceKm() + "|" + t.getTotalRouteLiftM() + "|"
                + t.getLocalSlopeDistanceKm() + "|" + t.getLocalSlopeM() + "|" + plain(t.getAverageLift()) + "|"
                + plain(t.getWeighedWeightTon()) + "|" + plain(t.getProvisionalModel()) + "|" + plain(t.getProvisionalDensity()) + "|"
                + plain(t.getDeductionAmount());
    }

    private static String plain(BigDecimal v) {
        return v == null ? "" : v.stripTrailingZeros().toPlainString();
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
