package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.model.CargoType;
import com.ecotel.thong_ke_cao_son.model.LoadLevel;
import com.ecotel.thong_ke_cao_son.model.TransportReport;
import com.ecotel.thong_ke_cao_son.model.TransportReportTrip;
import com.ecotel.thong_ke_cao_son.repository.CargoTypeRepository;
import com.ecotel.thong_ke_cao_son.service.production.ProductionKeys;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/**
 * TÁCH ĐÁ LẪN THAN NGUYÊN KHAI ở báo chuyến Vận tải (2026-12-22, chủ dự án): chuyến có Chủng loại hàng <b>NKSXLĐ</b> (than nguyên khai
 * sản xuất lẫn đá) khi nhập vào thì TỰ SINH một dòng cùng thông tin nhưng Chủng loại hàng <b>DaXit.NK</b>, Số chuyến = 0; user vào nhập
 * bổ sung "Trừ vơi" của dòng DaXit.NK. Số m³ / tấn / Tkm của dòng đó do công thức sẵn có tính (Số chuyến 0 → Mô hình 0 → m³ = −Trừ vơi,
 * tấn = m³ × tỷ trọng DaXit, Tkm = tấn × cung độ) — không thêm công thức mới.
 *
 * <p>Ghép cặp theo <b>chữ ký chuyến</b> (cùng khoá chống trùng {@code uk_transport_trip_dedup} trừ Chủng loại hàng và Số chuyến), không
 * theo id, vì sửa phiếu thay toàn bộ chuyến (id đổi mỗi lần lưu). Từ 2026-12-26 mỗi dòng NKSXLĐ có MỘT dòng DaXit.NK riêng (hai dòng NKSXLĐ chỉ khác Số chuyến → hai dòng đá,
 * đánh số rockSeq 1, 2 để không phạm khoá chống trùng; dòng đá thứ k ghép với dòng NKSXLĐ thứ k — xem {@link #groupOf}).
 *
 * <p>Quy tắc: (1) trước {@link #NET_FROM} chỉ sinh cho chữ ký MỚI xuất hiện trong lần lưu này; từ NET_FROM mọi chuyến NKSXLĐ thiếu dòng đá đều được sinh (lưu phiếu, sửa lẻ chuyến, và sinh bù lúc khởi động — {@link DaXitBackfill}; 2026-12-22 "pm phải sinh tự động chứ") — và chưa có
 * dòng DaXit.NK cùng chữ ký trong phiếu; (2) chỉ sinh ở khu vực xúc nhóm CS (chủ dự án 2026-12-22: "làm cho CS trước đi"; công thức chỉ ép DaXit.NK thành Đất SX ở CS); (3) khi chữ ký NKSXLĐ biến mất (xoá / đổi) thì xoá dòng DaXit.NK cùng chữ ký nếu CHƯA
 * nhập Trừ vơi; đã nhập thì giữ lại để không mất số của user.
 */
@Service
@RequiredArgsConstructor
public class DaXitSplitService {

    /** Mã chủng loại hàng nguồn (than nguyên khai sản xuất lẫn đá). */
    public static final String COAL_CODE = "NKSXLĐ";
    /** Mã chủng loại hàng của dòng đá tách ra. */
    public static final String DAXIT_CODE = "DaXit.NK";
    public static final String NOTE = "Đá tách tự động từ chuyến NKSXLĐ";
    /**
     * Từ ngày này phần mềm tự sinh dòng DaXit.NK cho mọi chuyến NKSXLĐ còn thiếu. 2026-12-24 lùi từ 01/12 về 01/11 (chủ dự án: "xóa dòng tự nhập
     * thôi, còn dòng của pm tính thì giữ nguyên, nghĩa là bây giờ tôi muốn chạy tự động hết") — 624 dòng T11 nhập tay đã xoá (sao lưu E:BackupsDIEU-PHOI-MM).
     * Việc TRỪ tấn đá khỏi tấn NKSXLĐ thì áp mọi tháng (2026-12-22) — xem TripBaseCalculator.splitRockTon.
     */
    public static final java.time.LocalDate NET_FROM = java.time.LocalDate.of(2026, 11, 1);

    private final CargoTypeRepository cargoTypeRepository;

    public static boolean isCoal(TransportReportTrip t) {
        return t.getCargoType() != null && t.getCargoType().getCode() != null && COAL_CODE.equalsIgnoreCase(t.getCargoType().getCode().strip());
    }

    public static boolean isDaXit(TransportReportTrip t) {
        return t.getCargoType() != null && t.getCargoType().getCode() != null && DAXIT_CODE.equalsIgnoreCase(t.getCargoType().getCode().strip());
    }

    private static boolean inCs(TransportReportTrip t) {
        var a = t.getExcavationArea();
        return a != null && ProductionKeys.AREA_CS.equals(ProductionKeys.areaGroup(a.getAreaGroup(), a.getCode()));
    }

    /**
     * Chữ ký: các trường của khoá chống trùng trừ Chủng loại hàng, Số chuyến và <b>Ngày mưa</b>. Ngày mưa KHÔNG nằm trong chữ ký (2026-12-26,
     * chủ dự án chỉ tick Ngày mưa cho dòng DaXit.NK, không tick chuyến than): nếu có thì dòng đá mưa lệch chữ ký với chuyến than không mưa →
     * khởi động lại phần mềm sinh thêm dòng đá trùng và chuyến than mất liên kết với dòng đá (không còn bị trừ đá).
     */
    public static List<Object> signatureOf(TransportReportTrip t) {
        LoadLevel l = t.getLoadLevel();
        return Arrays.asList(
                t.getExcavationArea() == null ? null : t.getExcavationArea().getId(),
                t.getExcavator() == null ? null : t.getExcavator().getId(),
                t.getLoadingPoint() == null ? null : t.getLoadingPoint().getId(),
                t.getUnloadingPoint() == null ? null : t.getUnloadingPoint().getId(),
                l == null ? null : l.getType(), l == null ? null : l.getCustomValue(),
                Boolean.TRUE.equals(t.getSupplementaryVehicle()),
                t.getReceivingFloor(), t.getUnloadingFloor(), t.getTotalRouteDistanceKm(), t.getTotalRouteLiftM(),
                t.getLocalSlopeDistanceKm(), t.getLocalSlopeM(), t.getVehicleShift());
    }

    /** Chữ ký các chuyến NKSXLĐ hiện có của phiếu — gọi TRƯỚC khi thêm / thay chuyến để biết chữ ký nào là "mới". */
    public Set<List<Object>> coalSignatures(TransportReport report) {
        Set<List<Object>> out = new LinkedHashSet<>();
        if (report.getTrips() != null) for (TransportReportTrip t : report.getTrips()) if (isCoal(t)) out.add(signatureOf(t));
        return out;
    }

    /**
     * Đồng bộ dòng DaXit.NK của phiếu sau khi chuyến đã được thêm / thay / xoá. {@code oldCoal} = {@link #coalSignatures} lấy trước thay đổi
     * (rỗng với phiếu mới).
     *
     * @return số dòng đã sinh thêm (để ghi log / test)
     */
    public int sync(TransportReport report, Set<List<Object>> oldCoal) {
        if (report.getTrips() == null) return 0;
        // 2026-12-26 (chủ dự án: "có bao nhiêu chuyến NKSXLĐ thì tách đúng số dòng DaXit.NK … người dùng cần theo dõi từng chuyến"):
        // mỗi dòng NKSXLĐ có MỘT dòng đá riêng — số dòng đá của nhóm chữ ký = số dòng NKSXLĐ của nhóm (trước đó chỉ một dòng đá mỗi nhóm).
        Map<List<Object>, List<TransportReportTrip>> coalBySig = new LinkedHashMap<>();
        for (TransportReportTrip t : report.getTrips()) if (isCoal(t)) coalBySig.computeIfAbsent(signatureOf(t), k -> new ArrayList<>()).add(t);
        Map<List<Object>, List<TransportReportTrip>> twinBySig = new LinkedHashMap<>();
        for (TransportReportTrip t : report.getTrips()) if (isDaXit(t)) twinBySig.computeIfAbsent(signatureOf(t), k -> new ArrayList<>()).add(t);

        // (3) nhóm có nhiều dòng đá hơn dòng NKSXLĐ (chuyến NKSXLĐ bị xoá / đổi) → gỡ dòng đá THỪA (từ cuối) nếu user chưa nhập Trừ vơi — hoặc Trừ
        // vơi do phần mềm tự điền (tháng có Hệ số trừ đá, 2026-12-23): số đó lấy từ chuyến NKSXLĐ đã mất nên không còn ý nghĩa
        boolean autoFilled = autoRockMonth(report);
        for (List<Object> sig : oldCoal) {
            List<TransportReportTrip> twins = twinBySig.get(sig);
            if (twins == null) continue;
            int coals = coalBySig.getOrDefault(sig, List.of()).size();
            List<TransportReportTrip> sorted = twinGroup(twins);
            for (int i = sorted.size() - 1; i >= coals && i >= 0; i--) {
                TransportReportTrip t = sorted.get(i);
                if (autoFilled || t.getDeductionAmount() == null || t.getDeductionAmount().signum() == 0) {
                    report.getTrips().remove(t);
                    twins.remove(t);
                }
            }
        }

        // (1)+(2) nhóm NKSXLĐ thiếu dòng đá → sinh cho đủ số dòng NKSXLĐ
        Optional<CargoType> daXit = null;
        int created = 0;
        List<TransportReportTrip> add = new ArrayList<>();
        for (Map.Entry<List<Object>, List<TransportReportTrip>> e : coalBySig.entrySet()) {
            List<TransportReportTrip> coals = coalGroup(e.getValue());
            if (!inCs(coals.get(0))) continue;
            List<Object> sig = e.getKey();
            List<TransportReportTrip> twins = twinGroup(twinBySig.getOrDefault(sig, new ArrayList<>()));
            // trước NET_FROM: chỉ chữ ký MỚI (trước T11 không có NKSXLĐ); từ NET_FROM: chuyến NKSXLĐ nào thiếu dòng đá cũng sinh — kể cả
            // chuyến nhập trước khi có tính năng (2026-12-22, chủ dự án: "pm phải sinh tự động chứ")
            if (oldCoal.contains(sig) && !fromNetDate(report)) continue;
            int need = coals.size() - twins.size();
            if (need <= 0) continue;
            if (daXit == null) daXit = cargoTypeRepository.findByCode(DAXIT_CODE);
            if (daXit.isEmpty()) return 0; // danh mục chưa có DaXit.NK → không tách được, bỏ qua (không chặn việc lưu chuyến)
            // đánh số lại dòng đá cũ (rockSeq 0 từ trước V65) theo thứ tự hiện có, rồi dòng mới nối tiếp
            int seq = 0;
            for (TransportReportTrip t : twins) t.setRockSeq(++seq);
            for (int k = 0; k < need; k++) {
                TransportReportTrip twin = twinOf(coals.get(twins.size() + k), daXit.get());
                twin.setRockSeq(++seq);
                add.add(twin);
                created++;
            }
        }
        report.getTrips().addAll(add);
        return created;
    }

    // ── Ghép cặp dòng NKSXLĐ ↔ dòng DaXit.NK trong cùng nhóm chữ ký (2026-12-26): dòng đá thứ k ↔ dòng NKSXLĐ thứ k ──

    /** Các dòng NKSXLĐ cùng chữ ký: Số chuyến giảm dần rồi theo id (dòng mới chưa có id giữ thứ tự thêm vào). */
    public static List<TransportReportTrip> coalGroup(List<TransportReportTrip> coals) {
        List<TransportReportTrip> out = new ArrayList<>(coals);
        out.sort(Comparator.<TransportReportTrip>comparingInt(t -> -(t.getTripCount() == null ? 0 : t.getTripCount()))
                .thenComparingLong(t -> t.getId() == null ? Long.MAX_VALUE : t.getId()));
        return out;
    }

    /** Các dòng DaXit.NK cùng chữ ký: theo thứ tự dòng đá (rockSeq), cùng số thì theo id. */
    public static List<TransportReportTrip> twinGroup(List<TransportReportTrip> twins) {
        List<TransportReportTrip> out = new ArrayList<>(twins);
        out.sort(Comparator.<TransportReportTrip>comparingInt(t -> t.getRockSeq() == null ? 0 : t.getRockSeq())
                .thenComparingLong(t -> t.getId() == null ? Long.MAX_VALUE : t.getId()));
        return out;
    }

    /** Nhóm chữ ký của phiếu: dòng NKSXLĐ và dòng DaXit.NK đã xếp thứ tự ghép cặp. */
    public static List<List<TransportReportTrip>> groupOf(TransportReport report, List<Object> sig) {
        List<TransportReportTrip> coals = new ArrayList<>();
        List<TransportReportTrip> twins = new ArrayList<>();
        if (report != null && report.getTrips() != null) {
            for (TransportReportTrip t : report.getTrips()) {
                if (!sig.equals(signatureOf(t))) continue;
                if (isDaXit(t)) twins.add(t);
                else if (isCoal(t)) coals.add(t);
            }
        }
        return List.of(coalGroup(coals), twinGroup(twins));
    }

    /**
     * Các dòng NKSXLĐ (theo chỉ số trong nhóm) mà dòng đá thứ {@code j} phụ trách. Đủ dòng đá: 1 ↔ 1. Còn thiếu dòng đá (chưa sinh bù): dòng
     * đá cuối nhận nốt các dòng NKSXLĐ còn lại — tổng đá không đổi. Thừa dòng đá: dòng đá thừa không phụ trách dòng NKSXLĐ nào.
     */
    public static List<Integer> coalIndexesOfTwin(int j, int coals, int twins) {
        List<Integer> out = new ArrayList<>();
        if (j >= coals) return out;
        int last = (j == twins - 1) ? coals - 1 : j;
        for (int i = j; i <= last; i++) out.add(i);
        return out;
    }

    /** Vị trí của chuyến trong nhóm (cùng đối tượng, hoặc cùng id); -1 nếu không có. */
    public static int indexIn(List<TransportReportTrip> list, TransportReportTrip t) {
        for (int k = 0; k < list.size(); k++) {
            TransportReportTrip o = list.get(k);
            if (o == t || (o.getId() != null && o.getId().equals(t.getId()))) return k;
        }
        return -1;
    }

    /** Chỉ số dòng đá phụ trách dòng NKSXLĐ thứ {@code i}; -1 nếu nhóm chưa có dòng đá nào. */
    public static int twinIndexOfCoal(int i, int twins) {
        return twins == 0 ? -1 : Math.min(i, twins - 1);
    }

    /** Danh mục Hệ số trừ đá (2026-12-23) — tiêm qua trường để test cũ dựng service bằng constructor không phải đổi; null = không có. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private RockDeductionCoefficientService rockDeductionService;

    void setRockDeductionService(RockDeductionCoefficientService s) {
        this.rockDeductionService = s;
    }

    /** Tháng của phiếu (từ NET_FROM) có Hệ số trừ đá → Trừ vơi dòng DaXit.NK do phần mềm tự điền (TripBaseCalculator.autoRockDeduction). */
    private boolean autoRockMonth(TransportReport report) {
        return rockDeductionService != null // mọi tháng có Hệ số trừ đá (2026-12-24, bỏ giới hạn NET_FROM)
                && rockDeductionService.rowFor(java.time.YearMonth.from(report.getReportDate())).isPresent();
    }

    private static boolean fromNetDate(TransportReport report) {
        return report.getReportDate() != null && !report.getReportDate().isBefore(NET_FROM);
    }

    /**
     * Sinh dòng DaXit.NK còn thiếu của phiếu (từ {@link #NET_FROM}) — dùng sau khi sửa lẻ chuyến (bảng / Excel / sửa hàng loạt) và lúc sinh bù.
     * Không gỡ dòng nào. Trước NET_FROM không làm gì.
     *
     * @return số dòng đá đã sinh
     */
    public int ensureTwins(TransportReport report) {
        if (report == null || !fromNetDate(report)) return 0;
        return sync(report, coalSignatures(report));
    }

    private static TransportReportTrip twinOf(TransportReportTrip src, CargoType daXit) {
        TransportReportTrip d = new TransportReportTrip();
        d.setTransportReport(src.getTransportReport());
        d.setCreatedBy(src.getCreatedBy());
        d.setStatus(src.getStatus());
        d.setRainyDay(src.getRainyDay());
        d.setSupplementaryVehicle(src.getSupplementaryVehicle());
        d.setVehicleShift(src.getVehicleShift());
        d.setExcavationArea(src.getExcavationArea());
        d.setExcavator(src.getExcavator());
        d.setLoadingPoint(src.getLoadingPoint());
        d.setReceivingFloor(src.getReceivingFloor());
        d.setReceivingFloorGroup(src.getReceivingFloorGroup());
        d.setUnloadingFloor(src.getUnloadingFloor());
        d.setTotalRouteDistanceKm(src.getTotalRouteDistanceKm());
        d.setTotalRouteLiftM(src.getTotalRouteLiftM());
        d.setLocalSlopeDistanceKm(src.getLocalSlopeDistanceKm());
        d.setLocalSlopeM(src.getLocalSlopeM());
        d.setUnloadingPoint(src.getUnloadingPoint());
        d.setCargoType(daXit);
        d.setCargoGroup(daXit.getCargoGroup());
        d.setTripCount(0);
        LoadLevel l = new LoadLevel();
        if (src.getLoadLevel() != null) {
            l.setType(src.getLoadLevel().getType());
            l.setCustomValue(src.getLoadLevel().getCustomValue());
        }
        d.setLoadLevel(l);
        d.setAverageLift(src.getAverageLift());
        d.setNote(NOTE);
        // KHÔNG chép: Trừ vơi (user nhập sau), khối lượng qua cân, mô hình / tỷ trọng tạm, đá thải, hệ số CTNB — đi theo logic phần mềm
        return d;
    }
}
