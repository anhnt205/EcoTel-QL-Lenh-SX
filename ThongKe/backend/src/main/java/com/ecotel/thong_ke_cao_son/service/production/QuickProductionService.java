package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.dto.response.MatrixGridResponse;
import com.ecotel.thong_ke_cao_son.enums.ApprovalStatus;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.exception.ForbiddenException;
import com.ecotel.thong_ke_cao_son.model.Department;
import com.ecotel.thong_ke_cao_son.model.Device;
import com.ecotel.thong_ke_cao_son.model.TransportReport;
import com.ecotel.thong_ke_cao_son.model.TransportReportTrip;
import com.ecotel.thong_ke_cao_son.repository.TransportReportTripRepository;
import com.ecotel.thong_ke_cao_son.security.AppUserDetails;
import com.ecotel.thong_ke_cao_son.security.SecurityUtils;
import com.ecotel.thong_ke_cao_son.service.MatrixCatalogService;
import com.ecotel.thong_ke_cao_son.service.TripOwnership;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.temporal.ChronoUnit;
import java.util.*;

/**
 * SẢN LƯỢNG NHANH — Vận tải (2026-12-06, chủ dự án: "sau khi khai thác hoặc vận tải nhập xong thì 2 bên sẽ nhìn được
 * sản lượng nhanh (theo số liệu họ nhập)… mà chưa cần duyệt", "trước hết với vận tải nhé"; mẫu = PivotTable sheet NSDX
 * của VT.xlsx, nguồn sheet "tinh toan").
 *
 * <p>MỖI CHUYẾN Vận tải đã nhập (mọi trạng thái trừ nháp — KHÔNG cần duyệt Đối chiếu) → một dòng: các trường để lọc/gom
 * như PivotTable + Số chuyến, Ca xe, Tổng m3, Tổng KLVC (tấn), Tổng Tkm, NL tiêu hao theo ĐM (lít). Số liệu tính bằng
 * ĐÚNG phần tính theo chuyến của sản lượng chính thức: {@link TripBaseCalculator} (lượt 1) + {@link FuelCalculator} —
 * KHÔNG qua bước STD / hệ số trắc địa (đó là phần chốt tháng). Không lưu gì.
 *
 * <p>Ca xe (cột W "Ca xe" của sheet tinh toan): 1 ở chuyến NHẬP ĐẦU TIÊN (id nhỏ nhất) của mỗi (ngày, ca, số xe), còn
 * lại 0 — đúng cách bảng tính đánh dấu (đã đối chiếu 2.038/2.042 nhóm trong VT.xlsx). Xem {@link #firstEntered}.
 *
 * <p>Chuyến thiếu danh mục (Mô hình, Tỷ trọng…) vẫn có dòng (Số chuyến, Ca xe) nhưng các cột tính để trống, lý do gom
 * vào {@code issues}. Phạm vi: như màn Nhập liệu — người xem theo đơn vị chỉ thấy chuyến của đơn vị mình.
 */
@Service
@RequiredArgsConstructor
public class QuickProductionService {

    /** Khoảng ngày tối đa một lần xem (bảo vệ máy chủ) — cùng giới hạn với danh sách Nhập liệu. */
    static final int MAX_DAYS = com.ecotel.thong_ke_cao_son.service.DateRangeGuard.MAX_LIST_DAYS;

    /**
     * Khoảng ngày xem. 2026-12-06 trống = không giới hạn; 2026-12-08 (chủ dự án: "Đổi như bảng lệnh. Đảm bảo luôn nhanh"): mỗi
     * lần chỉ tính tối đa {@link #MAX_DAYS} ngày — bỏ trống một/hai phía thì lấy theo THÁNG của phía còn lại (hoặc tháng hiện tại),
     * không còn quét toàn bộ lịch sử (mỗi chuyến phải tính qua danh mục nên quét hết là chậm dần theo năm).
     */
    static LocalDate[] range(LocalDate from, LocalDate to) {
        LocalDate today = LocalDate.now();
        LocalDate f = from != null ? from : (to != null ? to : today).withDayOfMonth(1);
        LocalDate t = to != null ? to : f.withDayOfMonth(f.lengthOfMonth());
        if (f.isAfter(t)) {
            throw new BadRequestException("Khoảng ngày không hợp lệ");
        }
        // 2026-12-10 (chủ dự án: "để ô lọc thời gian mặc định mà hiển thị hết ra"): không còn giới hạn số ngày một lần xem
        return new LocalDate[]{f, t};
    }

    private final TransportReportTripRepository tripRepository;
    private final TripBaseCalculator baseCalculator;
    private final FuelCalculator fuelCalculator;
    private final MatrixCatalogService matrixService;
    private final com.ecotel.thong_ke_cao_son.repository.ExcavationReportTripRepository excavationTripRepository;
    private final com.ecotel.thong_ke_cao_son.service.ExcavationTripMetricsService excavationMetrics;

    public record Row(
            Long tripId, String date, String shift, String pxvt, String deviceManager, String excavator, String area, String kind,
            String unloadingPoint, String vehicleTypeRank, String vehicleCode, String unloadingFloor, String receivingFloor,
            /** Nơi nhận tải (danh mục Nơi nhận tải; Vận tải: loadingPoint, Khai thác: receivingPoint) — 2026-12-18. */
            String receivingPoint,
            String cargoType, Integer trips, Integer shiftVehicles, BigDecimal m3, BigDecimal ton, BigDecimal tkm,
            BigDecimal fuel,
            /** Lý do chuyến này chưa tính được (trùng {@link Issue#message}) — bấm khung báo vàng để lọc (2026-12-09). */
            @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL) String issue) {}

    /** Một lý do chưa tính được: số chuyến + khoảng ngày (yyyy-MM-dd) các chuyến đó — gộp mọi ngày cùng lý do. */
    public record Issue(String message, int count, String fromDate, String toDate) {}

    /** Gom lý do: bỏ ngày khỏi câu báo, đếm chuyến, nhớ ngày sớm nhất / muộn nhất. */
    static final class Issues {
        private final Map<String, String[]> range = new LinkedHashMap<>();
        private final Map<String, Integer> count = new LinkedHashMap<>();

        void add(String message, String date) {
            String key = reasonOf(message);
            count.merge(key, 1, Integer::sum);
            String[] r = range.computeIfAbsent(key, k -> new String[]{date, date});
            if (date != null) {
                if (r[0] == null || date.compareTo(r[0]) < 0) r[0] = date;
                if (r[1] == null || date.compareTo(r[1]) > 0) r[1] = date;
            }
        }

        List<Issue> list() {
            return count.entrySet().stream()
                    .sorted(Map.Entry.<String, Integer>comparingByValue().reversed())
                    .map(e -> new Issue(e.getKey(), e.getValue(), range.get(e.getKey())[0], range.get(e.getKey())[1]))
                    .toList();
        }
    }

    public record Result(List<Row> rows, List<Issue> issues, int failedTrips) {}

    // KHÔNG @Transactional (2026-12-06, lỗi thật 500 UnexpectedRollbackException): tra danh mục bên trong là @Transactional
    // và NÉM lỗi khi thiếu (vd DensityParameterService.resolve) → giao dịch CHUNG bị đánh dấu rollback-only dù đã bắt lỗi từng
    // chuyến. Không bọc giao dịch: mỗi lần tra có giao dịch riêng; quan hệ LAZY vẫn nạp nhờ open-in-view của request.
    public Result transport(LocalDate from, LocalDate to) {
        LocalDate[] r = range(from, to);
        com.ecotel.thong_ke_cao_son.service.DataScope scope = com.ecotel.thong_ke_cao_son.service.DataScope.of(
                com.ecotel.thong_ke_cao_son.service.DataScope.TRANSPORT); // Phạm vi dữ liệu (2026-12-08)
        List<TransportReportTrip> trips = tripRepository.findByReportDateBetween(r[0], r[1]).stream()
                .filter(t -> t.getStatus() != ApprovalStatus.DRAFT)
                .filter(t -> scope.allows(t.getCreatedBy(),
                        t.getTransportReport().getVehicle() != null ? t.getTransportReport().getVehicle().getDepartment() : null))
                .toList();
        return TripBaseCalculator.withMemo(() -> compute(trips));
    }

    /**
     * DASHBOARD = Sản lượng nhanh Vận tải (2026-12-08, chủ dự án: "nối Dashboard với sản lượng trong tab của nhập liệu vận tải.
     * Theo tương đương đơn vị tính" + "Km = Tổng CĐ toàn tuyến trong bảng nhập liệu vận tải"). Cùng chuyến + cùng cách tính với
     * {@link #transport} (một dòng/chuyến), rồi CỘNG SẴN tại máy chủ theo (ngày, ca, đơn vị xe, đơn vị máy xúc, chủng loại xe) —
     * trình duyệt chỉ nhận vài trăm dòng gom, không phải từng chuyến (PERFORMANCE_CONVENTIONS: không trả tất cả).
     * m³ = Tổng m3, tấn = Tổng KLVC, Tkm = Tổng Tkm, chuyến = Số chuyến, lít = NL tiêu hao theo ĐM, km = Σ "CĐ toàn tuyến (km)"
     * × Số chuyến (cột nhập ở Báo chuyến; chủ dự án chốt "CĐ x số chuyến"). Không áp Phạm vi dữ liệu: Dashboard là trang thống kê ("thống kê thì theo thống kê thôi").
     */
    /**
     * Thêm 2026-12-09 (chủ dự án: tách Than / Đất, Km bình quân, Nhiên liệu bình quân): {@code kmTripCount} = số chuyến CÓ khai CĐ
     * toàn tuyến (mẫu số của Km bình quân); {@code vtTonThan/vtFuelThan} = tấn của các chuyến Vận tải THAN và NL LĨNH của phiếu chia theo số chuyến (đổi 2026-12-09 từ NL ĐM; chỉ tính phiếu đã nhập NL lĩnh),
     * {@code vtM3Dat/vtFuelDat} = m³ và NL lĩnh phân bổ của các chuyến ĐẤT — để trình duyệt chia ra lít/tấn, lít/m³; {@code ktThanTon}
     * / {@code ktDatM3} = tấn Than và m³ Đất theo bảng KHAI THÁC (cột Tổng tấn / Tổng m3 của form Nhập liệu Khai thác).
     */
    public record DashRow(String productionDate, String shiftName, String vehicleDepartmentName,
                          String excavatorDepartmentName, String vehicleTypeName, int tripCount, BigDecimal totalM3,
                          BigDecimal totalTon, BigDecimal totalTkm, BigDecimal totalKmTransport,
                          BigDecimal fuelBaseConsumption, int kmTripCount, BigDecimal vtTonThan, BigDecimal vtFuelThan,
                          BigDecimal vtM3Dat, BigDecimal vtFuelDat, BigDecimal ktThanTon, BigDecimal ktDatM3,
                          BigDecimal vtTkm, BigDecimal ktFuelDat, BigDecimal ktM3Fuel,
                          /** 2026-12-22 (chủ dự án: "Cho lọc chủng loại máy xúc bên cạnh") — chủng loại MÁY XÚC của chuyến, khoá gom thứ 6 */
                          String excavatorTypeName,
                          /** 2026-12-22 (chủ dự án: "2 bên lấy dữ liệu riêng biệt nhau"): Tổng m3 (Đất + Than) theo bảng KHAI THÁC — thẻ "Tổng m3" nhóm Khai thác */
                          BigDecimal ktTotalM3,
                          /** nguồn của dòng gom: "VT" (bảng Nhập liệu Vận tải) / "KT" (bảng Nhập liệu Khai thác) — mỗi nhóm thẻ chỉ cộng dòng của nó */
                          String source) {}

    /** Chủng loại máy xúc (danh mục Chủng loại máy xúc của thiết bị) — mã, không có thì tên. */
    private static String excavatorTypeOf(Device ex) {
        return ex != null && ex.getExcavatorType() != null
                ? firstNonBlank(ex.getExcavatorType().getCode(), ex.getExcavatorType().getName()) : null;
    }

    /** {@code stale} = bản cũ trả tạm trong lúc dựng lại ngầm (DashboardCache) — trình duyệt tự hỏi lại sau vài giây. */
    public record Dashboard(List<DashRow> rows, int failedTrips, String fromDate, String toDate, boolean stale,
                            List<DeviceFuel> devices) {
        public Dashboard(List<DashRow> rows, int failedTrips, String fromDate, String toDate) {
            this(rows, failedTrips, fromDate, toDate, false, List.of());
        }

        public Dashboard(List<DashRow> rows, int failedTrips, String fromDate, String toDate, List<DeviceFuel> devices) {
            this(rows, failedTrips, fromDate, toDate, false, devices);
        }

        public Dashboard asStale() {
            return new Dashboard(rows, failedTrips, fromDate, toDate, true, devices);
        }
    }

    /**
     * Nhiên liệu theo TỪNG ĐẦU XE / ĐẦU MÁY cả khoảng ngày (2026-12-22, chủ dự án: "khi di chuột vào ô nhiên liệu bình quân đó sẽ
     * nổi lên bảng theo từng đầu máy / đầu xe"). Cùng công thức hai thẻ NL bình quân: {@code group} "VT" — liters = NL sử dụng của
     * phiếu (chia theo số chuyến đã phân loại), base = Tkm của đúng các chuyến đó, output = Tkm mọi chuyến đã phân loại; "KT" —
     * liters = NL sử dụng báo cáo máy xúc, base = sản lượng m³ (Đất + Than) của các chuyến có NL, output = m³ mọi chuyến đã phân loại.
     * liters = null khi thiết bị chưa có phiếu nào khai nhiên liệu. Vài trăm thiết bị — không phải từng chuyến.
     */
    public record DeviceFuel(String group, String code, String typeName, String department,
                             BigDecimal liters, BigDecimal base, BigDecimal output) {}

    /** NL SỬ DỤNG của phiếu Vận tải (đầu + lĩnh − cuối; ưu tiên cột đã lưu) — null khi phiếu chưa khai nhiên liệu. */
    private static Double usedFuelOf(TransportReport rep) {
        boolean entered = rep.getFuelBeginning() != null || rep.getFuelReceived() != null || rep.getFuelEnding() != null;
        if (!entered) return null;
        return rep.getFuelUsed() != null ? rep.getFuelUsed()
                : (rep.getFuelBeginning() != null ? rep.getFuelBeginning() : 0)
                  + (rep.getFuelReceived() != null ? rep.getFuelReceived() : 0)
                  - (rep.getFuelEnding() != null ? rep.getFuelEnding() : 0);
    }

    /** NL tiêu hao của báo cáo máy xúc — null khi báo cáo chưa khai nhiên liệu. */
    private static Double usedFuelOf(com.ecotel.thong_ke_cao_son.model.ExcavationReport h) {
        return h != null && (h.getFuelBeginning() != null || h.getFuelReceived() != null || h.getFuelEnding() != null)
                ? h.getFuelUsed() : null;
    }

    static List<DeviceFuel> deviceFuel(List<TransportReportTrip> trips, List<Row> rows,
                                       List<com.ecotel.thong_ke_cao_son.model.ExcavationReportTrip> ktTrips, List<Row> ktRows) {
        Map<List<String>, BigDecimal[]> acc = new LinkedHashMap<>(); // [liters, base, output, hasFuel(0/1)]
        Map<TransportReport, Long> vtWeight = new IdentityHashMap<>();
        for (int i = 0; i < rows.size(); i++)
            if (rows.get(i).kind() != null) vtWeight.merge(trips.get(i).getTransportReport(), weightOf(rows.get(i)), Long::sum);
        for (int i = 0; i < rows.size(); i++) {
            Row row = rows.get(i);
            if (row.kind() == null) continue;
            TransportReport rep = trips.get(i).getTransportReport();
            Device v = rep.getVehicle();
            String type = v != null && v.getVehicleType() != null ? firstNonBlank(v.getVehicleType().getCode(), v.getVehicleType().getName()) : null;
            BigDecimal[] a = acc.computeIfAbsent(Arrays.asList("VT", v != null ? v.getCode() : null, type, row.pxvt()), k -> zeros(4));
            add(a, 2, row.tkm());
            Double used = usedFuelOf(rep);
            if (used != null) {
                add(a, 0, share(used, row, vtWeight.getOrDefault(rep, 1L)));
                add(a, 1, row.tkm());
                a[3] = BigDecimal.ONE;
            }
        }
        Map<com.ecotel.thong_ke_cao_son.model.ExcavationReport, Long> ktWeight = new IdentityHashMap<>();
        for (int i = 0; i < ktRows.size(); i++) {
            var h = ktTrips.get(i).getExcavationReport();
            if (h != null && ktRows.get(i).kind() != null) ktWeight.merge(h, weightOf(ktRows.get(i)), Long::sum);
        }
        for (int i = 0; i < ktRows.size(); i++) {
            Row row = ktRows.get(i);
            if (row.kind() == null) continue; // mọi chuyến đã phân loại (Đất + Than) — sản lượng m³, như thẻ NL bình quân (KT)
            var h = ktTrips.get(i).getExcavationReport();
            Device ex = h != null ? h.getExcavatorDevice() : null;
            BigDecimal[] a = acc.computeIfAbsent(Arrays.asList("KT", ex != null ? ex.getCode() : row.excavator(), excavatorTypeOf(ex), row.deviceManager()), k -> zeros(4));
            add(a, 2, row.m3());
            Double used = usedFuelOf(h);
            if (used != null) {
                add(a, 0, share(used, row, ktWeight.getOrDefault(h, 1L)));
                add(a, 1, row.m3());
                a[3] = BigDecimal.ONE;
            }
        }
        List<DeviceFuel> out = new ArrayList<>(acc.size());
        acc.forEach((k, a) -> out.add(new DeviceFuel(k.get(0), k.get(1), k.get(2), k.get(3),
                a[3].signum() > 0 ? a[0] : null, a[1], a[2])));
        return out;
    }

    private static BigDecimal share(double used, Row row, long headerWeight) {
        return BigDecimal.valueOf(used).multiply(BigDecimal.valueOf(weightOf(row)))
                .divide(BigDecimal.valueOf(Math.max(headerWeight, 1L)), 6, java.math.RoundingMode.HALF_UP);
    }

    private static BigDecimal[] zeros(int n) {
        BigDecimal[] a = new BigDecimal[n];
        Arrays.fill(a, BigDecimal.ZERO);
        return a;
    }

    public Dashboard transportDashboard(LocalDate from, LocalDate to) {
        long t0 = System.nanoTime();
        Dashboard d = transportDashboardInner(from, to);
        // đo thời gian dựng Dashboard (2026-12-10: "đổi ngày dữ liệu không chuyển" — nghi máy chủ chậm khi cộng cả khoảng ngày)
        org.slf4j.LoggerFactory.getLogger(QuickProductionService.class).info("[DASHBOARD] {} → {}: {} dòng gom trong {} ms",
                d.fromDate(), d.toDate(), d.rows().size(), (System.nanoTime() - t0) / 1_000_000);
        return d;
    }

    private Dashboard transportDashboardInner(LocalDate from, LocalDate to) {
        LocalDate[] r = range(from, to);
        long t0 = System.nanoTime();
        List<TransportReportTrip> trips = tripRepository.findByReportDateBetween(r[0], r[1]).stream()
                .filter(t -> t.getStatus() != ApprovalStatus.DRAFT)
                .toList();
        long t1 = System.nanoTime();
        Result res = TripBaseCalculator.withMemo(() -> compute(trips));
        long t2 = System.nanoTime();
        List<DashRow> out = new ArrayList<>(aggregate(trips, res.rows()));
        // Than / Đất theo bảng KHAI THÁC (2026-12-09): cùng khoảng ngày, trừ nháp, không áp Phạm vi dữ liệu (Dashboard là trang thống kê)
        List<com.ecotel.thong_ke_cao_son.model.ExcavationReportTrip> ktTrips = excavationTripRepository.findForReconciliation(r[0], r[1], null, null);
        long t3 = System.nanoTime();
        List<Row> ktRows = computeMining(ktTrips).rows();
        out.addAll(aggregateMining(ktTrips, ktRows));
        List<DeviceFuel> devices = deviceFuel(trips, res.rows(), ktTrips, ktRows);
        long t4 = System.nanoTime();
        org.slf4j.LoggerFactory.getLogger(QuickProductionService.class).info(
                "[DASHBOARD] giai đoạn: đọc {} chuyến VT {} ms · tính VT {} ms · đọc {} chuyến KT {} ms · tính KT {} ms",
                trips.size(), (t1 - t0) / 1_000_000, (t2 - t1) / 1_000_000, ktTrips.size(), (t3 - t2) / 1_000_000, (t4 - t3) / 1_000_000);
        return new Dashboard(out, res.failedTrips(), r[0].toString(), r[1].toString(), devices);
    }

    /** Gom dòng Khai thác theo cùng khoá (ngày, ca, đơn vị xe, đơn vị máy xúc, chủng loại xe) — chỉ điền hai cột Khai thác. */
    static List<DashRow> aggregateMining(List<com.ecotel.thong_ke_cao_son.model.ExcavationReportTrip> trips, List<Row> rows) {
        Map<List<String>, BigDecimal[]> sums = new LinkedHashMap<>();
        // tổng Số chuyến (đã phân loại) của từng báo cáo máy xúc — để chia NL lĩnh của báo cáo cho các chuyến (như Vận tải)
        Map<com.ecotel.thong_ke_cao_son.model.ExcavationReport, Long> headerWeight = new IdentityHashMap<>();
        for (int i = 0; i < rows.size(); i++) {
            var h = trips.get(i).getExcavationReport();
            if (h != null && rows.get(i).kind() != null) headerWeight.merge(h, weightOf(rows.get(i)), Long::sum);
        }
        for (int i = 0; i < rows.size(); i++) {
            Row row = rows.get(i);
            Device v = trips.get(i).getVehicle();
            String type = v != null && v.getVehicleType() != null ? firstNonBlank(v.getVehicleType().getCode(), v.getVehicleType().getName()) : null;
            var rep = trips.get(i).getExcavationReport();
            List<String> key = Arrays.asList(row.date(), row.shift(), row.pxvt(), row.deviceManager(), type,
                    excavatorTypeOf(rep != null ? rep.getExcavatorDevice() : null));
            BigDecimal[] s = sums.computeIfAbsent(key, k -> zeros(5));
            if (row.kind() != null) add(s, 4, row.m3()); // Tổng m3 bảng Khai thác (chuyến đã phân loại)
            if ("THAN".equals(row.kind())) add(s, 0, row.ton());
            else if ("DAT".equals(row.kind())) add(s, 1, row.m3());
            // NL bình quân Khai thác — 2026-12-22 (chủ dự án: "nhiên liệu bình quân là nhiên liệu sử dụng / 1000 m3 (sản lượng m3)"):
            // NL SỬ DỤNG của báo cáo máy xúc (đầu + lĩnh − cuối) chia theo số chuyến cho MỌI chuyến đã phân loại (Đất + Than), mẫu số =
            // Tổng m3 (sản lượng m³) của đúng các chuyến đó; trình duyệt × 1000 (L/1000m³). Trước đây: chỉ chuyến Đất, L/100m³.
            // Chỉ báo cáo ĐÃ KHAI nhiên liệu — fuelUsed của báo cáo chưa khai vẫn lưu 0, tính vào sẽ làm loãng mẫu số.
            if (row.kind() != null) {
                var h = trips.get(i).getExcavationReport();
                Double received = usedFuelOf(h);
                if (received != null) {
                    add(s, 3, row.m3());
                    add(s, 2, share(received, row, headerWeight.getOrDefault(h, 1L)));
                }
            }
        }
        List<DashRow> out = new ArrayList<>(sums.size());
        sums.forEach((k, s) -> out.add(new DashRow(k.get(0), k.get(1), k.get(2), k.get(3), k.get(4), 0,
                BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO,
                0, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, s[0], s[1], BigDecimal.ZERO, s[2], s[3], k.get(5), s[4], "KT")));
        return out;
    }

    /** Gom từng dòng chuyến (rows[i] ứng với trips[i] — {@link #compute} giữ đúng thứ tự). */
    static List<DashRow> aggregate(List<TransportReportTrip> trips, List<Row> rows) {
        Map<List<String>, BigDecimal[]> sums = new LinkedHashMap<>();
        Map<List<String>, Integer> tripCounts = new HashMap<>();
        Map<List<String>, Integer> kmTrips = new HashMap<>();
        // tổng Số chuyến (đã phân loại Than/Đất) của từng phiếu — để chia NL lĩnh của phiếu cho các chuyến (một lượt, không O(n²))
        Map<TransportReport, Long> headerWeight = new IdentityHashMap<>();
        for (int i = 0; i < rows.size(); i++) {
            if (rows.get(i).kind() != null) headerWeight.merge(trips.get(i).getTransportReport(), weightOf(rows.get(i)), Long::sum);
        }
        for (int i = 0; i < rows.size(); i++) {
            Row row = rows.get(i);
            TransportReportTrip t = trips.get(i);
            Device v = t.getTransportReport().getVehicle();
            String type = v != null && v.getVehicleType() != null
                    ? firstNonBlank(v.getVehicleType().getCode(), v.getVehicleType().getName()) : null;
            List<String> key = Arrays.asList(row.date(), row.shift(), row.pxvt(), row.deviceManager(), type, excavatorTypeOf(t.getExcavator()));
            BigDecimal[] s = sums.computeIfAbsent(key, k -> new BigDecimal[]{
                    BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO,
                    BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO});
            add(s, 0, row.m3());
            add(s, 1, row.ton());
            add(s, 2, row.tkm());
            // km = CĐ toàn tuyến × Số chuyến (2026-12-08, chủ dự án chốt "CĐ x số chuyến") — như totalKmTransport của Sản lượng thống kê
            add(s, 3, t.getTotalRouteDistanceKm() != null && row.trips() != null
                    ? BigDecimal.valueOf(t.getTotalRouteDistanceKm()).multiply(BigDecimal.valueOf(row.trips())) : null);
            add(s, 4, row.fuel());
            // NL bình quân (2026-12-09, chủ dự án: "Nhiên liệu bình quân = Tổng nhiên liệu lĩnh / sản lượng"; bản cũ chia NL theo ĐM nên
            // Than = 0 khi chưa có lưới ĐM): lít/tấn của chuyến THAN, lít/m³ của chuyến ĐẤT. Tử số = NL LĨNH của phiếu (ngày-ca-xe) chia cho
            // các chuyến của phiếu theo số chuyến; mẫu số = sản lượng của đúng các chuyến đó — phiếu chưa nhập NL lĩnh thì không vào cả hai.
            // 2026-12-21 (chủ dự án: "nhiên liệu bình quân lấy cột nhiên liệu sử dụng của vận tải chia cho tổng Tkm"): tử số = NL SỬ DỤNG
            // (tồn đầu + lĩnh − tồn cuối, cột "NL sử dụng" của Bảng báo nhiên liệu), không phải NL lĩnh; chỉ phiếu ĐÃ khai nhiên liệu
            // (có ít nhất một trong tồn đầu / lĩnh / tồn cuối) — fuelUsed của phiếu chưa khai vẫn lưu 0 và sẽ làm loãng bình quân.
            TransportReport rep = t.getTransportReport();
            boolean fuelEntered = rep.getFuelBeginning() != null || rep.getFuelReceived() != null || rep.getFuelEnding() != null;
            Double received = fuelEntered
                    ? (rep.getFuelUsed() != null ? rep.getFuelUsed()
                    : (rep.getFuelBeginning() != null ? rep.getFuelBeginning() : 0)
                      + (rep.getFuelReceived() != null ? rep.getFuelReceived() : 0)
                      - (rep.getFuelEnding() != null ? rep.getFuelEnding() : 0))
                    : null;
            if (received != null && row.kind() != null) {
                BigDecimal share = BigDecimal.valueOf(received).multiply(BigDecimal.valueOf(weightOf(row)))
                        .divide(BigDecimal.valueOf(Math.max(headerWeight.getOrDefault(t.getTransportReport(), 1L), 1L)), 6, java.math.RoundingMode.HALF_UP);
                if ("THAN".equals(row.kind())) { add(s, 5, row.ton()); add(s, 6, share); }
                else { add(s, 7, row.m3()); add(s, 8, share); }
                // 2026-12-10 (chủ dự án: "Tổng nhiên liệu / Tkm / 1000", nhóm Vận tải): Tkm của ĐÚNG các chuyến (Than + Đất) thuộc phiếu có NL lĩnh — mẫu số L/1000Tkm
                add(s, 9, row.tkm());
            }
            if (t.getTotalRouteDistanceKm() != null && row.trips() != null) kmTrips.merge(key, row.trips(), Integer::sum);
            tripCounts.merge(key, row.trips() != null ? row.trips() : 0, Integer::sum);
        }
        List<DashRow> out = new ArrayList<>(sums.size());
        sums.forEach((k, s) -> out.add(new DashRow(k.get(0), k.get(1), k.get(2), k.get(3), k.get(4),
                tripCounts.get(k), s[0], s[1], s[2], s[3], s[4], kmTrips.getOrDefault(k, 0), s[5], s[6], s[7], s[8],
                BigDecimal.ZERO, BigDecimal.ZERO, s[9], BigDecimal.ZERO, BigDecimal.ZERO, k.get(5), BigDecimal.ZERO, "VT")));
        return out;
    }

    private static long weightOf(Row row) {
        return row.trips() != null && row.trips() > 0 ? row.trips() : 1;
    }

    private static void add(BigDecimal[] s, int i, BigDecimal v) {
        if (v != null) s[i] = s[i].add(v);
    }

    Result compute(List<TransportReportTrip> trips) {
        Map<YearMonth, Map<String, MatrixGridResponse>> gridsByMonth = new HashMap<>();
        FuelNormFactorSet factors = fuelCalculator.loadFactors();
        Set<TransportReportTrip> firstOfShift = firstEntered(trips, t -> shiftVehicleKey(t.getTransportReport().getReportDate(),
                t.getTransportReport().getShift(), t.getTransportReport().getVehicle()), TransportReportTrip::getId);
        Issues issues = new Issues();
        int failed = 0;
        List<Row> rows = new ArrayList<>(trips.size());
        for (TransportReportTrip t : trips) {
            TransportReport h = t.getTransportReport();
            Device v = h.getVehicle();
            String date = h.getReportDate() != null ? h.getReportDate().toString() : null;
            String shift = h.getShift() != null ? String.valueOf(h.getShift().getName()) : null;
            String vehicleCode = v != null ? v.getCode() : null;
            int shiftVehicle = firstOfShift.contains(t) ? 1 : 0;

            BigDecimal m3 = null, ton = null, tkm = null, fuel = null;
            String kind = null;
            String issue = null;
            try {
                TripBaseResult base = baseCalculator.calculate(t);
                m3 = base.getTotalM3();
                ton = base.getTotalTon();
                tkm = base.getTotalTkm();
                kind = base.isCoal() ? "THAN" : ProductionKeys.isEarth(base.getAcceptanceProduct()) ? "DAT" : null;
                if (h.getReportDate() != null) {
                    Map<String, MatrixGridResponse> grids = gridsByMonth.computeIfAbsent(YearMonth.from(h.getReportDate()),
                            ym -> loadFuelGrids(h.getReportDate()));
                    if (!grids.isEmpty()) {
                        FuelResult f = fuelCalculator.calculate(t, base, grids, factors);
                        fuel = f.getBaseConsumption();
                    }
                }
            } catch (BadRequestException e) {
                failed++;
                issues.add(e.getMessage(), date);
                issue = reasonOf(e.getMessage());
            }
            rows.add(new Row(t.getId(), date, shift, code(v != null ? v.getDepartment() : null),
                    code(t.getExcavator() != null ? t.getExcavator().getDepartment() : null),
                    t.getExcavator() != null ? t.getExcavator().getCode() : null,
                    t.getExcavationArea() != null ? t.getExcavationArea().getCode() : null,
                    kind,
                    t.getUnloadingPoint() != null ? firstNonBlank(t.getUnloadingPoint().getCode(), t.getUnloadingPoint().getName()) : null,
                    vehicleTypeRank(v), vehicleCode, t.getUnloadingFloor(),
                    t.getReceivingFloor() != null ? String.valueOf(t.getReceivingFloor()) : null,
                    t.getLoadingPoint() != null ? firstNonBlank(t.getLoadingPoint().getCode(), t.getLoadingPoint().getName()) : null,
                    t.getCargoType() != null ? firstNonBlank(t.getCargoType().getCode(), t.getCargoType().getName()) : null,
                    t.getTripCount(), shiftVehicle, m3, ton, tkm, fuel, issue));
        }
        return new Result(rows, issues.list(), failed);
    }

    /**
     * SẢN LƯỢNG NHANH — Khai thác, theo số Khai thác TỰ NHẬP (2026-12-06, chủ dự án chọn "Số KT tự nhập"): mỗi chuyến
     * Khai thác đã nhập (trừ nháp, chưa cần duyệt) → một dòng, số liệu = đúng các cột TỰ TÍNH đang hiện trên form Nhập
     * liệu Khai thác ({@link com.ecotel.thong_ke_cao_son.service.ExcavationTripMetricsService}): Tổng m3 (Đất), Tổng tấn
     * (Than). Khai thác không nhập cung độ → KHÔNG có Tkm. Phạm vi đơn vị như màn Nhập liệu Khai thác (đơn vị người nhập,
     * chuyến cũ → đơn vị máy xúc).
     */
    // KHÔNG @Transactional — cùng lý do với transport() (lỗi tra danh mục không được huỷ cả lượt).
    public Result mining(LocalDate from, LocalDate to) {
        LocalDate[] r = range(from, to);
        com.ecotel.thong_ke_cao_son.service.DataScope scope = com.ecotel.thong_ke_cao_son.service.DataScope.of(
                com.ecotel.thong_ke_cao_son.service.DataScope.EXCAVATION); // Phạm vi dữ liệu (2026-12-08)
        List<com.ecotel.thong_ke_cao_son.model.ExcavationReportTrip> trips =
                excavationTripRepository.findForReconciliation(r[0], r[1], null, null).stream()
                        .filter(t -> scope.allows(t.getCreatedBy(),
                                t.getExcavationReport().getExcavatorDevice() != null
                                        ? t.getExcavationReport().getExcavatorDevice().getDepartment() : null))
                        .toList();
        return computeMining(trips);
    }

    Result computeMining(List<com.ecotel.thong_ke_cao_son.model.ExcavationReportTrip> trips) {
        // một giao dịch đọc chung cho cả lượt (xem ExcavationTripMetricsService.inReadTransaction) — nhanh gấp nhiều lần
        return excavationMetrics.inReadTransaction(() -> computeMiningInner(trips));
    }

    private Result computeMiningInner(List<com.ecotel.thong_ke_cao_son.model.ExcavationReportTrip> trips) {
        var cache = new com.ecotel.thong_ke_cao_son.service.ExcavationTripMetricsService.Cache();
        Set<com.ecotel.thong_ke_cao_son.model.ExcavationReportTrip> firstOfShift = firstEntered(trips,
                t -> shiftVehicleKey(t.getExcavationReport().getReportDate(), t.getExcavationReport().getShift(), t.getVehicle()),
                com.ecotel.thong_ke_cao_son.model.ExcavationReportTrip::getId);
        Issues issues = new Issues();
        int failed = 0;
        List<Row> rows = new ArrayList<>(trips.size());
        for (var t : trips) {
            var h = t.getExcavationReport();
            Device v = t.getVehicle();
            Device exc = h.getExcavatorDevice();
            String date = h.getReportDate() != null ? h.getReportDate().toString() : null;
            String shift = h.getShift() != null ? String.valueOf(h.getShift().getName()) : null;
            String vehicleCode = v != null ? v.getCode() : null;
            int shiftVehicle = firstOfShift.contains(t) ? 1 : 0;

            var m = excavationMetrics.compute(t, cache);
            BigDecimal m3 = m.getTotalM3();
            BigDecimal ton = m.getTotalTon();
            String issue = null;
            if (m3 == null && ton == null) {
                failed++;
                List<String> w = m.getWarnings();
                String message = w == null || w.isEmpty() ? "chưa tính được Tổng m3 / Tổng tấn (thiếu Mô hình, Tỷ trọng hoặc Phân loại)"
                        : w.get(0);
                issues.add(message, date);
                issue = reasonOf(message);
            }
            rows.add(new Row(t.getId(), date, shift, code(v != null ? v.getDepartment() : null),
                    code(exc != null ? exc.getDepartment() : null),
                    exc != null ? exc.getCode() : null,
                    t.getExcavationArea() != null ? t.getExcavationArea().getCode() : null,
                    m.getKind(),
                    t.getUnloadingPoint() != null ? firstNonBlank(t.getUnloadingPoint().getCode(), t.getUnloadingPoint().getName()) : null,
                    vehicleTypeRank(v), vehicleCode, null, h.getExcavationFloor(),
                    t.getReceivingPoint() != null ? firstNonBlank(t.getReceivingPoint().getCode(), t.getReceivingPoint().getName())
                            : h.getReceivingLocation() != null ? firstNonBlank(h.getReceivingLocation().getCode(), h.getReceivingLocation().getName()) : null,
                    t.getCargoType() != null ? firstNonBlank(t.getCargoType().getCode(), t.getCargoType().getName()) : null,
                    t.getTripCount(), shiftVehicle, m3, ton, null, null, issue));
        }
        return new Result(rows, issues.list(), failed);
    }

    // ── NHIÊN LIỆU NHANH ──────────────────────────────────────────────────

    /**
     * NHIÊN LIỆU NHANH (2026-12-27, chủ dự án: "Nhiên liệu nhanh giống Sản lượng nhanh cho các đơn vị Vận tải / Khai thác", mẫu PivotTable
     * theo Số xe): mỗi PHIẾU (ngày, ca, xe / máy xúc) một dòng — số nhiên liệu đúng như người nhập ghi (tồn đầu, lĩnh, tồn cuối, tiêu thụ);
     * Vận tải thêm NL tiêu hao theo ĐM (cột BG) và NL quyết toán = ĐM + các khoản BSNL (ĐMNL xe QĐ 1828, cột BP), cộng từ các chuyến của
     * phiếu; chênh lệch = tiêu thụ − quyết toán. Khai thác chưa có định mức cho máy xúc nên ba cột đó để trống.
     */
    public record FuelRow(
            Long tripId, String date, String shift, String pxvt, String deviceManager, String excavator, String vehicleTypeRank,
            String vehicleCode, String receivingFloor, Integer trips,
            BigDecimal fuelStart, BigDecimal fuelReceived, BigDecimal fuelEnd, BigDecimal fuelUsed,
            BigDecimal fuel, BigDecimal fuelSettle, BigDecimal fuelDiff,
            @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL) String issue) {}

    /** {@code failedTrips} = số phiếu bị báo (chưa khai nhiên liệu / chưa tính được định mức). */
    public record FuelSheet(List<FuelRow> rows, List<Issue> issues, int failedTrips) {}

    static final String NO_FUEL_ENTERED = "Phiếu chưa khai nhiên liệu";

    // KHÔNG @Transactional — cùng lý do với transport().
    public FuelSheet transportFuel(LocalDate from, LocalDate to) {
        LocalDate[] r = range(from, to);
        com.ecotel.thong_ke_cao_son.service.DataScope scope = com.ecotel.thong_ke_cao_son.service.DataScope.of(
                com.ecotel.thong_ke_cao_son.service.DataScope.TRANSPORT);
        List<TransportReportTrip> trips = tripRepository.findByReportDateBetween(r[0], r[1]).stream()
                .filter(t -> t.getStatus() != ApprovalStatus.DRAFT)
                .filter(t -> scope.allows(t.getCreatedBy(),
                        t.getTransportReport().getVehicle() != null ? t.getTransportReport().getVehicle().getDepartment() : null))
                .toList();
        return TripBaseCalculator.withMemo(() -> computeTransportFuel(trips));
    }

    FuelSheet computeTransportFuel(List<TransportReportTrip> trips) {
        Map<YearMonth, Map<String, MatrixGridResponse>> gridsByMonth = new HashMap<>();
        FuelNormFactorSet factors = fuelCalculator.loadFactors();
        Issues issues = new Issues();
        List<FuelRow> rows = new ArrayList<>();
        int flagged = 0;
        for (List<TransportReportTrip> group : byHeader(trips, TransportReportTrip::getTransportReport)) {
            TransportReport h = group.get(0).getTransportReport();
            Device v = h.getVehicle();
            String date = h.getReportDate() != null ? h.getReportDate().toString() : null;
            int tripCount = 0;
            BigDecimal norm = null, settle = null;
            String issue = null;
            for (TransportReportTrip t : group) {
                tripCount += t.getTripCount() != null ? t.getTripCount() : 0;
                try {
                    TripBaseResult base = baseCalculator.calculate(t);
                    Map<String, MatrixGridResponse> grids = h.getReportDate() == null ? Map.of()
                            : gridsByMonth.computeIfAbsent(YearMonth.from(h.getReportDate()), ym -> loadFuelGrids(h.getReportDate()));
                    FuelResult f = grids.isEmpty() ? null : fuelCalculator.calculate(t, base, grids, factors);
                    if (f == null || f.getBaseConsumption() == null) {
                        if (issue == null) issue = f == null || f.getWarnings() == null || f.getWarnings().isEmpty()
                                ? "chưa có lưới Định mức nhiên liệu" : reasonOf(f.getWarnings().get(0));
                    } else {
                        norm = plus(norm, f.getBaseConsumption());
                        settle = plus(settle, f.getTotalBeforeAdjustment());
                    }
                } catch (BadRequestException e) {
                    if (issue == null) issue = reasonOf(e.getMessage());
                }
            }
            Double used = usedFuelOf(h);
            if (used == null) issue = NO_FUEL_ENTERED;
            if (issue != null) {
                flagged++;
                issues.add(issue, date);
            }
            rows.add(new FuelRow(h.getId(), date, h.getShift() != null ? String.valueOf(h.getShift().getName()) : null,
                    code(v != null ? v.getDepartment() : null), null, null, vehicleTypeRank(v), v != null ? v.getCode() : null, null,
                    tripCount, liters(h.getFuelBeginning()), liters(h.getFuelReceived()), liters(h.getFuelEnding()), liters(used),
                    norm, settle, difference(liters(used), settle), issue));
        }
        return new FuelSheet(rows, issues.list(), flagged);
    }

    public FuelSheet miningFuel(LocalDate from, LocalDate to) {
        LocalDate[] r = range(from, to);
        com.ecotel.thong_ke_cao_son.service.DataScope scope = com.ecotel.thong_ke_cao_son.service.DataScope.of(
                com.ecotel.thong_ke_cao_son.service.DataScope.EXCAVATION);
        List<com.ecotel.thong_ke_cao_son.model.ExcavationReportTrip> trips =
                excavationTripRepository.findForReconciliation(r[0], r[1], null, null).stream()
                        .filter(t -> scope.allows(t.getCreatedBy(),
                                t.getExcavationReport().getExcavatorDevice() != null
                                        ? t.getExcavationReport().getExcavatorDevice().getDepartment() : null))
                        .toList();
        return computeMiningFuel(trips);
    }

    FuelSheet computeMiningFuel(List<com.ecotel.thong_ke_cao_son.model.ExcavationReportTrip> trips) {
        Issues issues = new Issues();
        List<FuelRow> rows = new ArrayList<>();
        int flagged = 0;
        for (var group : byHeader(trips, com.ecotel.thong_ke_cao_son.model.ExcavationReportTrip::getExcavationReport)) {
            var h = group.get(0).getExcavationReport();
            Device exc = h.getExcavatorDevice();
            String date = h.getReportDate() != null ? h.getReportDate().toString() : null;
            int tripCount = group.stream().mapToInt(t -> t.getTripCount() != null ? t.getTripCount() : 0).sum();
            Double used = usedFuelOf(h);
            String issue = used == null ? NO_FUEL_ENTERED : null;
            if (issue != null) {
                flagged++;
                issues.add(issue, date);
            }
            rows.add(new FuelRow(h.getId(), date, h.getShift() != null ? String.valueOf(h.getShift().getName()) : null,
                    null, code(exc != null ? exc.getDepartment() : null), exc != null ? exc.getCode() : null, null, null,
                    h.getExcavationFloor(), tripCount,
                    liters(h.getFuelBeginning()), liters(h.getFuelReceived()), liters(h.getFuelEnding()), liters(used),
                    null, null, null, issue));
        }
        return new FuelSheet(rows, issues.list(), flagged);
    }

    /** Gom chuyến theo phiếu, giữ thứ tự xuất hiện (so phiếu theo đối tượng — trong một lượt đọc, cùng phiếu là cùng đối tượng). */
    private static <T, H> List<List<T>> byHeader(List<T> trips, java.util.function.Function<T, H> header) {
        Map<H, List<T>> seen = new IdentityHashMap<>();
        List<List<T>> out = new ArrayList<>();
        for (T t : trips) {
            seen.computeIfAbsent(header.apply(t), h -> {
                List<T> group = new ArrayList<>();
                out.add(group);
                return group;
            }).add(t);
        }
        return out;
    }

    private static BigDecimal liters(Double v) {
        return v == null ? null : BigDecimal.valueOf(v);
    }

    private static BigDecimal plus(BigDecimal a, BigDecimal b) {
        return b == null ? a : a == null ? b : a.add(b);
    }

    /** Tiêu thụ − quyết toán; vế thiếu tính là 0 (như PivotTable mẫu), thiếu cả hai thì để trống. */
    private static BigDecimal difference(BigDecimal used, BigDecimal settle) {
        if (used == null && settle == null) return null;
        return (used == null ? BigDecimal.ZERO : used).subtract(settle == null ? BigDecimal.ZERO : settle);
    }

    /**
     * Ca xe GIỐNG EXCEL (2026-12-07, chủ dự án: "bạn làm giống excel thế đi"): trong bảng tính người thống kê gõ số 1 vào
     * dòng chuyến NHẬP ĐẦU TIÊN của mỗi xe trong mỗi ca (cột W sheet nhập liệu, sheet tinh toan chỉ chép lại), PivotTable
     * cộng các số 1 đó. Ở đây: chuyến có mã (id) NHỎ NHẤT — tức nhập sớm nhất — của mỗi (ngày, ca, số xe) mang số 1, không
     * phụ thuộc thứ tự cơ sở dữ liệu trả về. Chuyến chưa có id (chỉ có trong test) xếp sau.
     */
    static <T> Set<T> firstEntered(List<T> trips, java.util.function.Function<T, String> key,
                                   java.util.function.Function<T, Long> id) {
        Map<String, T> first = new HashMap<>();
        for (T t : trips) {
            first.merge(key.apply(t), t, (cur, nxt) -> {
                Long a = id.apply(cur), b = id.apply(nxt);
                return b != null && (a == null || b < a) ? nxt : cur;
            });
        }
        Set<T> out = Collections.newSetFromMap(new IdentityHashMap<>());
        out.addAll(first.values());
        return out;
    }

    private static String shiftVehicleKey(LocalDate date, com.ecotel.thong_ke_cao_son.model.Shift shift, Device vehicle) {
        return date + "|" + (shift != null ? String.valueOf(shift.getName()) : null) + "|" + (vehicle != null ? vehicle.getCode() : null);
    }

    /**
     * Lưới nào có thì nạp, lưới nào thiếu thì BỎ QUA — như ProductionCalculationService.loadFuelGrids. Lỗi thật 2026-12-07
     * (chủ dự án: "sao nhiên liệu định mức chưa lên"): bản cũ trả RỖNG khi thiếu BẤT KỲ lưới nào ⇒ chưa khai lưới
     * HS_DIEU_CHINH_NLDM (chỉ dùng cho ĐM hiện hành, không dùng cho cột này) làm cột "NL tiêu hao theo ĐM" trống toàn bộ,
     * dù NL tiêu hao theo ĐM chỉ cần lưới DMNL (FuelCalculator tự bỏ qua lưới null).
     */
    private Map<String, MatrixGridResponse> loadFuelGrids(LocalDate date) {
        Map<String, MatrixGridResponse> grids = new LinkedHashMap<>();
        for (String code : List.of("DMNL", "NANG_SUAT_XE", "HS_DIEU_CHINH_NLDM")) {
            try {
                grids.put(code, matrixService.getGridAt(code, date));
            } catch (RuntimeException e) {
                // thiếu lưới này → phần dùng lưới đó để trống, phần khác vẫn tính
            }
        }
        return grids;
    }

    /**
     * Bỏ tiền tố "Chuyến id=N: " và NGÀY trong câu báo ("có hiệu lực ngày 2026-12-03") để mọi ngày cùng một lý do gộp
     * thành một dòng (khoảng ngày ghi riêng ở {@link Issue}) — 2026-12-06, chủ dự án thấy cùng lý do lặp mỗi ngày một dòng.
     */
    static String reasonOf(String message) {
        if (message == null) return "Lỗi không rõ";
        return message.replaceFirst("^Chuyến id=\\d+:\\s*", "")
                .replaceAll("\\s*có hiệu lực ngày \\d{4}-\\d{2}-\\d{2}", "")
                .replaceAll("\\s*ngày \\d{4}-\\d{2}-\\d{2}", "")
                .trim();
    }

    private static String code(Department d) {
        return d == null ? null : firstNonBlank(d.getCode(), d.getName());
    }

    /** Chủng loại xe + Hạng xe (vd HD785_B) — như cột "Chung Loai xe + Hang xe" của bảng tính. */
    private static String vehicleTypeRank(Device v) {
        if (v == null || v.getVehicleType() == null) return null;
        String type = v.getVehicleType().getCode();
        String rank = v.getVehicleRank() != null ? v.getVehicleRank().getCode() : null;
        return rank == null || rank.isBlank() ? type : type + "_" + rank.trim();
    }

    private static String firstNonBlank(String a, String b) {
        return a != null && !a.isBlank() ? a.trim() : b;
    }

}
