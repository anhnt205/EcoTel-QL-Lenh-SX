package com.ecotel.thong_ke_cao_son.controller;

import com.ecotel.thong_ke_cao_son.annotation.RequirePermission;
import com.ecotel.thong_ke_cao_son.dto.response.ApiResponse;
import com.ecotel.thong_ke_cao_son.security.AppUserDetails;
import com.ecotel.thong_ke_cao_son.service.ReportDocumentService;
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

    private static final String CONVEYOR = "bang-tai";

    private final ReportDocumentService service;

    @GetMapping("/bang-tai/rows")
    public ApiResponse<List<ReportDocumentService.ConveyorRow>> conveyorRows(@RequestParam int year, @RequestParam int month) {
        return ApiResponse.success(service.conveyor(year, month));
    }

    @GetMapping("/bang-tai")
    public ApiResponse<ReportDocumentService.Document> conveyorDocument(@RequestParam String period) {
        return ApiResponse.success(service.get(CONVEYOR, period));
    }

    @PutMapping("/bang-tai")
    public ApiResponse<ReportDocumentService.Document> saveConveyorDocument(
            @RequestParam String period, @RequestBody Map<String, Object> data,
            @AuthenticationPrincipal AppUserDetails user) {
        return ApiResponse.success(service.save(CONVEYOR, period, data, user == null ? null : user.getFullName()));
    }

    @GetMapping("/signers")
    public ApiResponse<List<ReportDocumentService.Signer>> signers(@RequestParam(required = false, defaultValue = "") String keyword) {
        return ApiResponse.success(service.signers(keyword));
    }
}
