package com.ecotel.thong_ke_cao_son.excel;

import com.ecotel.thong_ke_cao_son.dto.request.ExcavationReportRequest;
import com.ecotel.thong_ke_cao_son.dto.request.TransportReportRequest;
import com.ecotel.thong_ke_cao_son.dto.response.ExcelImportResultResponse;
import com.ecotel.thong_ke_cao_son.enums.LoadLevelType;
import com.ecotel.thong_ke_cao_son.model.*;
import com.ecotel.thong_ke_cao_son.repository.*;
import com.ecotel.thong_ke_cao_son.service.ExcavationReportService;
import com.ecotel.thong_ke_cao_son.service.TransportReportService;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.transaction.PlatformTransactionManager;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/**
 * 2026-12-09 — chủ dự án: "Sửa luôn" (file tải xuống không nhập lại được). Vòng tròn THẬT: xuất bằng bộ tải xuống rồi nạp lại bằng
 * bộ nhập; kiểm dữ liệu đọc ra đúng y, chuyến đã có thì không nhân đôi, hệ thống trống thì vào đủ (kể cả hai dòng giống nhau).
 */
class ExcelRoundTripTest {

    private final Validator validator = Validation.buildDefaultValidatorFactory().getValidator();
    private final PlatformTransactionManager tm = mock(PlatformTransactionManager.class);

    private final ShiftRepository shifts = mock(ShiftRepository.class);
    private final DeviceRepository devices = mock(DeviceRepository.class);
    private final UserRepository users = mock(UserRepository.class);
    private final ExcavationAreaRepository areas = mock(ExcavationAreaRepository.class);
    private final ReceivingPointRepository receiving = mock(ReceivingPointRepository.class);
    private final UnloadingPointRepository unloading = mock(UnloadingPointRepository.class);
    private final CargoTypeRepository cargoes = mock(CargoTypeRepository.class);

    private final Shift shift = new Shift();
    private final User employee = new User();
    private final Device vehicle = device(11L, "108");
    private final Device excavator = device(21L, "P28.");
    private final ExcavationArea area = new ExcavationArea();
    private final ReceivingPoint point = new ReceivingPoint();
    private final UnloadingPoint dump = new UnloadingPoint();
    private final CargoType cargo = new CargoType();

    ExcelRoundTripTest() {
        shift.setId(1L);
        shift.setName(2);
        employee.setId(5L);
        employee.setSalaryCode("5769");
        employee.setFullName("Lê Văn Thắng");
        area.setId(31L);
        area.setCode("CS");
        area.setName("Cao Sơn");
        point.setId(41L);
        point.setCode("11.ĐCS");
        point.setName("Vỉa 11");
        dump.setId(51L);
        dump.setCode("BT");
        dump.setName("Bãi thải");
        cargo.setId(61L);
        cargo.setCode("ĐĐLT.VIA");
        cargo.setName("Đất đá lẫn than vỉa");
        when(shifts.findByName(2)).thenReturn(Optional.of(shift));
        when(users.findBySalaryCode("5769")).thenReturn(Optional.of(employee));
        when(devices.findByCode("108")).thenReturn(Optional.of(vehicle));
        when(devices.findByCode("P28.")).thenReturn(Optional.of(excavator));
        when(areas.findByCode("CS")).thenReturn(Optional.of(area));
        when(receiving.findByCode("11.ĐCS")).thenReturn(Optional.of(point));
        when(unloading.findByCode("BT")).thenReturn(Optional.of(dump));
        when(cargoes.findByCode("ĐĐLT.VIA")).thenReturn(Optional.of(cargo));
    }

    private static Device device(Long id, String code) {
        Device d = new Device();
        d.setId(id);
        d.setCode(code);
        d.setName(code);
        return d;
    }

    private static LoadLevel load(LoadLevelType type, String value) {
        LoadLevel l = new LoadLevel();
        l.setType(type);
        l.setCustomValue(value);
        return l;
    }

    private static MockMultipartFile file(byte[] bytes) {
        return new MockMultipartFile("file", "x.xlsx", null, bytes);
    }

    // ── Vận tải ─────────────────────────────────────────────────────────────────────────

    private TransportReportTrip vtTrip(LoadLevel level) {
        TransportReportTrip t = new TransportReportTrip();
        t.setExcavationArea(area);
        t.setExcavator(excavator);
        t.setLoadingPoint(point);
        t.setUnloadingPoint(dump);
        t.setCargoType(cargo);
        t.setTripCount(5);
        t.setReceivingFloor(-65);
        t.setUnloadingFloor(null);
        t.setTotalRouteDistanceKm(3.15);
        t.setTotalRouteLiftM(120.0);
        t.setVehicleShift((short) 2);
        t.setDeductionAmount(new BigDecimal("1.5"));
        t.setRainyDay(true);
        t.setLoadLevel(level);
        return t;
    }

    private TransportReport vtReport(TransportReportTrip... trips) {
        TransportReport h = new TransportReport();
        h.setReportDate(LocalDate.of(2026, 12, 7));
        h.setShift(shift);
        h.setEmployee(employee);
        h.setVehicle(vehicle);
        h.setFuelBeginning(100.0);
        h.setFuelEnding(40.0);
        h.setFuelReceived(0.0);
        h.setTrips(new ArrayList<>(List.of(trips)));
        return h;
    }

    private final TransportReportRepository vtRepo = mock(TransportReportRepository.class);
    private final TransportReportService vtService = mock(TransportReportService.class);
    private final TransportReportTripRepository vtTrips = mock(TransportReportTripRepository.class);

    private TransportReportExcelImporter vtImporter() {
        return new TransportReportExcelImporter(vtRepo, shifts, devices, users, areas, receiving, unloading, cargoes,
                vtService, validator, tm, mock(jakarta.persistence.EntityManager.class), vtTrips);
    }

    private byte[] vtExport(TransportReport report) {
        return new TransportReportExcelExporter(mock(ExcelCatalogSource.class)).export(List.of(report));
    }

    @Test
    void transportFileImportsBackIntoAnEmptySystemWithTheSameValues() {
        TransportReport report = vtReport(vtTrip(load(LoadLevelType.FULL_LOAD, null)), vtTrip(load(LoadLevelType.FULL_LOAD, null)),
                vtTrip(load(LoadLevelType.OTHER, "1/2")));
        when(vtRepo.findByReportDateAndShiftIdAndVehicleIdAndEmployeeId(any(), any(), any(), any())).thenReturn(Optional.empty());

        ExcelImportResultResponse result = vtImporter().importFile(file(vtExport(report)));

        assertEquals(List.of(), result.getErrors());
        assertEquals(3, result.getAddedTripCount()); // hai dòng giống nhau vẫn là hai chuyến
        ArgumentCaptor<TransportReportRequest> sent = ArgumentCaptor.forClass(TransportReportRequest.class);
        verify(vtService).create(sent.capture());
        TransportReportRequest r = sent.getValue();
        assertEquals(LocalDate.of(2026, 12, 7), r.getReportDate());
        assertEquals(11L, r.getVehicleId());
        assertEquals(5L, r.getEmployeeId());
        assertEquals(100.0, r.getFuelBeginning());
        assertEquals(40.0, r.getFuelEnding());
        var t = r.getTrips().get(0);
        assertEquals(31L, t.getExcavationAreaId());
        assertEquals(21L, t.getExcavatorDeviceId());
        assertEquals(41L, t.getLoadingPointId());
        assertEquals(51L, t.getUnloadingPointId());
        assertEquals(61L, t.getCargoTypeId());
        assertEquals(5, t.getTripCount());
        assertEquals(-65, t.getReceivingFloor());
        assertEquals(3.15, t.getTotalRouteDistanceKm());
        assertEquals(120.0, t.getTotalRouteLiftM());
        assertEquals((short) 2, t.getVehicleShift());
        assertEquals(0, new BigDecimal("1.5").compareTo(t.getDeductionAmount()));
        assertTrue(t.getRainyDay());
        assertEquals(LoadLevelType.FULL_LOAD, t.getLoadLevelType());
        assertEquals(LoadLevelType.OTHER, r.getTrips().get(2).getLoadLevelType());
        assertEquals("1/2", r.getTrips().get(2).getLoadLevelCustomValue());
    }

    @Test
    void transportReImportOfExistingDataAddsNothing() {
        TransportReport report = vtReport(vtTrip(load(LoadLevelType.FULL_LOAD, null)), vtTrip(load(LoadLevelType.FULL_LOAD, null)));
        report.getTrips().get(0).setUnloadingFloor(""); // dữ liệu cũ lưu chuỗi rỗng vẫn nhận ra là cùng chuyến
        when(vtRepo.findByReportDateAndShiftIdAndVehicleIdAndEmployeeId(any(), any(), any(), any())).thenReturn(Optional.of(report));

        ExcelImportResultResponse result = vtImporter().importFile(file(vtExport(report)));

        assertEquals(0, result.getAddedTripCount());
        assertEquals(2, result.getSkippedTripCount());
        verifyNoInteractions(vtService);
    }

    @Test
    void transportBadRowReportsItsLineAndSavesNothingOfThatReport() {
        TransportReport report = vtReport(vtTrip(load(LoadLevelType.FULL_LOAD, null)), vtTrip(load(LoadLevelType.FULL_LOAD, null)));
        byte[] bytes = vtExport(report);
        when(vtRepo.findByReportDateAndShiftIdAndVehicleIdAndEmployeeId(any(), any(), any(), any())).thenReturn(Optional.empty());
        when(cargoes.findByCode("ĐĐLT.VIA")).thenReturn(Optional.of(cargo), Optional.empty()); // dòng 3 tra không ra
        when(cargoes.findAllByName(any())).thenReturn(List.of());

        ExcelImportResultResponse result = vtImporter().importFile(file(bytes));

        assertEquals(2, result.getErrorRowCount());
        assertTrue(result.getErrors().get(0).startsWith("Dòng 3: Không tìm thấy Loại hàng"), result.getErrors().get(0));
        verifyNoInteractions(vtService);
    }

    // 2026-12-09 (chủ dự án: vận tải bắt buộc nhập NL tồn đầu / tồn cuối / lĩnh)
    @Test
    void transportNewReportWithoutAllThreeFuelFiguresIsRejected() {
        TransportReport report = vtReport(vtTrip(load(LoadLevelType.FULL_LOAD, null)));
        report.setFuelReceived(null);
        when(vtRepo.findByReportDateAndShiftIdAndVehicleIdAndEmployeeId(any(), any(), any(), any())).thenReturn(Optional.empty());

        ExcelImportResultResponse result = vtImporter().importFile(file(vtExport(report)));

        assertEquals(1, result.getErrorRowCount());
        assertTrue(result.getErrors().get(0).contains("Thiếu Nhiên liệu lĩnh"), result.getErrors().get(0));
        verifyNoInteractions(vtService);
    }

    // ── Xoá chuyến đã bỏ dòng (2026-12-09, chủ dự án: "khi tôi tải lên, id dòng nào bị xóa thì ở pm cũng sẽ bị xóa") ──

    /** Xoá hẳn dòng dữ liệu thứ row khỏi file — như người dùng xoá dòng trong Excel. */
    private static byte[] withoutRow(byte[] bytes, int row) throws Exception {
        try (var wb = new org.apache.poi.xssf.usermodel.XSSFWorkbook(new java.io.ByteArrayInputStream(bytes));
             var out = new java.io.ByteArrayOutputStream()) {
            var sheet = wb.getSheetAt(0);
            sheet.removeRow(sheet.getRow(row));
            wb.write(out);
            return out.toByteArray();
        }
    }

    /** Hai chuyến đã lưu 101, 102 + tra theo danh sách mã. */
    private byte[] downloadedVtFile() {
        TransportReport report = savedVtReport();
        when(vtTrips.findAllById(any())).thenAnswer(call -> {
            var wanted = new java.util.HashSet<Long>();
            call.<Iterable<Long>>getArgument(0).forEach(wanted::add);
            return report.getTrips().stream().filter(t -> wanted.contains(t.getId())).toList();
        });
        return vtExport(report);
    }

    @Test
    void removedRowIsOnlyReportedWhenAskingAndNothingIsWritten() throws Exception {
        byte[] bytes = withoutRow(downloadedVtFile(), 2);

        ExcelImportResultResponse result = vtImporter().importFile(file(bytes), RemovedRows.ASK);

        assertEquals(1, result.getPendingDeleteCount());
        assertTrue(result.getPendingDeletes().get(0).contains("mã 102"), result.getPendingDeletes().get(0));
        assertNull(result.getDeleteNote());
        verify(vtService).assertCanDeleteFromExcel(List.of(102L));
        verifyNoMoreInteractions(vtService);
    }

    @Test
    void removedRowIsDeletedOnlyWhenTheUserChoseTo() throws Exception {
        byte[] bytes = withoutRow(downloadedVtFile(), 2);

        assertEquals(0, vtImporter().importFile(file(bytes), RemovedRows.KEEP).getDeletedTripCount());
        verifyNoInteractions(vtService);

        ExcelImportResultResponse result = vtImporter().importFile(file(bytes), RemovedRows.DELETE);
        assertEquals(1, result.getDeletedTripCount());
        assertEquals(1, result.getSkippedTripCount());
        verify(vtService).deleteTripsFromExcel(List.of(102L));
    }

    @Test
    void untouchedFileAsksNothingAndDeletesNothing() {
        byte[] bytes = downloadedVtFile();

        ExcelImportResultResponse result = vtImporter().importFile(file(bytes), RemovedRows.ASK);

        assertEquals(0, result.getPendingDeleteCount());
        assertEquals(2, result.getSkippedTripCount());
        verifyNoInteractions(vtService);
    }

    @Test
    void clearingOnlyTheCodeCellKeepsThatTrip() throws Exception {
        byte[] bytes = edit(downloadedVtFile(), 2, "Mã chuyến", "");

        ExcelImportResultResponse result = vtImporter().importFile(file(bytes), RemovedRows.DELETE);

        assertEquals(0, result.getDeletedTripCount());
        verifyNoInteractions(vtService);
    }

    @Test
    void nothingIsDeletedWhileTheFileStillHasBadRows() throws Exception {
        byte[] bytes = edit(withoutRow(downloadedVtFile(), 2), 1, "Số xe", "KHONG-CO");

        ExcelImportResultResponse result = vtImporter().importFile(file(bytes), RemovedRows.DELETE);

        assertEquals(1, result.getErrorRowCount());
        assertEquals(0, result.getDeletedTripCount());
        assertTrue(result.getDeleteNote().contains("còn dòng lỗi"), result.getDeleteNote());
        verifyNoInteractions(vtService);
    }

    // ── Khai thác ───────────────────────────────────────────────────────────────────────

    private final ExcavationReportRepository ktRepo = mock(ExcavationReportRepository.class);
    private final ExcavationReportService ktService = mock(ExcavationReportService.class);
    private final ExcavationReportTripRepository ktTrips = mock(ExcavationReportTripRepository.class);
    private final ClassificationRepository classifications = mock(ClassificationRepository.class);

    private ExcavationReportExcelImporter ktImporter() {
        return new ExcavationReportExcelImporter(ktRepo, shifts, devices, users, cargoes, areas, receiving, classifications,
                ktService, validator, tm, mock(jakarta.persistence.EntityManager.class), ktTrips);
    }

    /** Phiếu Khai thác như dữ liệu thật: không Số thẻ lương, không "Nơi chất tải"; khu vực + nơi nhận tải theo chuyến. */
    private ExcavationReport ktReport() {
        ExcavationReport h = new ExcavationReport();
        h.setReportDate(LocalDate.of(2026, 12, 7));
        h.setShift(shift);
        h.setExcavatorDevice(excavator);
        h.setExcavationFloor("-130");
        ExcavationReportTrip t = new ExcavationReportTrip();
        t.setVehicle(vehicle);
        t.setTripCount(9);
        t.setCargoType(cargo);
        t.setExcavationArea(area);
        t.setReceivingPoint(point);
        t.setLoadLevel(load(LoadLevelType.RODA_2_3, null));
        h.setTrips(new ArrayList<>(List.of(t)));
        return h;
    }

    private byte[] ktExport(ExcavationReport report) {
        return new ExcavationReportExcelExporter(mock(ExcelCatalogSource.class)).export(List.of(report));
    }

    @Test
    void excavationFileWithoutSalaryCodeImportsWithAreaAndReceivingPoint() {
        when(ktRepo.findByReportDateAndShiftIdAndExcavatorDeviceIdAndEmployeeIsNull(any(), any(), any())).thenReturn(List.of());

        ExcelImportResultResponse result = ktImporter().importFile(file(ktExport(ktReport())));

        assertEquals(List.of(), result.getErrors());
        assertEquals(1, result.getAddedTripCount());
        ArgumentCaptor<ExcavationReportRequest> sent = ArgumentCaptor.forClass(ExcavationReportRequest.class);
        verify(ktService).createOrAppend(sent.capture());
        ExcavationReportRequest r = sent.getValue();
        assertNull(r.getEmployeeId());
        assertEquals("-130", r.getExcavationFloor());
        assertEquals(21L, r.getExcavatorDeviceId());
        var t = r.getTrips().get(0);
        assertEquals(11L, t.getVehicleId());
        assertEquals(9, t.getTripCount());
        assertEquals(31L, t.getExcavationAreaId());
        assertEquals(41L, t.getReceivingPointId());
        assertEquals(LoadLevelType.RODA_2_3, t.getLoadLevelType());
        assertEquals(BigDecimal.ONE, t.getSurveyFactor());
    }

    @Test
    void excavationReImportOfExistingDataAddsNothingEvenWithSeveralReportsOfTheSameKey() {
        ExcavationReport other = ktReport();
        other.setExcavationFloor("40"); // cùng ngày/ca/máy xúc, khác tầng — dữ liệu thật có nhiều phiếu như vậy
        when(ktRepo.findByReportDateAndShiftIdAndExcavatorDeviceIdAndEmployeeIsNull(any(), any(), any()))
                .thenReturn(List.of(other, ktReport()));

        ExcelImportResultResponse result = ktImporter().importFile(file(ktExport(ktReport())));

        assertEquals(0, result.getAddedTripCount());
        assertEquals(1, result.getSkippedTripCount());
        verifyNoInteractions(ktService);
    }

    // ── Cập nhật theo Mã chuyến ─────────────────────────────────────────────────────────

    /** Sửa ô theo tên cột ở dòng dữ liệu thứ row (1 = dòng đầu) — như người dùng sửa file tải xuống. */
    private static byte[] edit(byte[] bytes, int row, String header, String value) throws Exception {
        try (var wb = new org.apache.poi.xssf.usermodel.XSSFWorkbook(new java.io.ByteArrayInputStream(bytes));
             var out = new java.io.ByteArrayOutputStream()) {
            var sheet = wb.getSheetAt(0);
            for (var cell : sheet.getRow(0)) {
                if (!com.ecotel.thong_ke_cao_son.excel.ExcelImportSupport.originalName(cell.getStringCellValue()).equals(header)) continue; // tên cột = tiêu đề bảng trên màn hình
                sheet.getRow(row).createCell(cell.getColumnIndex()).setCellValue(value);
                wb.write(out);
                return out.toByteArray();
            }
            throw new AssertionError("Không có cột " + header);
        }
    }

    private TransportReport savedVtReport() {
        TransportReportTrip a = vtTrip(load(LoadLevelType.FULL_LOAD, null));
        TransportReportTrip b = vtTrip(load(LoadLevelType.OTHER, "1/2"));
        a.setCtnbDeviationCoefficient(new BigDecimal("0.97")); // trường file không có
        TransportReport report = vtReport(a, b);
        report.setId(7L);
        long id = 101;
        for (TransportReportTrip t : report.getTrips()) {
            t.setId(id++);
            t.setTransportReport(report);
            when(vtTrips.findById(t.getId())).thenReturn(Optional.of(t));
        }
        when(vtRepo.findByReportDateAndShiftIdAndVehicleIdAndEmployeeId(any(), any(), any(), any())).thenReturn(Optional.of(report));
        return report;
    }

    @Test
    void codedFileNotEditedChangesNothing() {
        byte[] bytes = vtExport(savedVtReport());

        ExcelImportResultResponse result = vtImporter().importFile(file(bytes));

        assertEquals(List.of(), result.getErrors());
        assertEquals(0, result.getUpdatedTripCount());
        assertEquals(0, result.getAddedTripCount());
        assertEquals(2, result.getSkippedTripCount());
        verifyNoInteractions(vtService);
    }

    @Test
    void editedRowUpdatesThatTripAndKeepsWhatTheFileDoesNotHave() throws Exception {
        byte[] bytes = edit(vtExport(savedVtReport()), 1, "Số chuyến", "8");

        ExcelImportResultResponse result = vtImporter().importFile(file(bytes));

        assertEquals(List.of(), result.getErrors());
        assertEquals(1, result.getUpdatedTripCount());
        assertEquals(1, result.getSkippedTripCount());
        var sent = ArgumentCaptor.forClass(com.ecotel.thong_ke_cao_son.dto.request.TransportReportTripUpdateRequest.class);
        verify(vtService).updateTripFromExcel(org.mockito.ArgumentMatchers.eq(101L), sent.capture());
        var r = sent.getValue();
        assertEquals(8, r.getTripCount());
        assertEquals(0, new BigDecimal("0.97").compareTo(r.getCtnbDeviationCoefficient()));
        assertEquals(3.15, r.getTotalRouteDistanceKm());
        assertNull(r.getReportDate()); // ô cấp phiếu không sửa thì không gửi
        assertNull(r.getVehicleId());
        assertNull(r.getFuelBeginning());
        verifyNoMoreInteractions(vtService);
    }

    @Test
    void editingOnlyFuelDoesNotTouchTheTrip() throws Exception {
        byte[] bytes = edit(vtExport(savedVtReport()), 1, "Nhiên liệu tồn cuối", "35");

        ExcelImportResultResponse result = vtImporter().importFile(file(bytes));

        assertEquals(1, result.getUpdatedTripCount());
        verify(vtService).updateFuelFromExcel(101L, null, 35.0, null);
        verifyNoMoreInteractions(vtService);
    }

    @Test
    void copiedRowWithTheCodeClearedIsANewTripButWithTheCodeKeptIsAnError() throws Exception {
        TransportReport report = savedVtReport();
        TransportReportTrip copy = vtTrip(load(LoadLevelType.FULL_LOAD, null));
        copy.setId(101L); // dòng chép còn nguyên mã của dòng đầu
        TransportReport asExported = vtReport(report.getTrips().get(0), copy);

        ExcelImportResultResponse kept = vtImporter().importFile(file(vtExport(asExported)));
        assertEquals(2, kept.getErrorRowCount());
        assertTrue(kept.getErrors().get(0).startsWith("Dòng 2, 3: cùng Mã chuyến 101"), kept.getErrors().get(0));
        verifyNoInteractions(vtService);

        ExcelImportResultResponse cleared = vtImporter().importFile(file(edit(vtExport(asExported), 2, "Mã chuyến", "")));
        assertEquals(List.of(), cleared.getErrors());
        assertEquals(1, cleared.getAddedTripCount()); // giống hệt chuyến 101 nhưng chuyến đó đã có dòng riêng
        verify(vtService).create(any());
    }

    @Test
    void codeOfADeletedTripIsReportedAndNothingIsAdded() throws Exception {
        byte[] bytes = edit(vtExport(savedVtReport()), 1, "Mã chuyến", "999");

        ExcelImportResultResponse result = vtImporter().importFile(file(bytes));

        assertEquals(1, result.getErrorRowCount());
        assertTrue(result.getErrors().get(0).contains("Mã chuyến 999 không còn"), result.getErrors().get(0));
        assertEquals(0, result.getAddedTripCount());
        verifyNoInteractions(vtService);
    }

    @Test
    void excavationFloorEditIsSentWithTheTripAndUneditedFileChangesNothing() throws Exception {
        ExcavationReport report = ktReport();
        report.setId(8L);
        ExcavationReportTrip trip = report.getTrips().get(0);
        trip.setId(201L);
        trip.setExcavationReport(report);
        when(ktTrips.findById(201L)).thenReturn(Optional.of(trip));

        ExcelImportResultResponse same = ktImporter().importFile(file(ktExport(report)));
        assertEquals(List.of(), same.getErrors());
        assertEquals(1, same.getSkippedTripCount());
        verifyNoInteractions(ktService);

        ExcelImportResultResponse moved = ktImporter().importFile(file(edit(ktExport(report), 1, "Tầng xúc", "-145")));
        assertEquals(List.of(), moved.getErrors());
        assertEquals(1, moved.getUpdatedTripCount());
        verify(ktService).updateTripFromExcel(org.mockito.ArgumentMatchers.eq(201L), any(),
                org.mockito.ArgumentMatchers.eq("-145"));
    }

    // 2026-12-09 (chủ dự án: "ở nhập liệu khai thác, bạn bắt buộc nhập trường tầng xúc và nơi nhận tải")
    @Test
    void excavationNewRowWithoutFloorOrReceivingPointIsRejected() throws Exception {
        when(ktRepo.findByReportDateAndShiftIdAndExcavatorDeviceIdAndEmployeeIsNull(any(), any(), any())).thenReturn(List.of());

        ExcelImportResultResponse noFloor = ktImporter().importFile(file(edit(ktExport(ktReport()), 1, "Tầng xúc", "")));
        assertEquals(1, noFloor.getErrorRowCount());
        assertTrue(noFloor.getErrors().get(0).contains("Thiếu Tầng xúc"), noFloor.getErrors().get(0));

        ExcelImportResultResponse noPoint = ktImporter().importFile(file(edit(ktExport(ktReport()), 1, "Nơi nhận tải", "")));
        assertEquals(1, noPoint.getErrorRowCount());
        assertTrue(noPoint.getErrors().get(0).contains("Thiếu Nơi nhận tải"), noPoint.getErrors().get(0));
        verifyNoInteractions(ktService);
    }

    @Test
    void excavationRemovedRowIsDeleted() throws Exception {
        ExcavationReport report = ktReport();
        report.setId(8L);
        ExcavationReportTrip trip = report.getTrips().get(0);
        trip.setId(201L);
        trip.setExcavationReport(report);
        when(ktTrips.findAllById(any())).thenReturn(List.of(trip));

        ExcelImportResultResponse result = ktImporter().importFile(file(withoutRow(ktExport(report), 1)), RemovedRows.DELETE);

        assertEquals(1, result.getDeletedTripCount());
        verify(ktService).deleteTripsFromExcel(List.of(201L));
    }

    @Test
    void wrongFileSaysWhichColumnsAreMissing() throws Exception {
        try (var wb = new org.apache.poi.xssf.usermodel.XSSFWorkbook(); var out = new java.io.ByteArrayOutputStream()) {
            wb.createSheet("x").createRow(0).createCell(0).setCellValue("Thời gian");
            wb.write(out);
            Exception e = assertThrows(com.ecotel.thong_ke_cao_son.exception.BadRequestException.class,
                    () -> vtImporter().importFile(file(out.toByteArray())));
            assertTrue(e.getMessage().startsWith("File thiếu cột: Ca,"), e.getMessage());
        }
    }

    // ── Bố cục file tải xuống (2026-12-09) ──────────────────────────────────────────────

    private static List<String> headersOf(byte[] bytes) throws Exception {
        try (var wb = org.apache.poi.ss.usermodel.WorkbookFactory.create(new java.io.ByteArrayInputStream(bytes))) {
            List<String> out = new ArrayList<>();
            wb.getSheetAt(0).getRow(0).forEach(c -> out.add(c.getStringCellValue()));
            return out;
        }
    }

    private static String fillOf(byte[] bytes, int column) throws Exception {
        try (var wb = org.apache.poi.ss.usermodel.WorkbookFactory.create(new java.io.ByteArrayInputStream(bytes))) {
            var color = (org.apache.poi.xssf.usermodel.XSSFColor) wb.getSheetAt(0).getRow(0).getCell(column).getCellStyle().getFillForegroundColorColor();
            return color.getARGBHex();
        }
    }

    @Test
    void transportDownloadHasOnlyInputColumnsInFormOrderWithColouredHeaders() throws Exception {
        byte[] file = vtExport(vtReport(vtTrip(load(LoadLevelType.FULL_LOAD, null))));
        List<String> headers = headersOf(file);
        assertEquals(List.of("Năm", "Tháng", "Ngày", "Ca", "Khu vực xúc", "Máy xúc", "Nơi nhận tải (Vỉa/Kho)", "Tầng nhận tải", "Tầng dỡ tải",
                "CĐ toàn tuyến (km)", "Nâng tải toàn tuyến (m)", "CĐ dốc cục bộ (km)", "Dốc cục bộ (m)",
                "Nơi dỡ tải", "Chủng loại hàng", "Số xe", "Số chuyến", "Nâng tải bình quân", "KL qua cân (tấn)", "Roda(2/3T); Khác",
                "Mô hình (tạm tính)", "Tỷ trọng (tạm tính)", "Trừ vơi (đất-m3, than-tấn)", "Ca xe", "Xe bổ túc", "Ngày mưa",
                "NL tồn đầu", "NL tồn cuối", "NL lĩnh", "Thẻ lương",
                // cột phần mềm tự tính — tô xám, công thức tra danh mục
                "Nhân viên", "ĐVQL xe", "ĐVQL máy", "Nhóm tầng nhận tải", "Chủng loại xe", "Nhóm vỉa", "Nhóm hàng", "Mã chuyến"), headers);
        assertEquals("FF7F7F7F", fillOf(file, headers.indexOf("ĐVQL máy")), "tiêu đề cột tự tính màu xám");
        assertEquals("FF2F75B5", fillOf(file, headers.indexOf("Ca")), "tiêu đề xanh");
        assertEquals("FF2F75B5", fillOf(file, headers.indexOf("Tầng dỡ tải")), "mọi tiêu đề cùng một màu xanh");
        try (var wb = org.apache.poi.ss.usermodel.WorkbookFactory.create(new java.io.ByteArrayInputStream(file))) {
            assertTrue(wb.getSheetAt(0).isColumnHidden(headers.indexOf("Mã chuyến")), "cột Mã chuyến ẩn");
            int codeCol = headers.indexOf("Mã chuyến");
            boolean locked = wb.getSheetAt(0).getDataValidations().stream().anyMatch(v ->
                    v.getValidationConstraint().getValidationType() == org.apache.poi.ss.usermodel.DataValidationConstraint.ValidationType.FORMULA
                            && "FALSE".equals(v.getValidationConstraint().getFormula1())
                            && v.getRegions().getCellRangeAddress(0).getFirstColumn() == codeCol);
            assertTrue(locked, "cột Mã chuyến khóa: chỉ được xoá, không gõ sửa");
            assertFalse(wb.getSheetAt(0).isColumnHidden(headers.indexOf("Ca")));
        }
    }

    @Test
    void excavationDownloadHasOnlyInputColumnsInFormOrder() throws Exception {
        List<String> headers = headersOf(ktExport(ktReport()));
        assertEquals(List.of("Năm", "Tháng", "Ngày", "Ca", "Máy xúc", "Khu vực xúc", "Nơi nhận tải (Vỉa/Kho)", "Tầng xúc", "Nhóm tầng xúc", "Số xe", "Số chuyến",
                "Roda(2/3T); Khác", "Chủng loại hàng", "Trừ vơi (đất-m3, than-tấn)", "Phân loại", "Mô hình", "Tỷ trọng", "Tổng m3", "Tổng tấn",
                "Chủng loại xe", "ĐVQL xe", "ĐVQL máy", "Mã chuyến"), headers);
    }

    /** Cột tự tính: công thức tra danh mục (cả dòng trống phía dưới), khóa gõ. */
    @Test
    void derivedColumnsAreFormulasAndLocked() throws Exception {
        byte[] file = vtExport(vtReport(vtTrip(load(LoadLevelType.FULL_LOAD, null))));
        List<String> headers = headersOf(file);
        int unit = headers.indexOf("ĐVQL máy");
        String keyLetter = org.apache.poi.ss.util.CellReference.convertNumToColString(headers.indexOf("Máy xúc"));
        try (var wb = org.apache.poi.ss.usermodel.WorkbookFactory.create(new java.io.ByteArrayInputStream(file))) {
            var sheet = wb.getSheetAt(0);
            for (int r : new int[]{1, 5}) { // dòng có dữ liệu và dòng trống để nhập thêm
                var cell = sheet.getRow(r).getCell(unit);
                assertEquals(org.apache.poi.ss.usermodel.CellType.FORMULA, cell.getCellType());
                String f = cell.getCellFormula();
                assertTrue(f.contains("INDEX(") && f.contains("MATCH(") && f.contains("'Máy xúc'!"), f);
                assertTrue(f.contains(keyLetter + (r + 1)), "tra theo ô Máy xúc cùng dòng: " + f);
            }
            String group = sheet.getRow(5).getCell(headers.indexOf("Nhóm tầng nhận tải")).getCellFormula();
            assertTrue(group.contains("TRUNC"), group);
            boolean locked = sheet.getDataValidations().stream().anyMatch(v ->
                    "FALSE".equals(v.getValidationConstraint().getFormula1()) && v.getRegions().getCellRangeAddress(0).getFirstColumn() == unit);
            assertTrue(locked, "cột tự tính khóa gõ");
        }
    }

    /** Khóa sheet thật (chặn cả dán đè): chỉ cột tự tính + Mã chuyến bị khóa, ô nhập (kể cả dòng trống) mở khóa. */
    @Test
    void sheetIsProtectedOnlyDerivedColumnsAndTripCodeAreLocked() throws Exception {
        byte[] file = vtExport(vtReport(vtTrip(load(LoadLevelType.FULL_LOAD, null))));
        List<String> headers = headersOf(file);
        try (var wb = org.apache.poi.ss.usermodel.WorkbookFactory.create(new java.io.ByteArrayInputStream(file))) {
            var sheet = wb.getSheetAt(0);
            assertTrue(sheet.getProtect(), "sheet khóa");
            for (String h : List.of("ĐVQL máy", "Nhân viên", "Mã chuyến")) {
                assertTrue(sheet.getRow(1).getCell(headers.indexOf(h)).getCellStyle().getLocked(), h + " khóa");
            }
            assertTrue(sheet.getRow(5).getCell(headers.indexOf("ĐVQL máy")).getCellStyle().getLocked(), "cột tự tính khóa cả dòng trống");
            for (String h : List.of("Máy xúc", "Số xe", "Số chuyến", "Ngày", "Thẻ lương", "Nơi nhận tải (Vỉa/Kho)")) {
                assertFalse(sheet.getRow(1).getCell(headers.indexOf(h)).getCellStyle().getLocked(), h + " mở khóa");
                var blank = sheet.getColumnStyle(headers.indexOf(h));
                assertTrue(blank != null && !blank.getLocked(), h + " dòng trống mở khóa");
            }
            assertTrue(sheet.getColumnStyle(headers.indexOf("Mã chuyến")).getLocked(), "Mã chuyến dòng trống khóa (mặc định)");
        }
    }

    @Test
    void downloadedRowsFollowTheGivenScreenOrder() throws Exception {
        TransportReportTrip a = vtTrip(load(LoadLevelType.FULL_LOAD, null));
        a.setId(7L);
        TransportReportTrip b = vtTrip(load(LoadLevelType.FULL_LOAD, null));
        b.setId(3L);
        TransportReport report = vtReport(a, b);
        var exporter = new TransportReportExcelExporter(mock(ExcelCatalogSource.class));
        byte[] file = exporter.exportOrdered(List.of(report), List.of(7L, 3L, 99L));
        try (var wb = org.apache.poi.ss.usermodel.WorkbookFactory.create(new java.io.ByteArrayInputStream(file))) {
            var sheet = wb.getSheetAt(0);
            int col = headersOf(file).indexOf("Mã chuyến");
            // dòng 3 trở đi chỉ có ô công thức tự tính (dòng trống để nhập thêm), không có Mã chuyến
            var third = sheet.getRow(3);
            assertTrue(third == null || third.getCell(col) == null || third.getCell(col).getCellType() == org.apache.poi.ss.usermodel.CellType.BLANK);
            assertEquals(7L, (long) sheet.getRow(1).getCell(col).getNumericCellValue());
            assertEquals(3L, (long) sheet.getRow(2).getCell(col).getNumericCellValue());
        }
        byte[] reversed = exporter.exportOrdered(List.of(report), List.of(3L, 7L));
        try (var wb = org.apache.poi.ss.usermodel.WorkbookFactory.create(new java.io.ByteArrayInputStream(reversed))) {
            int col = headersOf(reversed).indexOf("Mã chuyến");
            assertEquals(3L, (long) wb.getSheetAt(0).getRow(1).getCell(col).getNumericCellValue());
        }
    }

    @Test
    void fileWithOldColumnNamesStillUploads() throws Exception {
        TransportReport report = vtReport(vtTrip(load(LoadLevelType.FULL_LOAD, null)), vtTrip(load(LoadLevelType.FULL_LOAD, null)));
        when(vtRepo.findByReportDateAndShiftIdAndVehicleIdAndEmployeeId(any(), any(), any(), any())).thenReturn(Optional.of(report));
        byte[] file = vtExport(report);
        try (var wb = new org.apache.poi.xssf.usermodel.XSSFWorkbook(new java.io.ByteArrayInputStream(file)); var out = new java.io.ByteArrayOutputStream()) {
            for (var cell : wb.getSheetAt(0).getRow(0)) {
                String name = cell.getStringCellValue();
                if (name.equals("Chủng loại hàng")) cell.setCellValue("Loại hàng");
                if (name.equals("Thẻ lương")) cell.setCellValue("Số thẻ lương");
                if (name.equals("Roda(2/3T); Khác")) cell.setCellValue("Mức tải");
            }
            wb.write(out);
            ExcelImportResultResponse result = vtImporter().importFile(file(out.toByteArray()));
            assertEquals(0, result.getAddedTripCount());
            assertEquals(2, result.getSkippedTripCount());
        }
    }
}
