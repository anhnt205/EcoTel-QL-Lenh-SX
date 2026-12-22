package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.ExcavationFuelRequest;
import com.ecotel.thong_ke_cao_son.model.ExcavationReport;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** 2026-12-22: Chỉnh sửa 300 dòng không đổi số mà người nhập thành admin — dòng y nguyên phải được bỏ qua khi lưu. */
class ExcavationFuelSameValuesTest {

    private static ExcavationReport report(Double b, Double g, Double e) {
        ExcavationReport r = new ExcavationReport();
        r.setFuelBeginning(b);
        r.setFuelReceived(g);
        r.setFuelEnding(e);
        return r;
    }

    private static ExcavationFuelRequest item(Double b, Double g, Double e) {
        ExcavationFuelRequest it = new ExcavationFuelRequest();
        it.setFuelBeginning(b);
        it.setFuelReceived(g);
        it.setFuelEnding(e);
        return it;
    }

    @Test
    void yNguyenLaGiongNhau() {
        assertThat(ExcavationReportService.sameFuelValues(report(600.0, null, 350.0), item(600.0, null, 350.0))).isTrue();
        assertThat(ExcavationReportService.sameFuelValues(report(600.0, null, 350.0), item(600.00, null, 350.0))).isTrue();
    }

    @Test
    void doiMotSoHoacTrongLaKhac() {
        assertThat(ExcavationReportService.sameFuelValues(report(600.0, null, 350.0), item(600.0, 10.0, 350.0))).isFalse();
        assertThat(ExcavationReportService.sameFuelValues(report(600.0, null, 350.0), item(600.0, null, 351.0))).isFalse();
        assertThat(ExcavationReportService.sameFuelValues(report(null, null, null), item(0.0, null, null))).isFalse();
    }
}
