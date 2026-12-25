package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.FuelNormFactorRequest;
import com.ecotel.thong_ke_cao_son.dto.response.FuelNormFactorResponse;
import com.ecotel.thong_ke_cao_son.enums.FuelBsnlType;
import com.ecotel.thong_ke_cao_son.enums.FuelNormFactorKind;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.model.FuelNormFactor;
import com.ecotel.thong_ke_cao_son.repository.FuelNormFactorRepository;
import com.ecotel.thong_ke_cao_son.repository.VehicleRankRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

/** Kiểm tra khi lưu năm danh mục hệ số ĐMNL / BSNL. */
@ExtendWith(MockitoExtension.class)
class FuelNormFactorServiceTest {

    @Mock private FuelNormFactorRepository repository;
    @Mock private VehicleRankRepository vehicleRankRepository;
    @Mock private com.ecotel.thong_ke_cao_son.repository.AcceptanceProductRepository acceptanceProductRepository;

    private FuelNormFactorService service() {
        return new FuelNormFactorService(repository, vehicleRankRepository, null, acceptanceProductRepository);
    }

    private static FuelNormFactorRequest request(String period, String factor) {
        FuelNormFactorRequest r = new FuelNormFactorRequest();
        r.setPeriod(period);
        r.setFactor(new BigDecimal(factor));
        return r;
    }

    private static FuelNormFactorRequest seasonRequest(String months, String factor) {
        FuelNormFactorRequest r = new FuelNormFactorRequest();
        r.setMonths(months);
        r.setFactor(new BigDecimal(factor));
        return r;
    }

    private static FuelNormFactor existingSeason(long id, String months) {
        FuelNormFactor f = new FuelNormFactor();
        f.setId(id);
        f.setKind(FuelNormFactorKind.SEASON);
        f.setSeasonMonths(months);
        f.setEffectiveFrom(LocalDate.of(2000, 1, 1));
        f.setEffectiveTo(LocalDate.of(2099, 12, 1));
        f.setFactor(new BigDecimal("1.03"));
        return f;
    }

    private static FuelNormFactor existingSeason(long id, String from, String to) {
        FuelNormFactor f = new FuelNormFactor();
        f.setId(id);
        f.setKind(FuelNormFactorKind.SEASON);
        f.setEffectiveFrom(LocalDate.parse(from));
        f.setEffectiveTo(LocalDate.parse(to));
        f.setFactor(new BigDecimal("1.03"));
        return f;
    }

    @Test
    @DisplayName("hệ số theo mùa: tháng đã nằm trong mùa khác → bị từ chối (một tháng không được có hai hệ số)")
    void seasonOverlapRejected() {
        when(repository.findByKind(FuelNormFactorKind.SEASON)).thenReturn(List.of(existingSeason(1L, "6, 7, 8, 9")));

        assertThatThrownBy(() -> service().create(FuelNormFactorKind.SEASON, seasonRequest("9, 10, 11", "1.05")))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("Tháng 9");
    }

    @Test
    @DisplayName("hệ số theo mùa: chọn các tháng trong năm (không có năm), các tháng khác nhau → lưu được, tháng sắp xếp 1..12")
    void seasonAdjacentAccepted() {
        when(repository.findByKind(FuelNormFactorKind.SEASON)).thenReturn(List.of(existingSeason(1L, "6, 7, 8, 9")));
        when(repository.save(any(FuelNormFactor.class))).thenAnswer(inv -> inv.getArgument(0));

        FuelNormFactorResponse r = service().create(FuelNormFactorKind.SEASON, seasonRequest("12;10 , 11", "1"));

        assertThat(r.getMonths()).isEqualTo("10, 11, 12");
        assertThat(r.getPeriod()).isNull();
    }

    @Test
    @DisplayName("hệ số theo hạng xe: chọn nhiều hạng + một hệ số → mỗi hạng một bản ghi cùng thời gian, cùng hệ số")
    void rankMultiSelectSplitsIntoOneRowPerRank() {
        for (String code : List.of("A", "C", "C1")) {
            com.ecotel.thong_ke_cao_son.model.VehicleRank vr = new com.ecotel.thong_ke_cao_son.model.VehicleRank();
            vr.setCode(code);
            when(vehicleRankRepository.findByCode(code)).thenReturn(java.util.Optional.of(vr));
        }
        when(repository.findByKind(FuelNormFactorKind.VEHICLE_RANK)).thenReturn(List.of());
        when(repository.save(any(FuelNormFactor.class))).thenAnswer(inv -> inv.getArgument(0));
        FuelNormFactorRequest r = request("01/2026 - 12/2026", "1.06");
        r.setVehicleRankName("A, C ; C1, a");

        List<FuelNormFactorResponse> saved = service().bulkCreate(FuelNormFactorKind.VEHICLE_RANK, List.of(r));

        assertThat(saved).hasSize(3);
        assertThat(saved).extracting(FuelNormFactorResponse::getVehicleRankName).containsExactly("A", "C", "C1");
        assertThat(saved).allSatisfy(s -> assertThat(s.getFactor()).isEqualByComparingTo("1.06"));
    }

    @Test
    @DisplayName("hệ số theo mùa: không chọn tháng hoặc tháng ngoài 1..12 → báo lỗi")
    void seasonMonthsValidated() {
        assertThatThrownBy(() -> service().create(FuelNormFactorKind.SEASON, seasonRequest(" ", "1")))
                .isInstanceOf(BadRequestException.class).hasMessageContaining("bắt buộc");
        assertThatThrownBy(() -> service().create(FuelNormFactorKind.SEASON, seasonRequest("13", "1")))
                .isInstanceOf(BadRequestException.class).hasMessageContaining("1 đến 12");
    }

    @Test
    @DisplayName("hệ số ĐMNL phải > 0; riêng BSNL cho phép 0 (vd bùn của HM400-2R) nhưng không âm")
    void factorBounds() {
        assertThatThrownBy(() -> service().create(FuelNormFactorKind.SEASON, seasonRequest("6, 7", "0")))
                .isInstanceOf(BadRequestException.class).hasMessageContaining("lớn hơn 0");

        FuelNormFactorRequest negative = request("06/2026 - 09/2026", "-0.1");
        negative.setBsnlType("Bùn");
        assertThatThrownBy(() -> service().create(FuelNormFactorKind.BSNL, negative))
                .isInstanceOf(BadRequestException.class).hasMessageContaining("không được âm");
    }

    @Test
    @DisplayName("Hệ số BSNL: loại BSNL sai → báo lỗi; loại đúng và hệ số 0 → lưu được, giữ điều kiện đã khai")
    void bsnlTypeValidationAndSave() {
        FuelNormFactorRequest bad = request("06/2026 - 09/2026", "0.05");
        bad.setBsnlType("Không có");
        assertThatThrownBy(() -> service().create(FuelNormFactorKind.BSNL, bad))
                .isInstanceOf(BadRequestException.class).hasMessageContaining("Loại BSNL");

        when(repository.save(any(FuelNormFactor.class))).thenAnswer(inv -> inv.getArgument(0));
        FuelNormFactorRequest ok = request("06/2026 - 09/2026", "0");
        ok.setBsnlType("bùn");
        ok.setVehicleType("HM400-2R");
        ok.setPriority(1);

        FuelNormFactorResponse r = service().create(FuelNormFactorKind.BSNL, ok);

        assertThat(r.getBsnlType()).isEqualTo(FuelBsnlType.MUD.getLabel());
        assertThat(r.getVehicleType()).isEqualTo("HM400-2R");
        assertThat(r.getPriority()).isEqualTo(1);
    }

    @Test
    @DisplayName("HS Than (CN-NK) gộp 1 danh mục: điều kiện nào khai thì giữ, thứ tự xét mặc định như 3 dạng cũ, dấu cung độ chọn được, thiếu trường bắt buộc → lỗi")
    void coalMergedConditions() {
        when(repository.save(any(FuelNormFactor.class))).thenAnswer(inv -> inv.getArgument(0));
        com.ecotel.thong_ke_cao_son.model.AcceptanceProduct thanCn = new com.ecotel.thong_ke_cao_son.model.AcceptanceProduct();
        thanCn.setId(55L);
        thanCn.setCode("Than_CN");
        thanCn.setName("Than CN");
        when(acceptanceProductRepository.findById(55L)).thenReturn(java.util.Optional.of(thanCn));

        FuelNormFactorRequest byVehicle = request("01/2026 - 12/2026", "1.02");
        byVehicle.setAcceptanceProductId(55L);
        byVehicle.setVehicleType("VolvoA40F, VolvoA40G");
        FuelNormFactorResponse r = service().create(FuelNormFactorKind.COAL_CN_NK, byVehicle);
        assertThat(r.getAreaGroup()).isNull();
        assertThat(r.getCargo()).isNull();
        assertThat(r.getMaxDistanceKm()).isNull();
        assertThat(r.getDistanceOperator()).isNull();
        assertThat(r.getPriority()).isEqualTo(1);
        assertThat(r.getAcceptanceProductName()).isEqualTo("Than CN");

        FuelNormFactorRequest areaCargo = request("01/2026 - 12/2026", "0.9");
        areaCargo.setAcceptanceProductId(55L);
        areaCargo.setVehicleType("HD465*");
        areaCargo.setAreaGroup("cs");
        areaCargo.setCargo("SPNT.Baichua");
        r = service().create(FuelNormFactorKind.COAL_CN_NK, areaCargo);
        assertThat(r.getAreaGroup()).isEqualTo("CS");
        assertThat(r.getCargo()).isEqualTo("SPNT.Baichua");
        assertThat(r.getPriority()).isEqualTo(2);

        FuelNormFactorRequest distance = request("01/2026 - 12/2026", "1.15");
        distance.setAcceptanceProductId(55L);
        distance.setVehicleType("HD465-7R");
        distance.setMaxDistanceKm(new java.math.BigDecimal("1.5"));
        r = service().create(FuelNormFactorKind.COAL_CN_NK, distance);
        assertThat(r.getMaxDistanceKm()).isEqualByComparingTo("1.5");
        assertThat(r.getDistanceOperator()).isEqualTo("<"); // không chọn dấu = nhỏ hơn (như dữ liệu cũ)
        assertThat(r.getPriority()).isEqualTo(3);

        // gộp: khu vực + hàng + cung độ cùng một dòng, dấu ≥, thứ tự xét tự đặt
        FuelNormFactorRequest both = request("01/2026 - 12/2026", "1.2");
        both.setAcceptanceProductId(55L);
        both.setVehicleType("HD465*");
        both.setAreaGroup("KC");
        both.setMaxDistanceKm(new java.math.BigDecimal("3"));
        both.setDistanceOperator("≥");
        both.setPriority(7);
        r = service().create(FuelNormFactorKind.COAL_CN_NK, both);
        assertThat(r.getAreaGroup()).isEqualTo("KC");
        assertThat(r.getMaxDistanceKm()).isEqualByComparingTo("3");
        assertThat(r.getDistanceOperator()).isEqualTo(">=");
        assertThat(r.getPriority()).isEqualTo(7);

        FuelNormFactorRequest badOp = request("01/2026 - 12/2026", "1");
        badOp.setAcceptanceProductId(55L);
        badOp.setVehicleType("HD465*");
        badOp.setMaxDistanceKm(java.math.BigDecimal.ONE);
        badOp.setDistanceOperator("=");
        assertThatThrownBy(() -> service().create(FuelNormFactorKind.COAL_CN_NK, badOp))
                .isInstanceOf(BadRequestException.class).hasMessageContaining("Dấu cung độ");

        FuelNormFactorRequest noProduct = request("01/2026 - 12/2026", "1.02");
        noProduct.setVehicleType("VolvoA40F");
        assertThatThrownBy(() -> service().create(FuelNormFactorKind.COAL_CN_NK, noProduct))
                .isInstanceOf(BadRequestException.class).hasMessageContaining("SPNT/CN");

        FuelNormFactorRequest noVehicle = request("01/2026 - 12/2026", "1.15");
        noVehicle.setAcceptanceProductId(55L);
        assertThatThrownBy(() -> service().create(FuelNormFactorKind.COAL_CN_NK, noVehicle))
                .isInstanceOf(BadRequestException.class).hasMessageContaining("Chủng loại xe");
    }

    @Test
    @DisplayName("Hệ số BSNL: mỗi loại chỉ giữ các trường phù hợp — Roda không giữ điều kiện, Bùn giữ cả loại xe, hàng, làm tròn")
    void bsnlKeepsOnlyFieldsOfItsType() {
        when(repository.save(any(FuelNormFactor.class))).thenAnswer(inv -> inv.getArgument(0));

        FuelNormFactorRequest roda = request("06/2026 - 09/2026", "0.5");
        roda.setBsnlType("Roda");
        roda.setVehicleType("HD465*");
        roda.setVehicleCode("965*");
        roda.setCargo("spnt.via");
        roda.setPriority(3);
        roda.setRoundDigits(1);
        FuelNormFactorResponse r = service().create(FuelNormFactorKind.BSNL, roda);
        assertThat(r.getVehicleType()).isNull();
        assertThat(r.getVehicleCode()).isNull();
        assertThat(r.getCargo()).isNull();
        assertThat(r.getRoundDigits()).isNull();
        assertThat(r.getPriority()).isZero();

        FuelNormFactorRequest other = request("06/2026 - 09/2026", "0.05");
        other.setBsnlType("Khác");
        other.setVehicleType("HD465*");
        other.setVehicleCode("965*");
        r = service().create(FuelNormFactorKind.BSNL, other);
        assertThat(r.getVehicleCode()).isEqualTo("965*");
        assertThat(r.getVehicleType()).isNull();

        FuelNormFactorRequest mud = request("06/2026 - 09/2026", "1");
        mud.setBsnlType("Bùn");
        mud.setVehicleType("HM400-2R");
        mud.setCargo("B.Tron*");
        mud.setVehicleCode("965*");
        mud.setRoundDigits(1);
        r = service().create(FuelNormFactorKind.BSNL, mud);
        assertThat(r.getVehicleType()).isEqualTo("HM400-2R");
        assertThat(r.getCargo()).isEqualTo("B.Tron*");
        assertThat(r.getRoundDigits()).isEqualTo(1);
        assertThat(r.getVehicleCode()).isNull();
    }

    @Test
    @DisplayName("cột điều kiện không thuộc nhóm bị bỏ: hệ số theo mùa không lưu chủng loại xe dù request có gửi")
    void irrelevantColumnsDropped() {
        when(repository.findByKind(FuelNormFactorKind.SEASON)).thenReturn(List.of());
        when(repository.save(any(FuelNormFactor.class))).thenAnswer(inv -> inv.getArgument(0));
        FuelNormFactorRequest r = seasonRequest("6, 7, 8, 9", "1.03");
        r.setVehicleType("HD465*");
        r.setCargo("spnt.via");

        FuelNormFactorResponse saved = service().create(FuelNormFactorKind.SEASON, r);

        assertThat(saved.getVehicleType()).isNull();
        assertThat(saved.getCargo()).isNull();
        assertThat(saved.getPriority()).isNull();
    }
}
