package com.ecotel.thong_ke_cao_son.controller;

import com.ecotel.thong_ke_cao_son.annotation.RequirePermission;
import com.ecotel.thong_ke_cao_son.dto.response.ApiResponse;
import com.ecotel.thong_ke_cao_son.security.AppUserDetails;
import com.ecotel.thong_ke_cao_son.service.PivotBuilderService;
import com.ecotel.thong_ke_cao_son.service.ProductionPivotService;
import com.ecotel.thong_ke_cao_son.service.ReportDocumentService;
import com.ecotel.thong_ke_cao_son.service.ReportVersionService;
import com.ecotel.thong_ke_cao_son.service.SheetDataService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/** Nội dung báo cáo trong menu Báo cáo: số liệu Băng tải – Bản kê, chữ + người ký lưu theo tháng (xem = r, lưu = u). */
@RestController
@RequestMapping("/api/report-documents")
@RequirePermission(resource = "report-heads")
@RequiredArgsConstructor
public class ReportDocumentController {

    /** "bang-tai", hoặc "head-<id>" cho báo cáo khác trong danh sách (chưa có số liệu, vẫn khai chữ + người ký). */
    private static final String KEY = "{key:bang-tai|xuc-ra-bunke|tk-bang-tai|san-luong|chi-tieu|bao-cao-dong|soat-cd|hs-ngay-mua|chenh-lech-tdia|ca-xe-sx|vuot-may-xuc|head-[0-9]{1,18}|nt-(?:ctkt|vt|sttt|ckcd|chitieu)}";

    private final ReportDocumentService service;
    private final ReportVersionService versions;
    private final ProductionPivotService pivot;
    private final SheetDataService sheetData;
    private final PivotBuilderService pivotBuilder;

    /** Thân yêu cầu lưu phiên bản: tháng (chỉ khi tạo), chữ + người ký, ảnh chụp số liệu + bộ lọc. */
    public record VersionRequest(String period, Map<String, Object> data, Map<String, Object> snapshot) {}

    @GetMapping("/bang-tai/rows")
    public ApiResponse<List<ReportDocumentService.ConveyorRow>> conveyorRows(
            @RequestParam int year, @RequestParam int month,
            @RequestParam(required = false) List<Long> cargoIds, @RequestParam(required = false) List<Long> loadingIds,
            @RequestParam(required = false) List<Long> unloadingIds, @RequestParam(required = false) List<Long> areaIds) {
        return ApiResponse.success(service.conveyor(year, month, cargoIds, loadingIds, unloadingIds, areaIds));
    }

    /** Báo cáo "Đá xúc ra khỏi bunke băng tải": số chuyến và V theo ngày × máy xúc × PXVT × số xe, cùng bộ lọc nguồn với báo cáo Băng tải. */
    @GetMapping("/xuc-ra-bunke/rows")
    public ApiResponse<List<ReportDocumentService.OutRow>> outBunkerRows(
            @RequestParam int year, @RequestParam int month,
            @RequestParam(required = false) List<Long> cargoIds, @RequestParam(required = false) List<Long> loadingIds,
            @RequestParam(required = false) List<Long> unloadingIds, @RequestParam(required = false) List<Long> areaIds) {
        return ApiResponse.success(service.outBunker(year, month, cargoIds, loadingIds, unloadingIds, areaIds));
    }

    /** Báo cáo "Tổng hợp số liệu thống kê băng tải": m3 theo ngày × máy xúc × chủng loại hàng, cùng bộ lọc nguồn (không chọn chủng loại = mọi loại). */
    @GetMapping("/tk-bang-tai/rows")
    public ApiResponse<List<ReportDocumentService.MatrixRow>> matrixRows(
            @RequestParam int year, @RequestParam int month,
            @RequestParam(required = false) List<Long> cargoIds, @RequestParam(required = false) List<Long> loadingIds,
            @RequestParam(required = false) List<Long> unloadingIds, @RequestParam(required = false) List<Long> areaIds) {
        return ApiResponse.success(service.matrix(year, month, cargoIds, loadingIds, unloadingIds, areaIds));
    }

    /** Báo cáo "Sản lượng" (PivotTable theo PXVT): chỉ tiêu sản lượng + nhiên liệu từ kết quả tính sản lượng, cộng gộp theo các trục lọc, trong khoảng ngày. */
    @GetMapping("/san-luong/rows")
    public ApiResponse<List<ProductionPivotService.PivotRow>> pivotRows(
            @RequestParam @org.springframework.format.annotation.DateTimeFormat(iso = org.springframework.format.annotation.DateTimeFormat.ISO.DATE) java.time.LocalDate from,
            @RequestParam @org.springframework.format.annotation.DateTimeFormat(iso = org.springframework.format.annotation.DateTimeFormat.ISO.DATE) java.time.LocalDate to) {
        return ApiResponse.success(pivot.rows(from, to));
    }

    /** Báo cáo "Các chỉ tiêu khối lượng thực hiện": dòng gộp theo đơn vị xúc × PXVT × SPNT × nơi nhận / dỡ tải × khu vực × chủng loại hàng, trong khoảng ngày. */
    @GetMapping("/chi-tieu/rows")
    public ApiResponse<List<ProductionPivotService.TargetRow>> targetRows(
            @RequestParam @org.springframework.format.annotation.DateTimeFormat(iso = org.springframework.format.annotation.DateTimeFormat.ISO.DATE) java.time.LocalDate from,
            @RequestParam @org.springframework.format.annotation.DateTimeFormat(iso = org.springframework.format.annotation.DateTimeFormat.ISO.DATE) java.time.LocalDate to,
            @RequestParam(required = false) List<String> dims) {
        return ApiResponse.success(pivot.targets(from, to, dims));
    }

    /** Danh sách đơn vị (phòng ban) để chọn gom vào cột báo cáo chỉ tiêu. */
    @GetMapping("/chi-tieu/units")
    public ApiResponse<List<ProductionPivotService.UnitOption>> targetUnits() {
        return ApiResponse.success(pivot.units());
    }

    /**
     * Số liệu tự động cho báo cáo dạng bảng tính: mỗi nguồn = chỉ tiêu × bộ lọc, cộng theo ngày. Chỉ ĐỌC dù dùng POST (thân yêu cầu có thể dài),
     * nên đòi quyền xem (r) chứ không phải thêm (c).
     */
    @PostMapping("/sheet-data")
    @RequirePermission(resource = "report-heads", action = "r")
    public ApiResponse<SheetDataService.Response> sheetData(@RequestBody SheetDataService.Request request) {
        return ApiResponse.success(sheetData.compute(request));
    }

    /** Báo cáo động: các trường chữ (lọc / gom hàng) và cột số (cộng) của kết quả tính sản lượng. */
    @GetMapping("/pivot/fields")
    public ApiResponse<PivotBuilderService.Fields> pivotFields() {
        return ApiResponse.success(pivotBuilder.fields());
    }

    /** Giá trị có trong khoảng ngày của một trường — cho ô chọn (combo box) của bộ lọc. */
    @PostMapping("/pivot/values")
    @RequirePermission(resource = "report-heads", action = "r")
    public ApiResponse<List<String>> pivotValues(@RequestBody PivotBuilderService.ValuesRequest request) {
        return ApiResponse.success(pivotBuilder.values(request));
    }

    /** Bảng tổng hợp: gom theo các trường hàng, lọc, cộng các cột số. Chỉ ĐỌC dù dùng POST (thân yêu cầu có danh sách lọc). */
    @PostMapping("/pivot/rows")
    @RequirePermission(resource = "report-heads", action = "r")
    public ApiResponse<PivotBuilderService.Result> pivotRows(@RequestBody PivotBuilderService.Request request) {
        return ApiResponse.success(pivotBuilder.pivot(request));
    }

    /** Vượt máy xúc (966): m3 từng máy xúc theo ngày × ca so với ĐM xúc QĐ 966 của danh mục Năng suất xúc. Chỉ ĐỌC dù dùng POST. */
    @PostMapping("/pivot/excavator-over")
    @RequirePermission(resource = "report-heads", action = "r")
    public ApiResponse<PivotBuilderService.Result> pivotExcavatorOver(@RequestBody PivotBuilderService.Request request) {
        return ApiResponse.success(pivotBuilder.excavatorOver(request));
    }

    /** Danh sách để người dùng chọn Chủng loại hàng, Nơi nhận tải, Nơi dỡ tải và Khu vực xúc của báo cáo Băng tải. */
    @GetMapping("/bang-tai/source-options")
    public ApiResponse<ReportDocumentService.SourceOptions> sourceOptions() {
        return ApiResponse.success(service.sourceOptions());
    }

    @GetMapping("/" + KEY)
    public ApiResponse<ReportDocumentService.Document> document(@PathVariable String key, @RequestParam String period) {
        return ApiResponse.success(service.get(key, period));
    }

    @PutMapping("/" + KEY)
    public ApiResponse<ReportDocumentService.Document> saveDocument(
            @PathVariable String key, @RequestParam String period, @RequestBody Map<String, Object> data,
            @AuthenticationPrincipal AppUserDetails user) {
        return ApiResponse.success(service.save(key, period, data, user == null ? null : user.getFullName()));
    }

    // ── Phiên bản báo cáo (2026-12-12): Lưu → Ver.01, 02… ; xem / sửa / xóa ──
    @GetMapping("/" + KEY + "/versions")
    public ApiResponse<List<ReportVersionService.Meta>> versionList(@PathVariable String key) {
        return ApiResponse.success(versions.list(key));
    }

    @GetMapping("/" + KEY + "/versions/{id}")
    public ApiResponse<ReportVersionService.Detail> versionGet(@PathVariable String key, @PathVariable Long id) {
        return ApiResponse.success(versions.get(key, id));
    }

    @PostMapping("/" + KEY + "/versions")
    public ApiResponse<ReportVersionService.Detail> versionCreate(
            @PathVariable String key, @RequestBody VersionRequest body, @AuthenticationPrincipal AppUserDetails user) {
        return ApiResponse.success(versions.create(key, body.period(), body.data(), body.snapshot(), user == null ? null : user.getFullName()));
    }

    @PutMapping("/" + KEY + "/versions/{id}")
    public ApiResponse<ReportVersionService.Detail> versionUpdate(
            @PathVariable String key, @PathVariable Long id, @RequestBody VersionRequest body, @AuthenticationPrincipal AppUserDetails user) {
        return ApiResponse.success(versions.update(key, id, body.data(), body.snapshot(), user == null ? null : user.getFullName()));
    }

    @DeleteMapping("/" + KEY + "/versions/{id}")
    public ApiResponse<Void> versionDelete(@PathVariable String key, @PathVariable Long id) {
        versions.delete(key, id);
        return ApiResponse.success(null);
    }

    @GetMapping("/signers")
    public ApiResponse<List<ReportDocumentService.Signer>> signers(@RequestParam(required = false, defaultValue = "") String keyword) {
        return ApiResponse.success(service.signers(keyword));
    }
}
