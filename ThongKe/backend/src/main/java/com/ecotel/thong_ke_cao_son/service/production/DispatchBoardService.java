package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.enums.ApprovalStatus;
import com.ecotel.thong_ke_cao_son.model.Department;
import com.ecotel.thong_ke_cao_son.model.Device;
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

    public record Dept(String code, String name) {}

    /** Sản lượng một loại vật liệu (Đất / Than). */
    public record Output(int trips, double cubicMeter, double ton) {}

    public record Vehicle(String id, String code, String vehicleNumber, String model, Dept department,
                          int trips, double cubicMeter, double ton, Output land, Output coal) {}

    public record Excavator(String id, String code, String name, String model, Dept department,
                            List<String> locations, List<String> fromLocations, int vehicleCount, boolean running,
                            int trips, double cubicMeter, double ton, Output land, Output coal, List<Vehicle> vehicles) {}

    /**
     * @param noExcavatorTrips số chuyến (Số chuyến) chưa ghi máy xúc — không gắn được vào máy nào, báo riêng
     * @param failedTrips      số dòng chuyến chưa tính được m³/tấn (thiếu danh mục) — vẫn đếm chuyến, sản lượng để 0
     */
    public record Board(String date, String shift, String generatedAt, List<Excavator> excavators,
                        int noExcavatorTrips, int failedTrips, String latestDate) {
        /** Cùng bảng, kèm ngày gần nhất có số liệu (chỉ điền khi ngày đang xem chưa có chuyến nào). */
        Board withLatestDate(String d) {
            return new Board(date, shift, generatedAt, excavators, noExcavatorTrips, failedTrips, d);
        }
    }

    private record Entry(long version, Board board) {}

    private final Map<String, Entry> cache = new LinkedHashMap<>(16, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<String, Entry> eldest) {
            return size() > MAX_ENTRIES;
        }
    };

    // KHÔNG @Transactional — cùng lý do với QuickProductionService.transport (tra danh mục lỗi không được huỷ cả lượt).
    public Board board(LocalDate date, String shift) {
        LocalDate d = date != null ? date : LocalDate.now();
        String s = shift == null || shift.isBlank() ? null : shift.trim();
        String key = d + "|" + s;
        long v = changeTracker.version();
        synchronized (cache) {
            Entry e = cache.get(key);
            if (e != null && e.version() == v) return e.board();
        }
        long t0 = System.nanoTime();
        List<TransportReportTrip> trips = tripRepository.findByReportDateBetween(d, d).stream()
                .filter(t -> t.getStatus() != ApprovalStatus.DRAFT)
                .toList();
        QuickProductionService.Result res = TripBaseCalculator.withMemo(() -> quickProductionService.compute(trips));
        Set<Long> ids = new HashSet<>();
        for (TransportReportTrip t : trips) {
            if (t.getExcavator() != null) ids.add(t.getExcavator().getId());
            if (t.getTransportReport().getVehicle() != null) ids.add(t.getTransportReport().getVehicle().getId());
        }
        if (ids.isEmpty()) ids.add(-1L); // IN () rỗng không hợp lệ ở một số CSDL
        List<Device> devices = deviceRepository.findBoardDevices(ids);
        Board b = build(d, s, trips, res.rows(), devices);
        if (trips.isEmpty()) {
            // Thống kê nhập sau ca: hôm nay thường chưa có chuyến → báo ngày gần nhất có số liệu để màn hình nhảy tới
            LocalDate latest = tripRepository.findLatestReportDateUpTo(d);
            if (latest != null) b = b.withLatestDate(latest.toString());
        }
        log.info("[BANG-DIEU-HANH] {} ca {}: {} chuyến, {} máy xúc trong {} ms", d, s == null ? "*" : s, trips.size(),
                b.excavators().size(), (System.nanoTime() - t0) / 1_000_000);
        synchronized (cache) {
            cache.put(key, new Entry(v, b));
        }
        return b;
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
        VehAcc(Device device) { this.device = device; }
    }

    /**
     * Dựng bảng (thuần, không truy cập CSDL — để kiểm thử). {@code rows[i]} ứng với {@code trips[i]} (như
     * {@link QuickProductionService#compute}). {@code devices}: máy xúc trong danh mục + thiết bị của các chuyến, đã nạp đơn vị.
     */
    static Board build(LocalDate date, String shift, List<TransportReportTrip> trips, List<QuickProductionService.Row> rows,
                       List<Device> devices) {
        Map<Long, Device> byId = new HashMap<>();
        for (Device dv : devices) byId.put(dv.getId(), dv);
        Map<Long, ExAcc> byEx = new LinkedHashMap<>();
        int noExcavator = 0, failed = 0;
        for (int i = 0; i < trips.size(); i++) {
            QuickProductionService.Row row = rows.get(i);
            if (shift != null && !shift.equals(row.shift())) continue;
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
                    ex.trips, round(ex.m3), round(ex.ton), ex.land(), ex.coal(), vehicles));
        }
        // nhiều xe nhất trước, rồi sản lượng, rồi mã — như bên Lệnh
        out.sort(Comparator.comparingInt(Excavator::vehicleCount).reversed()
                .thenComparing(Comparator.comparingDouble(Excavator::cubicMeter).reversed())
                .thenComparing(Excavator::code, DispatchBoardService::byCode));
        return new Board(date.toString(), shift, LocalDateTime.now().toString(), out, noExcavator, failed, null);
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
