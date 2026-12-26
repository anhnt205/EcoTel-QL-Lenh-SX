package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.exception.ForbiddenException;
import com.ecotel.thong_ke_cao_son.repository.ExcavationReportRepository;
import com.ecotel.thong_ke_cao_son.repository.TransportReportRepository;
import com.ecotel.thong_ke_cao_son.service.DataScope;
import com.ecotel.thong_ke_cao_son.service.DateRangeGuard;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

/**
 * Nhiên liệu THỰC TẾ từng xe chở / máy xúc theo phiếu đã báo (2026-12-26) — cho phần mềm Quản lý tài sản đọc bằng token kết nối. Mỗi phiếu có
 * khai nhiên liệu là một dòng, giữ nguyên số người nhập ghi (đầu ca, lĩnh, cuối ca); ô chưa khai là null để nơi nhận biết phiếu nào chưa đủ số.
 * Chỉ đọc; chỉ dành cho người xem được toàn bộ dữ liệu.
 */
@Service
@RequiredArgsConstructor
public class FuelUsageService {

    private final TransportReportRepository transportReports;
    private final ExcavationReportRepository excavationReports;

    /** Dòng thô từ truy vấn (tên cột = bí danh trong JPQL). */
    public interface FuelReport {
        LocalDate getReportDate();

        Integer getShift();

        String getCode();

        Double getBeginning();

        Double getReceived();

        Double getEnding();
    }

    /** {@code kind}: VT = xe chở, KT = máy xúc; {@code shift}: số ca, cùng cách ghi với API sản lượng từng chuyến. */
    public record Row(String kind, String date, String shift, String code, Double beginning, Double received, Double ending) {
    }

    public record Result(List<Row> rows) {
    }

    @Transactional(readOnly = true)
    public Result usage(LocalDate from, LocalDate to) {
        DateRangeGuard.requireBounded(from, to);
        if (!DataScope.of(DataScope.TRANSPORT).isAll()) {
            throw new ForbiddenException("Chỉ người xem được toàn bộ dữ liệu mới đọc được nhiên liệu của mọi xe");
        }
        List<Row> rows = new ArrayList<>();
        transportReports.findFuelReports(from, to).forEach(r -> rows.add(row("VT", r)));
        excavationReports.findFuelReports(from, to).forEach(r -> rows.add(row("KT", r)));
        return new Result(rows);
    }

    private static Row row(String kind, FuelReport r) {
        return new Row(kind, r.getReportDate().toString(), r.getShift() == null ? null : String.valueOf(r.getShift()), r.getCode(), r.getBeginning(), r.getReceived(), r.getEnding());
    }
}
