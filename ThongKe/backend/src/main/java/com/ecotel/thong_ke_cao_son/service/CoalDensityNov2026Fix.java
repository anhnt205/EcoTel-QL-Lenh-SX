package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.SurveyStandardRequest;
import com.ecotel.thong_ke_cao_son.model.SurveyStandard;
import com.ecotel.thong_ke_cao_son.repository.SurveyStandardRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.BeanUtils;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Map;

/**
 * CHẠY MỘT LẦN (2026-12-28, chủ dự án: "ghi thể trọng đi … ghi vào danh mục như logic phần mềm, không sửa thẳng vào bảng" → "ghi khi deploy"):
 * 13 ô Thể trọng than (TĐ) tháng 11/2026 ở STD (Đất SX/Than SX) đang giữ số làm tròn 3 chữ số, bảng tính nhập đủ số lẻ. Ghi qua đúng hàm Lưu của
 * danh mục ({@link SurveyStandardService#update}) nên có kiểm tra và tự tính lại sản lượng như sửa trên màn hình. Chỉ sửa ô CÒN ĐÚNG giá trị cũ
 * — chạy lại không đổi gì. Gỡ lớp này sau khi đã ghi.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class CoalDensityNov2026Fix {

    /** khoá → {số đang lưu, số trong sheet "STD(Dat+thanSX)"} */
    static final Map<String, String[]> VALUES = Map.ofEntries(
            v("11._-90_P28._CS", "1.555", "1.5545"),
            v("13-1._-120_HT4._CS", "1.569", "1.568853"),
            v("13-1._-120_P24._CS", "1.569", "1.568853"),
            v("13-1._-135_P28._CS", "1.569", "1.568853"),
            v("13-1._-150_P25._CS", "1.569", "1.568853"),
            v("13-1._-165_HT4._CS", "1.569", "1.5689"),
            v("13-1._-165_P28._CS", "1.569", "1.568853"),
            v("13-1._-30_HT4._CS", "1.569", "1.5688"),
            v("13-1._-75_P21._CS", "1.569", "1.568853"),
            v("13-1._-75_P23._CS", "1.569", "1.568853"),
            v("13-1._-90_P24._CS", "1.569", "1.568853"),
            v("13-1._30_P12._CS", "1.569", "1.5685"),
            v("13-1._45_P12._CS", "1.569", "1.5685"));

    private static Map.Entry<String, String[]> v(String key, String old, String sheet) {
        return Map.entry(key, new String[] {old, sheet});
    }

    private final SurveyStandardRepository repository;
    private final SurveyStandardService service;

    @EventListener(ApplicationReadyEvent.class)
    public void onReady() {
        int done = 0;
        for (Map.Entry<String, String[]> e : VALUES.entrySet()) {
            try {
                SurveyStandard s = repository
                        .findEffective(SurveyStandard.CatalogType.DAT_SX_THAN_SX, e.getKey(), LocalDate.of(2026, 11, 1))
                        .orElse(null);
                if (s == null || s.getCoalBulkDensity() == null
                        || s.getCoalBulkDensity().compareTo(new BigDecimal(e.getValue()[0])) != 0) {
                    continue;
                }
                SurveyStandardRequest request = new SurveyStandardRequest();
                BeanUtils.copyProperties(s, request);
                request.setCoalBulkDensity(new BigDecimal(e.getValue()[1]));
                service.update(s.getId(), request);
                done++;
            } catch (Exception ex) {
                log.error("Ghi Thể trọng than tháng 11 cho khoá {} thất bại", e.getKey(), ex);
            }
        }
        if (done > 0) log.info("Ghi Thể trọng than tháng 11/2026 theo bảng tính: {} ô", done);
    }
}
