package com.ecotel.thong_ke_cao_son.controller;

import com.ecotel.thong_ke_cao_son.annotation.RequirePermission;
import com.ecotel.thong_ke_cao_son.dto.request.ReconciliationDecisionBulkRequest;
import com.ecotel.thong_ke_cao_son.dto.request.ReconciliationDecisionRequest;
import com.ecotel.thong_ke_cao_son.dto.request.ReconciliationResubmitRequest;
import com.ecotel.thong_ke_cao_son.dto.request.ReconciliationSearchRequest;
import com.ecotel.thong_ke_cao_son.dto.request.ReconciliationTripUpdateRequest;
import com.ecotel.thong_ke_cao_son.dto.response.ApiResponse;
import com.ecotel.thong_ke_cao_son.dto.response.PageResponse;
import com.ecotel.thong_ke_cao_son.dto.response.ReconciliationDecisionResponse;
import com.ecotel.thong_ke_cao_son.dto.response.ReconciliationHistoryEntryResponse;
import com.ecotel.thong_ke_cao_son.dto.response.ReconciliationRowResponse;
import com.ecotel.thong_ke_cao_son.enums.ApprovalStatus;
import com.ecotel.thong_ke_cao_son.service.ReconciliationService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.List;

@RestController
@RequestMapping("/api/reconciliation")
@RequirePermission(resource = "reconciliation")
@RequiredArgsConstructor
@lombok.extern.slf4j.Slf4j
public class ReconciliationController {

    private final ReconciliationService reconciliationService;
    private final com.ecotel.thong_ke_cao_son.service.ReconciliationRowsCache rowsCache;
    private final com.ecotel.thong_ke_cao_son.service.ReconciliationSupplementService reconciliationSupplementService;
    /** Tiêm qua trường (không vào constructor) để test dựng controller bằng constructor không đổi. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.ecotel.thong_ke_cao_son.service.TripOwnership tripOwnership;

    @GetMapping
    public ApiResponse<PageResponse<ReconciliationRowResponse>> search(
            @RequestParam LocalDate fromDate,
            @RequestParam LocalDate toDate,
            @RequestParam(required = false) List<Long> shiftIds,
            @RequestParam(required = false) List<Long> deviceIds,
            @RequestParam(required = false) List<Long> excavatorIds,
            @RequestParam(required = false) ApprovalStatus status,
            @RequestParam(required = false, defaultValue = "false") boolean all,
            Pageable pageable) {
        // 2026-12-08 ("Đối chiếu trước … Đảm bảo luôn nhanh"): tối đa 93 ngày một lần — không còn dựng/trả toàn bộ lịch sử
        com.ecotel.thong_ke_cao_son.service.DateRangeGuard.requireBounded(fromDate, toDate);
        ReconciliationSearchRequest request = new ReconciliationSearchRequest();
        request.setFromDate(fromDate);
        request.setToDate(toDate);
        request.setShiftIds(shiftIds);
        request.setDeviceIds(deviceIds);
        request.setExcavatorIds(excavatorIds);
        request.setStatus(status);
        // all=true: trả MỌI dòng trong MỘT lần gọi (2026-12-05, 6883 mở Đối chiếu ~30s). Trước đó giao diện tải lần lượt
        // từng trang 2000 dòng (Spring giới hạn cỡ trang 2000) mà mỗi trang máy chủ lại tính lại TOÀN BỘ đối chiếu rồi mới cắt.
        Pageable cleanPageable = all
                ? PageRequest.of(0, Integer.MAX_VALUE)
                : Pageable.ofSize(pageable.getPageSize()).withPage(pageable.getPageNumber());
        // 2026-12-06 (< 1s): dòng đã dựng lấy từ bộ nhớ đệm (dựng lại khi dữ liệu đổi) — xem ReconciliationRowsCache
        long t0 = System.nanoTime();
        var rows = rowsCache.rows(request);
        var page = ReconciliationService.pageRows(rows, status, cleanPageable);
        log.info("Đối chiếu: {} dòng ({} trả về) trong {} ms", rows.size(), page.getContent().size(), (System.nanoTime() - t0) / 1_000_000);
        return ApiResponse.success(page);
    }

    /** Tổng số chuyến theo Ngày + Ca + Số xe + Máy xúc, so Vận tải với Khai thác (2026-11-30). */
    /** Tài khoản ADMIN sửa được chuyến của mọi người ở Đối chiếu (2026-12-22): giao diện dùng để hiện nút bút cho cả dòng do người khác nhập. */
    @GetMapping("/edit-rights")
    public ApiResponse<java.util.Map<String, Boolean>> editRights() {
        return ApiResponse.success(java.util.Map.of("editAll", tripOwnership != null && tripOwnership.currentUserIsAdmin()));
    }

    @GetMapping("/vehicle-summary")
    public ApiResponse<List<com.ecotel.thong_ke_cao_son.dto.response.ReconciliationVehicleSummaryResponse>> vehicleSummary(
            @RequestParam LocalDate fromDate,
            @RequestParam LocalDate toDate,
            @RequestParam(required = false) List<Long> shiftIds,
            @RequestParam(required = false) List<Long> deviceIds,
            @RequestParam(required = false) List<Long> excavatorIds) {
        com.ecotel.thong_ke_cao_son.service.DateRangeGuard.requireBounded(fromDate, toDate);
        ReconciliationSearchRequest request = new ReconciliationSearchRequest();
        request.setFromDate(fromDate);
        request.setToDate(toDate);
        request.setShiftIds(shiftIds);
        request.setDeviceIds(deviceIds);
        request.setExcavatorIds(excavatorIds);
        return ApiResponse.success(reconciliationService.vehicleSummary(request));
    }

    @PostMapping("/decisions")
    @RequirePermission(resource = "reconciliation", action = "a")
    public ApiResponse<ReconciliationDecisionResponse> saveDecision(
            @Valid @RequestBody ReconciliationDecisionRequest request) {
        return ApiResponse.success(reconciliationService.saveDecision(request));
    }

    @PostMapping("/decisions/bulk")
    @RequirePermission(resource = "reconciliation", action = "a")
    public ApiResponse<List<ReconciliationDecisionResponse>> saveDecisions(
            @Valid @RequestBody ReconciliationDecisionBulkRequest request) {
        return ApiResponse.success(reconciliationService.saveDecisions(request.getDecisions()));
    }

    @PutMapping("/trips/bulk")
    public ApiResponse<Void> updateTrips(
            @Valid @RequestBody List<@Valid ReconciliationTripUpdateRequest> requests,
            @RequestParam(defaultValue = "true") boolean ownerOnly) {
        // 2026-12-22 (chủ dự án: "khai thác sửa của khai thác, vận tải sửa của vận tải, dữ liệu ai nhập thì người đó mới được sửa …
        // tránh sửa nhầm"): sửa ở Đối chiếu LUÔN theo luật người nhập (ADMIN vẫn sửa chung) — tham số cũ bị bỏ qua.
        reconciliationService.updateTrips(requests, true);
        return ApiResponse.success(null);
    }

    /** Bổ sung chuyến bên còn thiếu ngay từ Đối chiếu → ghi vào Nhập liệu bên đó (2026-12-04). Quyền Thêm kiểm ở service. */
    @PostMapping("/supplement")
    @RequirePermission(resource = "reconciliation", action = "r")
    public ApiResponse<Void> supplement(
            @Valid @RequestBody com.ecotel.thong_ke_cao_son.dto.request.ReconciliationSupplementRequest request) {
        reconciliationSupplementService.supplement(request);
        return ApiResponse.success(null);
    }

    /** Người dùng GỘP CHUYẾN (2026-12-04): đủ điều kiện thì cả nhóm duyệt; trả mã nhóm. Quyền kiểm ở service. */
    @PostMapping("/merge")
    @RequirePermission(resource = "reconciliation", action = "r")
    public ApiResponse<String> merge(@RequestBody MergeRequest request) {
        return ApiResponse.success(reconciliationService.mergeTrips(request.transportTripIds(), request.excavationTripIds()));
    }

    @DeleteMapping("/merge/{group}")
    @RequirePermission(resource = "reconciliation", action = "r")
    public ApiResponse<Void> unmerge(@PathVariable String group) {
        reconciliationService.unmergeTrips(group);
        return ApiResponse.success(null);
    }

    public record MergeRequest(List<Long> transportTripIds, List<Long> excavationTripIds) {}

    /** Người dùng tự so rồi DUYỆT hàng loạt (2026-12-04) — cần quyền Duyệt ở Đối chiếu. Trả số dòng đã duyệt. */
    @PostMapping("/approve-manual")
    @RequirePermission(resource = "reconciliation", action = "a")
    public ApiResponse<Integer> approveManual(@RequestBody ManualApproveRequest request) {
        return ApiResponse.success(reconciliationService.manualApprove(request.rows()));
    }

    public record ManualApproveRequest(List<ReconciliationService.ManualApproveRow> rows) {}

    @PostMapping("/trips/resubmit")
    @RequirePermission(resource = "reconciliation", action = "u")
    public ApiResponse<Void> resubmitTrips(@Valid @RequestBody ReconciliationResubmitRequest request) {
        reconciliationService.resubmitTrips(request);
        return ApiResponse.success(null);
    }

    @GetMapping("/history")
    public ApiResponse<List<ReconciliationHistoryEntryResponse>> getHistory(
            @RequestParam(required = false) Long transportReportTripId,
            @RequestParam(required = false) Long excavationReportTripId) {
        return ApiResponse.success(
                reconciliationService.getHistory(transportReportTripId, excavationReportTripId));
    }
}
