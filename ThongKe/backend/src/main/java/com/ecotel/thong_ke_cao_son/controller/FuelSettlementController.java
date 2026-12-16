package com.ecotel.thong_ke_cao_son.controller;

import com.ecotel.thong_ke_cao_son.annotation.RequirePermission;
import com.ecotel.thong_ke_cao_son.dto.response.ApiResponse;
import com.ecotel.thong_ke_cao_son.service.production.FuelSettlementService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.List;

/**
 * Báo cáo quyết toán nhiên liệu các phân xưởng vận tải (2026-12-16). Dùng quyền của module Thống kê sản lượng ({@code production}):
 * GET → Xem (r); PUT số lít thực hiện → Sửa (u).
 */
@RestController
@RequestMapping("/api/production/fuel-settlement")
@RequirePermission(resource = "production")
@RequiredArgsConstructor
public class FuelSettlementController {

    private final FuelSettlementService service;

    /**
     * @param classification EARTH (Đất) / COAL (Than); bỏ trống = cả hai
     * @param departments    mã đơn vị quản lý xe, cách nhau bằng dấu phẩy ('' = chưa gán đơn vị gửi dạng {@code ~})
     * @param vehicles       loại xe ("Chủng loại xe_Nhóm hạng xe"), cách nhau bằng dấu phẩy
     * @param areaIds/cargoIds/loadingIds/unloadingIds  khu vực xúc / chủng loại hàng / nơi nhận tải / nơi dỡ tải (id, cách nhau bằng dấu phẩy) — như thanh lọc của bảng tính mẫu
     */
    @GetMapping
    public ApiResponse<FuelSettlementService.Report> report(
            @RequestParam int year, @RequestParam int month,
            @RequestParam(required = false) List<String> departments,
            @RequestParam(required = false) List<String> vehicles,
            @RequestParam(required = false) String classification,
            @RequestParam(required = false) List<Long> areaIds,
            @RequestParam(required = false) List<Long> cargoIds,
            @RequestParam(required = false) List<Long> loadingIds,
            @RequestParam(required = false) List<Long> unloadingIds) {
        var tf = new com.ecotel.thong_ke_cao_son.service.production.FuelSettlementSql.TripFilter(areaIds, cargoIds, loadingIds, unloadingIds);
        return ApiResponse.success(service.report(year, month, unmarkEmpty(departments), unmarkEmpty(vehicles), classification, tf));
    }

    public record ActualRequest(int year, int month, String deptCode, String vehicleKey, BigDecimal liters) {
    }

    /** Nhập tay số lít THỰC HIỆN của một dòng (đơn vị × loại xe) trong tháng; {@code liters} null = xoá số đã nhập. */
    @PutMapping("/actual")
    public ApiResponse<String> saveActual(@RequestBody ActualRequest r) {
        service.saveActual(r.year(), r.month(), r.deptCode(), r.vehicleKey(), r.liters());
        return ApiResponse.success("Đã lưu", "ok");
    }

    public record ManualRequest(int year, int month, FuelSettlementService.ManualRow row) {
    }

    /** Thêm (row.id null) / sửa một dòng GÕ TAY của khối PXVT6 / Đội xe VP; trả id dòng. */
    @PutMapping("/manual")
    public ApiResponse<Long> saveManual(@RequestBody ManualRequest r) {
        if (r.row() == null) throw new com.ecotel.thong_ke_cao_son.exception.BadRequestException("Thiếu dòng cần lưu");
        return ApiResponse.success(service.saveManual(r.year(), r.month(), r.row()));
    }

    /** Tạo sẵn các dòng mẫu (Xe nước, Xe phục vụ…) cho tháng chưa có dòng gõ tay nào; gọi lặp không tạo trùng. */
    @PostMapping("/manual/defaults")
    public ApiResponse<Boolean> ensureDefaults(@RequestParam int year, @RequestParam int month) {
        return ApiResponse.success(service.ensureDefaultManualRows(year, month));
    }

    /** Xóa một dòng gõ tay. DELETE → quyền Xóa (d). */
    @DeleteMapping("/manual/{id}")
    public ApiResponse<String> deleteManual(@PathVariable long id) {
        service.deleteManual(id);
        return ApiResponse.success("Đã xóa", "ok");
    }

    /** Giá trị rỗng không gửi được qua query string → dùng {@code ~} thay cho chuỗi rỗng. */
    private static List<String> unmarkEmpty(List<String> in) {
        return in == null ? null : in.stream().map(s -> "~".equals(s) ? "" : s).toList();
    }
}
