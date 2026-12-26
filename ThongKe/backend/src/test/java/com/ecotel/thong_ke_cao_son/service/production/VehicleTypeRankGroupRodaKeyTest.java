package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.enums.LoadLevelType;
import com.ecotel.thong_ke_cao_son.model.Device;
import com.ecotel.thong_ke_cao_son.model.LoadLevel;
import com.ecotel.thong_ke_cao_son.model.TransportReportTrip;
import com.ecotel.thong_ke_cao_son.model.VehicleRank;
import com.ecotel.thong_ke_cao_son.model.VehicleRankGroup;
import com.ecotel.thong_ke_cao_son.model.VehicleType;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** Khoá "Chủng loại xe + Nhóm hạng xe (Roda)" — biểu Thanh toán sản lượng lọc theo khoá này (2026-12-27). */
class VehicleTypeRankGroupRodaKeyTest {

    private static Device vehicle(String typeCode) {
        Device d = new Device();
        VehicleType t = new VehicleType();
        t.setCode(typeCode);
        d.setVehicleType(t);
        return d;
    }

    private static VehicleRank rank(String groupCode) {
        VehicleRankGroup g = new VehicleRankGroup();
        g.setCode(groupCode);
        VehicleRank r = new VehicleRank();
        r.setVehicleRankGroup(g);
        return r;
    }

    private static TransportReportTrip trip(LoadLevelType type) {
        TransportReportTrip t = new TransportReportTrip();
        t.setLoadLevel(new LoadLevel(type, null));
        return t;
    }

    @Test
    void chuyenDuTaiKhongCoDuoiRoda() {
        assertThat(ProductionReportService.vehicleTypeRankGroupRodaKeyOf(vehicle("CAT777E"), rank("C"), trip(LoadLevelType.FULL_LOAD)))
                .isEqualTo("CAT777E_C");
    }

    @Test
    void chuyenRodaCoDuoiRoda() {
        assertThat(ProductionReportService.vehicleTypeRankGroupRodaKeyOf(vehicle("CAT777E"), rank("C"), trip(LoadLevelType.RODA_2_3)))
                .isEqualTo("CAT777E_C_Roda");
    }

    @Test
    void thieuChungLoaiXeThiRong() {
        assertThat(ProductionReportService.vehicleTypeRankGroupRodaKeyOf(new Device(), rank("C"), trip(LoadLevelType.RODA_2_3))).isNull();
    }
}
