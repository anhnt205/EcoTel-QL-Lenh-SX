package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.model.SystemSetting;
import com.ecotel.thong_ke_cao_son.repository.SystemSettingRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** Khoá sổ hằng tháng (2026-11-30): tháng M sửa được tới HẾT ngày D tháng M+1; trống = không khoá. */
@ExtendWith(MockitoExtension.class)
class EditLockServiceTest {

    @Mock private SystemSettingRepository repository;

    private EditLockService service(String lockDay, LocalDate today) {
        if (lockDay != null) {
            when(repository.findById(EditLockService.LOCK_DAY_KEY))
                    .thenReturn(Optional.of(new SystemSetting(EditLockService.LOCK_DAY_KEY, lockDay, null, null)));
        } else {
            when(repository.findById(EditLockService.LOCK_DAY_KEY)).thenReturn(Optional.empty());
        }
        EditLockService s = new EditLockService(repository);
        s.setClock(Clock.fixed(today.atStartOfDay(ZoneId.systemDefault()).toInstant(), ZoneId.systemDefault()));
        return s;
    }

    @Test
    @DisplayName("Chưa cài đặt -> không khoá gì, kể cả số liệu rất cũ")
    void noSettingNoLock() {
        EditLockService s = service(null, LocalDate.of(2026, 12, 20));
        assertThatCode(() -> s.assertEditable(LocalDate.of(2025, 1, 1))).doesNotThrowAnyException();
    }

    @Test
    @DisplayName("D=5: tháng 11 sửa được tới HẾT 05/12, từ 06/12 bị khoá; tháng hiện tại luôn sửa được")
    void lockAfterDayOfNextMonth() {
        LocalDate nov = LocalDate.of(2026, 11, 15);
        assertThatCode(() -> service("5", LocalDate.of(2026, 12, 5)).assertEditable(nov)).doesNotThrowAnyException();
        assertThatThrownBy(() -> service("5", LocalDate.of(2026, 12, 6)).assertEditable(nov))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("11/2026")
                .hasMessageContaining("05/12/2026");
        assertThatCode(() -> service("5", LocalDate.of(2026, 12, 6)).assertEditable(LocalDate.of(2026, 12, 1)))
                .doesNotThrowAnyException();
    }

    @Test
    @DisplayName("Nhiều ngày, chỉ cần một ngày thuộc tháng đã khoá là chặn; ngày null bỏ qua")
    void anyLockedDateBlocks() {
        EditLockService s = service("5", LocalDate.of(2026, 12, 10));
        assertThatThrownBy(() -> s.assertEditable(LocalDate.of(2026, 12, 3), null, LocalDate.of(2026, 10, 31)))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("10/2026");
    }

    @Test
    @DisplayName("Đặt ngày ngoài 1..28 -> từ chối; đặt trống -> bỏ khoá")
    void setLockDayValidates() {
        EditLockService s = new EditLockService(repository);
        assertThatThrownBy(() -> s.setLockDay(29)).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> s.setLockDay(0)).isInstanceOf(BadRequestException.class);
        verify(repository, never()).save(any());

        when(repository.findById(EditLockService.LOCK_DAY_KEY)).thenReturn(Optional.empty());
        assertThat(s.setLockDay(null)).isNull();
        verify(repository).save(argThat(x -> x.getValue() == null));
    }
}
