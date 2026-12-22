package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.ExcavationFuelRequest;
import com.ecotel.thong_ke_cao_son.model.Device;
import com.ecotel.thong_ke_cao_son.model.ExcavationReport;
import com.ecotel.thong_ke_cao_son.model.Shift;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Chỉnh sửa báo nhiên liệu Khai thác (2026-12-22, chủ dự án: "giờ tôi muốn sửa máy xúc thì sao, bạn để mở ra cho tôi sửa"): đổi Ngày / Ca /
 * Máy xúc thì nhiên liệu chuyển khỏi phiếu cũ — {@link ExcavationReportService#sameFuelKey} quyết định có phải "đổi khoá" không.
 */
class ExcavationFuelMoveKeyTest {

    private static ExcavationReport report(long shiftId, long excavatorId) {
        ExcavationReport r = new ExcavationReport();
        r.setReportDate(LocalDate.of(2026, 12, 22));
        Shift s = new Shift();
        s.setId(shiftId);
        r.setShift(s);
        Device d = new Device();
        d.setId(excavatorId);
        r.setExcavatorDevice(d);
        return r;
    }

    private static ExcavationFuelRequest item(long shiftId, long excavatorId) {
        ExcavationFuelRequest it = new ExcavationFuelRequest();
        it.setReportDate(LocalDate.of(2026, 12, 22));
        it.setShiftId(shiftId);
        it.setExcavatorDeviceId(excavatorId);
        return it;
    }

    @Test
    void chiSuaSoNhienLieuThiKhongChuyenPhieu() {
        assertThat(ExcavationReportService.sameFuelKey(report(3, 12), item(3, 12))).isTrue();
    }

    @Test
    void doiMayXucHoacCaThiLaDoiKhoa() {
        assertThat(ExcavationReportService.sameFuelKey(report(3, 12), item(3, 29))).isFalse();
        assertThat(ExcavationReportService.sameFuelKey(report(3, 12), item(2, 12))).isFalse();
    }
}
