package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.response.TransportReportResponse;
import com.ecotel.thong_ke_cao_son.dto.response.TransportReportTripResponse;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** 2026-12-22, chủ dự án: dòng DaXit.NK chỉ hiện ở bảng Thống kê sản lượng (sau trừ đá), không hiện ở Nhập liệu / Đối chiếu. */
class TransportReportHideRockRowsTest {

    private static TransportReportTripResponse trip(long id, String code) {
        return TransportReportTripResponse.builder().id(id).cargoTypeCode(code).build();
    }

    @Test
    void nhapLieuBoDongDaXitGiuChuyenKhac() {
        TransportReportResponse resp = TransportReportResponse.builder()
                .trips(new ArrayList<>(List.of(trip(1, "NKSXLĐ"), trip(2, " daxit.nk "), trip(3, null))))
                .build();

        TransportReportService.hideRockRows(resp);

        assertThat(resp.getTrips()).extracting(TransportReportTripResponse::getId).containsExactly(1L, 3L);
    }
}
