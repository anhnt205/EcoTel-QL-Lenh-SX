package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.enums.DeviceGroup;
import com.ecotel.thong_ke_cao_son.model.Device;
import com.ecotel.thong_ke_cao_son.model.SystemSetting;
import com.ecotel.thong_ke_cao_son.model.VehicleRankPeriod;
import com.ecotel.thong_ke_cao_son.repository.DeviceRepository;
import com.ecotel.thong_ke_cao_son.repository.SystemSettingRepository;
import com.ecotel.thong_ke_cao_son.repository.VehicleRankPeriodRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

/**
 * CHÉP MỘT LẦN Hạng xe đang lưu trên màn Xe sang danh mục Hạng xe theo thời gian cho cả năm 2026 (chủ dự án 2026-12-24: "tạm thời bạn copy
 * hạng xe đã nhập ấy để thời gian năm 2026 nhé, user sẽ chỉnh chi tiết với những xe cần sửa sau"): mỗi xe có hạng → một dòng Thời gian
 * chung = Thời gian riêng = 01/01/2026 – 31/12/2026. Xe đã có dòng chạm năm 2026 thì bỏ qua. Đánh dấu đã chạy trong {@code system_settings}
 * nên user xoá/sửa các dòng này thì lần khởi động sau KHÔNG chép lại. Hạng chép sang đúng bằng hạng trên xe → kết quả sản lượng/nhiên
 * liệu không đổi, không cần tính lại. Lỗi không làm hỏng khởi động.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class VehicleRankPeriodSeed {

    static final String DONE_KEY = "seed.vehicle-rank-periods.2026";
    static final LocalDate FROM = LocalDate.of(2026, 1, 1);
    static final LocalDate TO = LocalDate.of(2026, 12, 31);
    static final String NOTE = "Chép từ Hạng xe trên màn Xe";

    private final SystemSettingRepository settings;
    private final DeviceRepository deviceRepository;
    private final VehicleRankPeriodRepository repository;

    @EventListener(ApplicationReadyEvent.class)
    @Transactional
    public void onReady() {
        try {
            if (settings.existsById(DONE_KEY)) return;
            int n = seed();
            settings.save(new SystemSetting(DONE_KEY, String.valueOf(n), LocalDateTime.now(), "system"));
            log.info("Chép Hạng xe trên màn Xe sang danh mục Hạng xe theo thời gian (năm 2026): {} xe", n);
        } catch (Exception e) {
            log.error("Chép Hạng xe sang danh mục Hạng xe theo thời gian thất bại", e);
        }
    }

    /** @return số xe đã chép */
    int seed() {
        int n = 0;
        for (Device d : deviceRepository.findAll()) {
            if (d.getVehicleRank() == null || d.getCategory() == null || d.getCategory().getGroup() != DeviceGroup.XE) continue;
            if (!repository.findOverlapping(d.getId(), FROM, TO, List.of(-1L)).isEmpty()) continue;
            VehicleRankPeriod p = new VehicleRankPeriod();
            p.setGroupFrom(FROM);
            p.setGroupTo(TO);
            p.setDevice(d);
            p.setVehicleRank(d.getVehicleRank());
            p.setEffectiveFrom(FROM);
            p.setEffectiveTo(TO);
            p.setNote(NOTE);
            repository.save(p);
            n++;
        }
        return n;
    }
}
