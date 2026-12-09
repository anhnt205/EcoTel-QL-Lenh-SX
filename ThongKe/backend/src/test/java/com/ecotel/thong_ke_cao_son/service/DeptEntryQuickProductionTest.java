package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.response.DeptQuickProductionResponse;
import com.ecotel.thong_ke_cao_son.repository.DeptEntryGridRepository;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;

/** Tab "Sản lượng" của Sàng tuyển tiêu thụ: ánh xạ một dòng nhập (cột JSON) sang dòng số liệu của giao diện. */
class DeptEntryQuickProductionTest {

    @Test
    void mapsDataColumnsToQuickRow() {
        String json = "{\"entryType\":\"Nhập chuyển tải\",\"excavator\":\"V12.\",\"excavatorDept\":\"QLTBi_MX\",\"vehicleDept\":\"PXVT1\","
                + "\"vehicleNo\":\"STTT-1\",\"vehicleType\":\"Xe 40T\",\"cargoType\":\"Than A\",\"fromPoint\":\"ĐB Sàng 2B\",\"toPoint\":\"Tuyến KC\","
                + "\"tripCount\":\"3\",\"totalM3\":\"10.5\",\"totalTonQa\":\"1303.05\",\"tonTt\":\"\"}";
        DeptQuickProductionResponse.Row r = DeptEntryService.toQuickRow(new DeptEntryGridRepository.QuickRaw(7L, LocalDate.of(2026, 12, 1), 2, json));
        assertThat(r.tripId()).isEqualTo(7L);
        assertThat(r.shift()).isEqualTo("2");
        assertThat(r.entryType()).isEqualTo("Nhập chuyển tải");
        assertThat(r.deviceManager()).isEqualTo("QLTBi_MX"); // ĐVQL máy
        assertThat(r.pxvt()).isEqualTo("PXVT1"); // ĐVQL xe
        assertThat(r.vehicleCode()).isEqualTo("STTT-1");
        assertThat(r.fromPoint()).isEqualTo("ĐB Sàng 2B");
        assertThat(r.toPoint()).isEqualTo("Tuyến KC");
        assertThat(r.trips()).isEqualByComparingTo("3");
        assertThat(r.tonQa()).isEqualByComparingTo(new BigDecimal("1303.05"));
        assertThat(r.tonTt()).isNull(); // chuỗi rỗng → không có số
    }

    @Test
    void missingOrBadValuesBecomeNull() {
        DeptQuickProductionResponse.Row r = DeptEntryService.toQuickRow(new DeptEntryGridRepository.QuickRaw(1L, LocalDate.of(2026, 12, 1), null, "{\"totalTonQa\":\"abc\"}"));
        assertThat(r.shift()).isNull();
        assertThat(r.tonQa()).isNull();
        assertThat(r.excavator()).isNull();
        assertThat(DeptEntryService.toQuickRow(new DeptEntryGridRepository.QuickRaw(2L, LocalDate.of(2026, 12, 1), 1, null)).tonQa()).isNull();
    }
}
