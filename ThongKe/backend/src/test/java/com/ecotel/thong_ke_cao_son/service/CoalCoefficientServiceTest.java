package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.CoalCoefficientRequest;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.model.CoalCoefficient;
import com.ecotel.thong_ke_cao_son.repository.CoalCoefficientRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;

/**
 * Hệ số nhân tính tấn của than sản xuất = Hệ số KCS ÷ Hệ số Than TKE trừ đá của dòng có khoảng
 * thời gian chứa tháng sản xuất (bảng tính gốc: 190.993,45 ÷ 190.935,02 = 1,00031 — ô {@code $AM$3}).
 */
@ExtendWith(MockitoExtension.class)
class CoalCoefficientServiceTest {

    @Mock private CoalCoefficientRepository repository;

    private static CoalCoefficient row(String tke, String kcs) {
        CoalCoefficient c = new CoalCoefficient();
        c.setEffectiveFrom(LocalDate.of(2026, 9, 1));
        c.setEffectiveTo(LocalDate.of(2026, 12, 1));
        c.setThanTkeTruDa(new BigDecimal(tke));
        c.setKcs(new BigDecimal(kcs));
        return c;
    }

    private void stubLookup(Optional<CoalCoefficient> result) {
        when(repository.findFirstByTypeAndEffectiveFromLessThanEqualAndEffectiveToGreaterThanEqualOrderByEffectiveFromDesc(
                any(), any(), any())).thenReturn(result);
    }

    @Test
    @DisplayName("Hệ số than nhập kho = Nhập kho thực tế ÷ Sau trừ đá TỰ LẤY từ kết quả NKSXLĐ cùng loại khu vực xúc (KC không tính vào loại 1) ≈ 1,00031")
    void kcsOverTke() {
        stubLookup(Optional.of(row("0", "190993.45"))); // số sau trừ đá nhập tay bị bỏ qua (2026-12-24)
        when(repository.sumAfterRockTon(any(), any(), any())).thenReturn(List.of(
                new Object[] {"CS", "CS", new BigDecimal("190000")}, new Object[] {null, "CS", new BigDecimal("935.02")},
                new Object[] {"KC", "KC1", new BigDecimal("50000")}));

        BigDecimal m = new CoalCoefficientService(repository).tonMultiplier(YearMonth.of(2026, 10));

        // Bảng tính hiển thị đã làm tròn 1,00031; phép chia thật cho 1,000306.
        assertThat(m).isCloseTo(new BigDecimal("1.00031"), org.assertj.core.data.Offset.offset(new BigDecimal("0.00001")));
        assertThat(m).isGreaterThan(BigDecimal.ONE);
    }

    @Test
    @DisplayName("tháng không thuộc dòng nào → hệ số = 1 (giữ nguyên số tấn)")
    void missingMonthIsOne() {
        stubLookup(Optional.empty());

        assertThat(new CoalCoefficientService(repository).tonMultiplier(YearMonth.of(2027, 3)))
                .isEqualByComparingTo("1");
    }

    @Test
    @DisplayName("Sau trừ đá làm tròn 1 chữ số thập phân (2026-12-24): T11 101.288,088621 → 101.288,1; hệ số = 101.373,83 ÷ 101.288,1")
    void afterRockRoundedToOneDecimal() {
        stubLookup(Optional.of(row("0", "101373.83")));
        when(repository.sumAfterRockTon(any(), any(), any())).thenReturn(List.<Object[]>of(new Object[] {"CS", "CS", new BigDecimal("101288.088621")}));
        CoalCoefficientService svc = new CoalCoefficientService(repository);

        assertThat(svc.afterRockTon(row("0", "101373.83"), null, null, null)).isEqualByComparingTo("101288.1");
        assertThat(svc.tonMultiplier(YearMonth.of(2026, 10))).isEqualByComparingTo(
                new BigDecimal("101373.83").divide(new BigDecimal("101288.1"), 10, java.math.RoundingMode.HALF_UP));
    }

    @Test
    @DisplayName("chưa có kết quả sản lượng nào (sau trừ đá trống) → hệ số = 1, không chia cho 0")
    void noAfterRockIsOne() {
        stubLookup(Optional.of(row("0", "190993.45")));
        when(repository.sumAfterRockTon(any(), any(), any())).thenReturn(List.of());

        assertThat(new CoalCoefficientService(repository).tonMultiplier(YearMonth.of(2026, 9))).isEqualByComparingTo("1");
    }

    @Test
    @DisplayName("lượt tính tháng 10: phần tháng 10 lấy tổng các chuyến đang tính, tháng 9, 11, 12 đọc bảng kết quả")
    void scopeSumReplacesItsMonth() {
        stubLookup(Optional.of(row("0", "1100")));
        LocalDate oct1 = LocalDate.of(2026, 10, 1), oct31 = LocalDate.of(2026, 10, 31);
        when(repository.sumAfterRockTon(any(), eq(LocalDate.of(2026, 9, 1)), eq(LocalDate.of(2026, 9, 30))))
                .thenReturn(List.<Object[]>of(new Object[] {"CS", "CS", new BigDecimal("300")}));
        when(repository.sumAfterRockTon(any(), eq(LocalDate.of(2026, 11, 1)), eq(LocalDate.of(2026, 12, 31))))
                .thenReturn(List.<Object[]>of(new Object[] {"CS", "CS", new BigDecimal("300")}));

        assertThat(new CoalCoefficientService(repository).multiplierFor(YearMonth.of(2026, 10), "1", oct1, oct31, new BigDecimal("400")))
                .hasValueSatisfying(m -> assertThat(m).isEqualByComparingTo("1.1")); // 1100 ÷ (300 + 400 + 300)
    }

    @Test
    @DisplayName("cột Thời gian một ô \"MM/yyyy - MM/yyyy\": đọc đúng hai tháng, chấp nhận 9/2026 và dấu gạch dài")
    void parsesPeriodColumn() {
        CoalCoefficientService.Period p = CoalCoefficientService.parsePeriod("09/2026 - 12/2026");
        assertThat(p.from()).isEqualTo(YearMonth.of(2026, 9));
        assertThat(p.to()).isEqualTo(YearMonth.of(2026, 12));

        assertThat(CoalCoefficientService.parsePeriod(" 9/2026 – 9/2026 ").from()).isEqualTo(YearMonth.of(2026, 9));
        assertThat(CoalCoefficientService.parsePeriod("12/2026 - 02/2027").to()).isEqualTo(YearMonth.of(2027, 2));
    }

    @Test
    @DisplayName("Thời gian sai dạng, tháng 13, hoặc tháng kết thúc trước tháng bắt đầu → báo lỗi")
    void rejectsBadPeriod() {
        assertThatThrownBy(() -> CoalCoefficientService.parsePeriod("09/2026")).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> CoalCoefficientService.parsePeriod("13/2026 - 14/2026")).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> CoalCoefficientService.parsePeriod("12/2026 - 09/2026"))
                .isInstanceOf(BadRequestException.class).hasMessageContaining("trước");
        assertThatThrownBy(() -> CoalCoefficientService.parsePeriod(null)).isInstanceOf(BadRequestException.class);
    }

    @Test
    @DisplayName("hai dòng chồng lấn thời gian trong cùng lần thêm → bị từ chối (một tháng không được có hai hệ số)")
    void bulkCreateRejectsOverlap() {
        CoalCoefficientRequest a = request("09/2026 - 11/2026");
        CoalCoefficientRequest b = request("11/2026 - 12/2026");

        assertThatThrownBy(() -> new CoalCoefficientService(repository).bulkCreate(List.of(a, b)))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("chồng lấn");
    }

    @Test
    @DisplayName("Loại 1 (khu vực xúc CS) và loại 2 (KC) cùng thời gian được — chỉ cùng loại mới không được chồng lấn; KC → loại 2")
    void typesShareAPeriod() {
        CoalCoefficientRequest a = request("11/2026 - 11/2026");
        a.setType("1");
        CoalCoefficientRequest b = request("11/2026 - 11/2026");
        b.setType("2");
        when(repository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        assertThat(new CoalCoefficientService(repository).bulkCreate(List.of(a, b))).hasSize(2);
        assertThat(CoalCoefficientService.typeForArea("KC")).isEqualTo("2");
        assertThat(CoalCoefficientService.typeForArea("CS")).isEqualTo("1");
        CoalCoefficientRequest bad = request("09/2026 - 09/2026");
        bad.setType("KC-CS");
        assertThatThrownBy(() -> new CoalCoefficientService(repository).create(bad)).isInstanceOf(BadRequestException.class);
    }

    @Test
    @DisplayName("mỗi dòng một tháng (2026-12-24): thêm dòng nhiều tháng bị từ chối")
    void multiMonthRowRejected() {
        assertThatThrownBy(() -> new CoalCoefficientService(repository).create(request("09/2026 - 11/2026")))
                .isInstanceOf(BadRequestException.class).hasMessageContaining("một tháng");
    }

    @Test
    @DisplayName("tự tạo mỗi tháng một dòng theo loại khu vực xúc (CS → 1, KC → 2) cho tháng có kết quả NKSXLĐ chưa có dòng; ô nhập kho để trống")
    void generatesMonthlyRows() {
        when(repository.monthAreas(any(), any(), any())).thenReturn(List.of(
                new Object[] {2026, 11, "CS", "CS"}, new Object[] {2026, 12, "CS", "CS"}, new Object[] {2026, 12, "KC", "KC1"}));
        when(repository.findByTypeAndEffectiveFromLessThanEqualAndEffectiveToGreaterThanEqual(eq("1"), eq(LocalDate.of(2026, 11, 1)), any()))
                .thenReturn(List.of(new CoalCoefficient())); // tháng 11 loại 1 đã có dòng
        when(repository.findByTypeAndEffectiveFromLessThanEqualAndEffectiveToGreaterThanEqual(eq("1"), eq(LocalDate.of(2026, 12, 1)), any())).thenReturn(List.of());
        when(repository.findByTypeAndEffectiveFromLessThanEqualAndEffectiveToGreaterThanEqual(eq("2"), any(), any())).thenReturn(List.of());
        when(repository.sumAfterRockTon(any(), any(), any())).thenReturn(List.of());
        List<CoalCoefficient> saved = new java.util.ArrayList<>();
        when(repository.save(any())).thenAnswer(inv -> { saved.add(inv.getArgument(0)); return inv.getArgument(0); });

        assertThat(new CoalCoefficientService(repository).ensureMonthlyRows()).isEqualTo(2);
        assertThat(saved).extracting(CoalCoefficient::getType).containsExactly("1", "2");
        assertThat(saved).allSatisfy(c -> { assertThat(c.getKcs()).isNull(); assertThat(c.getEffectiveFrom()).isEqualTo(c.getEffectiveTo()); });
    }

    @Test
    @DisplayName("dòng tự tạo chưa nhập Khối lượng than nhập kho → tháng đó chưa có hệ số (= 1)")
    void emptyManualRowIsIgnored() {
        CoalCoefficient generated = row("0", "1");
        generated.setKcs(null);
        stubLookup(Optional.of(generated));

        assertThat(new CoalCoefficientService(repository).tonMultiplier(YearMonth.of(2026, 10))).isEqualByComparingTo("1");
    }

    private static CoalCoefficientRequest request(String period) {
        CoalCoefficientRequest r = new CoalCoefficientRequest();
        r.setPeriod(period);
        r.setThanTkeTruDa(new BigDecimal("1"));
        r.setKcs(new BigDecimal("1"));
        return r;
    }
}
