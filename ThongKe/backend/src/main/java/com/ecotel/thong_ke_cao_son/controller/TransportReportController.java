package com.ecotel.thong_ke_cao_son.controller;

import com.ecotel.thong_ke_cao_son.annotation.RequirePermission;
import com.ecotel.thong_ke_cao_son.dto.request.BulkDeleteRequest;
import com.ecotel.thong_ke_cao_son.dto.request.TransportReportBulkUpdateItem;
import com.ecotel.thong_ke_cao_son.dto.request.TransportReportRequest;
import com.ecotel.thong_ke_cao_son.dto.request.TransportReportTripRequest;
import com.ecotel.thong_ke_cao_son.dto.request.TransportReportTripUpdateRequest;
import com.ecotel.thong_ke_cao_son.dto.request.TripBulkUpdateItem;
import com.ecotel.thong_ke_cao_son.dto.response.*;
import com.ecotel.thong_ke_cao_son.excel.TransportReportExcelExporter;
import com.ecotel.thong_ke_cao_son.excel.TransportReportExcelImporter;
import com.ecotel.thong_ke_cao_son.model.TransportReport;
import com.ecotel.thong_ke_cao_son.model.TransportReportTrip;
import com.ecotel.thong_ke_cao_son.repository.TransportReportRepository;
import com.ecotel.thong_ke_cao_son.repository.TransportReportTripRepository;
import com.ecotel.thong_ke_cao_son.service.TransportReportService;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;

@RestController
// Hai màn Nội bộ / Thuê ngoài dùng chung bộ API này; đường dẫn quyết định kênh và quyền (PermissionFilter, TransportChannel)
@RequestMapping({"/api/transport-reports", "/api/outsourced-transport-reports"})
@RequirePermission(resource = "transport-reports")
@RequiredArgsConstructor
public class TransportReportController {

    private final TransportReportService transportReportService;
    private final TransportReportRepository transportReportRepository;
    private final TransportReportExcelExporter transportReportExcelExporter;
    private final TransportReportExcelImporter transportReportExcelImporter;
    private final com.ecotel.thong_ke_cao_son.service.production.QuickProductionService quickProductionService;
    private final com.ecotel.thong_ke_cao_son.service.TripGridService tripGridService;
    private final com.ecotel.thong_ke_cao_son.service.production.FuelUsageService fuelUsageService;

    /**
     * Bảng Nhập liệu PHÂN TRANG TẠI MÁY CHỦ (2026-12-08, chủ dự án: "Đổi như bảng lệnh … Làm ngay"): trả đúng MỘT trang đã lọc /
     * sắp + tổng số dòng; `/grid/values` = giá trị cho hộp lọc ⋮ của một cột. Xem TripGridService.
     */
    @PostMapping("/grid/trips")
    @RequirePermission(resource = "transport-reports", action = "r")
    public ApiResponse<com.ecotel.thong_ke_cao_son.service.grid.GridEngine.Page> gridTrips(
            @RequestBody com.ecotel.thong_ke_cao_son.service.grid.GridEngine.Request request) {
        return ApiResponse.success(tripGridService.transportTrips(request));
    }

    @PostMapping("/grid/fuel")
    @RequirePermission(resource = "transport-reports", action = "r")
    public ApiResponse<com.ecotel.thong_ke_cao_son.service.grid.GridEngine.Page> gridFuel(
            @RequestBody com.ecotel.thong_ke_cao_son.service.grid.GridEngine.Request request) {
        return ApiResponse.success(tripGridService.transportFuel(request));
    }

    @PostMapping("/grid/values")
    @RequirePermission(resource = "transport-reports", action = "r")
    public ApiResponse<com.ecotel.thong_ke_cao_son.service.grid.GridEngine.Values> gridValues(
            @RequestParam(defaultValue = "trips") String table,
            @RequestBody com.ecotel.thong_ke_cao_son.service.grid.GridEngine.Request request) {
        return ApiResponse.success(tripGridService.transportValues(request, "fuel".equals(table)));
    }

    /**
     * Tab "Sản lượng" của Nhập liệu Vận tải — sản lượng NHANH theo chuyến đã nhập, chưa cần duyệt Đối chiếu
     * (2026-12-06). Mỗi chuyến một dòng; giao diện tự lọc / gom / cộng tổng. Xem QuickProductionService.
     */
    @GetMapping("/quick-production")
    public ApiResponse<com.ecotel.thong_ke_cao_son.service.production.QuickProductionService.Result> quickProduction(
            @RequestParam(required = false) LocalDate fromDate,
            @RequestParam(required = false) LocalDate toDate) {
        return ApiResponse.success(quickProductionService.transport(fromDate, toDate));
    }

    /** Tab "Nhiên liệu" của Nhập liệu Vận tải — nhiên liệu nhanh theo phiếu đã nhập (2026-12-27). */
    @GetMapping("/quick-fuel")
    public ApiResponse<com.ecotel.thong_ke_cao_son.service.production.QuickProductionService.FuelSheet> quickFuel(
            @RequestParam(required = false) LocalDate fromDate,
            @RequestParam(required = false) LocalDate toDate) {
        return ApiResponse.success(quickProductionService.transportFuel(fromDate, toDate));
    }

    /** Nhiên liệu thực tế từng xe chở, máy xúc theo phiếu (tối đa 93 ngày một lần) — cho Quản lý tài sản. Xem FuelUsageService. */
    @GetMapping("/fuel-usage")
    public ApiResponse<com.ecotel.thong_ke_cao_son.service.production.FuelUsageService.Result> fuelUsage(
            @RequestParam LocalDate fromDate, @RequestParam LocalDate toDate) {
        return ApiResponse.success(fuelUsageService.usage(fromDate, toDate));
    }

    @PostMapping
    public ApiResponse<TransportReportResponse> create(@Valid @RequestBody TransportReportRequest request) {
        return ApiResponse.created(transportReportService.create(request));
    }

    /** Nhiều phiếu một lần — mở "Chỉnh sửa" nhiều dòng (2026-12-08, thay N lần GET /{id}). Quyền "Xem" như GET /{id}. */
    @PostMapping("/by-ids")
    @RequirePermission(resource = "transport-reports", action = "r")
    public ApiResponse<List<TransportReportResponse>> getByIds(@RequestBody List<Long> ids) {
        return ApiResponse.success(transportReportService.getByIds(ids));
    }

    @GetMapping("/{id}")
    public ApiResponse<TransportReportResponse> getById(@PathVariable Long id) {
        return ApiResponse.success(transportReportService.getById(id));
    }

    @GetMapping
    public ApiResponse<PageResponse<TransportReportResponse>> search(
            @RequestParam LocalDate fromDate,
            @RequestParam LocalDate toDate,
            @RequestParam(required = false) List<Long> shiftIds,
            @RequestParam(required = false) List<Long> deviceIds,
            Pageable pageable) {
        return ApiResponse.success(
                transportReportService.search(fromDate, toDate, shiftIds, deviceIds, pageable));
    }

    @PutMapping("/{id}")
    public ApiResponse<TransportReportResponse> update(
            @PathVariable Long id, @Valid @RequestBody TransportReportRequest request) {
        return ApiResponse.success(transportReportService.update(id, request));
    }

    @DeleteMapping("/{id}")
    public ApiResponse<Void> delete(@PathVariable Long id) {
        transportReportService.delete(id);
        return ApiResponse.success(null);
    }

    @PostMapping("/bulk")
    public ApiResponse<List<TransportReportResponse>> bulkCreate(
            @Valid @RequestBody List<@Valid TransportReportRequest> requests) {
        return ApiResponse.created(transportReportService.bulkCreate(requests));
    }

    @PutMapping("/bulk")
    public ApiResponse<List<TransportReportResponse>> bulkUpdate(
            @Valid @RequestBody List<@Valid TransportReportBulkUpdateItem> items) {
        return ApiResponse.success(transportReportService.bulkUpdate(items));
    }

    @DeleteMapping("/bulk")
    public ApiResponse<BulkDeleteResponse> bulkDelete(@Valid @RequestBody BulkDeleteRequest request) {
        return ApiResponse.success(transportReportService.bulkDelete(request.getIds()));
    }

    /** Xoá số nhiên liệu của các ca (Bảng báo nhiên liệu) — chuyến giữ nguyên (2026-12-22) */
    @DeleteMapping("/fuel/bulk")
    public ApiResponse<BulkDeleteResponse> bulkClearFuel(@Valid @RequestBody BulkDeleteRequest request) {
        return ApiResponse.success(transportReportService.bulkClearFuel(request.getIds()));
    }

    // ================= TRIP-LEVEL OPERATIONS =================

    @GetMapping("/trips/{tripId}")
    public ApiResponse<TransportReportTripResponse> getTrip(@PathVariable Long tripId) {
        return ApiResponse.success(transportReportService.getTrip(tripId));
    }

    @PutMapping("/trips/{tripId}")
    public ApiResponse<TransportReportTripResponse> updateTrip(
            @PathVariable Long tripId,
            @Valid @RequestBody TransportReportTripUpdateRequest request) {
        return ApiResponse.success(transportReportService.updateTrip(tripId, request));
    }

    @DeleteMapping("/trips/{tripId}")
    public ApiResponse<Void> deleteTrip(@PathVariable Long tripId) {
        transportReportService.deleteTrip(tripId);
        return ApiResponse.success(null);
    }

    @PutMapping("/trips/bulk")
    public ApiResponse<List<TransportReportTripResponse>> bulkUpdateTrips(
            @Valid @RequestBody List<@Valid TripBulkUpdateItem> items) {
        return ApiResponse.success(transportReportService.bulkUpdateTrips(items));
    }

    @DeleteMapping("/trips/bulk")
    public ApiResponse<BulkDeleteResponse> bulkDeleteTrips(
            @Valid @RequestBody BulkDeleteRequest request) {
        return ApiResponse.success(transportReportService.bulkDeleteTrips(request.getIds()));
    }

    /** "Báo chuyến": chuyển các chuyến NHÁP đã chọn sang Chờ duyệt để vào Đối chiếu (PUT = quyền sửa "u"). Trả số chuyến đã báo. */
    @PutMapping("/trips/submit")
    public ApiResponse<Integer> submitTrips(@Valid @RequestBody BulkDeleteRequest request) {
        return ApiResponse.success(transportReportService.submitTrips(request.getIds()));
    }

    @GetMapping("/export")
    public ResponseEntity<byte[]> export(
            @RequestParam LocalDate fromDate,
            @RequestParam LocalDate toDate,
            @RequestParam(required = false) List<Long> shiftIds,
            @RequestParam(required = false) List<Long> deviceIds) {

        List<TransportReport> reports = transportReportService.findAllForExport(fromDate, toDate, shiftIds, deviceIds);
        java.util.Set<Long> inScope = transportReportService.tripIdsInScope(reports); // Phạm vi dữ liệu (2026-12-08)
        byte[] excelBytes = inScope == null ? transportReportExcelExporter.export(reports)
                : transportReportExcelExporter.export(reports, inScope);

        String filename = "bao-cao-van-tai_" + fromDate + "_" + toDate + ".xlsx";
        String encodedFilename = URLEncoder.encode(filename, StandardCharsets.UTF_8).replace("+", "%20");

        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        "attachment; filename=\"" + filename + "\"; filename*=UTF-8''" + encodedFilename)
                .contentType(MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
                .body(excelBytes);
    }
    /** Tải xuống CHỈ các chuyến đã tick (2026-12-05). POST vì danh sách mã có thể rất dài; quyền XEM ("r") như /export. */
    public record ExportSelectedRequest(LocalDate fromDate, LocalDate toDate, List<Long> tripIds,
                                         /** Bộ lọc + cách sắp của bảng đang xem (không bắt buộc): file ra ĐÚNG thứ tự hàng của bảng — 2026-12-09. */
                                         com.ecotel.thong_ke_cao_son.service.grid.GridEngine.Request grid,
                                         /** true = "Tải xuống (Tất cả)": MỌI chuyến khớp bộ lọc của bảng (kể cả ngoài trang đang xem), không cần tick — 2026-12-19. */
                                         Boolean all) {}

    /** Thứ tự hàng của file = thứ tự bảng đang xem; chuyến không còn trong bảng (hoặc không gửi bộ lọc) xếp sau, theo mã. */
    private List<Long> orderLikeScreen(com.ecotel.thong_ke_cao_son.service.grid.GridEngine.Request grid, java.util.Set<Long> ids) {
        List<Long> ordered = new java.util.ArrayList<>();
        java.util.Set<Long> left = new java.util.TreeSet<>(ids);
        if (grid != null) {
            try {
                for (Long id : tripGridService.transportOrderedTripIds(grid)) if (left.remove(id)) ordered.add(id);
            } catch (RuntimeException e) {
                // khoảng ngày không hợp lệ cho bảng… → xếp theo mã
            }
        }
        ordered.addAll(left);
        return ordered;
    }

    @PostMapping("/export-selected")
    @RequirePermission(resource = "transport-reports", action = "r")
    public ResponseEntity<byte[]> exportSelected(@RequestBody ExportSelectedRequest request) {
        java.util.Set<Long> ids = new java.util.HashSet<>(request.tripIds() == null ? List.of() : request.tripIds());
        LocalDate from = request.fromDate();
        LocalDate to = request.toDate();
        if (Boolean.TRUE.equals(request.all()) && request.grid() != null) {
            ids.addAll(tripGridService.transportOrderedTripIds(request.grid()));
            if (request.grid().fromDate() != null) from = request.grid().fromDate();
            if (request.grid().toDate() != null) to = request.grid().toDate();
        }
        // 2026-12-07: không tick chuyến nào = file TRỐNG chỉ có tiêu đề → khỏi đọc dữ liệu
        List<TransportReport> reports = ids.isEmpty() ? List.of()
                : transportReportService.findAllForExport(from, to, null, null);
        java.util.Set<Long> inScope = transportReportService.tripIdsInScope(reports);
        if (inScope != null) ids.retainAll(inScope);
        byte[] excelBytes = transportReportExcelExporter.exportOrdered(reports, orderLikeScreen(request.grid(), ids));
        String filename = "bao-cao-van-tai_da-chon.xlsx";
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + filename + "\"")
                .contentType(MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
                .body(excelBytes);
    }

    @PostMapping(value = "/import", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ApiResponse<ExcelImportResultResponse> importExcel(
            @Parameter(
                    description = "File Excel cần import",
                    required = true,
                    content = @Content(
                            mediaType = MediaType.MULTIPART_FORM_DATA_VALUE,
                            schema = @Schema(type = "string", format = "binary")
                    )
            )
            @RequestParam("file") MultipartFile file,
            @RequestParam(value = "removed", defaultValue = "KEEP") com.ecotel.thong_ke_cao_son.excel.RemovedRows removed) {
        return ApiResponse.success(transportReportExcelImporter.importFile(file, removed));
    }
}
