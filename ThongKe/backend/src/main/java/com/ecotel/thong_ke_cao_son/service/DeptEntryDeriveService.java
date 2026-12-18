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

    /** Chủng loại hàng (mã) mà Trọng tải TT được làm tròn 3 chữ số thập phân; loại khác giữ nguyên — chủ dự án chốt 2026-12-10 (đã chuẩn hoá khoảng trắng / hoa thường). */
    static final java.util.Set<String> ROUND3_LOAD_TT_CARGOS = java.util.Set.of(
            normCode("NK2-kho ST2-ST1"), normCode("NK1-kho ST2-ST1"), normCode("NKST-2 kho ST2->ST1"));

    static String normCode(String s) {
        return s == null ? "" : java.text.Normalizer.normalize(s, java.text.Normalizer.Form.NFC).trim().replaceAll("\s+", " ").toLowerCase(java.util.Locale.ROOT);
    }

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
            // Khu vực xúc để trống → Cao Sơn (CS) để tra Mô hình / Tỷ trọng (chủ dự án 2026-12-18)
            String areaCode = it.excavationArea() == null || it.excavationArea().isBlank() ? com.ecotel.thong_ke_cao_son.service.production.ProductionKeys.AREA_CS : it.excavationArea();
            ExcavationArea area = find(areas, areaCode, excavationAreaRepository::findByCode);
            Long areaId = area == null ? null : area.getId();

            // 2026-12-17: Trừ vơi của Vận tải là MỘT số — Đất trừ theo m3 (cột "Trừ vơi (m3)"), Than trừ theo tấn (cột "Trừ vơi (tấn)")
            BigDecimal vaDeduction = "THAN".equals(ExcavationTripMetricsService.kindOfCargo(cargo)) ? it.deductionTon() : it.deduction();
            ExcavationTripMetrics m = metricsService.compute(new ExcavationTripMetricsService.Input(
                    it.reportDate(), null, vehicle, excavator == null ? null : excavator.getId(), cargo, areaId, null,
                    it.tripCount(), null, null, null, null, null, null, null, vaDeduction), cache);

            // Tỷ trọng (QA) = Tỷ trọng quy ẩm; (Không QA) = Tỷ trọng không quy ẩm — cùng một dòng danh mục Tỷ trọng
            Optional<DensityParameter> dp = cargo == null ? Optional.empty()
                    : cache.get("dp|" + cargo.getId() + "|" + areaId + "|" + it.reportDate(),
                            () -> densityService.findEffective(cargo.getId(), areaId, it.reportDate()));
            BigDecimal qa = dp.map(DensityParameter::getDensityWet).orElse(null);
            BigDecimal noQa = dp.map(DensityParameter::getDensityDry).orElse(null);
            // 2026-12-10 (chủ dự án: "Trọng tải TT = mô hình * tỷ trọng"): dùng Tỷ trọng (QA), trống thì Không QA — cùng quy tắc tỷ trọng của Vận tải
            BigDecimal density = qa != null ? qa : noQa;
            // 2026-12-10 (chủ dự án): Trọng tải TT = Tỷ trọng (QA) × Mô hình cho mọi chủng loại hàng; riêng 3 loại "kho ST2-ST1" LẤY 3 CHỮ SỐ THẬP PHÂN,
            // loại khác GIỮ NGUYÊN (không làm tròn)
            BigDecimal loadTt = m.getModel() == null || qa == null ? null : m.getModel().multiply(qa); // chỉ Tỷ trọng (QA), thiếu thì trống
            if (loadTt != null && ROUND3_LOAD_TT_CARGOS.contains(normCode(it.cargoType()))) {
                loadTt = loadTt.setScale(3, java.math.RoundingMode.HALF_UP);
            }
            // 2026-12-10 (chủ dự án): Tấn (TT) = KL qua cân (tấn) nếu khác 0; =0 hoặc trống thì = Mô hình × Tỷ trọng × Số chuyến
            BigDecimal tonTt;
            if (it.weighedTon() != null && it.weighedTon().signum() != 0) {
                tonTt = it.weighedTon().setScale(3, java.math.RoundingMode.HALF_UP);
            } else if (m.getModel() == null || density == null || it.tripCount() == null) {
                tonTt = null;
            } else {
                tonTt = m.getModel().multiply(density).multiply(BigDecimal.valueOf(it.tripCount())).setScale(3, java.math.RoundingMode.HALF_UP);
            }
            // 2026-12-17 (chủ dự án: "Update mô hình, tổng m3 và tổng tấn của sàng tuyển tiêu thụ theo công thức nhập liệu vận tải"; chọn áp cho CẢ 2 TAB):
            // Tổng m3 / Tổng tấn (QA) = đúng giá trị Vận tải tính (ExcavationTripMetricsService): Đất → Tổng m3 = Mô hình × Số chuyến − Trừ vơi (m3),
            // Tổng tấn trống; Than → Tổng tấn = Mô hình × Số chuyến × Tỷ trọng − Trừ vơi (tấn), Tổng m3 trống. Thay các công thức KL qua cân / Số cân
            // (2026-12-10) cho 2 cột này; Trọng tải TT / Tấn (TT) giữ nguyên, tab Than SX không có 2 cột đó.
            // 2026-12-18 (chủ dự án: "tính Tổng m3, tổng tấn theo công thức như vận tải"): giữ giá trị metrics nếu có, cột còn TRỐNG (Đất thiếu tấn / Than thiếu m3) bù theo Vận tải (TripBaseCalculator AL5/AM5):
            //   Tổng m3 = Mô hình × Số chuyến (− Trừ vơi m3 khi hàng ĐẤT);
            //   Tổng tấn = Tổng m3 × Tỷ trọng (− Trừ vơi tấn khi hàng THAN). 
            BigDecimal[] tot = transportTotals(m.getModel(), density, it, cargo, ExcavationTripMetricsService.kindOfCargo(cargo));
            BigDecimal totalM3 = m.getTotalM3() != null ? m.getTotalM3() : tot[0];
            BigDecimal totalTon = m.getTotalTon() != null ? m.getTotalTon() : tot[1];
            if (it.thanSx()) {
                out.add(new DeptDeriveResult(m.getModel(), qa, noQa, totalM3, totalTon, null, null, List.copyOf(m.getWarnings())));
                continue;
            }
            out.add(new DeptDeriveResult(m.getModel(), qa, noQa, totalM3, totalTon, loadTt, tonTt,
                    List.copyOf(m.getWarnings())));
        }
        return out;
    }

    /** Tổng m3 / Tổng tấn theo công thức Vận tải; phần tử null = chưa tính được. */
    static BigDecimal[] transportTotals(BigDecimal model, BigDecimal density, DeptDeriveItem it, CargoType cargo, String kind) {
        BigDecimal m3 = null;
        if (model != null && it.tripCount() != null) { // KL qua cân không đổi 2 cột này (chủ dự án 2026-12-17)
            String group = cargo != null && cargo.getCargoGroup() != null && cargo.getCargoGroup().getName() != null ? cargo.getCargoGroup().getName() : "";
            int scale = group.toUpperCase(java.util.Locale.ROOT).startsWith("D") ? 1 : 3;
            m3 = model.setScale(scale, java.math.RoundingMode.HALF_UP).multiply(BigDecimal.valueOf(it.tripCount()));
            if ("DAT".equals(kind) && it.deduction() != null) m3 = m3.subtract(it.deduction());
            m3 = m3.setScale(3, java.math.RoundingMode.HALF_UP);
        }
        BigDecimal ton = null;
        if (m3 != null && density != null) {
            ton = m3.multiply(density);
            if ("THAN".equals(kind) && it.deductionTon() != null) ton = ton.subtract(it.deductionTon());
            ton = ton.setScale(6, java.math.RoundingMode.HALF_UP);
        }
        return new BigDecimal[] {m3, ton};
    }

    private static <T> T find(Map<String, Optional<T>> memo, String code, java.util.function.Function<String, Optional<T>> loader) {
        if (code == null || code.isBlank()) return null;
        return memo.computeIfAbsent(code.trim(), loader).orElse(null);
    }
}
