package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.FuelNormFactorRequest;
import com.ecotel.thong_ke_cao_son.dto.request.ReconciliationTripUpdateRequest;
import com.ecotel.thong_ke_cao_son.dto.request.VehicleRankPeriodRequests;
import com.ecotel.thong_ke_cao_son.enums.FuelBsnlType;
import com.ecotel.thong_ke_cao_son.enums.FuelNormFactorKind;
import com.ecotel.thong_ke_cao_son.model.FuelNormFactor;
import com.ecotel.thong_ke_cao_son.model.TransportReportTrip;
import com.ecotel.thong_ke_cao_son.model.VehicleRank;
import com.ecotel.thong_ke_cao_son.model.VehicleRankPeriod;
import com.ecotel.thong_ke_cao_son.repository.FuelNormFactorRepository;
import com.ecotel.thong_ke_cao_son.repository.TransportReportTripRepository;
import com.ecotel.thong_ke_cao_son.repository.VehicleRankPeriodRepository;
import com.ecotel.thong_ke_cao_son.repository.VehicleRankRepository;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import java.util.function.IntSupplier;

/**
 * CHẠY MỘT LẦN (2026-12-28, chủ dự án chốt từng mục đối chiếu nhiên liệu tháng 11 với bảng tính), ghi qua đúng hàm Lưu của phần mềm:
 * <ol>
 *   <li>mục 2 — Hạng xe theo thời gian: xe 139, 140 đổi C2 → C1 ("ok đổi hạng xe theo Excel");</li>
 *   <li>mục 6, 7 — Hệ số BSNL Bùn, dòng "Bùn trộn, Đất bùn trộn": bỏ Làm tròn ("bỏ làm tròn") và khai thêm hai loại bùn công nghệ
 *       "Bùn trộn công nghệ", "Đất bùn trộn CN" ("mục 7 khai thêm cho tôi");</li>
 *   <li>mục 8 — bỏ đánh dấu Ngày mưa của một dòng DaXit.NK xe V21 Coi ngày 07/11 ("bỏ đánh dấu").</li>
 * </ol>
 * Mỗi việc chỉ làm khi dữ liệu còn đúng như lúc đối chiếu, trong giao dịch riêng; lỗi việc nào ghi log việc đó, không chặn khởi động.
 * Gỡ lớp này sau khi đã ghi.
 */
@Component
@Slf4j
public class FuelDataNov2026Fix {

    static final Set<String> VEHICLES = Set.of("139", "140");
    static final long RAINY_TWIN_TRIP_ID = 128141L;
    /** Tên trong danh mục Chủng loại hàng của mã B.TRON.CN, DBTron.CN. */
    static final List<String> MUD_CN_CARGOS = List.of("Bùn trộn công nghệ", "Đất bùn trộn CN");

    private final VehicleRankPeriodRepository periodRepository;
    private final VehicleRankRepository rankRepository;
    private final VehicleRankPeriodService periodService;
    private final FuelNormFactorRepository factorRepository;
    private final FuelNormFactorService factorService;
    private final TransportReportTripRepository tripRepository;
    private final ReconciliationService reconciliationService;
    private final TransactionTemplate transaction;

    public FuelDataNov2026Fix(VehicleRankPeriodRepository periodRepository, VehicleRankRepository rankRepository,
                              VehicleRankPeriodService periodService, FuelNormFactorRepository factorRepository,
                              FuelNormFactorService factorService, TransportReportTripRepository tripRepository,
                              ReconciliationService reconciliationService, PlatformTransactionManager transactionManager) {
        this.periodRepository = periodRepository;
        this.rankRepository = rankRepository;
        this.periodService = periodService;
        this.factorRepository = factorRepository;
        this.factorService = factorService;
        this.tripRepository = tripRepository;
        this.reconciliationService = reconciliationService;
        this.transaction = new TransactionTemplate(transactionManager);
    }

    @EventListener(ApplicationReadyEvent.class)
    public void onReady() {
        // Bỏ đánh dấu mưa TRƯỚC: sửa chuyến không tự tính lại, hai việc sau sẽ tính lại và tính luôn dòng này.
        step("bỏ Ngày mưa dòng DaXit.NK V21 Coi", this::untickRain);
        step("đổi hạng xe 139, 140 sang C1", this::rankToC1);
        step("dòng bùn trộn: bỏ làm tròn, thêm bùn công nghệ", this::updateMudRow);
    }

    private void step(String name, IntSupplier work) {
        try {
            Integer n = transaction.execute(status -> work.getAsInt());
            log.info("Đối chiếu nhiên liệu tháng 11 — {}: {} dòng", name, n);
        } catch (Exception e) {
            log.error("Đối chiếu nhiên liệu tháng 11 — {} thất bại", name, e);
        }
    }

    private int untickRain() {
        TransportReportTrip trip = tripRepository.findById(RAINY_TWIN_TRIP_ID).orElse(null);
        if (trip == null || !Boolean.TRUE.equals(trip.getRainyDay()) || !DaXitSplitService.isDaXit(trip)
                || !LocalDate.of(2026, 11, 7).equals(trip.getTransportReport().getReportDate())) {
            return 0;
        }
        ReconciliationTripUpdateRequest request = new ReconciliationTripUpdateRequest();
        request.setTransportReportTripId(RAINY_TWIN_TRIP_ID);
        request.setRainyDay(false);
        reconciliationService.updateTrips(List.of(request));
        return 1;
    }

    private int rankToC1() {
        VehicleRank c1 = rankRepository.findByCode("C1").orElse(null);
        if (c1 == null) return 0;
        List<VehicleRankPeriod> periods = periodRepository.findAll().stream()
                .filter(p -> VEHICLES.contains(p.getDevice().getCode()) && "C2".equals(p.getVehicleRank().getCode())
                        && p.getEffectiveFrom().getYear() == 2026)
                .toList();
        for (VehicleRankPeriod p : periods) {
            VehicleRankPeriodRequests.Row row = new VehicleRankPeriodRequests.Row();
            row.setId(p.getId());
            row.setDeviceId(p.getDevice().getId());
            row.setVehicleRankId(c1.getId());
            row.setEffectiveFrom(p.getEffectiveFrom());
            row.setEffectiveTo(p.getEffectiveTo());
            row.setNote(p.getNote());
            VehicleRankPeriodRequests.Batch batch = new VehicleRankPeriodRequests.Batch();
            batch.setGroupFrom(p.getGroupFrom());
            batch.setGroupTo(p.getGroupTo());
            batch.setRows(List.of(row));
            periodService.saveBatch(batch);
        }
        return periods.size();
    }

    private int updateMudRow() {
        int changed = 0;
        for (FuelNormFactor r : factorRepository.findByKind(FuelNormFactorKind.BSNL)) {
            if (r.getBsnlType() != FuelBsnlType.MUD || r.getCargo() == null) continue;
            List<String> cargos = new ArrayList<>(Arrays.stream(r.getCargo().split("[,;]")).map(String::trim).filter(c -> !c.isEmpty()).toList());
            if (!cargos.contains("Bùn trộn")) continue;
            boolean rounded = Integer.valueOf(1).equals(r.getRoundDigits());
            List<String> missing = MUD_CN_CARGOS.stream().filter(c -> !cargos.contains(c)).toList();
            if (!rounded && missing.isEmpty()) continue;
            cargos.addAll(missing);
            FuelNormFactorRequest request = new FuelNormFactorRequest();
            request.setPeriod(CoalCoefficientService.format(YearMonth.from(r.getEffectiveFrom())) + " - "
                    + CoalCoefficientService.format(YearMonth.from(r.getEffectiveTo())));
            request.setBsnlType(r.getBsnlType().getLabel());
            request.setVehicleType(r.getVehicleType());
            request.setVehicleCode(r.getVehicleCode());
            request.setCargo(String.join(", ", cargos));
            request.setPriority(r.getPriority());
            request.setRoundDigits(rounded ? null : r.getRoundDigits());
            request.setFactor(r.getFactor());
            request.setNote(r.getNote());
            factorService.update(FuelNormFactorKind.BSNL, r.getId(), request);
            changed++;
        }
        return changed;
    }
}
