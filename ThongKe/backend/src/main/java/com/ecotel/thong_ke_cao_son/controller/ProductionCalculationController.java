package com.ecotel.thong_ke_cao_son.controller;

import com.ecotel.thong_ke_cao_son.annotation.RequirePermission;
import com.ecotel.thong_ke_cao_son.dto.response.*;
import com.ecotel.thong_ke_cao_son.model.SurveyCoefficient;
import com.ecotel.thong_ke_cao_son.repository.SurveyCoefficientRepository;
import com.ecotel.thong_ke_cao_son.service.production.AreaApplicationReportService;
import com.ecotel.thong_ke_cao_son.service.production.ProductionCalculationService;
import com.ecotel.thong_ke_cao_son.service.production.ProductionReportService;
import lombok.RequiredArgsConstructor;
import org.springdoc.core.annotations.ParameterObject;
import org.springframework.data.domain.Pageable;
import org.springframework.data.web.PageableDefault;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * Tính sản lượng và màn "Báo cáo thống kê".
 *
 * <p>Tính theo KỲ, không theo chuyến: hệ số trắc địa phụ thuộc tổng của cả
 * kỳ, nên kết quả một chuyến thay đổi khi chuyến khác cùng kỳ thay đổi.
 */
@RestController
@RequestMapping("/api/production")
@RequirePermission(resource = "production")
@RequiredArgsConstructor
public class ProductionCalculationController {

    private final ProductionCalculationService calculationService;
    private final ProductionReportService reportService;
    private final SurveyCoefficientRepository coefficientRepository;
    private final AreaApplicationReportService areaApplicationReportService;
    private final com.ecotel.thong_ke_cao_son.service.production.ProductionAutoCalcService autoCalcService;
    private final com.ecotel.thong_ke_cao_son.service.production.ProductionAutoRecalculateListener recalculateListener;
    private final com.ecotel.thong_ke_cao_son.service.production.QuickProductionService quickProductionService;
    private final com.ecotel.thong_ke_cao_son.service.production.DashboardCache dashboardCache;
    private final com.ecotel.thong_ke_cao_son.service.production.ProductionRowsCache rowsCache;
    private final com.ecotel.thong_ke_cao_son.service.production.DispatchBoardService dispatchBoardService;
    private final com.ecotel.thong_ke_cao_son.service.ReconciliationService reconciliationService;

    /**
     * Tính lại toàn bộ một kỳ. Xoá kết quả cũ của kỳ trước khi tính.
     *
     * @param onlyApproved QĐ-25 — chỉ tính chuyến đã duyệt đối chiếu, bỏ qua (và báo lại) chuyến chưa
     *     duyệt; mặc định {@code false} = nghiêm ngặt QĐ-16 (còn chuyến chưa duyệt thì từ chối)
     */
    @PostMapping("/calculate")
    public ApiResponse<ProductionCalculationService.CalculationSummary> calculate(
            @RequestParam Long periodId,
            @RequestParam(defaultValue = "false") boolean onlyApproved) {
        return ApiResponse.success(calculationService.calculatePeriod(periodId, onlyApproved));
    }

    /**
     * Nút LÀM MỚI (icon) — tính lại NGAY các tháng có chuyến đã duyệt trong khoảng ngày (bỏ trống = mọi tháng). 2026-12-05,
     * chủ dự án: "Bỏ nút: Tính sản lượng … cho tính tự động … Thêm icon (refresh) tương đương chính là nút tính sản lượng".
     * Cùng cách tính tự động sau khi Đối chiếu duyệt; trả trạng thái từng tháng (lỗi thiếu khai báo nằm trong {@code message}).
     * POST → quyền "Thêm" (c) của production (module Sản lượng thống kê).
     */
    /**
     * Sửa ô trên bảng Thống kê sản lượng (2026-12-12): ghi ngược về chuyến Vận tải và chuyến Khai thác ghép cặp
     * (xem {@code ReconciliationService.editFromStatistics}). PUT → quyền "Sửa" (u) của production; quyền sửa từng bên
     * (Vận tải / Khai thác) kiểm tiếp ở service.
     */
    @PutMapping("/results/{id}/source")
    public ApiResponse<String> editSource(
            @PathVariable Long id,
            @RequestBody com.ecotel.thong_ke_cao_son.dto.request.ReconciliationTripUpdateRequest changes) {
        return ApiResponse.success(reconciliationService.editFromStatistics(id, changes));
    }

    @PostMapping("/recalculate")
    public ApiResponse<List<com.ecotel.thong_ke_cao_son.service.production.ProductionAutoRecalculateListener.MonthStatus>> recalculate(
            @RequestParam(required = false) @org.springframework.format.annotation.DateTimeFormat(iso = org.springframework.format.annotation.DateTimeFormat.ISO.DATE) java.time.LocalDate fromDate,
            @RequestParam(required = false) @org.springframework.format.annotation.DateTimeFormat(iso = org.springframework.format.annotation.DateTimeFormat.ISO.DATE) java.time.LocalDate toDate) {
        return ApiResponse.success(autoCalcService.recalculateRange(fromDate, toDate));
    }

    /** Trạng thái lần tự tính gần nhất của từng tháng (để màn hình báo tháng nào chưa tính được và vì sao). */
    @GetMapping("/auto-status")
    public ApiResponse<List<com.ecotel.thong_ke_cao_son.service.production.ProductionAutoRecalculateListener.MonthStatus>> autoStatus() {
        return ApiResponse.success(recalculateListener.statuses());
    }

    /** Phần đầu màn báo cáo: kỳ, thời điểm tính, và các tổng cộng của cả kỳ. */
    @GetMapping("/summary")
    public ApiResponse<ProductionReportSummaryResponse> summary(@RequestParam Long periodId) {
        return ApiResponse.success(reportService.getSummary(periodId));
    }

    /** Bảng kết quả theo từng chuyến — thân của màn Báo cáo thống kê. */
    @GetMapping("/results")
    public ApiResponse<PageResponse<ProductionReportRowResponse>> results(
            @RequestParam Long periodId,
            @RequestParam(required = false, defaultValue = "") String keyword,
            @ParameterObject @PageableDefault(size = 20) Pageable pageable) {
        return ApiResponse.success(reportService.getRows(periodId, keyword, pageable));
    }

    /** Toàn bộ dòng của kỳ, không phân trang — dùng khi xuất Excel. */
    @GetMapping("/results/all")
    public ApiResponse<List<ProductionReportRowResponse>> allResults(@RequestParam Long periodId) {
        return ApiResponse.success(reportService.getAllRows(periodId));
    }

    /** Dòng thống kê theo khoảng NGÀY sản xuất (không theo kỳ) — bảng xem Báo cáo thống kê. */
    @GetMapping("/results/by-date")
    public org.springframework.http.ResponseEntity<byte[]> resultsByDate(
            @RequestParam @org.springframework.format.annotation.DateTimeFormat(iso = org.springframework.format.annotation.DateTimeFormat.ISO.DATE) java.time.LocalDate fromDate,
            @RequestParam @org.springframework.format.annotation.DateTimeFormat(iso = org.springframework.format.annotation.DateTimeFormat.ISO.DATE) java.time.LocalDate toDate,
            @RequestHeader(value = "Accept-Encoding", required = false) String acceptEncoding) {
        // 2026-12-22: khoảng ngày được dựng MỘT lần, JSON đã nén gzip và dùng chung giữa các lượt/người dùng (ProductionRowsCache)
        com.ecotel.thong_ke_cao_son.service.DateRangeGuard.requireOrdered(fromDate, toDate);
        byte[] gz = rowsCache.gzipped(fromDate, toDate);
        boolean canGzip = acceptEncoding != null && acceptEncoding.toLowerCase(java.util.Locale.ROOT).contains("gzip");
        org.springframework.http.ResponseEntity.BodyBuilder ok = org.springframework.http.ResponseEntity.ok()
                .contentType(org.springframework.http.MediaType.APPLICATION_JSON)
                .header(org.springframework.http.HttpHeaders.VARY, org.springframework.http.HttpHeaders.ACCEPT_ENCODING);
        if (canGzip) return ok.header(org.springframework.http.HttpHeaders.CONTENT_ENCODING, "gzip").body(gz);
        return ok.body(com.ecotel.thong_ke_cao_son.service.production.ProductionRowsCache.gunzip(gz));
    }

    /**
     * DASHBOARD sản lượng (2026-12-08): số của tab Sản lượng nhanh — Vận tải, đã cộng sẵn theo ngày/ca/đơn vị/chủng loại xe.
     * Xem QuickProductionService.transportDashboard; kết quả giữ trong DashboardCache tới khi dữ liệu đổi. Không giới hạn số ngày.
     */
    @GetMapping("/quick-transport")
    public ApiResponse<com.ecotel.thong_ke_cao_son.service.production.QuickProductionService.Dashboard> quickTransport(
            @RequestParam(required = false) @org.springframework.format.annotation.DateTimeFormat(iso = org.springframework.format.annotation.DateTimeFormat.ISO.DATE) java.time.LocalDate fromDate,
            @RequestParam(required = false) @org.springframework.format.annotation.DateTimeFormat(iso = org.springframework.format.annotation.DateTimeFormat.ISO.DATE) java.time.LocalDate toDate) {
        return ApiResponse.success(dashboardCache.get(fromDate, toDate));
    }

    /**
     * BẢNG ĐIỀU HÀNH của Dashboard (2026-12-19): máy xúc → xe vận tải, sản lượng Đất / Than của MỘT ngày (tuỳ chọn một ca),
     * theo Nhập liệu Vận tải chưa cần duyệt — xem DispatchBoardService.
     */
    @GetMapping("/dispatch-board")
    public ApiResponse<com.ecotel.thong_ke_cao_son.service.production.DispatchBoardService.Board> dispatchBoard(
            @RequestParam(required = false) @org.springframework.format.annotation.DateTimeFormat(iso = org.springframework.format.annotation.DateTimeFormat.ISO.DATE) java.time.LocalDate date,
            @RequestParam(required = false) @org.springframework.format.annotation.DateTimeFormat(iso = org.springframework.format.annotation.DateTimeFormat.ISO.DATE) java.time.LocalDate from,
            @RequestParam(required = false) @org.springframework.format.annotation.DateTimeFormat(iso = org.springframework.format.annotation.DateTimeFormat.ISO.DATE) java.time.LocalDate to,
            @RequestParam(required = false) String shift,
            @RequestParam(required = false) String shifts) {
        // 2026-12-19: khoảng ngày (from..to) + nhiều ca (shifts=1,2); date / shift là cách gọi cũ một ngày một ca
        java.util.List<String> ca = new java.util.ArrayList<>();
        for (String s : ((shifts != null ? shifts : "") + "," + (shift != null ? shift : "")).split(",")) {
            if (!s.isBlank()) ca.add(s.trim());
        }
        java.time.LocalDate start = from != null ? from : date;
        return ApiResponse.success(dispatchBoardService.board(start, to != null ? to : start, ca));
    }

    /** Bảng hệ số trắc địa hệ tự sinh (AP Tdia và Ap Tkm) của kỳ. */
    @GetMapping("/survey-coefficients")
    public ApiResponse<List<SurveyCoefficient>> coefficients(@RequestParam Long periodId) {
        return ApiResponse.success(
                coefficientRepository.findByReportPeriodIdOrderBySeamGroupExcavatorKeyAsc(periodId));
    }

    /** "Áp Tkm" (chỉ xem) — hệ số TĐ lần 2: STD ÷ Σ TĐ.tanL1 / TĐ.tkmL1 của khoá trong tháng. */
    @GetMapping("/ap-tkm")
    public ApiResponse<List<AreaApplicationRowResponse>> apTkm(
            @RequestParam int year, @RequestParam int month,
            @RequestParam(required = false) String excavatorCode,
            @RequestParam(required = false) String key) {
        return ApiResponse.success(areaApplicationReportService.getMonthTkm(year, month, excavatorCode, key));
    }

    /**
     * Danh mục "AP Tdia (m3-tấn-tkm)" (chỉ xem) — gộp theo tháng, đọc từ hệ số
     * trắc địa mà "Tính lại kỳ" đã sinh sẵn cho các kỳ trong tháng đó.
     */
    @GetMapping("/ap-tracdia")
    public ApiResponse<List<AreaApplicationRowResponse>> apTracDia(
            @RequestParam int year, @RequestParam int month,
            @RequestParam(required = false) String excavatorCode,
            @RequestParam(required = false) String key) {
        return ApiResponse.success(areaApplicationReportService.getMonth(year, month, excavatorCode, key));
    }
}
