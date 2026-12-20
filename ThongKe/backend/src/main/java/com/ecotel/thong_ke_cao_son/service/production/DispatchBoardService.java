package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.enums.ApprovalStatus;
import com.ecotel.thong_ke_cao_son.model.Department;
import com.ecotel.thong_ke_cao_son.enums.DeptEntryKind;
import com.ecotel.thong_ke_cao_son.model.Device;
import com.ecotel.thong_ke_cao_son.model.ExcavationReportTrip;
import com.ecotel.thong_ke_cao_son.repository.DeptEntryGridRepository;
import com.ecotel.thong_ke_cao_son.repository.ExcavationReportTripRepository;
import com.ecotel.thong_ke_cao_son.service.DateRangeGuard;
import com.ecotel.thong_ke_cao_son.service.DeptEntryService;
import com.ecotel.thong_ke_cao_son.service.deptentry.DeptEntryText;
import com.ecotel.thong_ke_cao_son.model.TransportReportTrip;
import com.ecotel.thong_ke_cao_son.repository.DeviceRepository;
import com.ecotel.thong_ke_cao_son.repository.TransportReportTripRepository;
import com.ecotel.thong_ke_cao_son.service.ReconciliationRowsCache;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;

/**
 * BẢNG ĐIỀU HÀNH của Dashboard (2026-12-19, chủ dự án: "Lên cho tôi bảng điều hành này ở dashboard (thêm tab) giống bên lệnh.
 * Tuy nhiên dữ liệu thì lấy đúng ở thống kê."). Cùng bố cục với Bảng điều hành bên Lệnh (WebApp services/excavatorBoard.js):
 * máy xúc → bao nhiêu xe vận tải, xe nào, xúc ở đâu, đổ ở đâu, sản lượng Đất / Than; nhưng nguồn là THỐNG KÊ chứ không phải
 * lệnh sản xuất.
 *
 * <p>Nguồn: chuyến NHẬP LIỆU VẬN TẢI của một ngày (trừ nháp, chưa cần duyệt) — đúng nguồn và đúng cách tính của tab Dashboard
 * bên cạnh (Sản lượng nhanh — Vận tải, {@link QuickProductionService#compute}): m³ = Tổng m3, tấn = Tổng KLVC, chuyến = Số
 * chuyến; Đất / Than theo Sản phẩm nghiệm thu của chuyến. Máy xúc = máy xúc ghi trên chuyến; Xúc = khu vực khai thác; Đổ = nơi
 * đổ. Máy xúc trong danh mục (chưa thanh lý) mà trong ngày chưa có chuyến vẫn hiện, 0 xe ("Chưa có chuyến").
 *
 * <p>Thống kê không có trạng thái lệnh đang chạy như bên Lệnh → "đang chạy" = có chuyến trong ngày (hoặc trong ca đang lọc).
 * Kết quả giữ theo (ngày, ca) tới khi dữ liệu đổi ({@link ReconciliationRowsCache#version()}).
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class DispatchBoardService {

    static final int MAX_ENTRIES = 16;

    private final TransportReportTripRepository tripRepository;
    private final DeviceRepository deviceRepository;
    private final QuickProductionService quickProductionService;
    private final ReconciliationRowsCache changeTracker;
    private final ExcavationReportTripRepository excavationTripRepository;
    private final DeptEntryService deptEntryService;
    private final DeptEntryGridRepository deptRepository;

    public record Dept(String code, String name) {}

    /** Sản lượng một loại vật liệu (Đất / Than). */
    public record Output(int trips, double cubicMeter, double ton) {}

    public record Vehicle(String id, String code, String vehicleNumber, String model, Dept department,
                          int trips, double cubicMeter, double ton, Output land, Output coal) {}

    /** {@code floors}: Tầng xúc (chỉ có ở Nhập liệu Khai thác; Vận tải để rỗng). */
    public record Excavator(String id, String code, String name, String model, Dept department,
                            List<String> locations, List<String> fromLocations, int vehicleCount, boolean running,
                            int trips, double cubicMeter, double ton, Output land, Output coal, List<Vehicle> vehicles,
                            List<String> floors) {}

    /** Một đầu xe của Phân xưởng vận tải: Nhận (Nơi nhận tải) / Dỡ (Nơi dỡ tải), số chuyến, Đất / Than. */
    public record Carrier(String id, String code, String model, Dept department, List<String> fromPoints, List<String> toPoints,
                          int trips, Output land, Output coal, double tkm) {}

    /** Một máy xúc của Sàng tuyển tiêu thụ (Nhập liệu Sàng tuyển): Đất (m³) / Than (tấn). */
    public record Stt(String excavator, int trips, int vehicleCount, double cubicMeter, double ton) {}

    /** Một máy của Cơ khí cầu đường / Công trường khoan (Nhập liệu của đơn vị): giờ hoạt động, mét khoan. */
    public record Work(String machine, String group, String place, int entries, double hours, double meters, double fuel) {}

    /** Các khối của Bảng điều hành, mỗi khối lấy từ Nhập liệu của chính nó. */
    public record Panels(List<Excavator> mining, List<Carrier> carriers, List<Stt> sangTuyen, List<Work> coKhi, List<Work> khoan,
                  Map<String, String> latestEntry) {
        static final Panels EMPTY = new Panels(List.of(), List.of(), List.of(), List.of(), List.of(), Map.of());
    }

    /**
     * @param noExcavatorTrips số chuyến (Số chuyến) chưa ghi máy xúc — không gắn được vào máy nào, báo riêng
     * @param failedTrips      số dòng chuyến chưa tính được m³/tấn (thiếu danh mục) — vẫn đếm chuyến, sản lượng để 0
     * @param date,toDate      khoảng ngày đang xem (một ngày thì bằng nhau)
     */
    public record Board(String date, String toDate, String shift, String generatedAt, List<Excavator> excavators,
                        int noExcavatorTrips, int failedTrips, String latestDate, Panels panels) {
        /** Cùng bảng, kèm ngày gần nhất có số liệu (chỉ điền khi khoảng đang xem chưa có chuyến nào). */
        Board withLatestDate(String d) {
            return new Board(date, toDate, shift, generatedAt, excavators, noExcavatorTrips, failedTrips, d, panels);
        }

        Board withPanels(Panels p) {
            return new Board(date, toDate, shift, generatedAt, excavators, noExcavatorTrips, failedTrips, latestDate, p);
        }
    }

    private record Entry(long version, Board board) {}

    private final Map<String, Entry> cache = new LinkedHashMap<>(16, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<String, Entry> eldest) {
            return size() > MAX_ENTRIES;
        }
    };

    /** Một ngày, tuỳ chọn một ca (giữ cho kiểm thử và gọi cũ). */
    public Board board(LocalDate date, String shift) {
        return board(date, date, shift == null || shift.isBlank() ? null : List.of(shift));
    }

    // KHÔNG @Transactional — cùng lý do với QuickProductionService.transport (tra danh mục lỗi không được huỷ cả lượt).
    public Board board(LocalDate from, LocalDate to, Collection<String> shiftsIn) {
        LocalDate f = from != null ? from : LocalDate.now();
        LocalDate d2 = to != null ? to : f;
        if (d2.isBefore(f)) { LocalDate x = f; f = d2; d2 = x; }
        final LocalDate d = f, e = d2;
        DateRangeGuard.requireBounded(d, e);
        Set<String> shifts = new TreeSet<>();
        if (shiftsIn != null) for (String s : shiftsIn) if (s != null && !s.isBlank()) shifts.add(s.trim());
        String shiftLabel = shifts.isEmpty() ? null : String.join(",", shifts);
        String key = d + "|" + e + "|" + shiftLabel;
        long v = changeTracker.version();
        Board core = null;
        synchronized (cache) {
            Entry en = cache.get(key);
            if (en != null && en.version() == v) core = en.board();
        }
        if (core == null) {
            core = buildCore(d, e, shifts, shiftLabel);
            synchronized (cache) {
                cache.put(key, new Entry(v, core));
            }
        }
        // Nhập liệu của đơn vị (Sàng tuyển / Cơ khí / Khoan) không đi qua bộ theo dõi thay đổi của chuyến → đọc mới mỗi lần (nhẹ)
        Panels p = core.panels();
        Panels full = new Panels(p.mining(), p.carriers(), sangTuyen(d, e, shifts), workRows(DeptEntryKind.CO_KHI, d, e, shifts),
                workRows(DeptEntryKind.KHOAN, d, e, shifts), Map.of());
        return core.withPanels(new Panels(full.mining(), full.carriers(), full.sangTuyen(), full.coKhi(), full.khoan(), latestEntries(e, full)));
    }

    private Board buildCore(LocalDate d, LocalDate e, Set<String> shifts, String shiftLabel) {
        long t0 = System.nanoTime();
        List<TransportReportTrip> trips = tripRepository.findByReportDateBetween(d, e).stream()
                .filter(t -> t.getStatus() != ApprovalStatus.DRAFT)
                .toList();
        QuickProductionService.Result res = TripBaseCalculator.withMemo(() -> quickProductionService.compute(trips));
        // Nhập liệu Khai thác: máy xúc → xe, Tầng xúc (cùng cách tính với Sản lượng nhanh — Khai thác)
        List<ExcavationReportTrip> mining = excavationTripRepository.findForReconciliation(d, e, null, null);
        QuickProductionService.Result mres = quickProductionService.computeMining(mining);
        Set<Long> ids = new HashSet<>();
        for (TransportReportTrip t : trips) {
            if (t.getExcavator() != null) ids.add(t.getExcavator().getId());
            if (t.getTransportReport().getVehicle() != null) ids.add(t.getTransportReport().getVehicle().getId());
        }
        for (ExcavationReportTrip t : mining) {
            if (t.getExcavationReport().getExcavatorDevice() != null) ids.add(t.getExcavationReport().getExcavatorDevice().getId());
            if (t.getVehicle() != null) ids.add(t.getVehicle().getId());
        }
        if (ids.isEmpty()) ids.add(-1L); // IN () rỗng không hợp lệ ở một số CSDL
        List<Device> devices = deviceRepository.findBoardDevices(ids);
        Board b = buildFor(d, shifts, shiftLabel, trips, res.rows(), devices);
        b = new Board(d.toString(), e.toString(), shiftLabel, b.generatedAt(), b.excavators(), b.noExcavatorTrips(), b.failedTrips(), null,
                new Panels(buildMining(mining, mres.rows(), shifts, devices), buildCarriers(trips, res.rows(), shifts, devices), List.of(), List.of(), List.of(), Map.of()));
        if (trips.isEmpty() && mining.isEmpty()) {
            // Thống kê nhập sau ca: hôm nay thường chưa có chuyến → báo ngày gần nhất có số liệu để màn hình nhảy tới
            LocalDate latest = tripRepository.findLatestReportDateUpTo(e);
            if (latest != null) b = b.withLatestDate(latest.toString());
        }
        log.info("[BANG-DIEU-HANH] {}..{} ca {}: {} chuyến VT, {} chuyến KT trong {} ms", d, e, shiftLabel == null ? "*" : shiftLabel, trips.size(),
                mining.size(), (System.nanoTime() - t0) / 1_000_000);
        return b;
    }

    // ───────────────────── Sàng tuyển tiêu thụ / Cơ khí cầu đường / Công trường khoan (Nhập liệu đơn vị) ─────────────────────

    private List<Stt> sangTuyen(LocalDate d, LocalDate e, Set<String> shifts) {
        Map<String, double[]> byEx = new LinkedHashMap<>(); // [chuyến, m³, tấn]
        Map<String, Set<String>> veh = new HashMap<>();
        for (var r : deptEntryService.quickProduction(DeptEntryKind.SANG_TUYEN, d, e).rows()) {
            if (!shifts.isEmpty() && (r.shift() == null || !shifts.contains(r.shift()))) continue;
            String ex = r.excavator() == null || r.excavator().isBlank() ? "(chưa ghi máy xúc)" : r.excavator().trim();
            double[] a = byEx.computeIfAbsent(ex, k -> new double[3]);
            a[0] += r.trips() != null ? r.trips().doubleValue() : 0;
            a[1] += r.m3() != null ? r.m3().doubleValue() : 0;
            a[2] += r.tonQa() != null ? r.tonQa().doubleValue() : 0;
            if (r.vehicleCode() != null && !r.vehicleCode().isBlank()) veh.computeIfAbsent(ex, k -> new HashSet<>()).add(r.vehicleCode());
        }
        return byEx.entrySet().stream()
                .map(en -> new Stt(en.getKey(), (int) Math.round(en.getValue()[0]), veh.getOrDefault(en.getKey(), Set.of()).size(),
                        Math.round(en.getValue()[1] * 100) / 100.0, Math.round(en.getValue()[2] * 100) / 100.0))
                .sorted(Comparator.comparingDouble(Stt::ton).reversed().thenComparing(Comparator.comparingDouble(Stt::cubicMeter).reversed())
                        .thenComparing(Stt::excavator, DispatchBoardService::byCode))
                .toList();
    }

    /**
     * Khoan: chỉ dòng «Theo dõi sản lượng máy khoan» (Vị trí khoan, SL TH = meters, NL TH = fuelActual, Giờ HĐ) — dòng «Chi tiết báo
     * cáo năng suất» ghi lại cùng sản lượng theo giờ nên bỏ để khỏi cộng đôi. Cơ khí cầu đường: Giờ HĐ, NL tiêu thụ.
     */
    private List<Work> workRows(DeptEntryKind kind, LocalDate d, LocalDate e, Set<String> shifts) {
        boolean khoan = kind == DeptEntryKind.KHOAN;
        String machineKey = khoan ? "drillName" : "machine", groupKey = khoan ? "machineType" : "machineLine", fuelKey = khoan ? "fuelActual" : "fuelUsed";
        Map<String, double[]> byMachine = new LinkedHashMap<>(); // [số dòng, giờ, mét, nhiên liệu]
        Map<String, String> group = new HashMap<>();
        Map<String, Set<String>> places = new HashMap<>();
        for (var raw : deptRepository.quickRows(kind, d, e, 50_001)) {
            if (!shifts.isEmpty() && (raw.shiftName() == null || !shifts.contains(String.valueOf(raw.shiftName())))) continue;
            Map<String, Object> data = DeptEntryText.parseData(raw.dataJson());
            if (khoan && str(data.get("entryType")).toLowerCase(Locale.ROOT).contains("chi tiết")) continue;
            String m = str(data.get(machineKey));
            if (m.isBlank()) continue;
            double[] a = byMachine.computeIfAbsent(m, k -> new double[4]);
            a[0]++;
            a[1] += num(data.get("hours"));
            if (khoan) a[2] += num(data.get("meters"));
            a[3] += num(data.get(fuelKey));
            String g = str(data.get(groupKey));
            if (!g.isBlank()) group.putIfAbsent(m, g);
            String pl = str(data.get("drillingPoint"));
            if (khoan && !pl.isBlank()) places.computeIfAbsent(m, k -> new LinkedHashSet<>()).add(pl);
        }
        return byMachine.entrySet().stream()
                .map(en -> new Work(en.getKey(), group.getOrDefault(en.getKey(), ""), String.join(", ", places.getOrDefault(en.getKey(), Set.of())),
                        (int) en.getValue()[0], r2(en.getValue()[1]), r2(en.getValue()[2]), r2(en.getValue()[3])))
                .sorted(Comparator.comparing(Work::group, DispatchBoardService::byCode).thenComparing(Work::machine, DispatchBoardService::byCode))
                .toList();
    }

    private static double r2(double v) {
        return Math.round(v * 100) / 100.0;
    }

    /** Ngày gần nhất (≤ {@code upTo}) có Nhập liệu của khối — để báo «nhập gần nhất …» khi khoảng đang xem trống. */
    private Map<String, String> latestEntries(LocalDate upTo, Panels p) {
        Map<String, String> m = new LinkedHashMap<>();
        if (p.sangTuyen().isEmpty()) putLatest(m, DeptEntryKind.SANG_TUYEN, upTo);
        if (p.coKhi().isEmpty()) putLatest(m, DeptEntryKind.CO_KHI, upTo);
        if (p.khoan().isEmpty()) putLatest(m, DeptEntryKind.KHOAN, upTo);
        return m;
    }

    private void putLatest(Map<String, String> m, DeptEntryKind kind, LocalDate upTo) {
        LocalDate l = deptRepository.latestDate(kind, upTo);
        if (l != null) m.put(kind.name(), l.toString());
    }


    private static String str(Object o) {
        return o == null ? "" : String.valueOf(o).trim();
    }

    private static double num(Object o) {
        if (o == null) return 0;
        if (o instanceof Number n) return n.doubleValue();
        try {
            return Double.parseDouble(String.valueOf(o).trim().replace(',', '.'));
        } catch (NumberFormatException ex) {
            return 0;
        }
    }

    // ───────────────────── Công trường khai thác (Nhập liệu Khai thác) / Phân xưởng vận tải ─────────────────────

    /** Máy xúc theo Nhập liệu Khai thác: Tầng xúc, số xe, số chuyến, Đất / Than. {@code rows[i]} ứng với {@code trips[i]}. */
    static List<Excavator> buildMining(List<ExcavationReportTrip> trips, List<QuickProductionService.Row> rows, Set<String> shifts,
                                       List<Device> devices) {
        Map<Long, Device> byId = new HashMap<>();
        for (Device dv : devices) byId.put(dv.getId(), dv);
        Map<Long, ExAcc> byEx = new LinkedHashMap<>();
        Map<Long, Set<String>> floors = new HashMap<>();
        for (int i = 0; i < trips.size(); i++) {
            QuickProductionService.Row row = rows.get(i);
            if (!shifts.isEmpty() && !shifts.contains(row.shift())) continue;
            ExcavationReportTrip t = trips.get(i);
            Device exc = t.getExcavationReport().getExcavatorDevice();
            if (exc == null) continue;
            int n = row.trips() != null ? row.trips() : 0;
            Device exDevice = byId.getOrDefault(exc.getId(), exc);
            ExAcc ex = byEx.computeIfAbsent(exDevice.getId(), k -> new ExAcc(exDevice));
            ex.add(n, row.m3(), row.ton(), row.kind());
            if (row.unloadingPoint() != null) ex.locations.add(row.unloadingPoint());
            if (row.area() != null) ex.fromLocations.add(row.area());
            if (row.receivingFloor() != null && !row.receivingFloor().isBlank()) floors.computeIfAbsent(exDevice.getId(), k -> new LinkedHashSet<>()).add(row.receivingFloor().trim());
            if (t.getVehicle() != null) {
                Device vd = byId.getOrDefault(t.getVehicle().getId(), t.getVehicle());
                ex.vehicles.computeIfAbsent(vd.getId(), k -> new VehAcc(vd)).add(n, row.m3(), row.ton(), row.kind());
            }
        }
        return toExcavators(byEx, floors);
    }

    /** Đầu xe vận tải theo Nhập liệu Vận tải: Nhận / Dỡ, số chuyến, Đất / Than (gồm cả chuyến chưa ghi máy xúc). */
    static List<Carrier> buildCarriers(List<TransportReportTrip> trips, List<QuickProductionService.Row> rows, Set<String> shifts,
                                       List<Device> devices) {
        Map<Long, Device> byId = new HashMap<>();
        for (Device dv : devices) byId.put(dv.getId(), dv);
        Map<Long, VehAcc> byVeh = new LinkedHashMap<>();
        Map<Long, Set<String>> from = new HashMap<>(), to = new HashMap<>();
        for (int i = 0; i < trips.size(); i++) {
            QuickProductionService.Row row = rows.get(i);
            if (!shifts.isEmpty() && !shifts.contains(row.shift())) continue;
            Device veh = trips.get(i).getTransportReport().getVehicle();
            if (veh == null) continue;
            Device vd = byId.getOrDefault(veh.getId(), veh);
            int n = row.trips() != null ? row.trips() : 0;
            VehAcc va = byVeh.computeIfAbsent(vd.getId(), k -> new VehAcc(vd));
            va.add(n, row.m3(), row.ton(), row.kind());
            if (row.tkm() != null) va.tkm = va.tkm.add(row.tkm());
            if (row.receivingPoint() != null) from.computeIfAbsent(vd.getId(), k -> new LinkedHashSet<>()).add(row.receivingPoint());
            if (row.unloadingPoint() != null) to.computeIfAbsent(vd.getId(), k -> new LinkedHashSet<>()).add(row.unloadingPoint());
        }
        return byVeh.values().stream()
                .map(v -> new Carrier(String.valueOf(v.device.getId()), label(v.device), vehicleModel(v.device), dept(v.device.getDepartment()),
                        List.copyOf(from.getOrDefault(v.device.getId(), Set.of())), List.copyOf(to.getOrDefault(v.device.getId(), Set.of())),
                        v.trips, v.land(), v.coal(), round(v.tkm)))
                .sorted(Comparator.comparingInt(Carrier::trips).reversed().thenComparing(Carrier::code, DispatchBoardService::byCode))
                .toList();
    }

    /** Bộ đếm sản lượng (cộng dồn). */
    private static class Acc {
        int trips;
        BigDecimal m3 = BigDecimal.ZERO, ton = BigDecimal.ZERO;
        int landTrips, coalTrips;
        BigDecimal landM3 = BigDecimal.ZERO, landTon = BigDecimal.ZERO, coalM3 = BigDecimal.ZERO, coalTon = BigDecimal.ZERO;

        void add(int n, BigDecimal m, BigDecimal t, String kind) {
            m = m != null ? m : BigDecimal.ZERO;
            t = t != null ? t : BigDecimal.ZERO;
            trips += n;
            m3 = m3.add(m);
            ton = ton.add(t);
            if ("DAT".equals(kind)) { landTrips += n; landM3 = landM3.add(m); landTon = landTon.add(t); }
            else if ("THAN".equals(kind)) { coalTrips += n; coalM3 = coalM3.add(m); coalTon = coalTon.add(t); }
        }

        Output land() { return new Output(landTrips, round(landM3), round(landTon)); }
        Output coal() { return new Output(coalTrips, round(coalM3), round(coalTon)); }
    }

    private static final class ExAcc extends Acc {
        final Device device;
        final Map<Long, VehAcc> vehicles = new LinkedHashMap<>();
        final Set<String> locations = new LinkedHashSet<>(), fromLocations = new LinkedHashSet<>();
        ExAcc(Device device) { this.device = device; }
    }

    private static final class VehAcc extends Acc {
        final Device device;
        BigDecimal tkm = BigDecimal.ZERO;
        VehAcc(Device device) { this.device = device; }
    }

    /**
     * Dựng bảng (thuần, không truy cập CSDL — để kiểm thử). {@code rows[i]} ứng với {@code trips[i]} (như
     * {@link QuickProductionService#compute}). {@code devices}: máy xúc trong danh mục + thiết bị của các chuyến, đã nạp đơn vị.
     */
    static Board build(LocalDate date, String shift, List<TransportReportTrip> trips, List<QuickProductionService.Row> rows,
                       List<Device> devices) {
        return buildFor(date, shift == null ? null : Set.of(shift), shift, trips, rows, devices);
    }

    static Board buildFor(LocalDate date, Set<String> shifts, String shiftLabel, List<TransportReportTrip> trips,
                          List<QuickProductionService.Row> rows, List<Device> devices) {
        Map<Long, Device> byId = new HashMap<>();
        for (Device dv : devices) byId.put(dv.getId(), dv);
        Map<Long, ExAcc> byEx = new LinkedHashMap<>();
        int noExcavator = 0, failed = 0;
        for (int i = 0; i < trips.size(); i++) {
            QuickProductionService.Row row = rows.get(i);
            if (shifts != null && !shifts.isEmpty() && !shifts.contains(row.shift())) continue;
            TransportReportTrip t = trips.get(i);
            int n = row.trips() != null ? row.trips() : 0;
            if (row.issue() != null) failed++;
            if (t.getExcavator() == null) {
                noExcavator += n;
                continue;
            }
            Device exDevice = byId.getOrDefault(t.getExcavator().getId(), t.getExcavator());
            ExAcc ex = byEx.computeIfAbsent(exDevice.getId(), k -> new ExAcc(exDevice));
            ex.add(n, row.m3(), row.ton(), row.kind());
            if (row.unloadingPoint() != null) ex.locations.add(row.unloadingPoint());
            if (row.area() != null) ex.fromLocations.add(row.area());
            Device veh = t.getTransportReport().getVehicle();
            if (veh != null) {
                Device vd = byId.getOrDefault(veh.getId(), veh);
                ex.vehicles.computeIfAbsent(vd.getId(), k -> new VehAcc(vd)).add(n, row.m3(), row.ton(), row.kind());
            }
        }
        // máy xúc trong danh mục mà hôm nay chưa có chuyến: vẫn hiện (0 xe, 0 sản lượng)
        for (Device dv : devices) {
            if (isExcavator(dv) && !byEx.containsKey(dv.getId())) byEx.put(dv.getId(), new ExAcc(dv));
        }

        List<Excavator> out = toExcavators(byEx, Map.of());
        return new Board(date.toString(), date.toString(), shiftLabel, LocalDateTime.now().toString(), out, noExcavator, failed, null, Panels.EMPTY);
    }

    private static List<Excavator> toExcavators(Map<Long, ExAcc> byEx, Map<Long, Set<String>> floors) {
        List<Excavator> out = new ArrayList<>(byEx.size());
        for (ExAcc ex : byEx.values()) {
            List<Vehicle> vehicles = ex.vehicles.values().stream()
                    .map(v -> new Vehicle(String.valueOf(v.device.getId()), label(v.device), v.device.getVehicleNumber(),
                            vehicleModel(v.device), dept(v.device.getDepartment()), v.trips, round(v.m3), round(v.ton),
                            v.land(), v.coal()))
                    .sorted(Comparator.comparingInt(Vehicle::trips).reversed().thenComparing(Vehicle::code, DispatchBoardService::byCode))
                    .toList();
            Device d = ex.device;
            out.add(new Excavator(String.valueOf(d.getId()), label(d), d.getName(), excavatorModel(d), dept(d.getDepartment()),
                    List.copyOf(ex.locations), List.copyOf(ex.fromLocations), vehicles.size(), ex.trips > 0,
                    ex.trips, round(ex.m3), round(ex.ton), ex.land(), ex.coal(), vehicles,
                    List.copyOf(floors.getOrDefault(d.getId(), Set.of()))));
        }
        // nhiều xe nhất trước, rồi sản lượng, rồi mã — như bên Lệnh
        out.sort(Comparator.comparingInt(Excavator::vehicleCount).reversed()
                .thenComparing(Comparator.comparingDouble(Excavator::cubicMeter).reversed())
                .thenComparing(Excavator::code, DispatchBoardService::byCode));
        return out;
    }

    /**
     * Máy XÚC trong danh mục (để hiện cả máy chưa có chuyến): có Loại máy xúc và Loại máy là "Máy xúc" (hoặc chưa khai Loại
     * máy). 2026-12-19, chủ dự án: "Sao bên lệnh … máy xúc có 57 mà bên thống kê lại tận 88" — danh mục Thống kê gắn Loại máy
     * xúc cho cả 12 MÁY GẠT (D8R, D155, CAT 14M…), bản đầu đếm nhầm chúng vào.
     */
    static boolean isExcavator(Device d) {
        if (d.getExcavatorType() == null) return false;
        var mt = d.getMachineType();
        if (mt == null) return true;
        String name = (mt.getName() != null ? mt.getName() : "") + " " + (mt.getCode() != null ? mt.getCode() : "");
        return name.toLowerCase(Locale.ROOT).contains("xúc");
    }

    /** Số hiển thị của thiết bị — như màn Danh mục: Số xe nếu có, trống thì mã. */
    static String label(Device d) {
        String n = d.getVehicleNumber();
        return n != null && !n.isBlank() ? n.trim() : d.getCode() != null ? d.getCode() : "—";
    }

    private static String excavatorModel(Device d) {
        if (d.getExcavatorType() != null) return firstNonBlank(d.getExcavatorType().getName(), d.getExcavatorType().getCode());
        return "";
    }

    private static String vehicleModel(Device d) {
        if (d.getVehicleType() != null) return firstNonBlank(d.getVehicleType().getName(), d.getVehicleType().getCode());
        return "";
    }

    private static Dept dept(Department d) {
        return d == null ? null : new Dept(d.getCode() != null ? d.getCode() : "", d.getName() != null ? d.getName() : "");
    }

    private static String firstNonBlank(String a, String b) {
        return a != null && !a.isBlank() ? a.trim() : b != null ? b : "";
    }

    private static int byCode(String a, String b) {
        return naturalKey(a).compareTo(naturalKey(b));
    }

    /** So mã kiểu tự nhiên (P9 trước P30): đệm các cụm chữ số. */
    private static String naturalKey(String s) {
        if (s == null) return "";
        StringBuilder sb = new StringBuilder();
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("\\d+|\\D+").matcher(s.toLowerCase(Locale.ROOT));
        while (m.find()) {
            String g = m.group();
            sb.append(Character.isDigit(g.charAt(0)) ? String.format("%12s", g).replace(' ', '0') : g);
        }
        return sb.toString();
    }

    private static double round(BigDecimal v) {
        return v == null ? 0 : v.setScale(2, java.math.RoundingMode.HALF_UP).doubleValue();
    }
}
