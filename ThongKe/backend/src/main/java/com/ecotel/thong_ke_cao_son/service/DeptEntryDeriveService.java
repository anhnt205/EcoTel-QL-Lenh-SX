package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.DeptDeriveItem;
import com.ecotel.thong_ke_cao_son.dto.response.DeptDeriveResult;
import com.ecotel.thong_ke_cao_son.dto.response.ExcavationTripMetrics;
import com.ecotel.thong_ke_cao_son.model.CargoType;
import com.ecotel.thong_ke_cao_son.model.DensityParameter;
import com.ecotel.thong_ke_cao_son.model.Device;
import com.ecotel.thong_ke_cao_son.model.ExcavationArea;
import com.ecotel.thong_ke_cao_son.repository.CargoTypeRepository;
import com.ecotel.thong_ke_cao_son.repository.DeviceRepository;
import com.ecotel.thong_ke_cao_son.repository.ExcavationAreaRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Cột SUY LUẬN của Nhập liệu Sàng tuyển tiêu thụ (chủ dự án 2026-12-10: "chủng loại xe, mô hình, tỷ trọng QA, tỷ trọng không QA, m3,
 * tấn … suy ra như vận tải đó"). Dùng lại ĐÚNG công thức Nhập liệu Khai thác/Vận tải ({@link ExcavationTripMetricsService}): Mô hình
 * theo Chủng loại hàng + Khu vực xúc + Số xe (danh mục Mô hình, có hiệu lực ngày dòng); Tỷ trọng theo Chủng loại hàng + Khu vực xúc;
 * Tổng m3 (hàng ĐẤT) = Mô hình × Số chuyến − Trừ vơi; Tổng tấn (hàng THAN) = Mô hình × Số chuyến × Tỷ trọng (QA) − Trừ vơi. Hàng THAN
 * thì Tổng m3 để trống, hàng ĐẤT thì Tổng tấn để trống — như Vận tải. Không lưu CSDL ở đây (biểu lưu giá trị vào dữ liệu dòng khi Lưu).
 */
@Service
@RequiredArgsConstructor
public class DeptEntryDeriveService {

    /** Chặn một lần gọi quá lớn (biểu dán tối đa vài trăm dòng). */
    static final int MAX_ITEMS = 1000;

    private final ExcavationTripMetricsService metricsService;
    private final DensityParameterService densityService;
    private final DeviceRepository deviceRepository;
    private final CargoTypeRepository cargoTypeRepository;
    private final ExcavationAreaRepository excavationAreaRepository;

    @Transactional(readOnly = true)
    public List<DeptDeriveResult> derive(List<DeptDeriveItem> items) {
        if (items == null || items.isEmpty()) return List.of();
        if (items.size() > MAX_ITEMS) {
            throw new IllegalArgumentException("Tối đa " + MAX_ITEMS + " dòng mỗi lần tính");
        }
        ExcavationTripMetricsService.Cache cache = new ExcavationTripMetricsService.Cache();
        Map<String, Optional<Device>> devices = new HashMap<>();
        Map<String, Optional<CargoType>> cargos = new HashMap<>();
        Map<String, Optional<ExcavationArea>> areas = new HashMap<>();
        List<DeptDeriveResult> out = new ArrayList<>(items.size());
        for (DeptDeriveItem it : items) {
            if (it == null || it.reportDate() == null) {
                out.add(DeptDeriveResult.empty());
                continue;
            }
            Device vehicle = find(devices, it.vehicleNo(), deviceRepository::findByCode);
            Device excavator = find(devices, it.excavator(), deviceRepository::findByCode);
            CargoType cargo = find(cargos, it.cargoType(), cargoTypeRepository::findByCode);
            ExcavationArea area = find(areas, it.excavationArea(), excavationAreaRepository::findByCode);
            Long areaId = area == null ? null : area.getId();

            ExcavationTripMetrics m = metricsService.compute(new ExcavationTripMetricsService.Input(
                    it.reportDate(), null, vehicle, excavator == null ? null : excavator.getId(), cargo, areaId, null,
                    it.tripCount(), null, null, null, null, null, null, null, it.deduction()), cache);

            // Tỷ trọng (QA) = Tỷ trọng quy ẩm; (Không QA) = Tỷ trọng không quy ẩm — cùng một dòng danh mục Tỷ trọng
            Optional<DensityParameter> dp = cargo == null ? Optional.empty()
                    : cache.get("dp|" + cargo.getId() + "|" + areaId + "|" + it.reportDate(),
                            () -> densityService.findEffective(cargo.getId(), areaId, it.reportDate()));
            BigDecimal qa = dp.map(DensityParameter::getDensityWet).orElse(null);
            BigDecimal noQa = dp.map(DensityParameter::getDensityDry).orElse(null);
            // 2026-12-10 (chủ dự án: "Trọng tải TT = mô hình * tỷ trọng"): dùng Tỷ trọng (QA), trống thì Không QA — cùng quy tắc tỷ trọng của Vận tải
            BigDecimal density = qa != null ? qa : noQa;
            BigDecimal loadTt = m.getModel() == null || density == null ? null
                    : m.getModel().multiply(density).setScale(3, java.math.RoundingMode.HALF_UP);
            out.add(new DeptDeriveResult(m.getModel(), qa, noQa, m.getTotalM3(), m.getTotalTon(), loadTt,
                    List.copyOf(m.getWarnings())));
        }
        return out;
    }

    private static <T> T find(Map<String, Optional<T>> memo, String code, java.util.function.Function<String, Optional<T>> loader) {
        if (code == null || code.isBlank()) return null;
        return memo.computeIfAbsent(code.trim(), loader).orElse(null);
    }
}
