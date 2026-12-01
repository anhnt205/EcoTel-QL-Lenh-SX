package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.model.SystemSetting;
import com.ecotel.thong_ke_cao_son.repository.SystemSettingRepository;
import com.ecotel.thong_ke_cao_son.security.AppUserDetails;
import com.ecotel.thong_ke_cao_son.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.util.Collection;
import java.util.Objects;
import java.util.TreeSet;

/**
 * KHOÁ SỔ HẰNG THÁNG (2026-11-30, chủ dự án: "cho phép user chỉnh sửa, và phần hệ thống sẽ cài đặt đến ngày nào đó hàng
 * tháng thì sẽ khoá không cho chỉnh sửa nữa").
 *
 * <p>Cài đặt {@code edit_lock_day} = D (1..28). Số liệu chuyến của tháng M được thêm/sửa/xoá tới HẾT ngày D của tháng
 * M+1; từ ngày D+1 tháng M+1 trở đi tháng M bị KHOÁ. Ví dụ D = 5: số liệu tháng 11 sửa được tới hết 05/12, từ 06/12 khoá.
 * Tháng hiện tại luôn sửa được. Chưa cài đặt (trống) = không khoá gì. Áp cho mọi người dùng (kể cả quản trị) — muốn mở
 * lại thì đổi ngày khoá sổ.
 */
@Service
@RequiredArgsConstructor
public class EditLockService {

    public static final String LOCK_DAY_KEY = "edit_lock_day";
    public static final int MAX_LOCK_DAY = 28;

    private final SystemSettingRepository repository;
    /** Đồng hồ hệ thống — thay được trong test. */
    private Clock clock = Clock.systemDefaultZone();

    void setClock(Clock clock) {
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public Integer getLockDay() {
        return repository.findById(LOCK_DAY_KEY)
                .map(SystemSetting::getValue)
                .filter(v -> v != null && !v.isBlank())
                .map(v -> {
                    try {
                        return Integer.valueOf(v.trim());
                    } catch (NumberFormatException e) {
                        return null;
                    }
                })
                .orElse(null);
    }

    /** Đặt ngày khoá sổ (1..28); {@code null} = bỏ khoá sổ. */
    @Transactional
    public Integer setLockDay(Integer day) {
        if (day != null && (day < 1 || day > MAX_LOCK_DAY)) {
            throw new BadRequestException("Ngày khoá sổ phải từ 1 đến " + MAX_LOCK_DAY + " (hoặc để trống để không khoá).");
        }
        SystemSetting s = repository.findById(LOCK_DAY_KEY).orElseGet(() -> {
            SystemSetting n = new SystemSetting();
            n.setKey(LOCK_DAY_KEY);
            return n;
        });
        s.setValue(day == null ? null : String.valueOf(day));
        s.setUpdatedAt(LocalDateTime.now(clock));
        AppUserDetails user = SecurityUtils.currentUser();
        s.setUpdatedBy(user != null ? (user.getFullName() != null ? user.getFullName() : user.getUsername()) : null);
        repository.save(s);
        return day;
    }

    /** Ngày cuối cùng còn sửa được số liệu của tháng chứa {@code reportDate}; null = không khoá. */
    public LocalDate lastEditableDate(LocalDate reportDate, Integer lockDay) {
        if (lockDay == null || reportDate == null) return null;
        YearMonth next = YearMonth.from(reportDate).plusMonths(1);
        return next.atDay(Math.min(lockDay, next.lengthOfMonth()));
    }

    public boolean isLocked(LocalDate reportDate) {
        LocalDate last = lastEditableDate(reportDate, getLockDay());
        return last != null && LocalDate.now(clock).isAfter(last);
    }

    /** Ném lỗi rõ ràng nếu BẤT KỲ ngày nào thuộc tháng đã khoá sổ. Ngày null bỏ qua. */
    public void assertEditable(Collection<LocalDate> reportDates) {
        Integer lockDay = getLockDay();
        if (lockDay == null || reportDates == null) return;
        LocalDate today = LocalDate.now(clock);
        TreeSet<YearMonth> locked = new TreeSet<>();
        for (LocalDate d : reportDates) {
            if (d == null) continue;
            LocalDate last = lastEditableDate(d, lockDay);
            if (today.isAfter(last)) locked.add(YearMonth.from(d));
        }
        if (!locked.isEmpty()) {
            YearMonth m = locked.first();
            throw new BadRequestException("Số liệu tháng " + m.getMonthValue() + "/" + m.getYear()
                    + " đã KHOÁ SỔ (chỉ sửa được tới hết ngày " + lastEditableDate(m.atDay(1), lockDay)
                    .format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy"))
                    + ") — không thêm/sửa/xoá được. Liên hệ quản trị nếu cần đổi ngày khoá sổ.");
        }
    }

    public void assertEditable(LocalDate... reportDates) {
        assertEditable(java.util.Arrays.stream(reportDates).filter(Objects::nonNull).toList());
    }
}
