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
            ExcavationArea area = find(areas, it.excavationArea(), excavationAreaRepository::findByCode);
            Long areaId = area == null ? null : area.getId();

            ExcavationTripMetrics m = metricsService.compute(new ExcavationTripMetricsService.Input(
                    it.reportDate(), null, vehicle, excavator == null ? null : excavator.getId(), cargo, areaId, null,
                    it.tripCount(), null, null, null, null, null, null, null, it.deductionTon()), cache);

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
            if (it.thanSx()) {
                out.add(thanSx(it, m, qa, noQa));
                continue;
            }
            // 2026-12-10 (chủ dự án, thay công thức Tổng m3 "chỉ hàng Đất" của Vận tải cho Sàng tuyển): KL qua cân > 0 → m3 = KL qua cân ÷ Tỷ trọng (QA);
            // không thì m3 = Mô hình × Số chuyến − Trừ vơi (m3). Chỉ Tỷ trọng (QA) — thiếu thì để trống, không thay bằng Không QA.
            BigDecimal totalM3;
            if (it.weighedTon() != null && it.weighedTon().signum() > 0) {
                totalM3 = qa == null || qa.signum() == 0 ? null : it.weighedTon().divide(qa, 3, java.math.RoundingMode.HALF_UP);
            } else if (m.getModel() == null || it.tripCount() == null) {
                totalM3 = null;
            } else {
                BigDecimal gross = m.getModel().multiply(BigDecimal.valueOf(it.tripCount()));
                totalM3 = (it.deduction() == null ? gross : gross.subtract(it.deduction())).setScale(3, java.math.RoundingMode.HALF_UP);
            }
            // 2026-12-10 (chủ dự án, tab Nhập chuyển tải): Tổng tấn (QA) = Trọng tải TT × Số chuyến − Trừ vơi (tấn) khi KL qua cân ≠ 0; KL qua cân = 0 (hoặc trống) thì = 0
            BigDecimal totalTonQa;
            if (it.weighedTon() == null || it.weighedTon().signum() == 0) {
                totalTonQa = BigDecimal.ZERO.setScale(3);
            } else if (loadTt == null || it.tripCount() == null) {
                totalTonQa = null;
            } else {
                BigDecimal gross = loadTt.multiply(BigDecimal.valueOf(it.tripCount()));
                totalTonQa = (it.deductionTon() == null ? gross : gross.subtract(it.deductionTon())).setScale(3, java.math.RoundingMode.HALF_UP);
            }
            out.add(new DeptDeriveResult(m.getModel(), qa, noQa, totalM3, totalTonQa, loadTt, tonTt,
                    List.copyOf(m.getWarnings())));
        }
        return out;
    }

    /**
     * Tab "Nhập Than SX & SPNT" (2026-12-10, chủ dự án): m3 = Mô hình × Số chuyến − Trừ vơi (m3); Tổng tấn (QA) = Số cân nếu Số cân ≠ 0,
     * không thì (Mô hình × Tỷ trọng QA, LÀM TRÒN 3 chữ số) × Số chuyến, trừ thêm Trừ vơi (tấn) nếu ≠ 0. Không có Tấn (TT) / Trọng tải TT ở tab này.
     */
    private static DeptDeriveResult thanSx(DeptDeriveItem it, ExcavationTripMetrics m, BigDecimal qa, BigDecimal noQa) {
        BigDecimal model = m.getModel();
        BigDecimal trips = it.tripCount() == null ? null : BigDecimal.valueOf(it.tripCount());
        BigDecimal totalM3 = null;
        if (model != null && trips != null) {
            BigDecimal gross = model.multiply(trips);
            totalM3 = (it.deduction() == null ? gross : gross.subtract(it.deduction())).setScale(3, java.math.RoundingMode.HALF_UP);
        }
        BigDecimal totalTon = null;
        if (it.scaleNo() != null && it.scaleNo().signum() != 0) {
            totalTon = it.scaleNo().setScale(3, java.math.RoundingMode.HALF_UP);
        } else if (model != null && qa != null && trips != null) {
            BigDecimal gross = model.multiply(qa).setScale(3, java.math.RoundingMode.HALF_UP).multiply(trips);
            BigDecimal ded = it.deductionTon();
            totalTon = (ded == null || ded.signum() == 0 ? gross : gross.subtract(ded)).setScale(3, java.math.RoundingMode.HALF_UP);
        }
        return new DeptDeriveResult(model, qa, noQa, totalM3, totalTon, null, null, List.copyOf(m.getWarnings()));
    }

    private static <T> T find(Map<String, Optional<T>> memo, String code, java.util.function.Function<String, Optional<T>> loader) {
        if (code == null || code.isBlank()) return null;
        return memo.computeIfAbsent(code.trim(), loader).orElse(null);
    }
}
