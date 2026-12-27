package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.SurveyStandardRequest;
import com.ecotel.thong_ke_cao_son.model.SurveyStandard;
import com.ecotel.thong_ke_cao_son.repository.SurveyStandardRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class CoalDensityNov2026FixTest {

    private static SurveyStandard row(long id, String density) {
        SurveyStandard s = new SurveyStandard();
        s.setId(id);
        s.setCatalogType(SurveyStandard.CatalogType.DAT_SX_THAN_SX);
        s.setSeamGroupExcavatorKey("13-1._45_P12._CS");
        s.setEffectiveFrom(LocalDate.of(2026, 11, 1));
        s.setEffectiveTo(LocalDate.of(2026, 11, 30));
        s.setCoalM3(new BigDecimal("1664"));
        s.setCoalBulkDensity(new BigDecimal(density));
        s.setEarthTkm(new BigDecimal("171644"));
        return s;
    }

    @Test
    @DisplayName("Chỉ ghi ô còn giá trị cũ, qua hàm Lưu của danh mục, giữ nguyên các ô khác")
    void updatesOnlyOldValues() {
        SurveyStandardRepository repository = mock(SurveyStandardRepository.class);
        SurveyStandardService service = mock(SurveyStandardService.class);
        when(repository.findEffective(any(), anyString(), any())).thenReturn(Optional.empty());
        when(repository.findEffective(SurveyStandard.CatalogType.DAT_SX_THAN_SX, "13-1._45_P12._CS", LocalDate.of(2026, 11, 1)))
                .thenReturn(Optional.of(row(7L, "1.569000")));
        when(repository.findEffective(SurveyStandard.CatalogType.DAT_SX_THAN_SX, "13-1._30_P12._CS", LocalDate.of(2026, 11, 1)))
                .thenReturn(Optional.of(row(8L, "1.600000"))); // người dùng đã sửa tay → giữ

        new CoalDensityNov2026Fix(repository, service).onReady();

        ArgumentCaptor<SurveyStandardRequest> request = ArgumentCaptor.forClass(SurveyStandardRequest.class);
        verify(service, times(1)).update(org.mockito.ArgumentMatchers.eq(7L), request.capture());
        assertThat(request.getValue().getCoalBulkDensity()).isEqualByComparingTo("1.5685");
        assertThat(request.getValue().getCoalM3()).isEqualByComparingTo("1664");
        assertThat(request.getValue().getEarthTkm()).isEqualByComparingTo("171644");
        assertThat(request.getValue().getEffectiveTo()).isEqualTo(LocalDate.of(2026, 11, 30));
        assertThat(CoalDensityNov2026Fix.VALUES).hasSize(13);
    }
}
