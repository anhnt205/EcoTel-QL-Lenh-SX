package com.ecotel.thong_ke_cao_son.controller;

import com.ecotel.thong_ke_cao_son.annotation.RequirePermission;
import com.ecotel.thong_ke_cao_son.dto.request.ExcavationFuelRequest;
import com.ecotel.thong_ke_cao_son.dto.request.BulkDeleteRequest;
import com.ecotel.thong_ke_cao_son.dto.request.ExcavationReportRequest;
import com.ecotel.thong_ke_cao_son.dto.request.ExcavationReportTripRequest;
import com.ecotel.thong_ke_cao_son.dto.request.ExcavationReportTripUpdateRequest;
import com.ecotel.thong_ke_cao_son.dto.request.ExcavationTripBulkUpdateItem;
import com.ecotel.thong_ke_cao_son.dto.response.*;
import com.ecotel.thong_ke_cao_son.excel.ExcavationReportExcelExporter;
import com.ecotel.thong_ke_cao_son.excel.ExcavationReportExcelImporter;
import com.ecotel.thong_ke_cao_son.model.ExcavationReport;
import com.ecotel.thong_ke_cao_son.service.ExcavationReportService;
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
@RequestMapping("/api/excavation-reports")
@RequirePermission(resource = "excavation-reports")
@RequiredArgsConstructor
public class ExcavationReportController {

    private final ExcavationReportService excavationReportService;

    private final ExcavationReportExcelExporter excelExporter;
    private final ExcavationReportExcelImporter excelImporter;
    private final com.ecotel.thong_ke_cao_son.service.production.QuickProductionService quickProductionService;
    private final com.ecotel.thong_ke_cao_son.service.TripGridService tripGridService;

    /** Bảng Nhập liệu Khai thác PHÂN TRANG TẠI MÁY CHỦ (2026-12-08) — xem TransportReportController.gridTrips. */
    @PostMapping("/grid/trips")
    @RequirePermission(resource = "excavation-reports", action = "r")
    public ApiResponse<com.ecotel.thong_ke_cao_son.service.grid.GridEngine.Page> gridTrips(
            @RequestBody com.ecotel.thong_ke_cao_son.service.grid.GridEngine.Request request) {
        return ApiResponse.success(tripGridService.miningTrips(request));
    }

    @PostMapping("/grid/values")
    @RequirePermission(resource = "excavation-reports", action = "r")
    public ApiResponse<com.ecotel.thong_ke_cao_son.service.grid.GridEngine.Values> gridValues(
            @RequestBody com.ecotel.thong_ke_cao_son.service.grid.GridEngine.Request request) {
        return ApiResponse.success(tripGridService.miningValues(request));
    }

    /**
     * Tab "Sản lượng" của Nhập liệu Khai thác — sản lượng NHANH theo số Khai thác tự nhập, chưa cần duyệt (2026-12-06).
     * Mỗi chuyến một dòng; giao diện tự lọc / gom / cộng tổng. Xem QuickProductionService.mining.
     */
    @GetMapping("/quick-production")
    public ApiResponse<com.ecotel.thong_ke_cao_son.service.production.QuickProductionService.Result> quickProduction(
            @RequestParam(required = false) java.time.LocalDate fromDate,
            @RequestParam(required = false) java.time.LocalDate toDate) {
        return ApiResponse.success(quickProductionService.mining(fromDate, toDate));
    }

    /** Tab "Nhiên liệu" của Nhập liệu Khai thác — nhiên liệu máy xúc theo phiếu đã nhập (2026-12-27). */
    @GetMapping("/quick-fuel")
    public ApiResponse<com.ecotel.thong_ke_cao_son.service.production.QuickProductionService.FuelSheet> quickFuel(
            @RequestParam(required = false) java.time.LocalDate fromDate,
            @RequestParam(required = false) java.time.LocalDate toDate) {
        return ApiResponse.success(quickProductionService.miningFuel(fromDate, toDate));
    }

    /**
     * Tính trước các cột tự tính của các dòng đang nhập (chưa lưu) — form Khai thác theo Phân loại (2026-11-30).
     * Quyền đọc (r): không ghi gì vào CSDL.
     */
    @PostMapping("/metrics-preview")
    @RequirePermission(resource = "excavation-reports", action = "r")
    public ApiResponse<List<ExcavationTripMetrics>> metricsPreview(
            @RequestBody List<com.ecotel.thong_ke_cao_son.dto.request.ExcavationMetricsPreviewItem> items) {
        return ApiResponse.success(excavationReportService.previewMetrics(items));
    }

    @PostMapping
    public ApiResponse<ExcavationReportResponse> create(@Valid @RequestBody ExcavationReportRequest request) {
        return ApiResponse.created(excavationReportService.create(request));
    }

    /** Nhiều phiếu một lần — mở "Chỉnh sửa" nhiều dòng (2026-12-08, thay N lần GET /{id}). Quyền "Xem" như GET /{id}. */
    @PostMapping("/by-ids")
    @RequirePermission(resource = "excavation-reports", action = "r")
    public ApiResponse<java.util.List<ExcavationReportResponse>> getByIds(@RequestBody java.util.List<Long> ids) {
        return ApiResponse.success(excavationReportService.getByIds(ids));
    }

    @GetMapping("/{id}")
    public ApiResponse<ExcavationReportResponse> getById(@PathVariable Long id) {
        return ApiResponse.success(excavationReportService.getById(id));
    }

    /** Bảng báo nhiên liệu máy xúc — chỉ phiếu đã có nhiên liệu (dữ liệu do người nhập nhiên liệu báo riêng). */
    @GetMapping("/fuel")
    public ApiResponse<PageResponse<ExcavationReportResponse>> searchFuel(
            @RequestParam LocalDate fromDate,
            @RequestParam LocalDate toDate,
            @RequestParam(required = false) List<Long> shiftIds,
            @RequestParam(required = false) List<Long> excavatorIds,
            Pageable pageable) {
        return ApiResponse.success(excavationReportService.searchFuel(fromDate, toDate, shiftIds, excavatorIds, pageable));
    }

    @GetMapping
    public ApiResponse<PageResponse<ExcavationReportResponse>> search(
            @RequestParam LocalDate fromDate,
            @RequestParam LocalDate toDate,
            @RequestParam(required = false) List<Long> shiftIds,
            @RequestParam(required = false) List<Long> excavatorIds,
            @RequestParam(required = false) List<Long> receivingLocationIds,
            @RequestParam(required = false) List<String> excavationFloors,
            Pageable pageable) {
        return ApiResponse.success(
                excavationReportService.search(fromDate, toDate, shiftIds, excavatorIds,
                        receivingLocationIds, excavationFloors, pageable));
    }

    /**
     * Toàn bộ giá trị Tầng xúc trong khoảng ngày — ĐỘC LẬP phân trang và mọi
     * bộ lọc khác, để làm tuỳ chọn cho ô lọc "Tầng xúc" (xem javadoc
     * {@code ExcavationReportRepository.findDistinctExcavationFloors}).
     */
    @GetMapping("/excavation-floors")
    public ApiResponse<List<String>> excavationFloors(
            @RequestParam LocalDate fromDate, @RequestParam LocalDate toDate) {
        return ApiResponse.success(excavationReportService.getDistinctExcavationFloors(fromDate, toDate));
    }

    @PutMapping("/{id}")
    public ApiResponse<ExcavationReportResponse> update(
            @PathVariable Long id, @Valid @RequestBody ExcavationReportRequest request) {
        return ApiResponse.success(excavationReportService.update(id, request));
    }

    @DeleteMapping("/{id}")
    public ApiResponse<Void> delete(@PathVariable Long id) {
        excavationReportService.delete(id);
        return ApiResponse.success(null);
    }

    @PostMapping("/bulk")
    public ApiResponse<List<ExcavationReportResponse>> bulkCreate(
            @Valid @RequestBody List<@Valid ExcavationReportRequest> requests) {
        return ApiResponse.created(excavationReportService.bulkCreate(requests));
    }

    /** XOÁ nhiên liệu của các phiếu (nút Xóa của bảng nhiên liệu): chỉ xoá số nhiên liệu, không đụng chuyến; phiếu chỉ có nhiên liệu thì bỏ luôn. */
    @PostMapping("/fuel/clear")
    public ApiResponse<Integer> clearFuel(@RequestBody List<Long> ids) {
        return ApiResponse.success(excavationReportService.clearFuel(ids));
    }

    /** Báo nhiên liệu Khai thác RIÊNG (2026-12-04) — xem ExcavationReportService.saveFuel */
    @PostMapping("/fuel")
    public ApiResponse<List<ExcavationReportResponse>> saveFuel(
            @Valid @RequestBody List<@Valid ExcavationFuelRequest> items) {
        return ApiResponse.success(excavationReportService.saveFuel(items));
    }

    @PutMapping("/bulk")
    public ApiResponse<List<ExcavationReportResponse>> bulkUpdate(
            @Valid @RequestBody List<@Valid ExcavationReportBulkUpdateItem> items) {
        return ApiResponse.success(excavationReportService.bulkUpdate(items));
    }

    @DeleteMapping("/bulk")
    public ApiResponse<BulkDeleteResponse> bulkDelete(@Valid @RequestBody BulkDeleteRequest request) {
        return ApiResponse.success(excavationReportService.bulkDelete(request.getIds()));
    }

    // ================= TRIP-LEVEL OPERATIONS =================

    @GetMapping("/trips/{tripId}")
    public ApiResponse<ExcavationReportTripResponse> getTrip(@PathVariable Long tripId) {
        return ApiResponse.success(excavationReportService.getTrip(tripId));
    }

    @PutMapping("/trips/{tripId}")
    public ApiResponse<ExcavationReportTripResponse> updateTrip(
            @PathVariable Long tripId,
            @Valid @RequestBody ExcavationReportTripUpdateRequest request) {
        return ApiResponse.success(excavationReportService.updateTrip(tripId, request));
    }

    @DeleteMapping("/trips/{tripId}")
    public ApiResponse<Void> deleteTrip(@PathVariable Long tripId) {
        excavationReportService.deleteTrip(tripId);
        return ApiResponse.success(null);
    }

    @PutMapping("/trips/bulk")
    public ApiResponse<List<ExcavationReportTripResponse>> bulkUpdateTrips(
            @Valid @RequestBody List<@Valid ExcavationTripBulkUpdateItem> items) {
        return ApiResponse.success(excavationReportService.bulkUpdateTrips(items));
    }

    @DeleteMapping("/trips/bulk")
    public ApiResponse<BulkDeleteResponse> bulkDeleteTrips(
            @Valid @RequestBody BulkDeleteRequest request) {
        return ApiResponse.success(excavationReportService.bulkDeleteTrips(request.getIds()));
    }

    /** "Báo chuyến": chuyển các chuyến NHÁP đã chọn sang Chờ duyệt để vào Đối chiếu (PUT = quyền sửa "u"). Trả số chuyến đã báo. */
    @PutMapping("/trips/submit")
    public ApiResponse<Integer> submitTrips(@Valid @RequestBody BulkDeleteRequest request) {
        return ApiResponse.success(excavationReportService.submitTrips(request.getIds()));
    }

    @GetMapping("/export")
    public ResponseEntity<byte[]> export(
            @RequestParam LocalDate fromDate,
            @RequestParam LocalDate toDate,
            @RequestParam(required = false) List<Long> shiftIds,
            @RequestParam(required = false) List<Long> excavatorIds,
            @RequestParam(required = false) List<Long> receivingLocationIds,
            @RequestParam(required = false) List<String> excavationFloors) {

        List<ExcavationReport> reports = excavationReportService
                .findAllForExport(fromDate, toDate, shiftIds, excavatorIds, receivingLocationIds, excavationFloors);

        java.util.Set<Long> inScope = excavationReportService.tripIdsInScope(reports); // Phạm vi dữ liệu (2026-12-08)
        byte[] excelBytes = inScope == null ? excelExporter.export(reports) : excelExporter.export(reports, inScope);

        String filename = "bao-cao-khai-thac_" + fromDate + "_" + toDate + ".xlsx";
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
                for (Long id : tripGridService.miningOrderedTripIds(grid)) if (left.remove(id)) ordered.add(id);
            } catch (RuntimeException e) {
                // khoảng ngày không hợp lệ cho bảng… → xếp theo mã
            }
        }
        ordered.addAll(left);
        return ordered;
    }

    @PostMapping("/export-selected")
    @RequirePermission(resource = "excavation-reports", action = "r")
    public ResponseEntity<byte[]> exportSelected(@RequestBody ExportSelectedRequest request) {
        java.util.Set<Long> ids = new java.util.HashSet<>(request.tripIds() == null ? List.of() : request.tripIds());
        LocalDate from = request.fromDate();
        LocalDate to = request.toDate();
        if (Boolean.TRUE.equals(request.all()) && request.grid() != null) {
            // "Tất cả" = mọi chuyến khớp bộ lọc của bảng (cùng bộ lọc/ khoảng ngày bảng đang xem), không phụ thuộc trang / ô tick
            ids.addAll(tripGridService.miningOrderedTripIds(request.grid()));
            if (request.grid().fromDate() != null) from = request.grid().fromDate();
            if (request.grid().toDate() != null) to = request.grid().toDate();
        }
        // 2026-12-07: không tick chuyến nào = file TRỐNG chỉ có tiêu đề → khỏi đọc dữ liệu
        List<ExcavationReport> reports = ids.isEmpty() ? List.of() : excavationReportService
                .findAllForExport(from, to, null, null, null, null);
        java.util.Set<Long> inScope = excavationReportService.tripIdsInScope(reports);
        if (inScope != null) ids.retainAll(inScope);
        byte[] excelBytes = excelExporter.exportOrdered(reports, orderLikeScreen(request.grid(), ids));
        String filename = "bao-cao-khai-thac_da-chon.xlsx";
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
        return ApiResponse.success(excelImporter.importFile(file, removed));
    }
}
