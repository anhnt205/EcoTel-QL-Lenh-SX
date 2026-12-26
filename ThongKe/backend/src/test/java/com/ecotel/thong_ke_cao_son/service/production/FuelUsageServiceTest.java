package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.exception.ForbiddenException;
import com.ecotel.thong_ke_cao_son.repository.ExcavationReportRepository;
import com.ecotel.thong_ke_cao_son.repository.TransportReportRepository;
import com.ecotel.thong_ke_cao_son.security.AppUserDetails;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class FuelUsageServiceTest {

    private static final LocalDate D = LocalDate.of(2026, 12, 20);
    private final TransportReportRepository vt = mock(TransportReportRepository.class);
    private final ExcavationReportRepository kt = mock(ExcavationReportRepository.class);
    private final FuelUsageService service = new FuelUsageService(vt, kt);

    private static FuelUsageService.FuelReport report(String code, Double b, Double r, Double e) {
        return new FuelUsageService.FuelReport() {
            public LocalDate getReportDate() { return D; }
            public Integer getShift() { return 2; }
            public String getCode() { return code; }
            public Double getBeginning() { return b; }
            public Double getReceived() { return r; }
            public Double getEnding() { return e; }
        };
    }

    private static void login(boolean full) {
        AppUserDetails u = AppUserDetails.builder().userId("1").username("t").app("test").fullDataScope(full).ownUnitView(!full)
                .departmentId(5L).permissions(Map.of()).dataScopes(Map.of()).build();
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(u, null, List.of()));
    }

    @AfterEach
    void clear() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void returnsTruckAndExcavatorReportsAndKeepsMissingFiguresNull() {
        login(true);
        when(vt.findFuelReports(D, D)).thenReturn(List.of(report("912", 500d, 300d, 420d)));
        when(kt.findFuelReports(D, D)).thenReturn(List.of(report("P17.", 900d, null, null)));
        var rows = service.usage(D, D).rows();
        assertThat(rows).containsExactly(
                new FuelUsageService.Row("VT", "2026-12-20", "2", "912", 500d, 300d, 420d),
                new FuelUsageService.Row("KT", "2026-12-20", "2", "P17.", 900d, null, null));
    }

    @Test
    void rejectsLongRangesAndUnitScopedUsers() {
        login(true);
        assertThatThrownBy(() -> service.usage(D.minusDays(200), D)).isInstanceOf(BadRequestException.class);
        login(false);
        assertThatThrownBy(() -> service.usage(D, D)).isInstanceOf(ForbiddenException.class);
    }
}
