package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.model.*;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** 2026-12-27, chủ dự án: "sử dụng cột 5a, 4a" — CLH (5a)/(4a) thực tế của chuyến = mẫu của chủng loại hàng, đổi PA / PCMB theo chuyến. */
class ProductionReportClhActualTest {

    private static TransportReportTrip trip(String cargoCode, String m5, String m4, String pointCode, String seamCode) {
        CargoType ct = new CargoType();
        ct.setCode(cargoCode);
        ct.setName(cargoCode);
        ClhMau5a a5 = new ClhMau5a();
        a5.setName(m5);
        ClhMau4a a4 = new ClhMau4a();
        a4.setName(m4);
        ct.setClhMau5a(a5);
        ct.setClhMau4a(a4);
        TransportReportTrip t = new TransportReportTrip();
        t.setCargoType(ct);
        ReceivingPoint p = new ReceivingPoint();
        p.setCode(pointCode);
        p.setName(pointCode);
        if (seamCode != null) {
            SeamGroup g = new SeamGroup();
            g.setCode(seamCode);
            g.setName(seamCode);
            p.setSeamGroup(g);
        }
        t.setLoadingPoint(p);
        return t;
    }

    @Test
    void khongDoiThiGiuMau() {
        assertThat(ProductionReportService.clhActual(trip("Nomin.", "DatSX", "Dat HSB", "11.ĐCS", null)))
                .containsExactly("DatSX", "Dat HSB");
    }

    @Test
    void noiNhanTaiDuoiPaThiPaPa() {
        assertThat(ProductionReportService.clhActual(trip("Nomin.", "DatSX", "Dat HSB", "11.ĐCS.PA", null)))
                .containsExactly("PA", "PA");
        assertThat(ProductionReportService.clhActual(trip("D.UOT", "DatSX", "D.uot", "11.ĐCS.PA", null)))
                .containsExactly("PA", "PA");
    }

    @Test
    void datCnCoPcmbThiPcmbPcmb() {
        assertThat(ProductionReportService.clhActual(trip("Nomin.CN", "DatCN", "Dat.CN", "11.ĐCS", "11.PA.PCMB.S+90")))
                .containsExactly("PCMB", "PCMB");
        assertThat(ProductionReportService.clhActual(trip("B.TRON.CN", "DatCN", "Bun CN", "11.ĐCS", "12.(bù lún )PCMB")))
                .containsExactly("PCMB", "PCMB");
    }

    @Test
    void paChiApDungChoDatSxVaPcmbChiChoDatCn() {
        // mẫu DatCN nhưng nơi nhận tải .PA, không PCMB → giữ mẫu
        assertThat(ProductionReportService.clhActual(trip("Nomin.CN", "DatCN", "Dat.CN", "11.ĐCS.PA", null)))
                .containsExactly("DatCN", "Dat.CN");
        // mẫu DatSX có PCMB ở nhóm vỉa nhưng không .PA → giữ mẫu
        assertThat(ProductionReportService.clhActual(trip("Nomin.", "DatSX", "Dat HSB", "11.ĐCS", "11.PA.PCMB.S+90")))
                .containsExactly("DatSX", "Dat HSB");
    }

    @Test
    void khongCoChuyenHoacMauThiTraNull() {
        assertThat(ProductionReportService.clhActual(null)).containsExactly(null, null);
    }
}
