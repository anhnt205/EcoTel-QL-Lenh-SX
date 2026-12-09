package com.ecotel.thong_ke_cao_son.excel;

import com.ecotel.thong_ke_cao_son.model.DensityParameter;
import com.ecotel.thong_ke_cao_son.model.ModelPeriod;
import com.ecotel.thong_ke_cao_son.model.ModelPeriodValue;
import com.ecotel.thong_ke_cao_son.repository.DensityParameterRepository;
import com.ecotel.thong_ke_cao_son.repository.ModelPeriodRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

/**
 * Bảng Mô hình + Tỷ trọng cho file Excel tải xuống (2026-12-09, chủ dự án: "thử xem có nặng hơn nhiều không") — ghi vào 2 sheet ẩn để cột
 * Mô hình / Tỷ trọng / Tổng m3 / Tổng tấn của file Khai thác tự nhảy bằng công thức khi người dùng gõ thêm dòng.
 * Khu vực trống ("mọi khu vực") ghi {@link #ALL_AREAS} để công thức tra được bằng điều kiện bằng.
 */
@Component
@RequiredArgsConstructor
public class ExcelMetricsTables {

    public static final String ALL_AREAS = "(tất cả)";

    public record ModelRow(String cargo, String area, String vehicleKey, LocalDate from, LocalDate to, BigDecimal value) {
    }

    public record DensityRow(String cargo, String area, LocalDate from, LocalDate to, BigDecimal value) {
    }

    private final ModelPeriodRepository modelPeriodRepository;
    private final DensityParameterRepository densityRepository;

    @Transactional(readOnly = true)
    public List<ModelRow> modelRows() {
        List<ModelRow> out = new ArrayList<>();
        for (ModelPeriod p : modelPeriodRepository.findAll()) {
            if (p.getCargoType() == null || p.getValues() == null) continue;
            String area = areaOf(p.getExcavationArea());
            for (ModelPeriodValue v : p.getValues()) {
                if (v.getVehicleKey() == null || v.getValue() == null) continue;
                out.add(new ModelRow(p.getCargoType().getCode(), area, v.getVehicleKey().trim(), p.getEffectiveFrom(), p.getEffectiveTo(), v.getValue()));
            }
        }
        return out;
    }

    @Transactional(readOnly = true)
    public List<DensityRow> densityRows() {
        List<DensityRow> out = new ArrayList<>();
        for (DensityParameter d : densityRepository.findAll()) {
            if (d.getCargoType() == null) continue;
            BigDecimal v = d.getDensityWet() != null ? d.getDensityWet() : d.getDensityDry(); // như ExcavationTripMetricsService.densityOf
            if (v == null) continue;
            out.add(new DensityRow(d.getCargoType().getCode(), areaOf(d.getExcavationArea()), d.getEffectiveFrom(), d.getEffectiveTo(), v));
        }
        return out;
    }

    private static String areaOf(com.ecotel.thong_ke_cao_son.model.ExcavationArea a) {
        return a == null ? ALL_AREAS : TransportReportExcelExporter.codeOr(a.getCode(), a.getName());
    }
}
