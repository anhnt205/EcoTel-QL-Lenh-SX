package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.FuelNormFactorRequest;
import com.ecotel.thong_ke_cao_son.enums.FuelBsnlType;
import com.ecotel.thong_ke_cao_son.enums.FuelNormFactorKind;
import com.ecotel.thong_ke_cao_son.model.FuelNormFactor;
import com.ecotel.thong_ke_cao_son.repository.FuelNormFactorRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * CHẠY MỘT LẦN (2026-12-28, chủ dự án: "tạm thời như Excel đi, mai tôi sẽ báo lại"): BSNL SC, BD của xe CAT777 (không D/E) lấy 1,5% như bảng
 * tính (công thức BK cắt 7 ký tự thành "CAT777." nên rơi vào mức 1,5%). Chuyển CAT777 từ dòng 0,5% sang dòng 1,5% trong Hệ số BSNL, qua đúng
 * hàm Lưu của danh mục. CHƯA CHỐT — muốn trả lại thì đổi trên màn Hệ số BSNL. Gỡ lớp này sau khi đã ghi.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class ScBdCat777TempFix {

    static final String VEHICLE = "CAT777";

    private final FuelNormFactorRepository repository;
    private final FuelNormFactorService service;

    @EventListener(ApplicationReadyEvent.class)
    public void onReady() {
        try {
            List<FuelNormFactor> rows = repository.findByKind(FuelNormFactorKind.BSNL).stream()
                    .filter(r -> r.getBsnlType() == FuelBsnlType.MAINTENANCE).toList();
            for (FuelNormFactor low : rows) {
                if (!is(low, "0.005") || !codes(low).contains(VEHICLE)) continue;
                FuelNormFactor high = rows.stream()
                        .filter(r -> is(r, "0.015") && r.getEffectiveFrom().equals(low.getEffectiveFrom())
                                && r.getEffectiveTo().equals(low.getEffectiveTo()))
                        .findFirst().orElse(null);
                if (high == null) continue;
                // thêm vào dòng 1,5% trước: nếu bước sau lỗi thì CAT777 vẫn còn mức cũ, không rơi vào "không có mức"
                if (!codes(high).contains(VEHICLE)) {
                    List<String> added = codes(high);
                    added.add(VEHICLE);
                    save(high, added);
                }
                List<String> removed = codes(low);
                removed.removeIf(VEHICLE::equals);
                save(low, removed);
                log.info("BSNL SC, BD: chuyển {} từ mức 0,5% sang 1,5% (tạm theo bảng tính)", VEHICLE);
            }
        } catch (Exception e) {
            log.error("Chuyển mức BSNL SC, BD của {} thất bại", VEHICLE, e);
        }
    }

    private void save(FuelNormFactor row, List<String> vehicles) {
        FuelNormFactorRequest request = new FuelNormFactorRequest();
        request.setPeriod(CoalCoefficientService.format(YearMonth.from(row.getEffectiveFrom())) + " - "
                + CoalCoefficientService.format(YearMonth.from(row.getEffectiveTo())));
        request.setBsnlType(row.getBsnlType().getLabel());
        request.setVehicleType(String.join(", ", vehicles));
        request.setVehicleCode(row.getVehicleCode());
        request.setCargo(row.getCargo());
        request.setPriority(row.getPriority());
        request.setRoundDigits(row.getRoundDigits());
        request.setFactor(row.getFactor());
        request.setNote(row.getNote());
        service.update(FuelNormFactorKind.BSNL, row.getId(), request);
    }

    private static boolean is(FuelNormFactor row, String factor) {
        return row.getFactor() != null && row.getFactor().compareTo(new BigDecimal(factor)) == 0;
    }

    private static List<String> codes(FuelNormFactor row) {
        String text = row.getVehicleType() == null ? "" : row.getVehicleType();
        return new ArrayList<>(Arrays.stream(text.split("[,;]")).map(String::trim).filter(s -> !s.isEmpty()).toList());
    }
}
