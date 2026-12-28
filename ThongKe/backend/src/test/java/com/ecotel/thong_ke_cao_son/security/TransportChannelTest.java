package com.ecotel.thong_ke_cao_son.security;

import com.ecotel.thong_ke_cao_son.model.TransportReport;
import com.ecotel.thong_ke_cao_son.repository.TransportReportRepository;
import com.ecotel.thong_ke_cao_son.repository.TransportReportTripRepository;
import org.junit.jupiter.api.Test;
import org.springframework.data.jpa.repository.Query;

import java.lang.reflect.Method;
import java.util.Arrays;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** 2026-12-28: Nhập liệu Vận tải (Thuê ngoài) — số liệu tách riêng, chưa cộng vào đâu. */
class TransportChannelTest {

    @Test
    void macDinhLaNoiBo_moKenhThiThueNgoaiRoiTraLai() {
        assertThat(TransportChannel.outsourced()).isFalse();
        try (var ignored = TransportChannel.open(true)) {
            assertThat(TransportChannel.resource()).isEqualTo("outsourced-transport-reports");
        }
        assertThat(TransportChannel.resource()).isEqualTo("transport-reports");
        assertThat(PermissionResources.ALL).contains(TransportChannel.OUTSOURCED_RESOURCE);
    }

    @Test
    void phieuTaoTrongKenhThueNgoaiMangCo() throws Exception {
        Method mark = TransportReport.class.getDeclaredMethod("markChannel");
        mark.setAccessible(true);
        TransportReport company = new TransportReport();
        mark.invoke(company);
        TransportReport external = new TransportReport();
        try (var ignored = TransportChannel.open(true)) {
            mark.invoke(external);
        }
        assertThat(company.isOutsourced()).isFalse();
        assertThat(external.isOutsourced()).isTrue();
    }

    /** Mọi truy vấn đọc chuyến / phiếu phía công ty phải lọc cờ thuê ngoài — thêm truy vấn mới mà quên là số lọt vào báo cáo. */
    @Test
    void truyVanCongTyDeuLocThueNgoai() {
        List<String> skip = List.of("findDatesWithCoalNotNetOfRock" /* đi từ production_results, vốn chỉ có nội bộ */,
                "findAllByIdWithDetails" /* theo mã đã lọc */);
        for (Class<?> repo : List.of(TransportReportRepository.class, TransportReportTripRepository.class)) {
            Arrays.stream(repo.getDeclaredMethods())
                    .filter(m -> m.isAnnotationPresent(Query.class) && !skip.contains(m.getName()))
                    .forEach(m -> assertThat(m.getAnnotation(Query.class).value()).as(m.getName()).contains("outsourced"));
        }
    }
}
